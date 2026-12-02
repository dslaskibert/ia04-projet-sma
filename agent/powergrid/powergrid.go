package powergrid

import (
	"sort"
	"sync"

	"github.com/dslaskibert/ia04-projet-sma/types"
)

// Réseau électrique partagé par toutes les stations.
// Si les stations demandent plus que la capacité, toutes les bornes sont ralenties pareil.
// La part d'un tour est calculée avec les demandes du tour d'avant, comme ça ça dépend
// pas de l'ordre des goroutines (et on additionne dans l'ordre des IDs pour la même raison).

// Params : réglages du réseau (section grid de la config)
type Params struct {
	CapacityKW float64 // puissance max pour toutes les stations ensemble, 0 = pas de limite
	StartHour  int     // heure de la journée au tour 1 (0-23)

	OffPeakPrice types.Price // prix de gros en heures creuses, en €/kWh
	NormalPrice  types.Price // prix de gros le reste du temps
	PeakPrice    types.Price // prix de gros en heures de pointe

	OffPeakHours [][2]int // tranches [début, fin[ en heures, ex {22, 6} = de 22h à 6h
	PeakHours    [][2]int // ex {7, 9} = de 7h à 9h
}

// Report : ce qu'une station déclare au réseau à la fin de son tour
type Report struct {
	RequestedKW  float64 // puissance nominale des bornes qui ont chargé pendant ce tour
	UsedKW       float64 // puissance vraiment utilisée pendant ce tour (après délestage)
	NextDemandKW float64 // puissance nominale des bornes occupées en fin de tour = demande prévue au tour suivant
}

// State : état du réseau pour l'interface (ElectricityState dans le contrat d'Arthur)
type State struct {
	Tick                 types.SimTime
	AvailablePowerKW     float64 // 0 = pas de limite
	RequestedPowerKW     float64
	UsedPowerKW          float64
	WholesalePricePerKWh types.Price
	TotalEnergyKWh       float64 // énergie fournie depuis le début de la simu
	PowerRatio           float64 // part de la puissance nominale accordée pendant ce tour (1 = tout)
}

// Grid : le réseau électrique
type Grid struct {
	mu sync.Mutex

	capacityKW float64
	startHour  int
	hourPrice  [24]types.Price // prix de gros de chaque heure de la journée (ne change plus après New)

	reports   map[types.SimTime]map[types.StationID]Report // seulement les deux derniers tours
	lastTick  types.SimTime                                // dernier tour déclaré
	closedKWh float64                                      // énergie des tours déjà oubliés
}

const (
	slotNormal = iota
	slotOffPeak
	slotPeak
)

// New crée le réseau (les tranches horaires sont déjà vérifiées dans la config)
func New(p Params) *Grid {
	g := &Grid{
		capacityKW: p.CapacityKW,
		startHour:  ((p.StartHour % 24) + 24) % 24,
		reports:    make(map[types.SimTime]map[types.StationID]Report),
	}

	var slots [24]int // slotNormal partout au départ
	markHours(&slots, p.OffPeakHours, slotOffPeak)
	markHours(&slots, p.PeakHours, slotPeak)
	for h, slot := range slots {
		switch slot {
		case slotOffPeak:
			g.hourPrice[h] = p.OffPeakPrice
		case slotPeak:
			g.hourPrice[h] = p.PeakPrice
		default:
			g.hourPrice[h] = p.NormalPrice
		}
	}
	return g
}

// markHours : met value dans les heures des tranches [début, fin[ (une tranche peut passer minuit)
func markHours(slots *[24]int, ranges [][2]int, value int) {
	for _, r := range ranges {
		start, end := r[0], r[1]
		if start < 0 || start > 23 || end < 0 || end > 24 || start == end {
			continue
		}
		for h := start; ; {
			slots[h] = value
			h = (h + 1) % 24
			if h == end%24 {
				break
			}
		}
	}
}

// HourOfDay : heure de la journée (0-23) pendant le tour t (le tour 1 commence à StartHour pile)
func (g *Grid) HourOfDay(t types.SimTime) int {
	minute := g.startHour*60 + int(t) - 1
	minute %= 24 * 60
	if minute < 0 {
		minute += 24 * 60
	}
	return minute / 60
}

// WholesalePrice : prix de gros pendant le tour t, en €/kWh
func (g *Grid) WholesalePrice(t types.SimTime) types.Price {
	return g.hourPrice[g.HourOfDay(t)]
}

// PowerRatio : part de la puissance que chaque borne reçoit au tour t (1 = toute)
func (g *Grid) PowerRatio(t types.SimTime) float64 {
	g.mu.Lock()
	defer g.mu.Unlock()
	return g.ratio(t)
}

func (g *Grid) ratio(t types.SimTime) float64 {
	if g.capacityKW <= 0 {
		return 1
	}
	demand := sumByID(g.reports[t-1], func(r Report) float64 { return r.NextDemandKW })
	if demand <= g.capacityKW {
		return 1
	}
	return g.capacityKW / demand
}

// Report : une station déclare ce qu'elle a consommé pendant le tour t et ce qu'elle demandera au tour suivant
func (g *Grid) Report(t types.SimTime, id types.StationID, r Report) {
	g.mu.Lock()
	defer g.mu.Unlock()
	if g.reports[t] == nil {
		g.reports[t] = make(map[types.StationID]Report)
		g.forgetBefore(t - 1) // on garde t-1 : il sert à calculer la part du tour t
	}
	g.reports[t][id] = r
	if t > g.lastTick {
		g.lastTick = t
	}
}

// forgetBefore : oublie les tours avant t, en gardant leur énergie dans le total
func (g *Grid) forgetBefore(t types.SimTime) {
	var old []types.SimTime
	for tick := range g.reports {
		if tick < t {
			old = append(old, tick)
		}
	}
	sort.Slice(old, func(i, j int) bool { return old[i] < old[j] })
	for _, tick := range old {
		g.closedKWh += energyKWh(g.reports[tick])
		delete(g.reports, tick)
	}
}

// State : état du réseau à la fin du dernier tour
func (g *Grid) State() State {
	g.mu.Lock()
	defer g.mu.Unlock()

	t := g.lastTick
	priceTick := t
	if priceTick < 1 {
		priceTick = 1 // rien déclaré encore : prix du premier tour
	}
	cur := g.reports[t]

	var ticks []types.SimTime
	for tick := range g.reports {
		ticks = append(ticks, tick)
	}
	sort.Slice(ticks, func(i, j int) bool { return ticks[i] < ticks[j] })
	total := g.closedKWh
	for _, tick := range ticks {
		total += energyKWh(g.reports[tick])
	}

	return State{
		Tick:                 t,
		AvailablePowerKW:     g.capacityKW,
		RequestedPowerKW:     sumByID(cur, func(r Report) float64 { return r.RequestedKW }),
		UsedPowerKW:          sumByID(cur, func(r Report) float64 { return r.UsedKW }),
		WholesalePricePerKWh: g.WholesalePrice(priceTick),
		TotalEnergyKWh:       total,
		PowerRatio:           g.ratio(t),
	}
}

// énergie fournie pendant un tour d'une minute, en kWh
func energyKWh(reports map[types.StationID]Report) float64 {
	return sumByID(reports, func(r Report) float64 { return r.UsedKW }) / 60
}

// sumByID : somme dans l'ordre des IDs de station
func sumByID(reports map[types.StationID]Report, value func(Report) float64) float64 {
	ids := make([]types.StationID, 0, len(reports))
	for id := range reports {
		ids = append(ids, id)
	}
	sort.Slice(ids, func(i, j int) bool { return ids[i] < ids[j] })
	total := 0.0
	for _, id := range ids {
		total += value(reports[id])
	}
	return total
}

package powergrid

import (
	"math"
	"sync"
	"testing"

	"github.com/dslaskibert/ia04-projet-sma/types"
)

func presque(a, b float64) bool {
	return math.Abs(a-b) < 1e-9
}

// tarifs de l'exemple : creuses 22h-6h, pointe 7h-9h et 17h-20h
func exemple(capacityKW float64, startHour int) *Grid {
	return New(Params{
		CapacityKW:   capacityKW,
		StartHour:    startHour,
		OffPeakPrice: 0.08,
		NormalPrice:  0.12,
		PeakPrice:    0.20,
		OffPeakHours: [][2]int{{22, 6}},
		PeakHours:    [][2]int{{7, 9}, {17, 20}},
	})
}

func TestPrixDeGros(t *testing.T) {
	g := exemple(0, 7)
	cas := []struct {
		tick  types.SimTime
		heure int
		prix  types.Price
	}{
		{1, 7, 0.20},    // 7h00 : pointe
		{120, 8, 0.20},  // 8h59 : encore la pointe
		{121, 9, 0.12},  // 9h00 : heures normales
		{601, 17, 0.20}, // 17h00 : pointe du soir
		{781, 20, 0.12}, // 20h00 : fin de la pointe
		{901, 22, 0.08}, // 22h00 : heures creuses
		{1021, 0, 0.08}, // minuit : toujours creuses (la tranche passe minuit)
		{1381, 6, 0.12}, // 6h00 : fin des heures creuses
		{1441, 7, 0.20}, // le lendemain 7h00
	}
	for _, c := range cas {
		if h := g.HourOfDay(c.tick); h != c.heure {
			t.Errorf("tour %d : %dh, attendu %dh", c.tick, h, c.heure)
		}
		if p := g.WholesalePrice(c.tick); !presque(float64(p), float64(c.prix)) {
			t.Errorf("tour %d : prix de gros %.2f, attendu %.2f", c.tick, float64(p), float64(c.prix))
		}
	}
}

// sans limite de puissance, les bornes ont toujours toute leur puissance
func TestSansLimite(t *testing.T) {
	g := exemple(0, 7)
	g.Report(1, 1, Report{RequestedKW: 1000, UsedKW: 1000, NextDemandKW: 5000})
	if r := g.PowerRatio(2); r != 1 {
		t.Errorf("part = %f, attendu 1 sans limite", r)
	}
}

// l'exemple : 200 kW de capacité, 250 kW demandés -> 80 % pour tout le monde
func TestSaturation(t *testing.T) {
	g := exemple(200, 7)
	if r := g.PowerRatio(1); r != 1 {
		t.Errorf("tour 1 : part = %f, attendu 1 (rien de déclaré avant)", r)
	}

	g.Report(1, 1, Report{RequestedKW: 100, UsedKW: 100, NextDemandKW: 100})
	g.Report(1, 2, Report{RequestedKW: 100, UsedKW: 100, NextDemandKW: 100})
	g.Report(1, 3, Report{RequestedKW: 50, UsedKW: 50, NextDemandKW: 50})

	// pendant le tour 1, la part du tour 1 ne change pas (elle dépend du tour 0)
	if r := g.PowerRatio(1); r != 1 {
		t.Errorf("tour 1 après les déclarations : part = %f, attendu 1", r)
	}
	if r := g.PowerRatio(2); !presque(r, 0.8) {
		t.Errorf("tour 2 : part = %f, attendu 0,8", r)
	}

	// au tour 2 la demande redescend sous la capacité : 100 % au tour 3
	g.Report(2, 1, Report{RequestedKW: 100, UsedKW: 80, NextDemandKW: 100})
	g.Report(2, 2, Report{RequestedKW: 100, UsedKW: 80, NextDemandKW: 50})
	g.Report(2, 3, Report{RequestedKW: 50, UsedKW: 40, NextDemandKW: 0})
	if r := g.PowerRatio(2); !presque(r, 0.8) {
		t.Errorf("tour 2 après les déclarations : part = %f, attendu toujours 0,8", r)
	}
	if r := g.PowerRatio(3); r != 1 {
		t.Errorf("tour 3 : part = %f, attendu 1", r)
	}
}

func TestEtat(t *testing.T) {
	g := exemple(200, 7)

	s := g.State()
	if s.Tick != 0 || s.UsedPowerKW != 0 || s.TotalEnergyKWh != 0 || s.PowerRatio != 1 || !presque(float64(s.WholesalePricePerKWh), 0.20) {
		t.Errorf("état avant le premier tour = %+v", s)
	}

	// 5 tours où deux stations utilisent 60 kW chacune pendant 1 minute : 2 kWh par tour
	for tick := types.SimTime(1); tick <= 5; tick++ {
		g.Report(tick, 1, Report{RequestedKW: 100, UsedKW: 60, NextDemandKW: 150})
		g.Report(tick, 2, Report{RequestedKW: 100, UsedKW: 60, NextDemandKW: 100})
	}
	s = g.State()
	if s.Tick != 5 || s.AvailablePowerKW != 200 || s.RequestedPowerKW != 200 || s.UsedPowerKW != 120 {
		t.Errorf("état = %+v, attendu tour 5, 200 kW disponibles, 200 demandés, 120 utilisés", s)
	}
	if !presque(s.TotalEnergyKWh, 10) {
		t.Errorf("énergie totale = %f kWh, attendu 10", s.TotalEnergyKWh)
	}
	if !presque(s.PowerRatio, 0.8) {
		t.Errorf("part du tour 5 = %f, attendu 0,8 (250 kW demandés au tour 4)", s.PowerRatio)
	}
	if len(g.reports) > 2 {
		t.Errorf("le réseau garde %d tours, attendu 2 au plus", len(g.reports))
	}
}

// le résultat ne dépend pas de l'ordre dans lequel les stations déclarent
func TestOrdreDesStations(t *testing.T) {
	// des valeurs dont la somme en float dépend de l'ordre des additions
	valeurs := []float64{0.1, 1e16, 0.7, -1e16, 0.3, 2.9}
	ordres := [][]int{{0, 1, 2, 3, 4, 5}, {5, 4, 3, 2, 1, 0}, {3, 0, 5, 1, 4, 2}}

	var ref State
	for n, ordre := range ordres {
		g := exemple(1, 7)
		for tick := types.SimTime(1); tick <= 4; tick++ {
			for _, i := range ordre {
				v := valeurs[i]
				g.Report(tick, types.StationID(i+1), Report{RequestedKW: v, UsedKW: v, NextDemandKW: math.Abs(v)})
			}
		}
		s := g.State()
		if n == 0 {
			ref = s
		} else if s != ref {
			t.Errorf("ordre %v : état %+v, différent de %+v", ordre, s, ref)
		}
	}
}

// plusieurs stations déclarent en même temps (à lancer avec -race)
func TestStationsEnParallele(t *testing.T) {
	g := exemple(100, 7)
	for tick := types.SimTime(1); tick <= 50; tick++ {
		var wg sync.WaitGroup
		for id := 1; id <= 8; id++ {
			wg.Add(1)
			go func(id types.StationID) {
				defer wg.Done()
				r := g.PowerRatio(tick)
				g.Report(tick, id, Report{RequestedKW: 25, UsedKW: 25 * r, NextDemandKW: 25})
			}(types.StationID(id))
		}
		wg.Wait()
		if tick > 1 && !presque(g.State().PowerRatio, 0.5) {
			t.Fatalf("tour %d : part = %f, attendu 0,5 (200 kW demandés pour 100)", tick, g.State().PowerRatio)
		}
	}
}

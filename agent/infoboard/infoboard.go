package infoboard

import (
	"math"
	"math/rand"
	"sort"
	"sync"

	"github.com/dslaskibert/ia04-projet-sma/messages"
	"github.com/dslaskibert/ia04-projet-sma/types"
)

// Mode indique la qualité de l'information publiée par le tableau d'info
type Mode string

const (
	ModePerfect Mode = "perfect"
	ModeDelayed Mode = "delayed"
	ModeNoisy   Mode = "noisy"
	ModeRelayed Mode = "relayed"
)

// Params regroupe les réglages du tableau d'information (issus de config.InfoBoardConfig)
type Params struct {
	Mode              Mode
	DelayTicks        int     // mode delayed : retard D en ticks (>= 0)
	NoiseQueueStd     float64 // mode noisy : écart-type gaussien sur la file d'attente
	NoisePriceStd     float64 // mode noisy : écart-type gaussien sur le prix (€/kWh)
	RelayRefreshTicks int     // mode relayed : rafraîchissement périodique optionnel (0 = 100% relayé par voitures)
}

const inboxSize = 256

// InfoBoard est l'agent dédié qui centralise et diffuse l'état des stations aux voitures.
type InfoBoard struct {
	mu       sync.RWMutex
	params   Params
	registry types.Registry
	rng      *rand.Rand
	inbox    chan any

	// État publié aux voitures (lu de manière thread-safe via StationInfos / StationInfo)
	published []types.StationInfo

	// Mode delayed : ring buffer de capacité DelayTicks+1
	history [][]types.StationInfo
	histLen int

	// Mode relayed : dernier état connu par station (indexé par StationID)
	relayed     map[types.StationID]types.StationInfo
	relayedInit bool
}

// New crée un tableau d'information dans le mode demandé.
func New(params Params, reg types.Registry, rng *rand.Rand) *InfoBoard {
	if params.Mode == "" {
		params.Mode = ModePerfect
	}
	if params.DelayTicks < 0 {
		params.DelayTicks = 0
	}
	if rng == nil {
		rng = rand.New(rand.NewSource(1))
	}

	ib := &InfoBoard{
		params:   params,
		registry: reg,
		rng:      rng,
		inbox:    make(chan any, inboxSize),
		relayed:  make(map[types.StationID]types.StationInfo),
	}
	if params.Mode == ModeDelayed {
		ib.history = make([][]types.StationInfo, params.DelayTicks+1)
	}
	return ib
}

// Step met à jour le tableau d'information pour le tick courant
func (ib *InfoBoard) Step(now types.SimTime) {
	reports := ib.drainInbox()

	ib.mu.RLock()
	mode := ib.params.Mode
	ib.mu.RUnlock()

	var next []types.StationInfo
	switch mode {
	case ModeDelayed:
		next = ib.stepDelayed(now)
	case ModeNoisy:
		next = ib.stepNoisy(now)
	case ModeRelayed:
		next = ib.stepRelayed(now, reports)
	case ModePerfect:
		fallthrough
	default:
		next = ib.pollGroundTruth(now)
	}

	ib.mu.Lock()
	ib.published = next
	ib.mu.Unlock()
}

// pollGroundTruth interroge toutes les stations enregistrées (déjà triées par StationID)
func (ib *InfoBoard) pollGroundTruth(now types.SimTime) []types.StationInfo {
	if ib.registry == nil {
		return []types.StationInfo{}
	}
	handles := ib.registry.AllStations()
	out := make([]types.StationInfo, 0, len(handles))
	for _, h := range handles {
		info := types.StationInfo{
			StationID: h.ID(),
			NodeID:    h.Position(),
			Available: true,
			Timestamp: now,
		}
		if provider, ok := h.(types.StationInfoProvider); ok {
			info = provider.StationInfo()
			if info.Timestamp == 0 {
				info.Timestamp = now
			}
		}
		out = append(out, info)
	}
	return out
}

func (ib *InfoBoard) stepDelayed(now types.SimTime) []types.StationInfo {
	truth := ib.pollGroundTruth(now)
	if len(ib.history) != ib.params.DelayTicks+1 {
		ib.history = make([][]types.StationInfo, ib.params.DelayTicks+1)
		ib.histLen = 0
	}
	capH := len(ib.history)
	if capH <= 1 {
		return truth
	}

	idx := int(now) % capH
	ib.history[idx] = cloneInfos(truth)
	if ib.histLen < capH {
		ib.histLen++
	}

	// Pendant le warmup (now <- DelayTicks), on publie le plus ancien snapshot disponible (tick 1)
	delayedTick := int(now) - ib.params.DelayTicks
	if delayedTick < 1 {
		delayedTick = 1
	}
	delayedIdx := delayedTick % capH
	if ib.history[delayedIdx] == nil {
		return cloneInfos(truth)
	}
	return cloneInfos(ib.history[delayedIdx])
}

func (ib *InfoBoard) stepNoisy(now types.SimTime) []types.StationInfo {
	truth := ib.pollGroundTruth(now)
	noisy := make([]types.StationInfo, len(truth))
	for i, info := range truth {
		if ib.params.NoiseQueueStd > 0 {
			q := int(math.Round(float64(info.QueueLength) + ib.rng.NormFloat64()*ib.params.NoiseQueueStd))
			if q < 0 {
				q = 0
			}
			info.QueueLength = q
		}
		if ib.params.NoisePriceStd > 0 {
			p := float64(info.Price) + ib.rng.NormFloat64()*ib.params.NoisePriceStd
			if p < 0.01 {
				p = 0.01
			}
			info.Price = types.Price(p)
		}
		noisy[i] = info
	}
	return noisy
}

func (ib *InfoBoard) stepRelayed(now types.SimTime, reports []messages.StationReportMessage) []types.StationInfo {
	// Initialisation au premier tick pour que les stations soient découvrables
	if !ib.relayedInit {
		for _, info := range ib.pollGroundTruth(0) {
			info.QueueLength = 0
			info.Timestamp = 0
			ib.relayed[info.StationID] = info
		}
		ib.relayedInit = true
	}

	// Rafraîchissement périodique optionnel (si RelayRefreshTicks > 0)
	if ib.params.RelayRefreshTicks > 0 && int(now)%ib.params.RelayRefreshTicks == 0 {
		for _, info := range ib.pollGroundTruth(now) {
			ib.relayed[info.StationID] = info
		}
	}

	// Tri déterministe des remontées pour éliminer la dépendance à l'ordre des goroutines
	sort.Slice(reports, func(i, j int) bool {
		if reports[i].ObservedAt != reports[j].ObservedAt {
			return reports[i].ObservedAt < reports[j].ObservedAt
		}
		if reports[i].StationID != reports[j].StationID {
			return reports[i].StationID < reports[j].StationID
		}
		return reports[i].ReporterCarID < reports[j].ReporterCarID
	})

	for _, rep := range reports {
		cur, exists := ib.relayed[rep.StationID]
		if !exists || rep.ObservedAt >= cur.Timestamp {
			ib.relayed[rep.StationID] = types.StationInfo{
				StationID:   rep.StationID,
				NodeID:      rep.NodeID,
				Price:       rep.Price,
				QueueLength: rep.QueueLength,
				FreePumps:   rep.FreePumps,
				NbPumps:     rep.NbPumps,
				Available:   rep.Available,
				Timestamp:   rep.ObservedAt,
			}
		}
	}

	// Retourne les entrées triées par StationID
	ids := make([]types.StationID, 0, len(ib.relayed))
	for id := range ib.relayed {
		ids = append(ids, id)
	}
	sort.Slice(ids, func(i, j int) bool { return ids[i] < ids[j] })

	out := make([]types.StationInfo, 0, len(ids))
	for _, id := range ids {
		out = append(out, ib.relayed[id])
	}
	return out
}

func (ib *InfoBoard) drainInbox() []messages.StationReportMessage {
	var reports []messages.StationReportMessage
	for {
		select {
		case raw := <-ib.inbox:
			if rep, ok := raw.(messages.StationReportMessage); ok {
				reports = append(reports, rep)
			}
		default:
			return reports
		}
	}
}

func cloneInfos(in []types.StationInfo) []types.StationInfo {
	out := make([]types.StationInfo, len(in))
	copy(out, in)
	return out
}

// SetMode change le mode du tableau d'information en cours de simulation (thread-safe).
func (ib *InfoBoard) SetMode(mode Mode) {
	switch mode {
	case ModePerfect, ModeDelayed, ModeNoisy, ModeRelayed:
	default:
		return
	}
	ib.mu.Lock()
	ib.params.Mode = mode
	ib.mu.Unlock()
}

// Mode retourne le mode actif du tableau d'information (thread-safe).
func (ib *InfoBoard) Mode() Mode {
	ib.mu.RLock()
	defer ib.mu.RUnlock()
	return ib.params.Mode
}

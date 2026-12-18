package infoboard

import (
	"context"
	"math/rand"
	"sync"
	"testing"

	"github.com/dslaskibert/ia04-projet-sma/messages"
	"github.com/dslaskibert/ia04-projet-sma/types"
)

// fakeStation implémente StationHandle + StationInfoProvider pour les tests unitaires.
type fakeStation struct {
	mu   sync.RWMutex
	info types.StationInfo
}

func (f *fakeStation) ID() types.StationID    { return f.info.StationID }
func (f *fakeStation) Position() types.NodeID { return f.info.NodeID }
func (f *fakeStation) Inbox() chan<- any      { return nil }
func (f *fakeStation) StationInfo() types.StationInfo {
	f.mu.RLock()
	defer f.mu.RUnlock()
	return f.info
}
func (f *fakeStation) SetState(queue int, price types.Price, available bool, tick types.SimTime) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.info.QueueLength = queue
	f.info.Price = price
	f.info.Available = available
	f.info.Timestamp = tick
}

// fakeRegistry implémente types.Registry pour les tests unitaires.
type fakeRegistry struct {
	stations []*fakeStation
	ib       types.InfoBoardHandle
}

func (r *fakeRegistry) StationByID(id types.StationID) types.StationHandle {
	for _, s := range r.stations {
		if s.ID() == id {
			return s
		}
	}
	return nil
}

func (r *fakeRegistry) AllStations() []types.StationHandle {
	out := make([]types.StationHandle, len(r.stations))
	for i, s := range r.stations {
		out[i] = s
	}
	return out
}

func (r *fakeRegistry) CarByID(id types.CarID) types.CarHandle { return nil }
func (r *fakeRegistry) InfoBoard() types.InfoBoardHandle       { return r.ib }

func newTestStations() (*fakeStation, *fakeStation, *fakeRegistry) {
	s1 := &fakeStation{info: types.StationInfo{StationID: 1, NodeID: 10, Price: 0.30, QueueLength: 1, FreePumps: 2, NbPumps: 4, Available: true, Timestamp: 1}}
	s2 := &fakeStation{info: types.StationInfo{StationID: 2, NodeID: 20, Price: 0.40, QueueLength: 3, FreePumps: 0, NbPumps: 2, Available: true, Timestamp: 1}}
	reg := &fakeRegistry{stations: []*fakeStation{s1, s2}}
	return s1, s2, reg
}

func TestInfoBoardPerfectMode(t *testing.T) {
	s1, _, reg := newTestStations()
	ib := New(Params{Mode: ModePerfect}, reg, nil)

	ib.Step(1)
	info, ok := ib.StationInfo(1)
	if !ok || info.QueueLength != 1 || info.Price != 0.30 {
		t.Fatalf("tick 1: unexpected perfect info: %+v (ok=%v)", info, ok)
	}

	s1.SetState(5, 0.55, false, 2)
	ib.Step(2)
	info, _ = ib.StationInfo(1)
	if info.QueueLength != 5 || info.Price != 0.55 || info.Available {
		t.Fatalf("tick 2: expected real-time update, got %+v", info)
	}
}

func TestInfoBoardDelayedMode(t *testing.T) {
	s1, _, reg := newTestStations()
	ib := New(Params{Mode: ModeDelayed, DelayTicks: 2}, reg, nil)

	// Tick 1: queue=1 -> warmup publie tick 1 (queue=1)
	s1.SetState(1, 0.30, true, 1)
	ib.Step(1)
	if info, _ := ib.StationInfo(1); info.QueueLength != 1 {
		t.Fatalf("tick 1 warmup: expected queue=1, got %d", info.QueueLength)
	}

	// Tick 2: queue=4 -> warmup publie toujours tick 1 (queue=1)
	s1.SetState(4, 0.35, true, 2)
	ib.Step(2)
	if info, _ := ib.StationInfo(1); info.QueueLength != 1 {
		t.Fatalf("tick 2 warmup: expected queue=1, got %d", info.QueueLength)
	}

	// Tick 3: queue=9 -> publie tick 3-2 = tick 1 (queue=1)
	s1.SetState(9, 0.50, true, 3)
	ib.Step(3)
	if info, _ := ib.StationInfo(1); info.QueueLength != 1 {
		t.Fatalf("tick 3: expected delayed queue from tick 1 (1), got %d", info.QueueLength)
	}

	// Tick 4: queue=0 -> publie tick 4-2 = tick 2 (queue=4)
	s1.SetState(0, 0.25, true, 4)
	ib.Step(4)
	if info, _ := ib.StationInfo(1); info.QueueLength != 4 || info.Price != 0.35 {
		t.Fatalf("tick 4: expected delayed info from tick 2 (queue=4, price=0.35), got %+v", info)
	}
}

func TestInfoBoardNoisyModeDeterminismAndBounds(t *testing.T) {
	_, _, reg1 := newTestStations()
	_, _, reg2 := newTestStations()

	params := Params{Mode: ModeNoisy, NoiseQueueStd: 2.0, NoisePriceStd: 0.10}
	ib1 := New(params, reg1, rand.New(rand.NewSource(42)))
	ib2 := New(params, reg2, rand.New(rand.NewSource(42)))

	for tick := types.SimTime(1); tick <= 10; tick++ {
		ib1.Step(tick)
		ib2.Step(tick)
		infos1 := ib1.StationInfos()
		infos2 := ib2.StationInfos()
		for i := range infos1 {
			if infos1[i] != infos2[i] {
				t.Fatalf("tick %d: same seed produced different noisy info: %+v vs %+v", tick, infos1[i], infos2[i])
			}
			if infos1[i].QueueLength < 0 || infos1[i].Price < 0.01 {
				t.Fatalf("tick %d: noisy bounds violated: %+v", tick, infos1[i])
			}
		}
	}
}

func TestInfoBoardRelayedMode(t *testing.T) {
	_, _, reg := newTestStations()
	ib := New(Params{Mode: ModeRelayed}, reg, nil)

	// Tick 1: init statique (Timestamp=0, QueueLength=0)
	ib.Step(1)
	if info, ok := ib.StationInfo(1); !ok || info.Timestamp != 0 || info.QueueLength != 0 {
		t.Fatalf("tick 1 init: expected static seed with Timestamp=0, got %+v", info)
	}

	// Deux rapports arrivent dans le désordre : le plus récent (ObservedAt=5) doit gagner
	ib.Inbox() <- messages.StationReportMessage{
		ReporterCarID: 2, StationID: 1, NodeID: 10, Price: 0.60, QueueLength: 7, Available: true, ObservedAt: 5,
	}
	ib.Inbox() <- messages.StationReportMessage{
		ReporterCarID: 1, StationID: 1, NodeID: 10, Price: 0.25, QueueLength: 2, Available: true, ObservedAt: 3,
	}
	ib.Step(6)

	info, _ := ib.StationInfo(1)
	if info.Timestamp != 5 || info.QueueLength != 7 || info.Price != 0.60 {
		t.Fatalf("tick 6: expected newest report (t=5, q=7, p=0.60), got %+v", info)
	}
}

func TestInfoBoardConcurrentRaceSafety(t *testing.T) {
	s1, _, reg := newTestStations()
	ib := New(Params{Mode: ModePerfect}, reg, rand.New(rand.NewSource(7)))

	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()

	tickIn := make(chan types.SimTime)
	doneOut := make(chan struct{})
	go ib.Start(ctx, tickIn, doneOut)

	var wg sync.WaitGroup
	wg.Add(1)
	go func() {
		defer wg.Done()
		for i := 0; i < 30; i++ {
			_ = ib.StationInfos()
			_, _ = ib.StationInfo(1)
		}
	}()

	for tick := types.SimTime(1); tick <= 20; tick++ {
		s1.SetState(int(tick%5), 0.30, true, tick)
		tickIn <- tick
		<-doneOut
	}
	wg.Wait()
}

func TestInfoBoardSetModeConcurrentRaceSafety(t *testing.T) {
	s1, _, reg := newTestStations()
	ib := New(Params{Mode: ModePerfect, DelayTicks: 2, NoiseQueueStd: 1.0, NoisePriceStd: 0.05}, reg, rand.New(rand.NewSource(9)))

	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()

	tickIn := make(chan types.SimTime)
	doneOut := make(chan struct{})
	go ib.Start(ctx, tickIn, doneOut)

	modes := []Mode{ModePerfect, ModeDelayed, ModeNoisy, ModeRelayed}
	var wg sync.WaitGroup
	wg.Add(1)
	go func() {
		defer wg.Done()
		for i := 0; i < 40; i++ {
			ib.SetMode(modes[i%len(modes)])
			_ = ib.Mode()
			_ = ib.StationInfos()
		}
	}()

	for tick := types.SimTime(1); tick <= 30; tick++ {
		s1.SetState(int(tick%5), 0.30, true, tick)
		tickIn <- tick
		<-doneOut
	}
	wg.Wait()

	// Vérifie qu'un mode invalide est ignoré
	current := ib.Mode()
	ib.SetMode(Mode("invalid"))
	if ib.Mode() != current {
		t.Fatalf("expected invalid mode to be ignored, got %q", ib.Mode())
	}
}

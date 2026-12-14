package simulation

import (
	"context"
	"reflect"
	"testing"
	"time"

	"github.com/dslaskibert/ia04-projet-sma/api"
	"github.com/dslaskibert/ia04-projet-sma/environment/gridmap"
)

func TestRunPublieTousLesSnapshotsDansLOrdre(t *testing.T) {
	carte := gridmap.NewGridMap(1, 1, 100, nil)
	simu := NewSimu("sim-test", carte)

	if capacite := cap(simu.Snapshots()); capacite != 0 {
		t.Fatalf("capacité du channel de snapshots = %d, attendu 0", capacite)
	}

	termine := make(chan struct{})
	go func() {
		simu.Run(context.Background(), 3)
		close(termine)
	}()

	var ticks []int64
	var statuts []api.SimulationStatus
	for snapshot := range simu.Snapshots() {
		ticks = append(ticks, snapshot.Simulation.Tick)
		statuts = append(statuts, snapshot.Simulation.Status)
	}

	if !reflect.DeepEqual(ticks, []int64{1, 2, 3, 3}) {
		t.Fatalf("ticks reçus = %v, attendus = [1 2 3 3]", ticks)
	}
	attendus := []api.SimulationStatus{
		api.StatusRunning,
		api.StatusRunning,
		api.StatusRunning,
		api.StatusCompleted,
	}
	if !reflect.DeepEqual(statuts, attendus) {
		t.Fatalf("statuts reçus = %v, attendus = %v", statuts, attendus)
	}

	select {
	case <-termine:
	case <-time.After(time.Second):
		t.Fatal("la goroutine de simulation ne s'est pas terminée")
	}
}

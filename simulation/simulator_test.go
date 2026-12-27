package simulation

import (
	"context"
	"reflect"
	"testing"
	"time"

	"github.com/dslaskibert/ia04-projet-sma/api"
	"github.com/dslaskibert/ia04-projet-sma/environment/gridmap"
)

// Une arête coupée en direct apparaît dans le snapshot du tick suivant, et disparaît quand on la rétablit
func TestAretesCoupeesDansLeSnapshot(t *testing.T) {
	// grille 2x2 : 0 - 1 en haut, 2 - 3 en bas
	carte := gridmap.NewGridMap(2, 2, 100, nil)
	simu := NewSimu("sim-test", carte)

	simu.ToggleEdge(1, 0, true) // dans l'autre sens, ça doit donner la même arête 0-1
	simu.ToggleEdge(0, 3, true) // pas une arête (diagonale) : ignorée
	simu.SetObserver(func(s api.SimulationSnapshot) {
		if s.Simulation.Tick == 1 {
			simu.ToggleEdge(0, 1, false) // rétablie avant le tick 2
		}
	})

	go simu.Run(context.Background(), 2)

	var parTick [][]api.DisabledEdge
	for snapshot := range simu.Snapshots() {
		parTick = append(parTick, snapshot.DisabledEdges)
	}

	attendu := []api.DisabledEdge{{FromNodeID: "node-0", ToNodeID: "node-1"}}
	if !reflect.DeepEqual(parTick[0], attendu) {
		t.Errorf("tick 1 : arêtes coupées = %v, attendu %v", parTick[0], attendu)
	}
	if len(parTick[1]) != 0 {
		t.Errorf("tick 2 : arêtes coupées = %v, attendu aucune", parTick[1])
	}
}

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

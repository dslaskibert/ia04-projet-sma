package backend

import (
	"reflect"
	"testing"
	"time"

	"github.com/dslaskibert/ia04-projet-sma/api"
)

func TestConsommerSnapshotsTransmetTousLesSnapshotsDansLOrdre(t *testing.T) {
	snapshots := make(chan api.SimulationSnapshot, 2)
	resultats := make(chan ResultatBackend)
	fini := make(chan struct{})

	premier := api.SimulationSnapshot{
		Simulation: api.SimulationState{ID: "sim-test", Tick: 1, Status: api.StatusRunning, MapVersion: "v1"},
		Cars:       []api.CarState{{ID: "car-1", BatteryKWh: 42, Route: []string{"node-1", "node-2"}}},
		Electricity: &api.ElectricityState{
			AvailablePowerKW: 100,
			UsedPowerKW:      50,
		},
		Metrics: api.SimulationMetrics{ActiveCars: 1},
		Events:  []api.SimulationEvent{{Type: "depart", CarID: "car-1"}},
	}
	deuxieme := api.SimulationSnapshot{
		Simulation: api.SimulationState{ID: "sim-test", Tick: 2, Status: api.StatusCompleted, MapVersion: "v1"},
		Stations:   []api.StationState{{ID: "station-1", ServedCars: 1}},
		Metrics:    api.SimulationMetrics{ArrivedCars: 1},
		Events:     []api.SimulationEvent{},
	}

	snapshots <- premier
	snapshots <- deuxieme
	close(snapshots)

	go func() {
		ConsommerSnapshots(snapshots, resultats)
		close(fini)
	}()

	var recus []ResultatBackend
	for resultat := range resultats {
		recus = append(recus, resultat)
	}

	attendus := []ResultatBackend{
		{Snapshot: premier, Statistiques: Statistiques{}},
		{Snapshot: deuxieme, Statistiques: Statistiques{}},
	}
	if !reflect.DeepEqual(recus, attendus) {
		t.Fatalf("résultats reçus = %#v, attendus = %#v", recus, attendus)
	}

	select {
	case <-fini:
	case <-time.After(time.Second):
		t.Fatal("la goroutine du backend ne s'est pas terminée")
	}
}

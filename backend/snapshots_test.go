package backend_test

import (
	"io"
	"os"
	"reflect"
	"strings"
	"testing"
	"time"

	"github.com/dslaskibert/ia04-projet-sma/api"
	"github.com/dslaskibert/ia04-projet-sma/backend"
)

func TestBackendCalculeEtTransmetToutesLesStatistiques(t *testing.T) {
	snapshots := make(chan api.SimulationSnapshot, 2)
	resultatsFrontend := make(chan backend.ResultatBackend)
	backendTermine := make(chan struct{})

	premier := api.SimulationSnapshot{
		Simulation: api.SimulationState{ID: "sim-test", Tick: 1, Status: api.StatusRunning},
		Cars: []api.CarState{
			{ID: "car-1", Status: api.CarMoving, BatteryKWh: 40},
			{ID: "car-2", Status: api.CarCharging, BatteryKWh: 20},
		},
		Stations: []api.StationState{
			{
				ID:          "station-1",
				Status:      "operational",
				QueueCarIDs: []string{"car-3", "car-4"},
				Pumps: []api.PumpState{
					{ID: "p1", Status: "available"},
					{ID: "p2", Status: "occupied"},
					{ID: "p3", Status: "broken"},
				},
			},
		},
	}
	deuxieme := api.SimulationSnapshot{
		Simulation: api.SimulationState{ID: "sim-test", Tick: 2, Status: api.StatusCompleted},
		Cars: []api.CarState{
			{ID: "car-1", Status: api.CarArrived, BatteryKWh: 10},
			{ID: "car-2", Status: api.CarToStation, BatteryKWh: 30},
			{ID: "car-3", Status: api.CarQueued, BatteryKWh: 20},
		},
		Stations: []api.StationState{
			{
				ID:          "station-1",
				Status:      "operational",
				QueueCarIDs: []string{"car-3", "car-4", "car-5"},
				Pumps: []api.PumpState{
					{ID: "p1", Status: "occupied"},
					{ID: "p2", Status: "broken"},
				},
			},
			{
				ID:          "station-2",
				Status:      "out_of_service",
				QueueCarIDs: []string{"car-6"},
				Pumps: []api.PumpState{
					{ID: "p1", Status: "broken"},
				},
			},
		},
	}

	snapshots <- premier
	snapshots <- deuxieme
	close(snapshots)

	go func() {
		backend.ConsommerSnapshots(snapshots, resultatsFrontend)
		close(backendTermine)
	}()

	var resultatsRecus []backend.ResultatBackend
	for resultat := range resultatsFrontend {
		resultatsRecus = append(resultatsRecus, resultat)
	}

	resultatsAttendus := []backend.ResultatBackend{
		{
			Snapshot: premier,
			Statistiques: backend.Statistiques{
				NombreVoitures:        2,
				NombreStations:        1,
				VoituresEnCirculation: 1,
				VoituresEnCharge:      1,
				BatterieMoyenne:       30,
				BatterieMinimum:       backend.BatterieExtreme{Batterie: 20, ID: "car-2"},
				BatterieMaximum:       backend.BatterieExtreme{Batterie: 40, ID: "car-1"},
				StationsDisponibles:   1,
				StationsSaturees:      0,
				BornesOccupees:        1,
				BornesDisponibles:     1,
				TauxOccupation:        0.5,
				TailleTotaleFiles:     2,
				TailleMoyenneFiles:    2,
				TailleMaximaleFile:    2,
			},
		},
		{
			Snapshot: deuxieme,
			Statistiques: backend.Statistiques{
				NombreVoitures:      3,
				NombreStations:      2,
				VoituresVersStation: 1,
				VoituresEnAttente:   1,
				VoituresArrivees:    1,
				BatterieMoyenne:     20,
				BatterieMinimum:     backend.BatterieExtreme{Batterie: 10, ID: "car-1"},
				BatterieMaximum:     backend.BatterieExtreme{Batterie: 30, ID: "car-2"},
				StationsDisponibles: 0,
				StationsSaturees:    1,
				BornesOccupees:      1,
				BornesDisponibles:   0,
				TauxOccupation:      1,
				TailleTotaleFiles:   4,
				TailleMoyenneFiles:  2,
				TailleMaximaleFile:  3,
			},
		},
	}

	if !reflect.DeepEqual(resultatsRecus, resultatsAttendus) {
		t.Fatalf("résultats reçus = %#v, attendus = %#v", resultatsRecus, resultatsAttendus)
	}

	select {
	case <-backendTermine:
	case <-time.After(time.Second):
		t.Fatal("le backend ne s'est pas terminé")
	}
}

func TestFrontendRecoitEtAfficheLesStatistiques(t *testing.T) {
	snapshots := make(chan api.SimulationSnapshot, 1)
	resultatsFrontend := make(chan backend.ResultatBackend)
	snapshots <- api.SimulationSnapshot{
		Simulation: api.SimulationState{Tick: 7, Status: api.StatusRunning},
		Cars: []api.CarState{
			{ID: "car-min", Status: api.CarMoving, BatteryKWh: 20},
			{ID: "car-max", Status: api.CarCharging, BatteryKWh: 40},
		},
		Stations: []api.StationState{
			{
				ID:          "station-1",
				Status:      "operational",
				QueueCarIDs: []string{"car-3", "car-4"},
				Pumps: []api.PumpState{
					{ID: "p1", Status: "available"},
					{ID: "p2", Status: "occupied"},
					{ID: "p3", Status: "broken"},
				},
			},
		},
	}
	close(snapshots)

	leitor, escritor, err := os.Pipe()
	if err != nil {
		t.Fatal(err)
	}
	saidaOriginal := os.Stdout
	os.Stdout = escritor
	defer func() { os.Stdout = saidaOriginal }()

	go backend.ConsommerSnapshots(snapshots, resultatsFrontend)
	backend.ConsommerResultatsFrontend(resultatsFrontend)

	if err := escritor.Close(); err != nil {
		t.Fatal(err)
	}
	os.Stdout = saidaOriginal
	saida, err := io.ReadAll(leitor)
	if err != nil {
		t.Fatal(err)
	}

	texte := string(saida)
	attendus := []string{
		"[frontend] tick=7, statut=running, voitures=2, stations=1",
		"circulation=1",
		"charge=1",
		"batterie_moyenne=30.00 kWh",
		"batterie_minimum=20.00 kWh (ID=car-min)",
		"batterie_maximum=40.00 kWh (ID=car-max)",
		"stations_disponibles=1",
		"stations_saturees=0",
		"bornes_occupees=1",
		"bornes_disponibles=1",
		"taux_occupation=50.00%",
		"taille_totale_files=2",
		"taille_moyenne_files=2.00",
		"taille_maximale_file=2",
	}
	for _, attendu := range attendus {
		if !strings.Contains(texte, attendu) {
			t.Errorf("sortie du frontend ne contient pas %q :\n%s", attendu, texte)
		}
	}
}

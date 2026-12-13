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
	historique := make([]backend.ResultatBackend, 0)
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
		backend.ConsommerSnapshots(snapshots, resultatsFrontend, &historique)
		close(backendTermine)
	}()

	var resultatsRecus []backend.ResultatBackend
	for resultat := range resultatsFrontend {
		resultatsRecus = append(resultatsRecus, resultat)
	}

	resultatsAttendus := []backend.ResultatBackend{
		{
			Snapshot: premier,
			StatistiquesCumulees: backend.StatistiquesCumulees{
				NombreTicksExecutes:   1,
				DureeSimulee:          1,
				TauxOccupationMoyen:   0.5,
				TauxOccupationMaximal: 0.5,
			},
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
			StatistiquesCumulees: backend.StatistiquesCumulees{
				NombreTicksExecutes:   2,
				DureeSimulee:          2,
				TauxOccupationMoyen:   0.75,
				TauxOccupationMaximal: 1,
			},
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
	if len(historique) != 2 {
		t.Fatalf("nombre de résultats historiques = %d, attendu 2", len(historique))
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

	historique := make([]backend.ResultatBackend, 0)
	go backend.ConsommerSnapshots(snapshots, resultatsFrontend, &historique)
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
		"[frontend] tick=7, statut=running, ticks_executes=7, duree_simulee=7 min, voitures=2, stations=1",
		"duree_simulee=7 min",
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
		"temps_total_attente=0 min",
		"temps_moyen_attente=0.00 min",
		"temps_maximal_attente=0 min",
		"temps_total_charge=0 min",
		"taux_occupation_moyen=50.00%",
		"taux_occupation_maximal=50.00%",
		"voitures_immobilisees_total=0",
		"distance_totale=0.00 km",
		"distance_moyenne=0.00 km",
	}
	for _, attendu := range attendus {
		if !strings.Contains(texte, attendu) {
			t.Errorf("sortie du frontend ne contient pas %q :\n%s", attendu, texte)
		}
	}
}

func TestStatistiquesCumuleesGereLesSessionsEtLesDivisionsParZero(t *testing.T) {
	debuts := make(map[string]int)
	maximum := 0

	maximum = backend.TempsMaximalAttente(api.SimulationSnapshot{Cars: []api.CarState{
		{ID: "car-1", Status: api.CarQueued, WaitingTimeMin: 2},
	}}, debuts, maximum)
	maximum = backend.TempsMaximalAttente(api.SimulationSnapshot{Cars: []api.CarState{
		{ID: "car-1", Status: api.CarMoving, WaitingTimeMin: 7},
	}}, debuts, maximum)
	maximum = backend.TempsMaximalAttente(api.SimulationSnapshot{Cars: []api.CarState{
		{ID: "car-1", Status: api.CarQueued, WaitingTimeMin: 7},
	}}, debuts, maximum)
	maximum = backend.TempsMaximalAttente(api.SimulationSnapshot{Cars: []api.CarState{
		{ID: "car-1", Status: api.CarCharging, WaitingTimeMin: 10},
	}}, debuts, maximum)

	if maximum != 5 {
		t.Fatalf("attente maximale = %d, attendue 5", maximum)
	}
	if moyenne := backend.TempsMoyenAttente(api.SimulationSnapshot{}); moyenne != 0 {
		t.Fatalf("attente moyenne sans session = %f, attendue 0", moyenne)
	}
	if total, moyenne := backend.DistancesParcourues(api.SimulationSnapshot{}); total != 0 || moyenne != 0 {
		t.Fatalf("distances sans voiture = (%f, %f), attendues (0, 0)", total, moyenne)
	}
}

func TestBackendCalculeLaDureeDepuisLeTickEtRemplaceUnTickRepete(t *testing.T) {
	snapshots := make(chan api.SimulationSnapshot, 5)
	resultats := make(chan backend.ResultatBackend)
	historique := make([]backend.ResultatBackend, 0)

	snapshots <- api.SimulationSnapshot{
		Simulation: api.SimulationState{Tick: 0, Status: api.StatusRunning},
		Cars:       []api.CarState{},
	}
	snapshots <- api.SimulationSnapshot{
		Simulation: api.SimulationState{Tick: 1, Status: api.StatusRunning},
		Cars: []api.CarState{
			{ID: "car-1", Status: api.CarQueued, WaitingTimeMin: 0, DistanceKm: 1},
			{ID: "car-2", Status: api.CarCharging, ChargingTimeMin: 1, DistanceKm: 2},
		},
		Stations: []api.StationState{{
			Status: "operational",
			Pumps:  []api.PumpState{{Status: "occupied"}, {Status: "available"}},
		}},
	}
	snapshots <- api.SimulationSnapshot{
		Simulation: api.SimulationState{Tick: 2, Status: api.StatusRunning},
		Cars: []api.CarState{
			{ID: "car-1", Status: api.CarQueued, WaitingTimeMin: 1, DistanceKm: 1.5},
			{ID: "car-2", Status: api.CarCharging, ChargingTimeMin: 2, DistanceKm: 2},
			{ID: "car-3", Status: api.CarStranded, DistanceKm: 3},
		},
		Stations: []api.StationState{{
			Status: "operational",
			Pumps:  []api.PumpState{{Status: "occupied"}, {Status: "occupied"}},
		}},
	}
	dernier := api.SimulationSnapshot{
		Simulation: api.SimulationState{Tick: 3, Status: api.StatusRunning},
		Cars: []api.CarState{
			{ID: "car-1", Status: api.CarCharging, WaitingTimeMin: 2, ChargingTimeMin: 1, DistanceKm: 1.5},
			{ID: "car-2", Status: api.CarMoving, ChargingTimeMin: 3, DistanceKm: 2.5},
			{ID: "car-3", Status: api.CarStranded, DistanceKm: 3},
		},
		Stations: []api.StationState{{
			Status:          "operational",
			TotalWaitingMin: 2,
			CompletedWaits:  1,
			Pumps:           []api.PumpState{{Status: "occupied"}, {Status: "available"}},
		}},
	}
	snapshots <- dernier
	dernier.Simulation.Status = api.StatusCompleted
	snapshots <- dernier
	close(snapshots)

	go backend.ConsommerSnapshots(snapshots, resultats, &historique)
	var resultatsRecus []backend.ResultatBackend
	for resultat := range resultats {
		resultatsRecus = append(resultatsRecus, resultat)
	}

	if len(historique) != 4 {
		t.Fatalf("nombre de ticks historiques = %d, attendu 4", len(historique))
	}
	if historique[0].StatistiquesCumulees.TauxOccupationMoyen != 0 {
		t.Fatalf("occupation moyenne au tick initial = %f, attendue 0", historique[0].StatistiquesCumulees.TauxOccupationMoyen)
	}
	auTickDeux := historique[2].StatistiquesCumulees
	if auTickDeux.TempsTotalAttente != 1 || auTickDeux.TempsMaximalAttente != 1 ||
		auTickDeux.TempsTotalCharge != 2 || auTickDeux.TauxOccupationMoyen != 0.75 ||
		auTickDeux.DistanceTotaleParcourue != 6.5 {
		t.Fatalf("statistiques conservées au tick 2 incorrectes : %+v", auTickDeux)
	}
	attendu := backend.StatistiquesCumulees{
		NombreTicksExecutes:             3,
		DureeSimulee:                    3,
		TempsTotalAttente:               2,
		TempsMoyenAttente:               2,
		TempsMaximalAttente:             2,
		TempsTotalCharge:                4,
		TauxOccupationMoyen:             2.0 / 3.0,
		TauxOccupationMaximal:           1,
		NombreTotalVoituresImmobilisees: 1,
		DistanceTotaleParcourue:         7,
		DistanceMoyenneParcourue:        7.0 / 3.0,
	}
	if !reflect.DeepEqual(historique[3].StatistiquesCumulees, attendu) {
		t.Fatalf("statistiques cumulées finales = %+v, attendues = %+v", historique[3].StatistiquesCumulees, attendu)
	}
	if !reflect.DeepEqual(resultatsRecus[3].StatistiquesCumulees, resultatsRecus[4].StatistiquesCumulees) {
		t.Fatalf("le tick répété a modifié les statistiques : %+v puis %+v", resultatsRecus[3].StatistiquesCumulees, resultatsRecus[4].StatistiquesCumulees)
	}
	if historique[3].Snapshot.Simulation.Status != api.StatusCompleted {
		t.Fatalf("statut historique du dernier tick = %s, attendu completed", historique[3].Snapshot.Simulation.Status)
	}
}

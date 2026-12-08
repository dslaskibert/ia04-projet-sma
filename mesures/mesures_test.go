package mesures

import (
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/dslaskibert/ia04-projet-sma/api"
)

// snapshot avec 2 stations : files de longueur file1 et file2, et le nombre de voitures servies
func exemple(tick int64, file1, file2, servies1, servies2 int) api.SimulationSnapshot {
	return api.SimulationSnapshot{
		Simulation: api.SimulationState{Tick: tick},
		Stations: []api.StationState{
			{ID: "station-1", QueueCarIDs: make([]string, file1), ServedCars: servies1, TotalWaitingMin: 10, CompletedWaits: 2,
				Pumps: []api.PumpState{{Status: "occupied", PowerKW: 150}}},
			{ID: "station-2", QueueCarIDs: make([]string, file2), ServedCars: servies2, TotalWaitingMin: 2, CompletedWaits: 2,
				Pumps: []api.PumpState{{Status: "available", PowerKW: 150}}},
		},
	}
}

func TestMesures(t *testing.T) {
	m := &Mesures{Scenario: "test", Mode: "delayed"}
	m.Observe(exemple(1, 3, 0, 0, 0))
	m.Observe(exemple(2, 0, 4, 1, 0))
	m.Observe(exemple(3, 1, 1, 3, 1))

	l := m.ligne()
	if l[7] != "4" || l[9] != "3.00" { // 4 recharges, attente (10 + 2) / (2 + 2)
		t.Errorf("recharges %s, attente %s", l[7], l[9])
	}
	if l[11] != "4" || l[12] != "2.33" { // file max 4, écart (3 + 4 + 0) / 3
		t.Errorf("file max %s, écart %s", l[11], l[12])
	}
	if l[13] != "0.75" || l[15] != "150.00" { // station 1 a fait 3 recharges sur 4, une borne de 150 kW occupée
		t.Errorf("part station max %s, pic %s", l[13], l[15])
	}

	// deux simus dans le même fichier : une seule ligne d'en-tête
	f := filepath.Join(t.TempDir(), "resultats.csv")
	m.AjouterResultat(f)
	m.AjouterResultat(f)
	data, err := os.ReadFile(f)
	if err != nil {
		t.Fatal(err)
	}
	lignes := strings.Split(strings.TrimSpace(string(data)), "\n")
	if len(lignes) != 3 || !strings.HasPrefix(lignes[0], "scenario") {
		t.Errorf("csv :\n%s", data)
	}
}

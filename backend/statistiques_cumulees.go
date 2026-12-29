package backend

import "github.com/dslaskibert/ia04-projet-sma/api"

// StatistiquesCumulees contient les statistiques calculées depuis le début de la simulation.
type StatistiquesCumulees struct {
	NombreTicksExecutes             int64
	DureeSimulee                    int64
	TempsTotalAttente               int
	TempsMoyenAttente               float64
	TempsMaximalAttente             int
	TempsTotalCharge                int
	TauxOccupationMoyen             float64
	TauxOccupationMaximal           float64
	NombreTotalVoituresImmobilisees int
	DistanceTotaleParcourue         float64
	DistanceMoyenneParcourue        float64
}

func NombreTicksExecutes(snapshot api.SimulationSnapshot) int64 {
	return snapshot.Simulation.Tick
}

// DureeSimulee retourne la durée écoulée en minutes simulées.
func DureeSimulee(snapshot api.SimulationSnapshot) int64 {
	return snapshot.Simulation.Tick
}

func TempsTotalAttente(snapshot api.SimulationSnapshot) int {
	total := 0
	for _, voiture := range snapshot.Cars {
		total += voiture.WaitingTimeMin
	}
	return total
}

func TempsMoyenAttente(snapshot api.SimulationSnapshot) float64 {
	var tempsTotal int64
	nombreAttentes := 0
	for _, station := range snapshot.Stations {
		tempsTotal += station.TotalWaitingMin
		nombreAttentes += station.CompletedWaits
	}
	if nombreAttentes == 0 {
		return 0
	}
	return float64(tempsTotal) / float64(nombreAttentes)
}

func TempsMaximalAttente(snapshot api.SimulationSnapshot, debutsAttente map[string]int, maximum int) int {
	for _, voiture := range snapshot.Cars {
		debut, enAttente := debutsAttente[voiture.ID]
		if !enAttente && voiture.Status == api.CarQueued {
			debutsAttente[voiture.ID] = voiture.WaitingTimeMin
			continue
		}
		if enAttente {
			duree := voiture.WaitingTimeMin - debut
			if duree > maximum {
				maximum = duree
			}
			if voiture.Status != api.CarQueued {
				delete(debutsAttente, voiture.ID)
			}
		}
	}
	return maximum
}

func TempsTotalCharge(snapshot api.SimulationSnapshot) int {
	total := 0
	for _, voiture := range snapshot.Cars {
		total += voiture.ChargingTimeMin
	}
	return total
}

func DistancesParcourues(snapshot api.SimulationSnapshot) (float64, float64) {
	total := 0.0
	for _, voiture := range snapshot.Cars {
		total += voiture.DistanceKm
	}
	if len(snapshot.Cars) == 0 {
		return total, 0
	}
	return total, total / float64(len(snapshot.Cars))
}

func cumulsVoitures(voitures map[string]StatistiquesVoiture) (int, int, float64, float64, int) {
	var tempsAttente, tempsCharge, immobilisees int
	var distanceTotale float64
	for _, voiture := range voitures {
		tempsAttente += voiture.TempsAttente
		tempsCharge += voiture.TempsCharge
		distanceTotale += voiture.DistanceParcourue
		if voiture.NombrePannesBatterie > 0 {
			immobilisees++
		}
	}
	if len(voitures) == 0 {
		return tempsAttente, tempsCharge, distanceTotale, 0, immobilisees
	}
	return tempsAttente, tempsCharge, distanceTotale, distanceTotale / float64(len(voitures)), immobilisees
}

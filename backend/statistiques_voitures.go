package backend

import "github.com/dslaskibert/ia04-projet-sma/api"

// StatistiquesVoiture contient les statistiques disponibles pour une voiture.
type StatistiquesVoiture struct {
	ID                   string
	DistanceParcourue    float64
	TempsAttente         int
	TempsCharge          int
	BatterieActuelle     float64
	BatterieMinimum      float64
	BatterieMoyenne      float64
	NombrePannesBatterie int
}

func CalculerStatistiquesVoitures(
	snapshot api.SimulationSnapshot,
	precedentes []StatistiquesVoiture,
	sommesBatteries map[string]float64,
	nombresMesures map[string]int,
) []StatistiquesVoiture {
	precedentesParID := make(map[string]StatistiquesVoiture)
	for _, statistique := range precedentes {
		precedentesParID[statistique.ID] = statistique
	}

	statistiques := make([]StatistiquesVoiture, 0, len(snapshot.Cars))
	for _, voiture := range snapshot.Cars {
		precedente, existe := precedentesParID[voiture.ID]
		statistique := StatistiquesVoiture{
			ID:                   voiture.ID,
			DistanceParcourue:    voiture.DistanceKm,
			TempsAttente:         voiture.WaitingTimeMin,
			TempsCharge:          voiture.ChargingTimeMin,
			BatterieActuelle:     voiture.BatteryKWh,
			BatterieMinimum:      voiture.BatteryKWh,
			NombrePannesBatterie: precedente.NombrePannesBatterie,
		}
		if existe && precedente.BatterieMinimum < statistique.BatterieMinimum {
			statistique.BatterieMinimum = precedente.BatterieMinimum
		}

		sommesBatteries[voiture.ID] += voiture.BatteryKWh
		nombresMesures[voiture.ID]++
		statistique.BatterieMoyenne = sommesBatteries[voiture.ID] / float64(nombresMesures[voiture.ID])

		if voiture.Status == api.CarStranded {
			statistique.NombrePannesBatterie = 1
		}
		statistiques = append(statistiques, statistique)
	}
	return statistiques
}

package backend

import "github.com/dslaskibert/ia04-projet-sma/api"

// StatistiquesStation contient les statistiques disponibles pour une station.
type StatistiquesStation struct {
	ID                       string
	NombreBornes             int
	BornesOccupees           int
	BornesDisponibles        int
	TauxOccupation           float64
	TauxOccupationMoyen      float64
	TauxOccupationMaximal    float64
	TailleFile               int
	TailleMoyenneFile        float64
	TailleMaximaleFile       int
	NombreVoituresServies    int
	TempsMoyenAttente        float64
	TempsTotalSaturation     int
	NombreEpisodesSaturation int
	EnergieFournie           float64
}

func BornesStation(station api.StationState) (int, int, float64) {
	bornesOccupees, bornesDisponibles := 0, 0
	for _, borne := range station.Pumps {
		switch borne.Status {
		case "occupied":
			bornesOccupees++
		case "available":
			bornesDisponibles++
		}
	}
	bornesEnFonctionnement := bornesOccupees + bornesDisponibles
	if bornesEnFonctionnement == 0 {
		return bornesOccupees, bornesDisponibles, 0
	}
	return bornesOccupees, bornesDisponibles, float64(bornesOccupees) / float64(bornesEnFonctionnement)
}

func CalculerStatistiquesStationsIndividuelles(
	snapshot api.SimulationSnapshot,
	precedentes []StatistiquesStation,
	sommesOccupation map[string]float64,
	sommesFiles map[string]int,
	nombresMesures map[string]int,
	saturationsPrecedentes map[string]bool,
) []StatistiquesStation {
	precedentesParID := make(map[string]StatistiquesStation)
	for _, statistique := range precedentes {
		precedentesParID[statistique.ID] = statistique
	}

	statistiques := make([]StatistiquesStation, 0, len(snapshot.Stations))
	for _, station := range snapshot.Stations {
		precedente := precedentesParID[station.ID]
		bornesOccupees, bornesDisponibles, tauxOccupation := BornesStation(station)
		tailleFile := len(station.QueueCarIDs)
		saturee := station.Status == "operational" && bornesDisponibles == 0

		statistique := StatistiquesStation{
			ID:                       station.ID,
			NombreBornes:             len(station.Pumps),
			BornesOccupees:           bornesOccupees,
			BornesDisponibles:        bornesDisponibles,
			TauxOccupation:           tauxOccupation,
			TauxOccupationMoyen:      precedente.TauxOccupationMoyen,
			TauxOccupationMaximal:    precedente.TauxOccupationMaximal,
			TailleFile:               tailleFile,
			TailleMoyenneFile:        precedente.TailleMoyenneFile,
			TailleMaximaleFile:       precedente.TailleMaximaleFile,
			NombreVoituresServies:    station.ServedCars,
			TempsTotalSaturation:     precedente.TempsTotalSaturation,
			NombreEpisodesSaturation: precedente.NombreEpisodesSaturation,
			EnergieFournie:           station.EnergySoldKWh,
		}
		if station.CompletedWaits > 0 {
			statistique.TempsMoyenAttente = float64(station.TotalWaitingMin) / float64(station.CompletedWaits)
		}
		if tauxOccupation > statistique.TauxOccupationMaximal {
			statistique.TauxOccupationMaximal = tauxOccupation
		}
		if tailleFile > statistique.TailleMaximaleFile {
			statistique.TailleMaximaleFile = tailleFile
		}

		if snapshot.Simulation.Tick > 0 {
			sommesOccupation[station.ID] += tauxOccupation
			sommesFiles[station.ID] += tailleFile
			nombresMesures[station.ID]++
			statistique.TauxOccupationMoyen = sommesOccupation[station.ID] / float64(nombresMesures[station.ID])
			statistique.TailleMoyenneFile = float64(sommesFiles[station.ID]) / float64(nombresMesures[station.ID])
			if saturee {
				statistique.TempsTotalSaturation++
				if !saturationsPrecedentes[station.ID] {
					statistique.NombreEpisodesSaturation++
				}
			}
		}
		saturationsPrecedentes[station.ID] = saturee
		statistiques = append(statistiques, statistique)
	}
	return statistiques
}

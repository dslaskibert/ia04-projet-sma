package backend

import "github.com/dslaskibert/ia04-projet-sma/api"

// ResultatBackend contient les données envoyées au futur frontend.
type ResultatBackend struct {
	Snapshot             api.SimulationSnapshot
	Statistiques         Statistiques
	StatistiquesCumulees StatistiquesCumulees
	StatistiquesVoitures []StatistiquesVoiture
	StatistiquesStations []StatistiquesStation
}

// ConsommerSnapshots transmet au frontend les snapshots et les statistiques.
func ConsommerSnapshots(snapshots <-chan api.SimulationSnapshot, resultats chan<- ResultatBackend, historique *[]ResultatBackend) {
	defer close(resultats)
	debutsAttente := make(map[string]int)
	sommesBatteries := make(map[string]float64)
	nombresMesuresBatteries := make(map[string]int)
	sommesOccupationStations := make(map[string]float64)
	sommesFilesStations := make(map[string]int)
	nombresMesuresStations := make(map[string]int)
	saturationsPrecedentes := make(map[string]bool)

	for snapshot := range snapshots {
		circulation, vers_station, attente, charge, immobilisees, arrivees := NombreVoituresStatus(snapshot)
		moyenne, minimum, maximum := ValeursBatteries(snapshot)
		stationsDisponibles, stationsSaturees, bornesOccupees, bornesDisponibles, tauxOccupation := StatistiquesStations(snapshot)
		tailleTotaleFiles, tailleMoyenneFiles, tailleMaximaleFile := StatistiquesFiles(snapshot)
		tickRepete := len(*historique) > 0 && (*historique)[len(*historique)-1].Snapshot.Simulation.Tick == snapshot.Simulation.Tick

		var statistiquesCumulees StatistiquesCumulees
		var statistiquesVoitures []StatistiquesVoiture
		var statistiquesStations []StatistiquesStation
		if tickRepete {
			precedent := (*historique)[len(*historique)-1]
			statistiquesCumulees = precedent.StatistiquesCumulees
			statistiquesVoitures = precedent.StatistiquesVoitures
			statistiquesStations = precedent.StatistiquesStations
		} else {
			var precedentes StatistiquesCumulees
			var voituresPrecedentes []StatistiquesVoiture
			var stationsPrecedentes []StatistiquesStation
			if len(*historique) > 0 {
				precedent := (*historique)[len(*historique)-1]
				precedentes = precedent.StatistiquesCumulees
				voituresPrecedentes = precedent.StatistiquesVoitures
				stationsPrecedentes = precedent.StatistiquesStations
			}

			distanceTotale, distanceMoyenne := DistancesParcourues(snapshot)
			statistiquesCumulees = StatistiquesCumulees{
				NombreTicksExecutes:             NombreTicksExecutes(snapshot),
				DureeSimulee:                    DureeSimulee(snapshot),
				TempsTotalAttente:               TempsTotalAttente(snapshot),
				TempsMoyenAttente:               TempsMoyenAttente(snapshot),
				TempsMaximalAttente:             TempsMaximalAttente(snapshot, debutsAttente, precedentes.TempsMaximalAttente),
				TempsTotalCharge:                TempsTotalCharge(snapshot),
				TauxOccupationMaximal:           precedentes.TauxOccupationMaximal,
				NombreTotalVoituresImmobilisees: immobilisees,
				DistanceTotaleParcourue:         distanceTotale,
				DistanceMoyenneParcourue:        distanceMoyenne,
			}
			if snapshot.Simulation.Tick > 0 {
				sommeOccupation := precedentes.TauxOccupationMoyen*float64(precedentes.NombreTicksExecutes) + tauxOccupation
				nombreTicks := precedentes.NombreTicksExecutes + 1
				statistiquesCumulees.TauxOccupationMoyen = sommeOccupation / float64(nombreTicks)
			}
			if tauxOccupation > statistiquesCumulees.TauxOccupationMaximal {
				statistiquesCumulees.TauxOccupationMaximal = tauxOccupation
			}
			statistiquesVoitures = CalculerStatistiquesVoitures(snapshot, voituresPrecedentes, sommesBatteries, nombresMesuresBatteries)
			statistiquesStations = CalculerStatistiquesStationsIndividuelles(snapshot, stationsPrecedentes, sommesOccupationStations, sommesFilesStations, nombresMesuresStations, saturationsPrecedentes)
		}

		resultat := ResultatBackend{
			Snapshot:             snapshot,
			StatistiquesCumulees: statistiquesCumulees,
			StatistiquesVoitures: statistiquesVoitures,
			StatistiquesStations: statistiquesStations,
			Statistiques: Statistiques{
				NombreVoitures:        NombreVoitures(snapshot),
				NombreStations:        NombreStations(snapshot),
				VoituresEnCirculation: circulation,
				VoituresVersStation:   vers_station,
				VoituresEnAttente:     attente,
				VoituresEnCharge:      charge,
				VoituresImmobilisees:  immobilisees,
				VoituresArrivees:      arrivees,
				BatterieMoyenne:       moyenne,
				BatterieMinimum:       minimum,
				BatterieMaximum:       maximum,
				StationsDisponibles:   stationsDisponibles,
				StationsSaturees:      stationsSaturees,
				BornesOccupees:        bornesOccupees,
				BornesDisponibles:     bornesDisponibles,
				TauxOccupation:        tauxOccupation,
				TailleTotaleFiles:     tailleTotaleFiles,
				TailleMoyenneFiles:    tailleMoyenneFiles,
				TailleMaximaleFile:    tailleMaximaleFile,
			},
		}
		if tickRepete {
			(*historique)[len(*historique)-1] = resultat
		} else {
			*historique = append(*historique, resultat)
		}
		resultats <- resultat
	}
}

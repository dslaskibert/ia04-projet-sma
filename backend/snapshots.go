package backend

import "github.com/dslaskibert/ia04-projet-sma/api"

// ResultatBackend contient les données envoyées au futur frontend.
type ResultatBackend struct {
	Snapshot             api.SimulationSnapshot
	Statistiques         Statistiques
	StatistiquesCumulees StatistiquesCumulees
}

// ConsommerSnapshots transmet au frontend les snapshots et les statistiques.
func ConsommerSnapshots(snapshots <-chan api.SimulationSnapshot, resultats chan<- ResultatBackend, historique *[]ResultatBackend) {
	defer close(resultats)
	debutsAttente := make(map[string]int)

	for snapshot := range snapshots {
		circulation, vers_station, attente, charge, immobilisees, arrivees := NombreVoituresStatus(snapshot)
		moyenne, minimum, maximum := ValeursBatteries(snapshot)
		stationsDisponibles, stationsSaturees, bornesOccupees, bornesDisponibles, tauxOccupation := StatistiquesStations(snapshot)
		tailleTotaleFiles, tailleMoyenneFiles, tailleMaximaleFile := StatistiquesFiles(snapshot)
		tickRepete := len(*historique) > 0 && (*historique)[len(*historique)-1].Snapshot.Simulation.Tick == snapshot.Simulation.Tick

		var statistiquesCumulees StatistiquesCumulees
		if tickRepete {
			statistiquesCumulees = (*historique)[len(*historique)-1].StatistiquesCumulees
		} else {
			var precedentes StatistiquesCumulees
			if len(*historique) > 0 {
				precedentes = (*historique)[len(*historique)-1].StatistiquesCumulees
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
		}

		resultat := ResultatBackend{
			Snapshot:             snapshot,
			StatistiquesCumulees: statistiquesCumulees,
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

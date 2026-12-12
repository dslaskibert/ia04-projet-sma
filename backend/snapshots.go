package backend

import "github.com/dslaskibert/ia04-projet-sma/api"

// ResultatBackend contient les données envoyées au futur frontend.
type ResultatBackend struct {
	Snapshot     api.SimulationSnapshot
	Statistiques Statistiques
}

// ConsommerSnapshots transmet au frontend les snapshots et les statistiques.
func ConsommerSnapshots(snapshots <-chan api.SimulationSnapshot, resultats chan<- ResultatBackend) {
	defer close(resultats)

	for snapshot := range snapshots {
		circulation, vers_station, attente, charge, immobilisees, arrivees := NombreVoituresStatus(snapshot)
		moyenne, minimum, maximum := ValeursBatteries(snapshot)
		stationsDisponibles, stationsSaturees, bornesOccupees, bornesDisponibles, tauxOccupation := StatistiquesStations(snapshot)
		tailleTotaleFiles, tailleMoyenneFiles, tailleMaximaleFile := StatistiquesFiles(snapshot)

		resultats <- ResultatBackend{
			Snapshot: snapshot,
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
	}
}

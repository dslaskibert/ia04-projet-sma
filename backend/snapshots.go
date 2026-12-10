package backend

import "github.com/dslaskibert/ia04-projet-sma/api"

// Statistiques contiendra les statistiques calculées par le backend.
type Statistiques struct{}

// ResultatBackend contient les données envoyées au futur frontend.
type ResultatBackend struct {
	Snapshot     api.SimulationSnapshot
	Statistiques Statistiques
}

// ConsommerSnapshots transmet au frontend les snapshots publiés par le moteur.
func ConsommerSnapshots(snapshots <-chan api.SimulationSnapshot, resultats chan<- ResultatBackend) {
	defer close(resultats)

	for snapshot := range snapshots {
		resultats <- ResultatBackend{
			Snapshot:     snapshot,
			Statistiques: Statistiques{},
		}
	}
}

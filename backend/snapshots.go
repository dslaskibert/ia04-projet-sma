package backend

import (
	"fmt"

	"github.com/dslaskibert/ia04-projet-sma/api"
)

// ConsommerSnapshots attend et affiche les snapshots publiés par le moteur.
func ConsommerSnapshots(snapshots <-chan api.SimulationSnapshot) {
	for snapshot := range snapshots {
		fmt.Printf("[backend] Snapshot reçu : tick=%d, statut=%s\n",
			snapshot.Simulation.Tick,
			snapshot.Simulation.Status,
		)
	}
}

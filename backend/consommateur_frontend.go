package backend

import "fmt"

// ConsommerResultatsFrontend affiche les résultats reçus par le futur frontend.
func ConsommerResultatsFrontend(resultats <-chan ResultatBackend) {
	for resultat := range resultats {
		fmt.Printf(
			`[frontend] tick=%d, statut=%s, voitures=%d, stations=%d, circulation=%d, vers_station=%d, attente=%d, charge=%d, immobilisees=%d, arrivees=%d,
[frontend] batterie_moyenne=%.2f kWh, batterie_minimum=%.2f kWh (ID=%s), batterie_maximum=%.2f kWh (ID=%s)
[frontend] stations_disponibles=%d, stations_saturees=%d, bornes_occupees=%d, bornes_disponibles=%d, taux_occupation=%.2f%%
[frontend] taille_totale_files=%d, taille_moyenne_files=%.2f, taille_maximale_file=%d

`,
			resultat.Snapshot.Simulation.Tick,
			resultat.Snapshot.Simulation.Status,
			resultat.Statistiques.NombreVoitures,
			resultat.Statistiques.NombreStations,
			resultat.Statistiques.VoituresEnCirculation,
			resultat.Statistiques.VoituresVersStation,
			resultat.Statistiques.VoituresEnAttente,
			resultat.Statistiques.VoituresEnCharge,
			resultat.Statistiques.VoituresImmobilisees,
			resultat.Statistiques.VoituresArrivees,
			resultat.Statistiques.BatterieMoyenne,
			resultat.Statistiques.BatterieMinimum.Batterie,
			resultat.Statistiques.BatterieMinimum.ID,
			resultat.Statistiques.BatterieMaximum.Batterie,
			resultat.Statistiques.BatterieMaximum.ID,
			resultat.Statistiques.StationsDisponibles,
			resultat.Statistiques.StationsSaturees,
			resultat.Statistiques.BornesOccupees,
			resultat.Statistiques.BornesDisponibles,
			resultat.Statistiques.TauxOccupation*100,
			resultat.Statistiques.TailleTotaleFiles,
			resultat.Statistiques.TailleMoyenneFiles,
			resultat.Statistiques.TailleMaximaleFile,
		)
	}
}

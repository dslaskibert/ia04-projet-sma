package backend

import "fmt"

// ConsommerResultatsFrontend affiche les résultats reçus par le futur frontend.
func ConsommerResultatsFrontend(resultats <-chan ResultatBackend) {
	for resultat := range resultats {
		fmt.Printf(
			`[frontend] tick=%d, statut=%s, ticks_executes=%d, duree_simulee=%d min, voitures=%d, stations=%d, circulation=%d, vers_station=%d, attente=%d, charge=%d, immobilisees=%d, arrivees=%d,
[frontend] batterie_moyenne=%.2f kWh, batterie_minimum=%.2f kWh (ID=%s), batterie_maximum=%.2f kWh (ID=%s)
[frontend] stations_disponibles=%d, stations_saturees=%d, bornes_occupees=%d, bornes_disponibles=%d, taux_occupation=%.2f%%
[frontend] taille_totale_files=%d, taille_moyenne_files=%.2f, taille_maximale_file=%d
[frontend] temps_total_attente=%d min, temps_moyen_attente=%.2f min, temps_maximal_attente=%d min, temps_total_charge=%d min
[frontend] taux_occupation_moyen=%.2f%%, taux_occupation_maximal=%.2f%%, voitures_immobilisees_total=%d
[frontend] distance_totale=%.2f km, distance_moyenne=%.2f km

`,
			resultat.Snapshot.Simulation.Tick,
			resultat.Snapshot.Simulation.Status,
			resultat.StatistiquesCumulees.NombreTicksExecutes,
			resultat.StatistiquesCumulees.DureeSimulee,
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
			resultat.StatistiquesCumulees.TempsTotalAttente,
			resultat.StatistiquesCumulees.TempsMoyenAttente,
			resultat.StatistiquesCumulees.TempsMaximalAttente,
			resultat.StatistiquesCumulees.TempsTotalCharge,
			resultat.StatistiquesCumulees.TauxOccupationMoyen*100,
			resultat.StatistiquesCumulees.TauxOccupationMaximal*100,
			resultat.StatistiquesCumulees.NombreTotalVoituresImmobilisees,
			resultat.StatistiquesCumulees.DistanceTotaleParcourue,
			resultat.StatistiquesCumulees.DistanceMoyenneParcourue,
		)
		AfficherStatistiquesVoitures(resultat.StatistiquesVoitures)
		AfficherStatistiquesStations(resultat.StatistiquesStations)
	}
}

func AfficherStatistiquesVoitures(statistiques []StatistiquesVoiture) {
	for _, voiture := range statistiques {
		fmt.Printf("[frontend] voiture=%s, distance=%.2f km, attente=%d min, charge=%d min, batterie=%.2f kWh, batterie_min=%.2f kWh, batterie_moyenne=%.2f kWh, pannes_batterie=%d\n",
			voiture.ID, voiture.DistanceParcourue, voiture.TempsAttente, voiture.TempsCharge,
			voiture.BatterieActuelle, voiture.BatterieMinimum,
			voiture.BatterieMoyenne, voiture.NombrePannesBatterie)
	}
}

func AfficherStatistiquesStations(statistiques []StatistiquesStation) {
	for _, station := range statistiques {
		fmt.Printf("[frontend] station=%s, bornes=%d, occupees=%d, disponibles=%d, occupation=%.2f%%, occupation_moyenne=%.2f%%, occupation_max=%.2f%%, file=%d, file_moyenne=%.2f, file_max=%d, voitures_servies=%d, attente_moyenne=%.2f min, saturation=%d min, episodes_saturation=%d, energie=%.2f kWh\n",
			station.ID, station.NombreBornes, station.BornesOccupees, station.BornesDisponibles,
			station.TauxOccupation*100, station.TauxOccupationMoyen*100, station.TauxOccupationMaximal*100,
			station.TailleFile, station.TailleMoyenneFile, station.TailleMaximaleFile,
			station.NombreVoituresServies, station.TempsMoyenAttente, station.TempsTotalSaturation,
			station.NombreEpisodesSaturation, station.EnergieFournie)
	}
}

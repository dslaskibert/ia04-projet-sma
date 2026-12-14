package backend

import (
	"github.com/dslaskibert/ia04-projet-sma/api"
)

// Statistiques contient les statistiques calculées par le backend.
type Statistiques struct {
	NombreVoitures        int
	NombreStations        int
	VoituresEnCirculation int
	VoituresVersStation   int
	VoituresEnAttente     int
	VoituresEnCharge      int
	VoituresImmobilisees  int
	VoituresArrivees      int
	BatterieMoyenne       float64
	BatterieMinimum       BatterieExtreme
	BatterieMaximum       BatterieExtreme
	StationsDisponibles   int
	StationsSaturees      int
	BornesOccupees        int
	BornesDisponibles     int
	TauxOccupation        float64
	TailleTotaleFiles     int
	TailleMoyenneFiles    float64
	TailleMaximaleFile    int
}

// CalculerNombreVoitures retourne le nombre de voitures dans la simulation.
func NombreVoitures(snapshot api.SimulationSnapshot) int {
	return len(snapshot.Cars)
}

func NombreStations(snapshot api.SimulationSnapshot) int {
	return len(snapshot.Stations)
}

func NombreVoituresStatus(snapshot api.SimulationSnapshot) (int, int, int, int, int, int) {
	var circulation, vers_station, attente, charge, immobilisees, arrivees int

	for _, car := range snapshot.Cars {
		switch car.Status {
		case api.CarMoving:
			circulation++
		case api.CarToStation:
			vers_station++
		case api.CarQueued:
			attente++
		case api.CarCharging:
			charge++
		case api.CarStranded:
			immobilisees++
		case api.CarArrived:
			arrivees++
		}
	}

	return circulation, vers_station, attente, charge, immobilisees, arrivees
}

type BatterieExtreme struct {
	Batterie float64
	ID       string
}

func ValeursBatteries(snapshot api.SimulationSnapshot) (float64, BatterieExtreme, BatterieExtreme) {
	var moyenne float64
	var minimum, maximum BatterieExtreme

	if len(snapshot.Cars) == 0 {
		return 0, BatterieExtreme{}, BatterieExtreme{}
	}

	minimum = BatterieExtreme{
		Batterie: snapshot.Cars[0].BatteryKWh,
		ID:       snapshot.Cars[0].ID,
	}

	maximum = minimum

	for _, car := range snapshot.Cars {
		moyenne += car.BatteryKWh

		if car.BatteryKWh < minimum.Batterie {
			minimum = BatterieExtreme{
				Batterie: car.BatteryKWh,
				ID:       car.ID,
			}
		}

		if car.BatteryKWh > maximum.Batterie {
			maximum = BatterieExtreme{
				Batterie: car.BatteryKWh,
				ID:       car.ID,
			}
		}
	}

	moyenne = moyenne / float64(len(snapshot.Cars))

	return moyenne, minimum, maximum
}

func StatistiquesStations(snapshot api.SimulationSnapshot) (int, int, int, int, float64) {
	var stationsDisponibles, stationsSaturees, bornesOccupees, bornesDisponibles int

	for _, station := range snapshot.Stations {
		bornesDisponiblesStation := 0

		for _, borne := range station.Pumps {
			switch borne.Status {
			case "available":
				bornesDisponibles++
				bornesDisponiblesStation++
			case "occupied":
				bornesOccupees++
			}
		}

		if bornesDisponiblesStation > 0 {
			stationsDisponibles++
		} else if station.Status == "operational" {
			stationsSaturees++
		}
	}

	var tauxOccupation float64
	bornesEnFonctionnement := bornesDisponibles + bornesOccupees
	if bornesEnFonctionnement > 0 {
		tauxOccupation = float64(bornesOccupees) / float64(bornesEnFonctionnement)
	}

	return stationsDisponibles, stationsSaturees, bornesOccupees, bornesDisponibles, tauxOccupation
}

func StatistiquesFiles(snapshot api.SimulationSnapshot) (int, float64, int) {
	var tailleTotale, tailleMaximale int

	for _, station := range snapshot.Stations {
		tailleFile := len(station.QueueCarIDs)
		tailleTotale += tailleFile

		if tailleFile > tailleMaximale {
			tailleMaximale = tailleFile
		}
	}

	var tailleMoyenne float64
	if len(snapshot.Stations) > 0 {
		tailleMoyenne = float64(tailleTotale) / float64(len(snapshot.Stations))
	}

	return tailleTotale, tailleMoyenne, tailleMaximale
}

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

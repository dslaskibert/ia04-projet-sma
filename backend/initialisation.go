package backend

import (
	"fmt"
	"math/rand"

	"github.com/dslaskibert/ia04-projet-sma/agent"
	"github.com/dslaskibert/ia04-projet-sma/agent/car"
	"github.com/dslaskibert/ia04-projet-sma/agent/infoboard"
	"github.com/dslaskibert/ia04-projet-sma/agent/powergrid"
	"github.com/dslaskibert/ia04-projet-sma/agent/station"
	"github.com/dslaskibert/ia04-projet-sma/config"
	"github.com/dslaskibert/ia04-projet-sma/environment"
	"github.com/dslaskibert/ia04-projet-sma/environment/compiegne"
	"github.com/dslaskibert/ia04-projet-sma/environment/gridmap"
	"github.com/dslaskibert/ia04-projet-sma/simulation"
	"github.com/dslaskibert/ia04-projet-sma/types"
)

// InitialiserSimulation construit le moteur et ses agents à partir de la configuration.
func InitialiserSimulation(id string, cfg *config.Config) (*simulation.Simu, error) {
	rng := rand.New(rand.NewSource(cfg.Seed))

	var carte environment.Map
	switch cfg.Map.Type {
	case "grid":
		carte = gridmap.NewGridMap(cfg.Map.Width, cfg.Map.Height, cfg.Map.NodeSpacingM, cfg.Map.StationPositions)
	case "compiegne":
		cm, err := compiegne.NewCompiegneMap(cfg.Map.DataPath, cfg.Map.StationLatLons)
		if err != nil {
			return nil, fmt.Errorf("chargement carte Compiègne: %w", err)
		}
		carte = cm
	default:
		return nil, fmt.Errorf("type de carte inconnu: %s", cfg.Map.Type)
	}

	simu := simulation.NewSimu(id, carte)
	simu.RegisterAgent(agent.NewAgentTest("test", types.AgentTypeTest))
	strategies := []car.CarStrategy{car.StrategyNearest, car.StrategyCheapest, car.StrategyShortestQueue, car.StrategyCombined}
	for i := 1; i <= cfg.Cars.Count; i++ {
		origine, destination := carte.RandomOriginDestination(rng)
		carRng := rand.New(rand.NewSource(rng.Int63()))
		batterie := cfg.Cars.InitialBattery
		if cfg.Cars.InitialBatteryMax > batterie {
			batterie += carRng.Float64() * (cfg.Cars.InitialBatteryMax - batterie)
		}
		voiture := car.NewCar(types.CarID(i), origine, destination, batterie, cfg.Cars.MaxBatteryKWh,
			cfg.Cars.ConsumptionKWhPerKm, cfg.Cars.BatteryThreshold, carte, carRng)
		if cfg.Cars.Strategy == "" || cfg.Cars.Strategy == "mixte" {
			voiture.SetStrategy(strategies[(i-1)%len(strategies)])
		} else {
			voiture.SetStrategy(car.CarStrategy(cfg.Cars.Strategy))
		}
		voiture.SetSpeed(cfg.Cars.SpeedKmH)
		voiture.SetRegistry(simu)
		simu.RegisterAgent(voiture)
	}

	var reseau *powergrid.Grid
	if g := cfg.Grid; g != nil {
		reseau = powergrid.New(powergrid.Params{
			CapacityKW: g.CapacityKW, StartHour: cfg.StartHour,
			OffPeakPrice: types.Price(g.OffPeakEurosPerKWh), NormalPrice: types.Price(g.NormalEurosPerKWh),
			PeakPrice: types.Price(g.PeakEurosPerKWh), OffPeakHours: g.OffPeakHours, PeakHours: g.PeakHours,
		})
		simu.SetPowerGrid(reseau)
	}

	for i, noeud := range carte.Stations() {
		st := station.NewStation(types.StationID(i+1), noeud, cfg.Stations.PumpsPerStation,
			cfg.Stations.PumpPowerKW, types.Price(cfg.Stations.PriceEurosPerKWh))
		p := cfg.Stations.Pricing
		st.SetPricing(station.PricingParams{Policy: station.PricingPolicy(p.Policy), ValueOfTimeHour: p.ValueOfTimeEurosPerHour,
			AdjustSpeed: p.AdjustSpeed, TargetOccupancy: p.TargetOccupancy,
			MinPrice: types.Price(p.MinEurosPerKWh), MaxPrice: types.Price(p.MaxEurosPerKWh)})
		f := cfg.Stations.Failures
		st.SetFailures(f.RatePerHour, f.RepairMinutes, rand.New(rand.NewSource(rng.Int63())))
		if reseau != nil {
			st.SetGrid(reseau, types.Price(cfg.Grid.StationMarginEurosPerKWh))
		}
		simu.RegisterAgent(st)
	}

	ib := cfg.InfoBoard
	simu.RegisterAgent(infoboard.New(infoboard.Params{Mode: infoboard.Mode(ib.Mode), DelayTicks: ib.DelayTicks,
		NoiseQueueStd: ib.NoiseQueueStd, NoisePriceStd: ib.NoisePriceStd, RelayRefreshTicks: ib.RelayRefreshTicks},
		simu, rand.New(rand.NewSource(rng.Int63()))))
	return simu, nil
}

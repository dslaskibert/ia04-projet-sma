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
	simu, _, err := initialiserSimulation(id, cfg)
	return simu, err
}

func initialiserSimulation(id string, cfg *config.Config) (*simulation.Simu, func(types.CarID) agent.Agent, error) {
	rng := rand.New(rand.NewSource(cfg.Seed))

	var carte environment.Map
	switch cfg.Map.Type {
	case "grid":
		carte = gridmap.NewGridMap(cfg.Map.Width, cfg.Map.Height, cfg.Map.NodeSpacingM, cfg.Map.StationPositions)
	case "compiegne":
		cm, err := compiegne.NewCompiegneMap(cfg.Map.DataPath, cfg.Map.StationLatLons)
		if err != nil {
			return nil, nil, fmt.Errorf("chargement carte Compiègne: %w", err)
		}
		carte = cm
	default:
		return nil, nil, fmt.Errorf("type de carte inconnu: %s", cfg.Map.Type)
	}

	simu := simulation.NewSimu(id, carte)
	simu.RegisterAgent(agent.NewAgentTest("test", types.AgentTypeTest))
	strategies := []car.CarStrategy{car.StrategyNearest, car.StrategyCheapest, car.StrategyShortestQueue, car.StrategyCombined}
	cfgVoitures := cfg.Cars
	creerVoiture := func(carID types.CarID) agent.Agent {
		origine, destination := carte.RandomOriginDestination(rng)
		carRng := rand.New(rand.NewSource(rng.Int63()))
		batterie := cfgVoitures.InitialBattery
		if cfgVoitures.InitialBatteryMax > batterie {
			batterie += carRng.Float64() * (cfgVoitures.InitialBatteryMax - batterie)
		}
		voiture := car.NewCar(carID, origine, destination, batterie, cfgVoitures.MaxBatteryKWh,
			cfgVoitures.ConsumptionKWhPerKm, cfgVoitures.BatteryThreshold, carte, carRng)
		if cfgVoitures.Strategy == "" || cfgVoitures.Strategy == "mixte" {
			voiture.SetStrategy(strategies[(int(carID)-1)%len(strategies)])
		} else {
			voiture.SetStrategy(car.CarStrategy(cfgVoitures.Strategy))
		}
		voiture.SetSpeed(cfgVoitures.SpeedKmH)
		voiture.SetRegistry(simu)
		return voiture
	}
	for i := 1; i <= cfg.Cars.Count; i++ {
		simu.RegisterAgent(creerVoiture(types.CarID(i)))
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
	return simu, creerVoiture, nil
}

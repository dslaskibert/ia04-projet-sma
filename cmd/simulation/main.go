package main

import (
	"context"
	"fmt"
	"log"
	"math/rand"

	"github.com/dslaskibert/ia04-projet-sma/agent"
	"github.com/dslaskibert/ia04-projet-sma/agent/car"
	"github.com/dslaskibert/ia04-projet-sma/agent/station"
	"github.com/dslaskibert/ia04-projet-sma/config"
	"github.com/dslaskibert/ia04-projet-sma/environment/gridmap"
	"github.com/dslaskibert/ia04-projet-sma/simulation"
	"github.com/dslaskibert/ia04-projet-sma/types"
)

func main() {
	// Chargement de la config
	cfg, err := config.Load("configs/minimal.yaml")
	if err != nil {
		log.Fatalf("Chargement config: %v", err)
	}
	fmt.Printf("Config chargée: %+v\n", cfg)

	// RNG principal seedé (reproductibilité)
	rng := rand.New(rand.NewSource(cfg.Seed))

	// Carte
	carte := gridmap.NewGridMap(
		cfg.Map.Width,
		cfg.Map.Height,
		cfg.Map.NodeSpacingM,
		cfg.Map.StationPositions,
	)
	carte.Print()

	// Simulation
	simu := simulation.NewSimu()

	// Agent de test
	agtTest := agent.NewAgentTest("test", types.AgentTypeTest)
	simu.RegisterAgent(agtTest)

	strategies := []car.CarStrategy{
		car.StrategyNearest,
		car.StrategyCheapest,
		car.StrategyShortestQueue,
		car.StrategyCombined,
	}

	// Voitures : chacune a son propre RNG, seedé depuis le RNG principal
	// TODO: passer aussi cfg.Cars.BatteryThreshold à NewCar quand le champ sera ajouté
	for i := 1; i <= cfg.Cars.Count; i++ {
		orig, dest := carte.RandomOriginDestination(rng)
		carRng := rand.New(rand.NewSource(rng.Int63()))
		c := car.NewCar(
			types.CarID(i),
			orig, dest,
			cfg.Cars.InitialBattery,
			cfg.Cars.MaxBatteryKWh,
			cfg.Cars.ConsumptionKWhPerKm,
			carte,
			carRng,
		)
		c.SetStrategy(strategies[(i-1)%len(strategies)])
		c.SetRegistry(simu)
		simu.RegisterAgent(c)
	}

	// Stations

	for i, node := range carte.Stations() {
		st := station.NewStation(
			types.StationID(i+1),
			node,
			cfg.Stations.PumpsPerStation,
			cfg.Stations.PumpPowerKW,
			types.Price(cfg.Stations.PriceEurosPerKWh),
		)
		// modèle de prix : fixed, congestion (péage de Naor) ou tatonnement (Walras)
		p := cfg.Stations.Pricing
		st.SetPricing(station.PricingParams{
			Policy:          station.PricingPolicy(p.Policy),
			ValueOfTimeHour: p.ValueOfTimeEurosPerHour,
			AdjustSpeed:     p.AdjustSpeed,
			TargetOccupancy: p.TargetOccupancy,
			MinPrice:        types.Price(p.MinEurosPerKWh),
			MaxPrice:        types.Price(p.MaxEurosPerKWh),
		})
		// pannes : chaque station a son propre RNG, seedé depuis le RNG principal (comme les voitures)
		f := cfg.Stations.Failures
		st.SetFailures(f.RatePerHour, f.RepairMinutes, rand.New(rand.NewSource(rng.Int63())))
		simu.RegisterAgent(st)
	}

	// Lancement
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	simu.Run(ctx, cfg.MaxTicks)
}
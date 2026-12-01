package main

import (
	"context"
	"fmt"
	"log"
	"math/rand"

	"github.com/dslaskibert/ia04-projet-sma/agent"
	"github.com/dslaskibert/ia04-projet-sma/agent/car"
	"github.com/dslaskibert/ia04-projet-sma/agent/powergrid"
	"github.com/dslaskibert/ia04-projet-sma/agent/station"
	"github.com/dslaskibert/ia04-projet-sma/config"
	"github.com/dslaskibert/ia04-projet-sma/environment"
	"github.com/dslaskibert/ia04-projet-sma/environment/compiegne"
	"github.com/dslaskibert/ia04-projet-sma/environment/gridmap"
	"github.com/dslaskibert/ia04-projet-sma/simulation"
	"github.com/dslaskibert/ia04-projet-sma/types"
)

func main() {
	// Chargement de la config
	cfg, err := config.Load("configs/compiegne.yaml")
	if err != nil {
		log.Fatalf("Chargement config: %v", err)
	}
	fmt.Printf("Config chargée: %+v\n", cfg)

	// RNG principal seedé (reproductibilité)
	rng := rand.New(rand.NewSource(cfg.Seed))

	// Carte (choix selon la config)
	var carte environment.Map
	switch cfg.Map.Type {
	case "grid":
		carte = gridmap.NewGridMap(
			cfg.Map.Width,
			cfg.Map.Height,
			cfg.Map.NodeSpacingM,
			cfg.Map.StationPositions,
		)
		carte.(*gridmap.GridMap).Print()
	case "compiegne":
		cm, err := compiegne.NewCompiegneMap(cfg.Map.DataPath, cfg.Map.StationLatLons)
		if err != nil {
			log.Fatalf("Chargement carte Compiègne: %v", err)
		}
		carte = cm
		fmt.Printf("Carte Compiègne chargée : %d noeuds, %d arêtes, %d stations\n",
			carte.NodeCount(), len(carte.AllEdges()), len(carte.Stations()))
	default:
		log.Fatalf("Type de carte inconnu: %s", cfg.Map.Type)
	}

	// Simulation
	simu := simulation.NewSimu("sim-001", carte)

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
	for i := 1; i <= cfg.Cars.Count; i++ {
		orig, dest := carte.RandomOriginDestination(rng)
		carRng := rand.New(rand.NewSource(rng.Int63()))
		c := car.NewCar(
			types.CarID(i),
			orig, dest,
			cfg.Cars.InitialBattery,
			cfg.Cars.MaxBatteryKWh,
			cfg.Cars.ConsumptionKWhPerKm,
			cfg.Cars.BatteryThreshold,
			carte,
			carRng,
		)
		c.SetStrategy(strategies[(i-1)%len(strategies)])
		c.SetSpeed(cfg.Cars.SpeedKmH)
		c.SetRegistry(simu)
		simu.RegisterAgent(c)
	}

	// Réseau électrique (section grid, optionnelle) : puissance max et prix de gros par tranche horaire
	var reseau *powergrid.Grid
	if g := cfg.Grid; g != nil {
		reseau = powergrid.New(powergrid.Params{
			CapacityKW:   g.CapacityKW,
			StartHour:    cfg.StartHour,
			OffPeakPrice: types.Price(g.OffPeakEurosPerKWh),
			NormalPrice:  types.Price(g.NormalEurosPerKWh),
			PeakPrice:    types.Price(g.PeakEurosPerKWh),
			OffPeakHours: g.OffPeakHours,
			PeakHours:    g.PeakHours,
		})
		fmt.Printf("Réseau électrique : capacité %.0f kW (0 = sans limite), départ à %dh, prix de gros %.2f €/kWh\n",
			g.CapacityKW, cfg.StartHour, float64(reseau.WholesalePrice(1)))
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
		// prix de base = prix de gros + marge, puissance limitée par le réseau
		if reseau != nil {
			st.SetGrid(reseau, types.Price(cfg.Grid.StationMarginEurosPerKWh))
		}
		simu.RegisterAgent(st)
	}

	// Lancement
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	simu.Run(ctx, cfg.MaxTicks)
}

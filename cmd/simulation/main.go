package main

import (
	"context"
	"encoding/csv"
	"encoding/json"
	"flag"
	"fmt"
	"log"
	"math/rand"
	"os"
	"path/filepath"
	"strings"

	"github.com/dslaskibert/ia04-projet-sma/agent"
	"github.com/dslaskibert/ia04-projet-sma/agent/car"
	"github.com/dslaskibert/ia04-projet-sma/agent/infoboard"
	"github.com/dslaskibert/ia04-projet-sma/agent/powergrid"
	"github.com/dslaskibert/ia04-projet-sma/agent/station"
	"github.com/dslaskibert/ia04-projet-sma/config"
	"github.com/dslaskibert/ia04-projet-sma/environment"
	"github.com/dslaskibert/ia04-projet-sma/environment/compiegne"
	"github.com/dslaskibert/ia04-projet-sma/environment/gridmap"
	"github.com/dslaskibert/ia04-projet-sma/mesures"
	"github.com/dslaskibert/ia04-projet-sma/simulation"
	"github.com/dslaskibert/ia04-projet-sma/types"
)

func main() {
	// Flag CLI pour choisir le scénario sans recompiler
	configPath := flag.String("config", "configs/compiegne.yaml", "chemin vers le fichier YAML de config")
	// pour les expériences, remplacent ce qu'il y a dans le fichier
	seed := flag.Int64("seed", 0, "seed (0 = celle du fichier)")
	mode := flag.String("mode", "", "mode du tableau d'info : perfect, delayed, noisy, relayed")
	strategie := flag.String("strategie", "", "stratégie des voitures : nearest, cheapest, shortest_queue, combined, mixte")
	prix := flag.String("prix", "", "prix des stations : fixed, congestion, tatonnement")
	resultats := flag.String("resultats", "", "csv où ajouter le résumé de la simu")
	series := flag.String("series", "", "csv avec les files, prix et puissance à chaque tick")
	snapshots := flag.Bool("snapshots", true, "écrire les snapshots dans snapshots/")
	flag.Parse()

	// Chargement de la config
	cfg, err := config.Load(*configPath)
	if err != nil {
		log.Fatalf("Chargement config %q: %v", *configPath, err)
	}
	if err := cfg.Apply(*seed, *mode, *strategie, *prix); err != nil {
		log.Fatalf("Options: %v", err)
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
		// batterie de départ au hasard entre initial_battery et initial_battery_max,
		// sinon elles arrivent toutes au seuil en même temps
		batterie := cfg.Cars.InitialBattery
		if cfg.Cars.InitialBatteryMax > batterie {
			batterie += carRng.Float64() * (cfg.Cars.InitialBatteryMax - batterie)
		}
		c := car.NewCar(
			types.CarID(i),
			orig, dest,
			batterie,
			cfg.Cars.MaxBatteryKWh,
			cfg.Cars.ConsumptionKWhPerKm,
			cfg.Cars.BatteryThreshold,
			carte,
			carRng,
		)
		if cfg.Cars.Strategy == "" || cfg.Cars.Strategy == "mixte" {
			c.SetStrategy(strategies[(i-1)%len(strategies)])
		} else {
			c.SetStrategy(car.CarStrategy(cfg.Cars.Strategy))
		}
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
		simu.SetPowerGrid(reseau)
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

	// Tableau d'information (Jalon 4) : 4 modes (perfect, delayed, noisy, relayed)
	ibCfg := cfg.InfoBoard
	ib := infoboard.New(infoboard.Params{
		Mode:              infoboard.Mode(ibCfg.Mode),
		DelayTicks:        ibCfg.DelayTicks,
		NoiseQueueStd:     ibCfg.NoiseQueueStd,
		NoisePriceStd:     ibCfg.NoisePriceStd,
		RelayRefreshTicks: ibCfg.RelayRefreshTicks,
	}, simu, rand.New(rand.NewSource(rng.Int63())))
	simu.RegisterAgent(ib)
	fmt.Printf("Tableau d'info : mode=%s (delay=%d, noise_queue=%.2f, noise_price=%.2f, relay_refresh=%d)\n",
		ibCfg.Mode, ibCfg.DelayTicks, ibCfg.NoiseQueueStd, ibCfg.NoisePriceStd, ibCfg.RelayRefreshTicks)

	// Mesures pour les expériences
	m := &mesures.Mesures{
		Scenario:  strings.TrimSuffix(filepath.Base(*configPath), ".yaml"),
		Mode:      cfg.InfoBoard.Mode,
		Strategie: cfg.Cars.Strategy,
		Prix:      cfg.Stations.Pricing.Policy,
		Seed:      cfg.Seed,
		StartHour: cfg.StartHour,
	}
	if m.Strategie == "" {
		m.Strategie = "mixte"
	}
	if m.Prix == "" {
		m.Prix = "fixed"
	}
	if *series != "" {
		f, err := os.Create(*series)
		if err != nil {
			log.Fatalf("Création %s: %v", *series, err)
		}
		defer f.Close()
		w := csv.NewWriter(f)
		defer w.Flush()
		m.SetSerie(w)
	}
	simu.SetObserver(m.Observe)

	// Smoke test publication des snapshots

	// dossier de sortie pour les snapshots JSON
	if *snapshots {
		if err := os.MkdirAll("snapshots", 0755); err != nil {
			log.Printf("Création dossier snapshots/: %v", err)
		}
	}

	// écrit la MapDefinition une fois au démarrage
	mapDef := simu.MapDefinition()
	mapData, mapErr := json.MarshalIndent(mapDef, "", "  ")
	if mapErr == nil && *snapshots {
		if err := os.WriteFile("snapshots/map.json", mapData, 0644); err != nil {
			log.Printf("Écriture map.json: %v", err)
		} else {
			fmt.Printf("Map écrite : %d nœuds, %d arêtes → snapshots/map.json\n",
				len(mapDef.Nodes), len(mapDef.Edges))
		}
	}

	// goroutine qui consomme les snapshots et les persiste pour debug / démo
	fini := make(chan struct{})
	go func() {
		defer close(fini)
		for snap := range simu.Snapshots() {
			if !*snapshots {
				continue
			}
			fmt.Printf("[snapshot] tick=%d status=%s cars=%d stations=%d active=%d queued=%d charging=%d\n",
				snap.Simulation.Tick, snap.Simulation.Status,
				len(snap.Cars), len(snap.Stations),
				snap.Metrics.ActiveCars, snap.Metrics.QueuedCars, snap.Metrics.ChargingCars)

			data, err := json.MarshalIndent(snap, "", "  ")
			if err != nil {
				log.Printf("Encodage snapshot: %v", err)
				continue
			}
			if err := os.WriteFile("snapshots/latest.json", data, 0644); err != nil {
				log.Printf("Écriture snapshot: %v", err)
			}
		}
	}()

	// Lancement
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	simu.Run(ctx, cfg.MaxTicks)

	// on attend que la goroutine ait écrit le dernier snapshot (Run ferme le channel)
	<-fini

	fmt.Println(m.Resume())
	if *resultats != "" {
		if err := m.AjouterResultat(*resultats); err != nil {
			log.Fatalf("Écriture %s: %v", *resultats, err)
		}
	}
}

package main

import (
	"context"
	"encoding/csv"
	"encoding/json"
	"flag"
	"fmt"
	"log"
	"os"
	"path/filepath"
	"strings"

	"github.com/dslaskibert/ia04-projet-sma/backend"
	"github.com/dslaskibert/ia04-projet-sma/config"
	"github.com/dslaskibert/ia04-projet-sma/mesures"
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

	simu, err := backend.InitialiserSimulation("sim-001", cfg)
	if err != nil {
		log.Fatalf("Initialisation simulation: %v", err)
	}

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

	// Le backend est l'unique consommateur du channel de snapshots.
	resultatsBackend := make(chan backend.ResultatBackend)
	historique := make([]backend.ResultatBackend, 0)
	fini := make(chan struct{})
	go backend.ConsommerSnapshots(simu.Snapshots(), resultatsBackend, &historique)

	// Consommateur représentant le futur frontend.
	go func() {
		defer close(fini)
		backend.ConsommerResultatsFrontend(resultatsBackend)
	}()

	// Lancement
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	simu.Run(ctx, cfg.MaxTicks)

	// On attend que le consommateur ait reçu le dernier résultat du backend.
	<-fini

	fmt.Println(m.Resume())
	if *resultats != "" {
		if err := m.AjouterResultat(*resultats); err != nil {
			log.Fatalf("Écriture %s: %v", *resultats, err)
		}
	}
}

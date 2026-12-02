package config

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

// les scénarios du dossier configs se chargent sans erreur
func TestScenariosLivres(t *testing.T) {
	fichiers, err := filepath.Glob("../configs/*.yaml")
	if err != nil || len(fichiers) == 0 {
		t.Fatalf("pas de scénario trouvé dans ../configs (%v)", err)
	}
	for _, f := range fichiers {
		if _, err := Load(f); err != nil {
			t.Errorf("%s : %v", f, err)
		}
	}

	cfg, err := Load("../configs/stress.yaml")
	if err != nil {
		t.Fatal(err)
	}
	if cfg.StartHour != 7 || cfg.Grid == nil || cfg.Grid.CapacityKW != 80 || len(cfg.Grid.PeakHours) != 2 {
		t.Errorf("stress.yaml : start_hour %d, grid %+v", cfg.StartHour, cfg.Grid)
	}
}

// sans section grid : pas de réseau, et start_hour vaut 0 par défaut
func TestSansReseau(t *testing.T) {
	data, err := os.ReadFile("../configs/minimal.yaml")
	if err != nil {
		t.Fatal(err)
	}
	texte := string(data)
	texte = texte[:strings.Index(texte, "\n# Réseau électrique")] // on coupe la section grid
	texte = strings.Replace(texte, "start_hour:", "# start_hour:", 1)

	f := filepath.Join(t.TempDir(), "sans_reseau.yaml")
	if err := os.WriteFile(f, []byte(texte), 0644); err != nil {
		t.Fatal(err)
	}
	cfg, err := Load(f)
	if err != nil {
		t.Fatal(err)
	}
	if cfg.Grid != nil || cfg.StartHour != 0 {
		t.Errorf("grid = %+v et start_hour = %d, attendu pas de réseau et 0", cfg.Grid, cfg.StartHour)
	}
}

func TestReseauInvalide(t *testing.T) {
	cas := []struct {
		nom     string
		modifie func(c *Config)
	}{
		{"heure de départ", func(c *Config) { c.StartHour = 24 }},
		{"capacité négative", func(c *Config) { c.Grid.CapacityKW = -1 }},
		{"marge négative", func(c *Config) { c.Grid.StationMarginEurosPerKWh = -0.1 }},
		{"prix négatif", func(c *Config) { c.Grid.PeakEurosPerKWh = -0.2 }},
		{"tranche vide", func(c *Config) { c.Grid.PeakHours = [][2]int{{7, 7}} }},
		{"heure trop grande", func(c *Config) { c.Grid.PeakHours = [][2]int{{7, 25}} }},
		{"pointe et creuses en même temps", func(c *Config) { c.Grid.OffPeakHours = [][2]int{{20, 8}} }},
	}
	for _, c := range cas {
		cfg, err := Load("../configs/minimal.yaml")
		if err != nil {
			t.Fatal(err)
		}
		c.modifie(cfg)
		if err := cfg.validate(); err == nil {
			t.Errorf("%s : la config aurait dû être refusée", c.nom)
		}
	}
}

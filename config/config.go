// Package config charge et valide la configuration de la simulation depuis un fichier YAML
package config

import (
	"fmt"
	"os"

	"gopkg.in/yaml.v3"
)

// Config est la structure racine de la configuration de simulation.
// Les tags `yaml:"..."` disent à la lib YAML comment mapper les clés
// du fichier sur les champs Go (les noms Go sont en PascalCase par
// convention, les clés YAML en snake_case).
type Config struct {
	Seed      int64           `yaml:"seed"`
	MaxTicks  int             `yaml:"max_ticks"`
	StartHour int             `yaml:"start_hour"` // heure de la journée au tour 1 (0-23, 0 par défaut), un tour = une minute
	Map       MapConfig       `yaml:"map"`
	Cars      CarsConfig      `yaml:"cars"`
	Stations  StationsConfig  `yaml:"stations"`
	Grid      *GridConfig     `yaml:"grid,omitempty"`       // réseau électrique, absent = pas de réseau
	InfoBoard InfoBoardConfig `yaml:"info_board,omitempty"` // tableau d'info (mode "perfect" par défaut)
}

type MapConfig struct {
	Type string `yaml:"type"` // "grid" ou "compiegne"
	// Champs pour "grid"
	Width            int      `yaml:"width,omitempty"`
	Height           int      `yaml:"height,omitempty"`
	NodeSpacingM     float64  `yaml:"node_spacing_m,omitempty"`
	StationPositions [][2]int `yaml:"station_positions,omitempty"`
	// Champs pour "compiegne"
	DataPath       string       `yaml:"data_path,omitempty"`        // chemin vers compiegne.json
	StationLatLons [][2]float64 `yaml:"station_lat_lons,omitempty"` // positions GPS des stations
}

type CarsConfig struct {
	Count               int     `yaml:"count"`
	InitialBattery      float64 `yaml:"initial_battery"` // entre 0 et 1
	MaxBatteryKWh       float64 `yaml:"max_battery_kwh"`
	ConsumptionKWhPerKm float64 `yaml:"consumption_kwh_per_km"`
	BatteryThreshold    float64 `yaml:"battery_threshold"`   // fraction [0,1] sous laquelle on cherche une station
	SpeedKmH            float64 `yaml:"speed_kmh,omitempty"` // vitesse en km/h (0 = 1 nœud par tick)

	InitialBatteryMax float64 `yaml:"initial_battery_max,omitempty"` // batterie de départ au hasard entre initial_battery et ça (0 = pas de hasard)
	Strategy          string  `yaml:"strategy,omitempty"`            // stratégie de toutes les voitures, "" ou "mixte" = les 4 à tour de rôle
}

var strategies = []string{"mixte", "nearest", "cheapest", "shortest_queue", "combined"}

type StationsConfig struct {
	PumpsPerStation  int     `yaml:"pumps_per_station"`
	PumpPowerKW      float64 `yaml:"pump_power_kw"`       // puissance nominale de chaque borne en kW
	PriceEurosPerKWh float64 `yaml:"price_euros_per_kwh"` // prix facturé en euros par kWh

	Pricing  PricingConfig  `yaml:"pricing"`
	Failures FailuresConfig `yaml:"failures"`
}

// PricingConfig : modèle de prix des stations (voir agent/station/pricing.go)
type PricingConfig struct {
	Policy string `yaml:"policy"` // "fixed" ou  "congestion"  ou "tatonnement"

	ValueOfTimeEurosPerHour float64 `yaml:"value_of_time_euros_per_hour"` // congestion
	AdjustSpeed             float64 `yaml:"adjust_speed"`                 // tatonnement
	TargetOccupancy         float64 `yaml:"target_occupancy"`             // tatonnement

	MinEurosPerKWh float64 `yaml:"min_euros_per_kwh"`
	MaxEurosPerKWh float64 `yaml:"max_euros_per_kwh"`
}

type FailuresConfig struct {
	RatePerHour   float64 `yaml:"rate_per_hour"`  // pannes par borne et par heure, en moyenne (0 = jamais, 0.05 = une toutes les 20 h)
	RepairMinutes int     `yaml:"repair_minutes"` // durée d'une réparation, en minutes
}

// GridConfig : réseau électrique (voir agent/powergrid)
// Avec le réseau, le prix de base des stations = prix de gros + marge
// (stations.price_euros_per_kwh ne sert plus que sans réseau).
type GridConfig struct {
	CapacityKW               float64 `yaml:"capacity_kw"`                  // puissance max pour toutes les stations, 0 = pas de limite
	StationMarginEurosPerKWh float64 `yaml:"station_margin_euros_per_kwh"` // marge des stations au-dessus du prix de gros

	OffPeakEurosPerKWh float64 `yaml:"off_peak_euros_per_kwh"` // prix de gros en heures creuses
	NormalEurosPerKWh  float64 `yaml:"normal_euros_per_kwh"`   // prix de gros le reste du temps
	PeakEurosPerKWh    float64 `yaml:"peak_euros_per_kwh"`     // prix de gros en heures de pointe

	OffPeakHours [][2]int `yaml:"off_peak_hours"` // tranches [début, fin[ en heures, ex [22, 6] = de 22h à 6h
	PeakHours    [][2]int `yaml:"peak_hours"`     // ex [7, 9] = de 7h à 9h
}

// InfoBoardConfig : configuration du tableau d'information (voir agent/infoboard)
type InfoBoardConfig struct {
	Mode              string  `yaml:"mode,omitempty"`                // "perfect" (défaut), "delayed", "noisy", "relayed"
	DelayTicks        int     `yaml:"delay_ticks,omitempty"`         // retard en ticks pour le mode "delayed" (>= 0)
	NoiseQueueStd     float64 `yaml:"noise_queue_std,omitempty"`     // écart-type du bruit sur la file (mode "noisy")
	NoisePriceStd     float64 `yaml:"noise_price_std,omitempty"`     // écart-type du bruit sur le prix en €/kWh (mode "noisy")
	RelayRefreshTicks int     `yaml:"relay_refresh_ticks,omitempty"` // rafraîchissement périodique optionnel (0 = 100% relayé par les voitures)
}

// Load lit et parse un fichier YAML depuis le chemin donné.
// Valide ensuite la cohérence des valeurs (bornes, non-zéros).
func Load(path string) (*Config, error) {
	data, err := os.ReadFile(path)
	if err != nil {
		return nil, fmt.Errorf("lecture config %q: %w", path, err)
	}

	var cfg Config
	if err := yaml.Unmarshal(data, &cfg); err != nil {
		return nil, fmt.Errorf("parse YAML %q: %w", path, err)
	}

	if cfg.InfoBoard.Mode == "" {
		cfg.InfoBoard.Mode = "perfect"
	}

	if err := cfg.validate(); err != nil {
		return nil, fmt.Errorf("config invalide %q: %w", path, err)
	}

	return &cfg, nil
}

// Validate vérifie une configuration reçue sans passer par un fichier YAML.
func (c *Config) Validate() error {
	if c.InfoBoard.Mode == "" {
		c.InfoBoard.Mode = "perfect"
	}
	return c.validate()
}

// validate vérifie que la config est cohérente avant qu'elle soit passée au reste du système.
func (c *Config) validate() error {
	if c.MaxTicks <= 0 {
		return fmt.Errorf("max_ticks doit être > 0, reçu %d", c.MaxTicks)
	}
	if c.StartHour < 0 || c.StartHour > 23 {
		return fmt.Errorf("start_hour doit être entre 0 et 23, reçu %d", c.StartHour)
	}
	if c.Grid != nil {
		if err := c.Grid.validate(); err != nil {
			return err
		}
	}

	switch c.Map.Type {
	case "grid":
		if c.Map.Width <= 0 || c.Map.Height <= 0 {
			return fmt.Errorf("map.width et map.height doivent être > 0 pour type=grid, reçu %dx%d", c.Map.Width, c.Map.Height)
		}
		if c.Map.NodeSpacingM <= 0 {
			return fmt.Errorf("map.node_spacing_m doit être > 0 pour type=grid, reçu %f", c.Map.NodeSpacingM)
		}
		for i, pos := range c.Map.StationPositions {
			x, y := pos[0], pos[1]
			if x < 0 || x >= c.Map.Width || y < 0 || y >= c.Map.Height {
				return fmt.Errorf("map.station_positions[%d] = [%d, %d] hors de la grille %dx%d",
					i, x, y, c.Map.Width, c.Map.Height)
			}
		}
	case "compiegne":
		if c.Map.DataPath == "" {
			return fmt.Errorf("map.data_path est requis pour type=compiegne")
		}
		if len(c.Map.StationLatLons) == 0 {
			return fmt.Errorf("map.station_lat_lons doit contenir au moins une station pour type=compiegne")
		}
	default:
		return fmt.Errorf("map.type doit être 'grid' ou 'compiegne', reçu %q", c.Map.Type)
	}

	if c.Cars.Count < 0 {
		return fmt.Errorf("cars.count doit être >= 0, reçu %d", c.Cars.Count)
	}
	if c.Cars.InitialBattery < 0 || c.Cars.InitialBattery > 1 {
		return fmt.Errorf("cars.initial_battery doit être entre 0 et 1, reçu %f", c.Cars.InitialBattery)
	}
	if c.Cars.MaxBatteryKWh <= 0 {
		return fmt.Errorf("cars.max_battery_kwh doit être > 0, reçu %f", c.Cars.MaxBatteryKWh)
	}
	if c.Cars.ConsumptionKWhPerKm <= 0 {
		return fmt.Errorf("cars.consumption_kwh_per_km doit être > 0, reçu %f", c.Cars.ConsumptionKWhPerKm)
	}
	if c.Cars.BatteryThreshold < 0 || c.Cars.BatteryThreshold > 1 {
		return fmt.Errorf("cars.battery_threshold doit être entre 0 et 1, reçu %f", c.Cars.BatteryThreshold)
	}
	if c.Stations.PumpsPerStation <= 0 {
		return fmt.Errorf("stations.pumps_per_station doit être > 0, reçu %d", c.Stations.PumpsPerStation)
	}
	if c.Stations.PumpPowerKW <= 0 {
		return fmt.Errorf("stations.pump_power_kw doit être > 0, reçu %f", c.Stations.PumpPowerKW)
	}
	if c.Stations.PriceEurosPerKWh <= 0 {
		return fmt.Errorf("stations.price_euros_per_kwh doit être > 0, reçu %f", c.Stations.PriceEurosPerKWh)
	}
	if c.Cars.SpeedKmH < 0 {
		return fmt.Errorf("cars.speed_kmh doit être >= 0, reçu %f", c.Cars.SpeedKmH)
	}
	if c.Cars.InitialBatteryMax != 0 && (c.Cars.InitialBatteryMax < c.Cars.InitialBattery || c.Cars.InitialBatteryMax > 1) {
		return fmt.Errorf("cars.initial_battery_max doit être 0 ou entre initial_battery et 1, reçu %f", c.Cars.InitialBatteryMax)
	}
	if c.Cars.Strategy != "" && !contient(strategies, c.Cars.Strategy) {
		return fmt.Errorf("cars.strategy doit être %v, reçu %q", strategies, c.Cars.Strategy)
	}
	if err := c.Stations.validatePricingAndFailures(); err != nil {
		return err
	}
	if err := c.InfoBoard.validate(); err != nil {
		return err
	}
	return nil
}

// Apply : remplace la seed, le mode du tableau d'info, la stratégie et le prix par ceux de la ligne de commande
// (pour pas faire un fichier par expérience). 0 ou "" = on garde la valeur du fichier
func (c *Config) Apply(seed int64, mode, strategie, prix string) error {
	if seed != 0 {
		c.Seed = seed
	}
	if mode != "" {
		c.InfoBoard.Mode = mode
	}
	if strategie != "" {
		c.Cars.Strategy = strategie
	}
	if prix != "" {
		c.Stations.Pricing.Policy = prix
	}
	return c.validate()
}

func contient(liste []string, s string) bool {
	for _, x := range liste {
		if x == s {
			return true
		}
	}
	return false
}

// validatePricingAndFailures : vérifie les sections pricing et failures des stations
func (s StationsConfig) validatePricingAndFailures() error {
	p, f := s.Pricing, s.Failures
	switch p.Policy {
	case "", "fixed", "congestion":
	case "tatonnement":
		if p.AdjustSpeed <= 0 || p.AdjustSpeed > 1 {
			return fmt.Errorf("stations.pricing.adjust_speed doit être entre 0 (exclu) et 1 pour tatonnement, reçu %f", p.AdjustSpeed)
		}
		if p.TargetOccupancy <= 0 || p.TargetOccupancy > 1 {
			return fmt.Errorf("stations.pricing.target_occupancy doit être entre 0 (exclu) et 1 pour tatonnement, reçu %f", p.TargetOccupancy)
		}
	default:
		return fmt.Errorf("stations.pricing.policy doit être fixed, congestion ou tatonnement, reçu %q", p.Policy)
	}
	if p.ValueOfTimeEurosPerHour < 0 {
		return fmt.Errorf("stations.pricing.value_of_time_euros_per_hour doit être >= 0, reçu %f", p.ValueOfTimeEurosPerHour)
	}
	if p.MinEurosPerKWh < 0 || p.MinEurosPerKWh > s.PriceEurosPerKWh {
		return fmt.Errorf("stations.pricing.min_euros_per_kwh doit être entre 0 et price_euros_per_kwh (%f), reçu %f",
			s.PriceEurosPerKWh, p.MinEurosPerKWh)
	}
	if p.MaxEurosPerKWh < 0 || (p.MaxEurosPerKWh > 0 && p.MaxEurosPerKWh < s.PriceEurosPerKWh) {
		return fmt.Errorf("stations.pricing.max_euros_per_kwh doit être 0 (pas de maximum) ou >= price_euros_per_kwh (%f), reçu %f",
			s.PriceEurosPerKWh, p.MaxEurosPerKWh)
	}
	if f.RatePerHour < 0 || f.RatePerHour > 60 {
		return fmt.Errorf("stations.failures.rate_per_hour doit être entre 0 et 60, reçu %f", f.RatePerHour)
	}
	if f.RatePerHour > 0 && f.RepairMinutes <= 0 {
		return fmt.Errorf("stations.failures.repair_minutes doit être > 0 quand il y a des pannes, reçu %d", f.RepairMinutes)
	}
	return nil
}

// validate : vérifie la section grid (réseau électrique)
func (g GridConfig) validate() error {
	if g.CapacityKW < 0 {
		return fmt.Errorf("grid.capacity_kw doit être >= 0 (0 = pas de limite), reçu %f", g.CapacityKW)
	}
	if g.StationMarginEurosPerKWh < 0 {
		return fmt.Errorf("grid.station_margin_euros_per_kwh doit être >= 0, reçu %f", g.StationMarginEurosPerKWh)
	}
	if g.OffPeakEurosPerKWh < 0 || g.NormalEurosPerKWh < 0 || g.PeakEurosPerKWh < 0 {
		return fmt.Errorf("grid : les prix de gros doivent être >= 0, reçu %f, %f et %f",
			g.OffPeakEurosPerKWh, g.NormalEurosPerKWh, g.PeakEurosPerKWh)
	}

	// chaque heure de la journée est soit creuse, soit de pointe, soit normale (pas les deux)
	var tranche [24]string
	for _, t := range []struct {
		name   string
		ranges [][2]int
	}{{"off_peak_hours", g.OffPeakHours}, {"peak_hours", g.PeakHours}} {
		for _, r := range t.ranges {
			start, end := r[0], r[1]
			if start < 0 || start > 23 || end < 0 || end > 24 || start == end {
				return fmt.Errorf("grid.%s : tranche [%d, %d] invalide (début entre 0 et 23, fin entre 0 et 24, différents)",
					t.name, start, end)
			}
			for h := start; ; {
				if tranche[h] != "" && tranche[h] != t.name {
					return fmt.Errorf("grid : %dh est à la fois dans %s et dans %s", h, tranche[h], t.name)
				}
				tranche[h] = t.name
				h = (h + 1) % 24
				if h == end%24 {
					break
				}
			}
		}
	}
	return nil
}

// validate : vérifie la section info_board (tableau d'information)
func (ib InfoBoardConfig) validate() error {
	switch ib.Mode {
	case "", "perfect", "delayed", "noisy", "relayed":
	default:
		return fmt.Errorf("info_board.mode doit être 'perfect', 'delayed', 'noisy' ou 'relayed', reçu %q", ib.Mode)
	}
	if ib.DelayTicks < 0 {
		return fmt.Errorf("info_board.delay_ticks doit être >= 0, reçu %d", ib.DelayTicks)
	}
	if ib.NoiseQueueStd < 0 {
		return fmt.Errorf("info_board.noise_queue_std doit être >= 0, reçu %f", ib.NoiseQueueStd)
	}
	if ib.NoisePriceStd < 0 {
		return fmt.Errorf("info_board.noise_price_std doit être >= 0, reçu %f", ib.NoisePriceStd)
	}
	if ib.RelayRefreshTicks < 0 {
		return fmt.Errorf("info_board.relay_refresh_ticks doit être >= 0, reçu %d", ib.RelayRefreshTicks)
	}
	return nil
}

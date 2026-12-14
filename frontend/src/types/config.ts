/**
 * Contrats de configuration de la simulation.
 * Source de vérité Go : config/config.go.
 *
 * Point d'attention sérialisation JSON :
 * Les structs de config/config.go définissent uniquement des tags `yaml:"..."`
 * en snake_case et aucun tag `json:"..."`. En Go, encoding/json ignore les tags
 * YAML et utilise les noms exacts des champs exportés (PascalCase).
 * Les clés YAML correspondantes sont indiquées en commentaire sur chaque champ ;
 * le format JSON définitif devra être convenu avec le backend avant l'étape 03/10.
 */

import type { CarStrategy } from './snapshot';

export type MapType = 'grid' | 'compiegne';

/**
 * Stratégie globale de la flotte dans la configuration.
 * "" ou "mixte" répartit les 4 stratégies à tour de rôle.
 */
export type ConfigCarStrategy = '' | 'mixte' | CarStrategy;

/**
 * Politique de tarification des stations (agent/station/pricing.go).
 * "" équivaut à "fixed".
 */
export type PricingPolicy = '' | 'fixed' | 'congestion' | 'tatonnement';

/**
 * Mode de qualité d'information du tableau d'information (agent/infoboard).
 * "" équivaut à "perfect".
 */
export type InfoBoardMode = '' | 'perfect' | 'delayed' | 'noisy' | 'relayed';

/** Coordonnées entières [x, y] sur une carte de type "grid". */
export type GridCoordinate = [number, number];

/** Coordonnées GPS [latitude, longitude] sur une carte de type "compiegne". */
export type LatLon = [number, number];

/** Tranche horaire [début, fin[ en heures (début dans 0..23, fin dans 0..24). */
export type HourRange = [number, number];

/**
 * Paramètres de carte (config.MapConfig).
 */
export interface MapConfig {
  /** YAML : type */
  Type: MapType;
  /** YAML : width (requis pour "grid") */
  Width?: number;
  /** YAML : height (requis pour "grid") */
  Height?: number;
  /** YAML : node_spacing_m, en mètres (requis pour "grid") */
  NodeSpacingM?: number;
  /** YAML : station_positions (carte "grid") */
  StationPositions?: GridCoordinate[] | null;
  /** YAML : data_path (requis pour "compiegne") */
  DataPath?: string;
  /** YAML : station_lat_lons (requis non vide pour "compiegne") */
  StationLatLons?: LatLon[] | null;
}

/**
 * Paramètres des véhicules (config.CarsConfig).
 */
export interface CarsConfig {
  /** YAML : count (>= 0) */
  Count: number;
  /** YAML : initial_battery, fraction dans [0, 1] */
  InitialBattery: number;
  /** YAML : max_battery_kwh, en kWh (> 0) */
  MaxBatteryKWh: number;
  /** YAML : consumption_kwh_per_km, en kWh/km (> 0) */
  ConsumptionKWhPerKm: number;
  /** YAML : battery_threshold, fraction dans [0, 1] */
  BatteryThreshold: number;
  /** YAML : speed_kmh, en km/h (0 = 1 nœud par tick) */
  SpeedKmH?: number;
  /** YAML : initial_battery_max, fraction dans [initial_battery, 1] (0 = pas d'aléa) */
  InitialBatteryMax?: number;
  /** YAML : strategy */
  Strategy?: ConfigCarStrategy;
}

/**
 * Paramètres de tarification des stations (config.PricingConfig).
 */
export interface PricingConfig {
  /** YAML : policy */
  Policy: PricingPolicy;
  /** YAML : value_of_time_euros_per_hour, en €/h (mode "congestion") */
  ValueOfTimeEurosPerHour: number;
  /** YAML : adjust_speed, dans ]0, 1] (mode "tatonnement") */
  AdjustSpeed: number;
  /** YAML : target_occupancy, dans ]0, 1] (mode "tatonnement") */
  TargetOccupancy: number;
  /** YAML : min_euros_per_kwh, en €/kWh */
  MinEurosPerKWh: number;
  /** YAML : max_euros_per_kwh, en €/kWh (0 = pas de maximum) */
  MaxEurosPerKWh: number;
}

/**
 * Paramètres de pannes des bornes (config.FailuresConfig).
 */
export interface FailuresConfig {
  /** YAML : rate_per_hour, pannes moyennes par borne et par heure dans [0, 60] */
  RatePerHour: number;
  /** YAML : repair_minutes, durée de réparation en minutes (> 0 si rate_per_hour > 0) */
  RepairMinutes: number;
}

/**
 * Paramètres des stations de recharge (config.StationsConfig).
 */
export interface StationsConfig {
  /** YAML : pumps_per_station (> 0) */
  PumpsPerStation: number;
  /** YAML : pump_power_kw, puissance nominale en kW (> 0) */
  PumpPowerKW: number;
  /** YAML : price_euros_per_kwh, en €/kWh (> 0) */
  PriceEurosPerKWh: number;
  /** YAML : pricing */
  Pricing: PricingConfig;
  /** YAML : failures */
  Failures: FailuresConfig;
}

/**
 * Paramètres du réseau électrique (config.GridConfig).
 */
export interface GridConfig {
  /** YAML : capacity_kw, en kW (0 = pas de limite) */
  CapacityKW: number;
  /** YAML : station_margin_euros_per_kwh, en €/kWh */
  StationMarginEurosPerKWh: number;
  /** YAML : off_peak_euros_per_kwh, en €/kWh */
  OffPeakEurosPerKWh: number;
  /** YAML : normal_euros_per_kwh, en €/kWh */
  NormalEurosPerKWh: number;
  /** YAML : peak_euros_per_kwh, en €/kWh */
  PeakEurosPerKWh: number;
  /** YAML : off_peak_hours */
  OffPeakHours: HourRange[] | null;
  /** YAML : peak_hours */
  PeakHours: HourRange[] | null;
}

/**
 * Paramètres du tableau d'information (config.InfoBoardConfig).
 */
export interface InfoBoardConfig {
  /** YAML : mode */
  Mode?: InfoBoardMode;
  /** YAML : delay_ticks, retard en ticks (>= 0, mode "delayed") */
  DelayTicks?: number;
  /** YAML : noise_queue_std, écart-type sur la file (mode "noisy") */
  NoiseQueueStd?: number;
  /** YAML : noise_price_std, écart-type sur le prix en €/kWh (mode "noisy") */
  NoisePriceStd?: number;
  /** YAML : relay_refresh_ticks, période de rafraîchissement (mode "relayed") */
  RelayRefreshTicks?: number;
}

/**
 * Configuration racine de la simulation (config.Config).
 */
export interface Config {
  /** YAML : seed (int64) */
  Seed: number;
  /** YAML : max_ticks (> 0) */
  MaxTicks: number;
  /** YAML : start_hour, heure au tour 1 dans 0..23 */
  StartHour: number;
  /** YAML : map */
  Map: MapConfig;
  /** YAML : cars */
  Cars: CarsConfig;
  /** YAML : stations */
  Stations: StationsConfig;
  /** YAML : grid (pointeur *GridConfig en Go : absent ou null si pas de réseau électrique) */
  Grid?: GridConfig | null;
  /** YAML : info_board */
  InfoBoard: InfoBoardConfig;
}

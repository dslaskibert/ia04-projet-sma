/**
 * Scénarios prédéfinis dérivés directement des fichiers YAML du dépôt :
 * - minimal        <- configs/minimal.yaml
 * - experience     <- configs/experience.yaml
 * - compiegneLarge <- configs/compiegne_large.yaml
 *
 * Les champs absents d'un YAML reçoivent la valeur par défaut effective de
 * config.Load (config/config.go), notamment InfoBoard.Mode = "perfect" et
 * les valeurs zéro Go pour les champs numériques/chaînes omis.
 */

import type { Config, GridConfig, MapConfig } from '../types';

export type PresetId = 'minimal' | 'experience' | 'compiegne_large';

export interface CompiegneMapVariant {
  dataPath: 'data/compiegne.json' | 'data/compiegne_large.json';
  label: string;
  description: string;
}

export const COMPIEGNE_MAP_VARIANTS: readonly CompiegneMapVariant[] = [
  {
    dataPath: 'data/compiegne.json',
    label: 'Compiègne — Centre-ville',
    description: 'Graphe du centre-ville (data/compiegne.json)',
  },
  {
    dataPath: 'data/compiegne_large.json',
    label: 'Compiègne — Grande carte',
    description: 'Zone administrative étendue ~5×5 km (data/compiegne_large.json)',
  },
] as const;

export interface ConfigPreset {
  id: PresetId;
  label: string;
  sourceFile: string;
  description: string;
  config: Config;
}

const DEFAULT_GRID_FROM_YAML: GridConfig = {
  CapacityKW: 0,
  StationMarginEurosPerKWh: 0.18,
  OffPeakEurosPerKWh: 0.08,
  NormalEurosPerKWh: 0.12,
  PeakEurosPerKWh: 0.2,
  OffPeakHours: [[22, 6]],
  PeakHours: [
    [7, 9],
    [17, 20],
  ],
};

export const CONFIG_PRESETS: readonly ConfigPreset[] = [
  {
    id: 'minimal',
    label: 'Grille simple',
    sourceFile: 'configs/minimal.yaml',
    description:
      'Grille 10×5 (50 ticks dès 7h), 3 véhicules, 2 stations de 4 bornes, tarification congestion et pannes actives.',
    config: {
      Seed: 42,
      MaxTicks: 50,
      StartHour: 7,
      Map: {
        Type: 'grid',
        Width: 10,
        Height: 5,
        NodeSpacingM: 100,
        StationPositions: [
          [3, 2],
          [7, 3],
        ],
      },
      Cars: {
        Count: 3,
        InitialBattery: 0.8,
        InitialBatteryMax: 0,
        MaxBatteryKWh: 100,
        ConsumptionKWhPerKm: 0.002,
        BatteryThreshold: 0.25,
        SpeedKmH: 0,
        Strategy: '',
      },
      Stations: {
        PumpsPerStation: 4,
        PumpPowerKW: 50,
        PriceEurosPerKWh: 0.3,
        Pricing: {
          Policy: 'congestion',
          ValueOfTimeEurosPerHour: 6,
          AdjustSpeed: 0.02,
          TargetOccupancy: 0.8,
          MinEurosPerKWh: 0.15,
          MaxEurosPerKWh: 0.8,
        },
        Failures: {
          RatePerHour: 0.05,
          RepairMinutes: 30,
        },
      },
      Grid: {
        ...DEFAULT_GRID_FROM_YAML,
        OffPeakHours: [[22, 6]],
        PeakHours: [
          [7, 9],
          [17, 20],
        ],
      },
      InfoBoard: {
        Mode: 'perfect',
        DelayTicks: 0,
        NoiseQueueStd: 0,
        NoisePriceStd: 0,
        RelayRefreshTicks: 0,
      },
    },
  },
  {
    id: 'experience',
    label: 'Compiègne — Centre-ville',
    sourceFile: 'configs/experience.yaml',
    description:
      'Compiègne centre de 7h à 10h (180 ticks), 80 véhicules à 30 km/h, 4 stations de 3 bornes 150 kW.',
    config: {
      Seed: 1,
      MaxTicks: 180,
      StartHour: 7,
      Map: {
        Type: 'compiegne',
        DataPath: 'data/compiegne.json',
        StationLatLons: [
          [49.4178, 2.8258],
          [49.4167, 2.8181],
          [49.414, 2.835],
          [49.4225, 2.829],
        ],
      },
      Cars: {
        Count: 80,
        InitialBattery: 0.26,
        InitialBatteryMax: 0.4,
        MaxBatteryKWh: 60,
        ConsumptionKWhPerKm: 0.15,
        BatteryThreshold: 0.25,
        SpeedKmH: 30,
        Strategy: 'shortest_queue',
      },
      Stations: {
        PumpsPerStation: 3,
        PumpPowerKW: 150,
        PriceEurosPerKWh: 0.3,
        Pricing: {
          Policy: 'fixed',
          ValueOfTimeEurosPerHour: 15,
          AdjustSpeed: 0.02,
          TargetOccupancy: 0.8,
          MinEurosPerKWh: 0.2,
          MaxEurosPerKWh: 1,
        },
        Failures: {
          RatePerHour: 0,
          RepairMinutes: 0,
        },
      },
      Grid: {
        ...DEFAULT_GRID_FROM_YAML,
        OffPeakHours: [[22, 6]],
        PeakHours: [
          [7, 9],
          [17, 20],
        ],
      },
      InfoBoard: {
        Mode: 'perfect',
        DelayTicks: 10,
        NoiseQueueStd: 2,
        NoisePriceStd: 0.05,
        RelayRefreshTicks: 0,
      },
    },
  },
  {
    id: 'compiegne_large',
    label: 'Compiègne — Grande carte',
    sourceFile: 'configs/compiegne_large.yaml',
    description:
      'Grande carte de Compiègne (240 ticks dès 7h), 150 véhicules en stratégie mixte, 8 stations réparties sur la ville.',
    config: {
      Seed: 42,
      MaxTicks: 240,
      StartHour: 7,
      Map: {
        Type: 'compiegne',
        DataPath: 'data/compiegne_large.json',
        StationLatLons: [
          [49.4178, 2.8258],
          [49.4167, 2.8181],
          [49.414, 2.835],
          [49.4225, 2.829],
          [49.428, 2.818],
          [49.408, 2.82],
          [49.419, 2.847],
          [49.433, 2.825],
        ],
      },
      Cars: {
        Count: 150,
        InitialBattery: 0.26,
        InitialBatteryMax: 0.4,
        MaxBatteryKWh: 60,
        ConsumptionKWhPerKm: 0.15,
        BatteryThreshold: 0.25,
        SpeedKmH: 30,
        Strategy: '',
      },
      Stations: {
        PumpsPerStation: 3,
        PumpPowerKW: 150,
        PriceEurosPerKWh: 0.3,
        Pricing: {
          Policy: 'fixed',
          ValueOfTimeEurosPerHour: 15,
          AdjustSpeed: 0.02,
          TargetOccupancy: 0.8,
          MinEurosPerKWh: 0.2,
          MaxEurosPerKWh: 1,
        },
        Failures: {
          RatePerHour: 0,
          RepairMinutes: 0,
        },
      },
      Grid: {
        ...DEFAULT_GRID_FROM_YAML,
        OffPeakHours: [[22, 6]],
        PeakHours: [
          [7, 9],
          [17, 20],
        ],
      },
      InfoBoard: {
        Mode: 'perfect',
        DelayTicks: 10,
        NoiseQueueStd: 2,
        NoisePriceStd: 0.05,
        RelayRefreshTicks: 0,
      },
    },
  },
] as const;

export const DEFAULT_PRESET_ID: PresetId = 'minimal';

export function cloneConfig(config: Config): Config {
  return {
    Seed: config.Seed,
    MaxTicks: config.MaxTicks,
    StartHour: config.StartHour,
    Map: {
      ...config.Map,
      StationPositions: config.Map.StationPositions
        ? config.Map.StationPositions.map(([x, y]) => [x, y])
        : config.Map.StationPositions,
      StationLatLons: config.Map.StationLatLons
        ? config.Map.StationLatLons.map(([lat, lon]) => [lat, lon])
        : config.Map.StationLatLons,
    },
    Cars: { ...config.Cars },
    Stations: {
      ...config.Stations,
      Pricing: { ...config.Stations.Pricing },
      Failures: { ...config.Stations.Failures },
    },
    Grid: config.Grid
      ? {
          ...config.Grid,
          OffPeakHours: config.Grid.OffPeakHours
            ? config.Grid.OffPeakHours.map(([s, e]) => [s, e])
            : null,
          PeakHours: config.Grid.PeakHours
            ? config.Grid.PeakHours.map(([s, e]) => [s, e])
            : null,
        }
      : null,
    InfoBoard: { ...config.InfoBoard },
  };
}

export function getPresetById(id: PresetId): ConfigPreset {
  const found = CONFIG_PRESETS.find((preset) => preset.id === id);
  return found ?? CONFIG_PRESETS[0];
}

export function createConfigFromPreset(id: PresetId): Config {
  return cloneConfig(getPresetById(id).config);
}

/**
 * Retourne une MapConfig complète issue des presets YAML lors d'un changement
 * de type de carte ("grid" <-> "compiegne") dans l'interface.
 */
export function createMapConfigForType(
  mapType: MapConfig['Type'],
  compiegneVariant: CompiegneMapVariant['dataPath'] = 'data/compiegne.json',
): MapConfig {
  if (mapType === 'grid') {
    return cloneConfig(getPresetById('minimal').config).Map;
  }
  const sourcePreset: PresetId =
    compiegneVariant === 'data/compiegne_large.json'
      ? 'compiegne_large'
      : 'experience';
  return cloneConfig(getPresetById(sourcePreset).config).Map;
}

export function createDefaultGridConfig(): GridConfig {
  return {
    ...DEFAULT_GRID_FROM_YAML,
    OffPeakHours: DEFAULT_GRID_FROM_YAML.OffPeakHours
      ? DEFAULT_GRID_FROM_YAML.OffPeakHours.map(([s, e]) => [s, e])
      : [],
    PeakHours: DEFAULT_GRID_FROM_YAML.PeakHours
      ? DEFAULT_GRID_FROM_YAML.PeakHours.map(([s, e]) => [s, e])
      : [],
  };
}

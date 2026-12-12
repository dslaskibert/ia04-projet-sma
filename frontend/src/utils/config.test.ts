import { describe, expect, it } from 'vitest';
import type { Config } from '../types';
import {
  formatNumberInput,
  fractionToPercent,
  parseNumberInput,
  percentToFraction,
} from './configConversions';
import {
  CONFIG_PRESETS,
  createConfigFromPreset,
  createDefaultGridConfig,
  createMapConfigForType,
} from './configPresets';
import { validateConfig } from './validateConfig';

describe('Scénarios prédéfinis (correspondance YAML)', () => {
  it('expose exactement les trois scénarios attendus et tous sont valides', () => {
    expect(CONFIG_PRESETS.map((p) => p.id)).toEqual([
      'minimal',
      'experience',
      'compiegne_large',
    ]);

    for (const preset of CONFIG_PRESETS) {
      const cfg = createConfigFromPreset(preset.id);
      expect(validateConfig(cfg)).toEqual({});
    }
  });

  it('correspond exactement aux valeurs de configs/minimal.yaml', () => {
    const cfg = createConfigFromPreset('minimal');

    expect(cfg.Seed).toBe(42);
    expect(cfg.MaxTicks).toBe(50);
    expect(cfg.StartHour).toBe(7);
    expect(cfg.Map).toEqual({
      Type: 'grid',
      Width: 10,
      Height: 5,
      NodeSpacingM: 100,
      StationPositions: [
        [3, 2],
        [7, 3],
      ],
    });
    expect(cfg.Cars).toEqual({
      Count: 3,
      InitialBattery: 0.8,
      InitialBatteryMax: 0,
      MaxBatteryKWh: 100,
      ConsumptionKWhPerKm: 0.002,
      BatteryThreshold: 0.25,
      SpeedKmH: 0,
      Strategy: '',
    });
    expect(cfg.Stations).toEqual({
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
    });
    expect(cfg.Grid).toEqual({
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
    });
    expect(cfg.InfoBoard.Mode).toBe('perfect');
  });

  it('correspond exactement aux valeurs de configs/experience.yaml', () => {
    const cfg = createConfigFromPreset('experience');

    expect(cfg.Seed).toBe(1);
    expect(cfg.MaxTicks).toBe(180);
    expect(cfg.StartHour).toBe(7);
    expect(cfg.Map.Type).toBe('compiegne');
    expect(cfg.Map.DataPath).toBe('data/compiegne.json');
    expect(cfg.Map.StationLatLons).toEqual([
      [49.4178, 2.8258],
      [49.4167, 2.8181],
      [49.414, 2.835],
      [49.4225, 2.829],
    ]);
    expect(cfg.Cars).toEqual({
      Count: 80,
      InitialBattery: 0.26,
      InitialBatteryMax: 0.4,
      MaxBatteryKWh: 60,
      ConsumptionKWhPerKm: 0.15,
      BatteryThreshold: 0.25,
      SpeedKmH: 30,
      Strategy: 'shortest_queue',
    });
    expect(cfg.Stations.PumpsPerStation).toBe(3);
    expect(cfg.Stations.PumpPowerKW).toBe(150);
    expect(cfg.Stations.Pricing.Policy).toBe('fixed');
    expect(cfg.Stations.Failures.RatePerHour).toBe(0);
    expect(cfg.InfoBoard).toEqual({
      Mode: 'perfect',
      DelayTicks: 10,
      NoiseQueueStd: 2,
      NoisePriceStd: 0.05,
      RelayRefreshTicks: 0,
    });
  });

  it('correspond exactement aux valeurs de configs/compiegne_large.yaml', () => {
    const cfg = createConfigFromPreset('compiegne_large');

    expect(cfg.Seed).toBe(42);
    expect(cfg.MaxTicks).toBe(240);
    expect(cfg.Map.Type).toBe('compiegne');
    expect(cfg.Map.DataPath).toBe('data/compiegne_large.json');
    expect(cfg.Map.StationLatLons).toHaveLength(8);
    expect(cfg.Cars.Count).toBe(150);
    expect(cfg.Cars.Strategy).toBe('');
  });

  it('restaure fidèlement le scénario original sans muter le preset', () => {
    const edited = createConfigFromPreset('minimal');
    edited.MaxTicks = 999;
    edited.Cars.Count = 55;
    edited.Map.StationPositions?.[0].splice(0, 2, 1, 1);
    edited.Grid = null;

    const restored = createConfigFromPreset('minimal');
    expect(restored.MaxTicks).toBe(50);
    expect(restored.Cars.Count).toBe(3);
    expect(restored.Map.StationPositions?.[0]).toEqual([3, 2]);
    expect(restored.Grid).not.toBeNull();
  });
});

describe('Conversions pourcentages <-> fractions', () => {
  it('convertit sans erreur de virgule flottante ni bornage silencieux', () => {
    expect(fractionToPercent(0.26)).toBe(26);
    expect(fractionToPercent(0.4)).toBe(40);
    expect(fractionToPercent(0.8)).toBe(80);
    expect(percentToFraction(26)).toBe(0.26);
    expect(percentToFraction(120)).toBe(1.2);
    expect(percentToFraction(-5)).toBe(-0.05);
    expect(Number.isNaN(fractionToPercent(Number.NaN))).toBe(true);
    expect(Number.isNaN(percentToFraction(Number.NaN))).toBe(true);
  });

  it('analyse et formate les champs numériques sans altérer les valeurs', () => {
    expect(parseNumberInput('42')).toBe(42);
    expect(parseNumberInput('-3.5')).toBe(-3.5);
    expect(Number.isNaN(parseNumberInput(''))).toBe(true);
    expect(formatNumberInput(undefined)).toBe('');
    expect(formatNumberInput(Number.NaN)).toBe('');
    expect(formatNumberInput(0.15)).toBe('0.15');
  });
});

describe('Validation locale (alignée sur config/config.go)', () => {
  it('valide les paramètres généraux et détecte les valeurs invalides', () => {
    const cfg = createConfigFromPreset('minimal');
    cfg.Seed = 1.5;
    cfg.MaxTicks = 0;
    cfg.StartHour = 24;

    const errors = validateConfig(cfg);
    expect(errors['Seed']).toBeDefined();
    expect(errors['MaxTicks']).toBeDefined();
    expect(errors['StartHour']).toBeDefined();
  });

  it('valide les contraintes dépendantes du type de carte (grid vs compiegne)', () => {
    const gridCfg = createConfigFromPreset('minimal');
    gridCfg.Map.Width = 5;
    gridCfg.Map.Height = 4;
    gridCfg.Map.NodeSpacingM = 0;
    gridCfg.Map.StationPositions = [
      [5, 2],
      [1, -1],
    ];

    const gridErrors = validateConfig(gridCfg);
    expect(gridErrors['Map.NodeSpacingM']).toBeDefined();
    expect(gridErrors['Map.StationPositions.0']).toBeDefined();
    expect(gridErrors['Map.StationPositions.1']).toBeDefined();
    expect(gridErrors['Map.StationLatLons']).toBeUndefined();

    const compiegneCfg = createConfigFromPreset('experience');
    compiegneCfg.Map.StationLatLons = [];
    const compiegneErrors = validateConfig(compiegneCfg);
    expect(compiegneErrors['Map.StationLatLons']).toBeDefined();
    expect(compiegneErrors['Map.Width']).toBeUndefined();

    const switchedToGrid = createMapConfigForType('grid');
    expect(switchedToGrid.Type).toBe('grid');
    const switchedToLarge = createMapConfigForType(
      'compiegne',
      'data/compiegne_large.json',
    );
    expect(switchedToLarge.DataPath).toBe('data/compiegne_large.json');
  });

  it('valide les paramètres des véhicules et les dépendances de batterie', () => {
    const cfg = createConfigFromPreset('experience');
    cfg.Cars.Count = -1;
    cfg.Cars.InitialBattery = 0.5;
    cfg.Cars.InitialBatteryMax = 0.4;
    cfg.Cars.BatteryThreshold = 1.1;
    cfg.Cars.SpeedKmH = -10;
    cfg.Cars.Strategy = 'random' as Config['Cars']['Strategy'];

    const errors = validateConfig(cfg);
    expect(errors['Cars.Count']).toBeDefined();
    expect(errors['Cars.InitialBatteryMax']).toBeDefined();
    expect(errors['Cars.BatteryThreshold']).toBeDefined();
    expect(errors['Cars.SpeedKmH']).toBeDefined();
    expect(errors['Cars.Strategy']).toBeDefined();
  });

  it('accepte les comportements spéciaux de valeur 0 et la désactivation du réseau électrique', () => {
    const cfg = createConfigFromPreset('minimal');
    cfg.Cars.Count = 0;
    cfg.Cars.InitialBatteryMax = 0;
    cfg.Cars.SpeedKmH = 0;
    cfg.Stations.Pricing.MaxEurosPerKWh = 0;
    cfg.Stations.Failures.RatePerHour = 0;
    cfg.Stations.Failures.RepairMinutes = 0;
    cfg.Grid = null;
    cfg.InfoBoard.RelayRefreshTicks = 0;

    expect(validateConfig(cfg)).toEqual({});
  });

  it('valide les politiques tarifaires et pannes des stations', () => {
    const cfg = createConfigFromPreset('minimal');
    cfg.Stations.Pricing.Policy = 'tatonnement';
    cfg.Stations.Pricing.AdjustSpeed = 0;
    cfg.Stations.Pricing.TargetOccupancy = 1.2;
    cfg.Stations.Pricing.MinEurosPerKWh = 0.5;
    cfg.Stations.Pricing.MaxEurosPerKWh = 0.2;
    cfg.Stations.Failures.RatePerHour = 0.1;
    cfg.Stations.Failures.RepairMinutes = 0;

    const errors = validateConfig(cfg);
    expect(errors['Stations.Pricing.AdjustSpeed']).toBeDefined();
    expect(errors['Stations.Pricing.TargetOccupancy']).toBeDefined();
    expect(errors['Stations.Pricing.MinEurosPerKWh']).toBeDefined();
    expect(errors['Stations.Pricing.MaxEurosPerKWh']).toBeDefined();
    expect(errors['Stations.Failures.RepairMinutes']).toBeDefined();
  });

  it('détecte les chevauchements horaires et valeurs invalides du réseau électrique', () => {
    const cfg = createConfigFromPreset('minimal');
    cfg.Grid = createDefaultGridConfig();
    cfg.Grid.CapacityKW = -1;
    cfg.Grid.OffPeakHours = [[20, 8]];
    cfg.Grid.PeakHours = [
      [7, 9],
      [10, 10],
    ];

    const errors = validateConfig(cfg);
    expect(errors['Grid.CapacityKW']).toBeDefined();
    expect(errors['Grid.PeakHours.0']).toContain('Chevauchement à 7h');
    expect(errors['Grid.PeakHours.1']).toBeDefined();
  });

  it('valide les paramètres du tableau d’information', () => {
    const cfg = createConfigFromPreset('experience');
    cfg.InfoBoard.Mode = 'parfait' as Config['InfoBoard']['Mode'];
    cfg.InfoBoard.DelayTicks = -2;
    cfg.InfoBoard.NoiseQueueStd = -0.5;
    cfg.InfoBoard.NoisePriceStd = -0.1;
    cfg.InfoBoard.RelayRefreshTicks = 1.5;

    const errors = validateConfig(cfg);
    expect(errors['InfoBoard.Mode']).toBeDefined();
    expect(errors['InfoBoard.DelayTicks']).toBeDefined();
    expect(errors['InfoBoard.NoiseQueueStd']).toBeDefined();
    expect(errors['InfoBoard.NoisePriceStd']).toBeDefined();
    expect(errors['InfoBoard.RelayRefreshTicks']).toBeDefined();
  });
});

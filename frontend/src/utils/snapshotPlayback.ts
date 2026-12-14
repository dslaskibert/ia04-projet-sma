/**
 * Gestion des séquences de snapshots de démonstration (exportées depuis le moteur Go),
 * vérification de compatibilité avec la configuration et la carte, et machine d'états
 * pure de lecture locale (indépendante de la source des snapshots).
 */

import type { Config, ResultatBackend, SimulationSnapshot } from '../types';
import { getPresetById } from './configPresets';
import type { PresetId } from './configPresets';
import type { IndexedMap } from './mapGeometry';

export type PlaybackSpeedMs = 1000 | 500 | 200;

export const PLAYBACK_SPEEDS: readonly { value: PlaybackSpeedMs; label: string }[] =
  [
    { value: 1000, label: '1×' },
    { value: 500, label: '2×' },
    { value: 200, label: '5×' },
  ] as const;

export type PlaybackStatus = 'ready' | 'playing' | 'paused' | 'finished';

export interface PlaybackState {
  currentIndex: number;
  totalSnapshots: number;
  status: PlaybackStatus;
  speedMs: PlaybackSpeedMs;
}

export interface DemoSequenceMeta {
  presetId: PresetId;
  recordedTicks: number;
  totalSnapshots: number;
  isExcerpt: boolean;
  excerptNote: string | null;
}

export const DEMO_SEQUENCE_META: Record<PresetId, DemoSequenceMeta> = {
  minimal: {
    presetId: 'minimal',
    recordedTicks: 50,
    totalSnapshots: 51,
    isExcerpt: false,
    excerptNote: null,
  },
  experience: {
    presetId: 'experience',
    recordedTicks: 25,
    totalSnapshots: 26,
    isExcerpt: true,
    excerptNote:
      'Extrait réel de démonstration (25 premiers ticks sur 180) exécuté par le moteur Go.',
  },
  compiegne_large: {
    presetId: 'compiegne_large',
    recordedTicks: 25,
    totalSnapshots: 26,
    isExcerpt: true,
    excerptNote:
      'Extrait réel de démonstration (25 premiers ticks sur 240, 150 véhicules et 8 stations) exécuté par le moteur Go.',
  },
};

export interface DemoCompatibilityResult {
  compatible: boolean;
  presetId: PresetId;
  meta: DemoSequenceMeta;
  reason: string | null;
}

export interface SnapshotMapCompatibility {
  compatible: boolean;
  missingCarNodes: number;
  missingStationNodes: number;
}

const resultsCache = new Map<PresetId, ResultatBackend[]>();

function samePairs(
  a: readonly [number, number][] | null | undefined,
  b: readonly [number, number][] | null | undefined,
): boolean {
  const listA = a ?? [];
  const listB = b ?? [];
  if (listA.length !== listB.length) {
    return false;
  }
  for (let i = 0; i < listA.length; i++) {
    if (listA[i][0] !== listB[i][0] || listA[i][1] !== listB[i][1]) {
      return false;
    }
  }
  return true;
}

export function areConfigsEqual(a: Config, b: Config): boolean {
  if (
    a.Seed !== b.Seed ||
    a.MaxTicks !== b.MaxTicks ||
    a.StartHour !== b.StartHour
  ) {
    return false;
  }

  // Carte
  if (a.Map.Type !== b.Map.Type) {
    return false;
  }
  if (a.Map.Type === 'grid') {
    if (
      a.Map.Width !== b.Map.Width ||
      a.Map.Height !== b.Map.Height ||
      a.Map.NodeSpacingM !== b.Map.NodeSpacingM ||
      !samePairs(a.Map.StationPositions, b.Map.StationPositions)
    ) {
      return false;
    }
  } else {
    if (
      a.Map.DataPath !== b.Map.DataPath ||
      !samePairs(a.Map.StationLatLons, b.Map.StationLatLons)
    ) {
      return false;
    }
  }

  // Véhicules
  if (
    a.Cars.Count !== b.Cars.Count ||
    a.Cars.InitialBattery !== b.Cars.InitialBattery ||
    (a.Cars.InitialBatteryMax ?? 0) !== (b.Cars.InitialBatteryMax ?? 0) ||
    a.Cars.MaxBatteryKWh !== b.Cars.MaxBatteryKWh ||
    a.Cars.ConsumptionKWhPerKm !== b.Cars.ConsumptionKWhPerKm ||
    a.Cars.BatteryThreshold !== b.Cars.BatteryThreshold ||
    (a.Cars.SpeedKmH ?? 0) !== (b.Cars.SpeedKmH ?? 0) ||
    (a.Cars.Strategy ?? '') !== (b.Cars.Strategy ?? '')
  ) {
    return false;
  }

  // Stations
  if (
    a.Stations.PumpsPerStation !== b.Stations.PumpsPerStation ||
    a.Stations.PumpPowerKW !== b.Stations.PumpPowerKW ||
    a.Stations.PriceEurosPerKWh !== b.Stations.PriceEurosPerKWh ||
    a.Stations.Pricing.Policy !== b.Stations.Pricing.Policy ||
    a.Stations.Pricing.ValueOfTimeEurosPerHour !==
      b.Stations.Pricing.ValueOfTimeEurosPerHour ||
    a.Stations.Pricing.AdjustSpeed !== b.Stations.Pricing.AdjustSpeed ||
    a.Stations.Pricing.TargetOccupancy !== b.Stations.Pricing.TargetOccupancy ||
    a.Stations.Pricing.MinEurosPerKWh !== b.Stations.Pricing.MinEurosPerKWh ||
    a.Stations.Pricing.MaxEurosPerKWh !== b.Stations.Pricing.MaxEurosPerKWh ||
    a.Stations.Failures.RatePerHour !== b.Stations.Failures.RatePerHour ||
    a.Stations.Failures.RepairMinutes !== b.Stations.Failures.RepairMinutes
  ) {
    return false;
  }

  // Réseau électrique
  const aGrid = a.Grid ?? null;
  const bGrid = b.Grid ?? null;
  if ((aGrid === null) !== (bGrid === null)) {
    return false;
  }
  if (aGrid && bGrid) {
    if (
      aGrid.CapacityKW !== bGrid.CapacityKW ||
      aGrid.StationMarginEurosPerKWh !== bGrid.StationMarginEurosPerKWh ||
      aGrid.OffPeakEurosPerKWh !== bGrid.OffPeakEurosPerKWh ||
      aGrid.NormalEurosPerKWh !== bGrid.NormalEurosPerKWh ||
      aGrid.PeakEurosPerKWh !== bGrid.PeakEurosPerKWh ||
      !samePairs(aGrid.OffPeakHours, bGrid.OffPeakHours) ||
      !samePairs(aGrid.PeakHours, bGrid.PeakHours)
    ) {
      return false;
    }
  }

  // Tableau d'information
  if (
    (a.InfoBoard.Mode ?? 'perfect') !== (b.InfoBoard.Mode ?? 'perfect') ||
    (a.InfoBoard.DelayTicks ?? 0) !== (b.InfoBoard.DelayTicks ?? 0) ||
    (a.InfoBoard.NoiseQueueStd ?? 0) !== (b.InfoBoard.NoiseQueueStd ?? 0) ||
    (a.InfoBoard.NoisePriceStd ?? 0) !== (b.InfoBoard.NoisePriceStd ?? 0) ||
    (a.InfoBoard.RelayRefreshTicks ?? 0) !==
      (b.InfoBoard.RelayRefreshTicks ?? 0)
  ) {
    return false;
  }

  return true;
}

export function checkDemoCompatibility(
  presetId: PresetId,
  config: Config,
): DemoCompatibilityResult {
  const preset = getPresetById(presetId);
  const meta = DEMO_SEQUENCE_META[preset.id];

  if (areConfigsEqual(config, preset.config)) {
    return {
      compatible: true,
      presetId: preset.id,
      meta,
      reason: null,
    };
  }

  return {
    compatible: false,
    presetId: preset.id,
    meta,
    reason: `La configuration actuelle a été modifiée par rapport au scénario « ${preset.label} ». Sans connexion au moteur Go, aucune séquence de snapshots n’est disponible pour ces paramètres personnalisés.`,
  };
}

/**
 * Vérifie que tous les nœuds référencés par un snapshot existent dans la carte
 * indexée (sans se fier uniquement à mapVersion).
 */
export function validateSnapshotMapCompatibility(
  snapshot: SimulationSnapshot,
  indexedMap: IndexedMap,
): SnapshotMapCompatibility {
  let missingCarNodes = 0;
  let missingStationNodes = 0;

  for (const car of snapshot.cars) {
    if (!indexedMap.nodeById.has(car.position.nodeId)) {
      missingCarNodes++;
    }
  }
  for (const station of snapshot.stations) {
    if (!indexedMap.nodeById.has(station.nodeId)) {
      missingStationNodes++;
    }
  }

  return {
    compatible: missingCarNodes === 0 && missingStationNodes === 0,
    missingCarNodes,
    missingStationNodes,
  };
}

/**
 * Charge à la demande les résultats complets ResultatBackend pré-calculés
 * par le backend Go (ConsommerSnapshots) pour le scénario sélectionné.
 */
export async function loadDemoResults(
  presetId: PresetId,
): Promise<ResultatBackend[]> {
  const cached = resultsCache.get(presetId);
  if (cached) {
    return cached;
  }

  let loaded: ResultatBackend[];

  if (presetId === 'experience') {
    const mod = await import('../mocks/demos/experience.results.json');
    loaded = mod.default as ResultatBackend[];
  } else if (presetId === 'compiegne_large') {
    const mod = await import('../mocks/demos/compiegne-large.results.json');
    loaded = mod.default as ResultatBackend[];
  } else {
    const mod = await import('../mocks/demos/minimal.results.json');
    loaded = mod.default as ResultatBackend[];
  }

  resultsCache.set(presetId, loaded);
  return loaded;
}

/**
 * Retourne uniquement les SimulationSnapshot extraits des résultats de démonstration
 * (évite toute duplication de fichiers JSON dans le dépôt).
 */
export async function loadDemoSnapshots(
  presetId: PresetId,
): Promise<SimulationSnapshot[]> {
  const results = await loadDemoResults(presetId);
  return results.map((item) => item.Snapshot);
}

export function createInitialPlaybackState(
  totalSnapshots: number,
  speedMs: PlaybackSpeedMs = 1000,
): PlaybackState {
  return {
    currentIndex: 0,
    totalSnapshots: Math.max(0, totalSnapshots),
    status: totalSnapshots <= 1 ? 'finished' : 'ready',
    speedMs,
  };
}

export function stepPlayback(state: PlaybackState): PlaybackState {
  if (state.totalSnapshots <= 0) {
    return state;
  }
  const lastIndex = state.totalSnapshots - 1;
  if (state.currentIndex >= lastIndex) {
    return {
      ...state,
      currentIndex: lastIndex,
      status: 'finished',
    };
  }
  const nextIndex = state.currentIndex + 1;
  return {
    ...state,
    currentIndex: nextIndex,
    status: nextIndex >= lastIndex ? 'finished' : state.status,
  };
}

export function playPlayback(state: PlaybackState): PlaybackState {
  if (state.totalSnapshots <= 1) {
    return {
      ...state,
      status: state.totalSnapshots === 1 ? 'finished' : 'ready',
    };
  }
  const lastIndex = state.totalSnapshots - 1;
  if (state.currentIndex >= lastIndex || state.status === 'finished') {
    return {
      ...state,
      currentIndex: 0,
      status: 'playing',
    };
  }
  return {
    ...state,
    status: 'playing',
  };
}

export function pausePlayback(state: PlaybackState): PlaybackState {
  if (state.status !== 'playing') {
    return state;
  }
  return {
    ...state,
    status: 'paused',
  };
}

export function resetPlayback(state: PlaybackState): PlaybackState {
  return {
    ...state,
    currentIndex: 0,
    status: state.totalSnapshots <= 1 ? 'finished' : 'ready',
  };
}

export function setPlaybackSpeed(
  state: PlaybackState,
  speedMs: PlaybackSpeedMs,
): PlaybackState {
  return {
    ...state,
    speedMs,
  };
}

/**
 * Stockage partagé et navigation temporelle de l'historique des résultats de simulation.
 *
 * Ce module alimente de manière uniforme l'interface à partir des deux sources :
 * - Démonstration locale : snapshots réels du moteur Go (statistiques backend à null).
 * - Simulation connectée : enveloppes ResultatBackend reçues depuis le serveur Go.
 *
 * Aucune donnée statistique appartenant au backend n'est calculée ou inventée ici.
 */

import type {
  ResultatBackend,
  SimulationDataSource,
  SimulationResultEntry,
  SimulationSnapshot,
} from '../types';

export interface SimulationHistoryState {
  /** Jeton local d'exécution garantissant l'isolation entre simulations. */
  runId: string;
  /** Origine des résultats stockés. */
  source: SimulationDataSource;
  /** Identifiant de simulation attendu (snapshot.simulation.id), si connu. */
  simulationId: string | null;
  /** Entrées uniques ordonnées par tick croissant (sans duplication de tick). */
  entries: SimulationResultEntry[];
  /** Nombre total de messages valides reçus (inclut les ticks répétés). */
  messagesReceived: number;
  /** Nombre de messages ayant mis à jour un tick déjà présent (ex. completed final). */
  repeatedTickMessages: number;
  /** Indique si la vue suit automatiquement le dernier tick reçu. */
  followLatest: boolean;
  /** Tick consulté lorsque followLatest vaut false. */
  selectedTick: number | null;
  /** Vrai dès qu'un résultat de statut completed a été reçu. */
  isCompleted: boolean;
}

export interface AppendResultOptions {
  /** Si fourni, l'entrée est ignorée si runId ne correspond pas à la session courante. */
  runId?: string;
}

/**
 * Convertit un ResultatBackend complet sans cloner les structures imbriquées.
 */
export function entryFromBackendResult(
  result: ResultatBackend,
): SimulationResultEntry {
  return {
    snapshot: result.Snapshot,
    statistiques: result.Statistiques,
    statistiquesCumulees: result.StatistiquesCumulees,
    statistiquesVoitures: result.StatistiquesVoitures,
    statistiquesStations: result.StatistiquesStations,
  };
}

/**
 * Convertit un snapshot de démonstration locale en laissant explicitement
 * indisponibles les blocs statistiques calculés par le backend.
 */
export function entryFromDemoSnapshot(
  snapshot: SimulationSnapshot,
): SimulationResultEntry {
  return {
    snapshot,
    statistiques: null,
    statistiquesCumulees: null,
    statistiquesVoitures: null,
    statistiquesStations: null,
  };
}

/**
 * Initialise un historique vide pour une nouvelle exécution de simulation.
 */
export function createEmptyHistoryState(
  runId: string,
  source: SimulationDataSource,
  expectedSimulationId: string | null = null,
): SimulationHistoryState {
  return {
    runId,
    source,
    simulationId: expectedSimulationId,
    entries: [],
    messagesReceived: 0,
    repeatedTickMessages: 0,
    followLatest: true,
    selectedTick: null,
    isCompleted: false,
  };
}

/**
 * Réinitialise complètement l'historique lors du démarrage d'une nouvelle simulation.
 */
export function resetSimulationHistory(
  runId: string,
  source: SimulationDataSource,
  expectedSimulationId: string | null = null,
): SimulationHistoryState {
  return createEmptyHistoryState(runId, source, expectedSimulationId);
}

/**
 * Recherche binaire d'un tick dans les entrées triées par tick croissant.
 * Retourne l'index exact si trouvé, ou { found: false, insertIndex } sinon.
 */
function binarySearchTick(
  entries: readonly SimulationResultEntry[],
  tick: number,
): { found: boolean; index: number } {
  let low = 0;
  let high = entries.length - 1;

  while (low <= high) {
    const mid = (low + high) >>> 1;
    const midTick = entries[mid].snapshot.simulation.tick;
    if (midTick === tick) {
      return { found: true, index: mid };
    }
    if (midTick < tick) {
      low = mid + 1;
    } else {
      high = mid - 1;
    }
  }

  return { found: false, index: low };
}

/**
 * Choisit l'entrée à conserver lorsqu'un même tick est reçu plusieurs fois.
 * Remplace notamment la dernière entrée running par la version finale completed,
 * sans jamais régresser un tick déjà completed vers un statut antérieur.
 */
function resolveRepeatedTickEntry(
  existing: SimulationResultEntry,
  incoming: SimulationResultEntry,
): SimulationResultEntry {
  if (
    existing.snapshot.simulation.status === 'completed' &&
    incoming.snapshot.simulation.status !== 'completed'
  ) {
    return existing;
  }
  return incoming;
}

/**
 * Ajoute ou met à jour un résultat dans l'historique :
 * - Garantit l'isolation par runId et simulationId.
 * - Maintient l'ordre croissant des ticks.
 * - Remplace sans dupliquer un tick répété (ex. snapshot terminal completed).
 * - Préserve le tick consulté si l'utilisateur navigue dans l'historique.
 */
export function appendSimulationResult(
  state: SimulationHistoryState,
  entry: SimulationResultEntry,
  options?: AppendResultOptions,
): SimulationHistoryState {
  if (options?.runId !== undefined && options.runId !== state.runId) {
    return state;
  }

  const incomingSimId = entry.snapshot.simulation.id;
  if (
    state.simulationId !== null &&
    incomingSimId !== '' &&
    incomingSimId !== state.simulationId
  ) {
    return state;
  }

  const resolvedSimulationId =
    state.simulationId ?? (incomingSimId !== '' ? incomingSimId : null);
  const incomingTick = entry.snapshot.simulation.tick;
  const entries = state.entries;
  const lastIndex = entries.length - 1;

  let nextEntries: SimulationResultEntry[];
  let isRepeated = false;

  if (lastIndex < 0) {
    nextEntries = [entry];
  } else {
    const lastTick = entries[lastIndex].snapshot.simulation.tick;

    if (incomingTick > lastTick) {
      nextEntries = [...entries, entry];
    } else if (incomingTick === lastTick) {
      isRepeated = true;
      const merged = resolveRepeatedTickEntry(entries[lastIndex], entry);
      nextEntries = entries.slice();
      nextEntries[lastIndex] = merged;
    } else {
      const search = binarySearchTick(entries, incomingTick);
      nextEntries = entries.slice();
      if (search.found) {
        isRepeated = true;
        nextEntries[search.index] = resolveRepeatedTickEntry(
          entries[search.index],
          entry,
        );
      } else {
        nextEntries.splice(search.index, 0, entry);
      }
    }
  }

  return {
    ...state,
    simulationId: resolvedSimulationId,
    entries: nextEntries,
    messagesReceived: state.messagesReceived + 1,
    repeatedTickMessages: state.repeatedTickMessages + (isRepeated ? 1 : 0),
    isCompleted:
      state.isCompleted || entry.snapshot.simulation.status === 'completed',
  };
}

export function getLatestResult(
  state: SimulationHistoryState,
): SimulationResultEntry | null {
  if (state.entries.length === 0) {
    return null;
  }
  return state.entries[state.entries.length - 1];
}

export function getLatestTick(state: SimulationHistoryState): number | null {
  const latest = getLatestResult(state);
  return latest ? latest.snapshot.simulation.tick : null;
}

export function getResultByTick(
  state: SimulationHistoryState,
  tick: number,
): SimulationResultEntry | null {
  const search = binarySearchTick(state.entries, tick);
  return search.found ? state.entries[search.index] : null;
}

export function getResultAtIndex(
  state: SimulationHistoryState,
  index: number,
): SimulationResultEntry | null {
  if (index < 0 || index >= state.entries.length) {
    return null;
  }
  return state.entries[index];
}

export function getViewedIndex(state: SimulationHistoryState): number {
  if (state.entries.length === 0) {
    return -1;
  }
  if (state.followLatest || state.selectedTick === null) {
    return state.entries.length - 1;
  }
  const search = binarySearchTick(state.entries, state.selectedTick);
  return search.found ? search.index : state.entries.length - 1;
}

export function getViewedResult(
  state: SimulationHistoryState,
): SimulationResultEntry | null {
  const index = getViewedIndex(state);
  return index >= 0 ? state.entries[index] : null;
}

export function getPreviousResultForViewed(
  state: SimulationHistoryState,
): SimulationResultEntry | null {
  const index = getViewedIndex(state);
  return index > 0 ? state.entries[index - 1] : null;
}

export function getViewedTick(state: SimulationHistoryState): number | null {
  const viewed = getViewedResult(state);
  return viewed ? viewed.snapshot.simulation.tick : null;
}

/**
 * Nombre de ticks distincts stockés dans l'historique (sans doublon de tick répété).
 */
export function getUniqueTicksCount(state: SimulationHistoryState): number {
  return state.entries.length;
}

/**
 * Nombre de ticks effectivement exécutés selon la convention du backend Go
 * (StatistiquesCumulees.NombreTicksExecutes si présent, sinon dernier tick reçu).
 */
export function getExecutedTicksCount(state: SimulationHistoryState): number {
  const latest = getLatestResult(state);
  if (!latest) {
    return 0;
  }
  if (latest.statistiquesCumulees !== null) {
    return latest.statistiquesCumulees.NombreTicksExecutes;
  }
  return latest.snapshot.simulation.tick;
}

export function isViewingLatest(state: SimulationHistoryState): boolean {
  if (state.entries.length === 0) {
    return true;
  }
  return (
    state.followLatest || getViewedIndex(state) === state.entries.length - 1
  );
}

/**
 * Sélectionne un tick précis dans l'historique.
 * Sélectionner le dernier tick reçu réactive le suivi automatique.
 */
export function selectHistoryTick(
  state: SimulationHistoryState,
  tick: number,
): SimulationHistoryState {
  const search = binarySearchTick(state.entries, tick);
  if (!search.found) {
    return state;
  }
  if (search.index === state.entries.length - 1) {
    return {
      ...state,
      followLatest: true,
      selectedTick: null,
    };
  }
  return {
    ...state,
    followLatest: false,
    selectedTick: tick,
  };
}

/**
 * Sélectionne une position d'index dans l'historique (utile pour un curseur temporel).
 */
export function selectHistoryIndex(
  state: SimulationHistoryState,
  index: number,
): SimulationHistoryState {
  if (state.entries.length === 0) {
    return state;
  }
  const clamped = Math.min(state.entries.length - 1, Math.max(0, Math.round(index)));
  const targetTick = state.entries[clamped].snapshot.simulation.tick;
  return selectHistoryTick(state, targetTick);
}

/**
 * Recule d'un tick dans l'historique disponible.
 */
export function stepHistoryPrevious(
  state: SimulationHistoryState,
): SimulationHistoryState {
  const viewedIndex = getViewedIndex(state);
  if (viewedIndex <= 0) {
    return state;
  }
  const previousTick = state.entries[viewedIndex - 1].snapshot.simulation.tick;
  return {
    ...state,
    followLatest: false,
    selectedTick: previousTick,
  };
}

/**
 * Avance d'un tick dans l'historique déjà reçu.
 * Réactive le suivi automatique lorsqu'on atteint le dernier tick disponible.
 */
export function stepHistoryNext(
  state: SimulationHistoryState,
): SimulationHistoryState {
  const viewedIndex = getViewedIndex(state);
  if (viewedIndex < 0 || viewedIndex >= state.entries.length - 1) {
    return state;
  }
  const nextIndex = viewedIndex + 1;
  if (nextIndex === state.entries.length - 1) {
    return {
      ...state,
      followLatest: true,
      selectedTick: null,
    };
  }
  return {
    ...state,
    followLatest: false,
    selectedTick: state.entries[nextIndex].snapshot.simulation.tick,
  };
}

/**
 * Revient immédiatement au dernier résultat reçu et réactive le suivi automatique.
 */
export function followLatestHistory(
  state: SimulationHistoryState,
): SimulationHistoryState {
  if (state.followLatest && state.selectedTick === null) {
    return state;
  }
  return {
    ...state,
    followLatest: true,
    selectedTick: null,
  };
}

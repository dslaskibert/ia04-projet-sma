/**
 * Hook unifié de réception et de gestion des résultats de simulation.
 *
 * Alimente de manière cohérente les composants de visualisation et d'inspection
 * à partir de deux sources :
 * - "demo" : séquences locales réelles produites par le moteur Go.
 * - "backend" : flux SSE de ResultatBackend (préparé pour l'intégration étape 10).
 *
 * Expose le snapshot courant, les 4 blocs de statistiques du backend (ou null si
 * indisponibles en mode démo) et l'historique complet pour les étapes 08 et 09.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createSimulationStreamManager } from '../services/simulationStream';
import type {
  SimulationStreamManager,
  SimulationStreamOptions,
  StreamConnectionStatus,
} from '../services/simulationStream';
import type {
  Config,
  ResultatBackend,
  SimulationDataSource,
  SimulationResultEntry,
  SimulationSnapshot,
  Statistiques,
  StatistiquesCumulees,
  StatistiquesStation,
  StatistiquesVoiture,
} from '../types';
import type { PresetId } from '../utils/configPresets';
import {
  appendSimulationResult,
  createEmptyHistoryState,
  entryFromBackendResult,
  entryFromDemoSnapshot,
  followLatestHistory,
  getExecutedTicksCount,
  getLatestResult,
  getLatestTick,
  getPreviousResultForViewed,
  getUniqueTicksCount,
  getViewedIndex,
  getViewedResult,
  getViewedTick,
  isViewingLatest,
  resetSimulationHistory,
  selectHistoryIndex,
  selectHistoryTick,
  stepHistoryNext,
  stepHistoryPrevious,
} from '../utils/simulationHistory';
import type { SimulationHistoryState } from '../utils/simulationHistory';
import {
  checkDemoCompatibility,
  loadDemoSnapshots,
} from '../utils/snapshotPlayback';
import type {
  DemoCompatibilityResult,
  PlaybackSpeedMs,
  PlaybackState,
  PlaybackStatus,
} from '../utils/snapshotPlayback';

interface LoadedSequenceState {
  presetId: PresetId | null;
  snapshots: SimulationSnapshot[];
  error: string | null;
}

interface DemoSessionState {
  key: string;
  runCounter: number;
  feedIndex: number;
  playbackStatus: PlaybackStatus;
  speedMs: PlaybackSpeedMs;
  history: SimulationHistoryState;
}

interface BackendSessionState {
  history: SimulationHistoryState;
  streamStatus: StreamConnectionStatus;
  streamError: string | null;
  invalidMessageCount: number;
  lastInvalidMessageError: string | null;
}

export type ConnectBackendStreamOptions = Omit<
  SimulationStreamOptions,
  'runId' | 'onResult' | 'onStatusChange' | 'onInvalidMessage' | 'onError'
> & {
  runId?: string;
  expectedSimulationId?: string | null;
};

export interface SimulationResultsController {
  /** Origine active des résultats ('demo' ou 'backend'). */
  source: SimulationDataSource;
  compatibility: DemoCompatibilityResult;
  loading: boolean;
  error: string | null;
  streamStatus: StreamConnectionStatus;
  invalidMessageCount: number;
  lastInvalidMessageError: string | null;

  /** Entrée actuellement visualisée (dernier tick ou tick consulté dans l'historique). */
  currentResult: SimulationResultEntry | null;
  currentSnapshot: SimulationSnapshot | null;
  previousSnapshot: SimulationSnapshot | null;
  statistiques: Statistiques | null;
  statistiquesCumulees: StatistiquesCumulees | null;
  statistiquesVoitures: StatistiquesVoiture[] | null;
  statistiquesStations: StatistiquesStation[] | null;

  /** Historique complet et métadonnées temporelles (préparés pour les étapes 08 et 09). */
  history: SimulationHistoryState;
  latestResult: SimulationResultEntry | null;
  viewedTick: number | null;
  latestTick: number | null;
  viewedIndex: number;
  uniqueTicksCount: number;
  executedTicksCount: number;
  messagesReceived: number;
  isViewingLatest: boolean;
  isCompleted: boolean;

  /** Contrôles de lecture locale (mode démonstration). */
  playback: PlaybackState;
  play: () => void;
  pause: () => void;
  stepNext: () => void;
  reset: () => void;
  setSpeed: (speedMs: PlaybackSpeedMs) => void;

  /** Contrôles de navigation temporelle dans l'historique. */
  selectTick: (tick: number) => void;
  selectIndex: (index: number) => void;
  stepHistoryPrev: () => void;
  stepHistoryNext: () => void;
  followLatest: () => void;

  /** Couche SSE préparée pour l'intégration future du backend (étape 10). */
  connectBackendStream: (options: ConnectBackendStreamOptions) => void;
  disconnectBackendStream: (returnToDemo?: boolean) => void;
  ingestBackendResult: (result: ResultatBackend, runId?: string) => void;
}

function buildDemoSession(
  key: string,
  presetId: PresetId,
  snapshots: readonly SimulationSnapshot[],
  speedMs: PlaybackSpeedMs,
  runCounter: number,
  initialStatus?: PlaybackStatus,
): DemoSessionState {
  const runId = `demo-${presetId}-${runCounter}`;
  let history = createEmptyHistoryState(runId, 'demo');
  if (snapshots.length > 0) {
    history = appendSimulationResult(
      history,
      entryFromDemoSnapshot(snapshots[0]),
      { runId },
    );
  }
  const defaultStatus: PlaybackStatus =
    snapshots.length <= 1 ? 'finished' : 'ready';

  return {
    key,
    runCounter,
    feedIndex: 0,
    playbackStatus: initialStatus ?? defaultStatus,
    speedMs,
    history,
  };
}

function advanceDemoSession(
  session: DemoSessionState,
  snapshots: readonly SimulationSnapshot[],
  options?: { followLatestAfterStep?: boolean; forcePaused?: boolean },
): DemoSessionState {
  if (snapshots.length === 0) {
    return session;
  }
  const lastIndex = snapshots.length - 1;
  if (session.feedIndex >= lastIndex) {
    const nextHistory = options?.followLatestAfterStep
      ? followLatestHistory(session.history)
      : session.history;
    return {
      ...session,
      feedIndex: lastIndex,
      playbackStatus: 'finished',
      history: nextHistory,
    };
  }

  const nextIndex = session.feedIndex + 1;
  let nextHistory = appendSimulationResult(
    session.history,
    entryFromDemoSnapshot(snapshots[nextIndex]),
    { runId: session.history.runId },
  );
  if (options?.followLatestAfterStep) {
    nextHistory = followLatestHistory(nextHistory);
  }

  const reachedEnd = nextIndex >= lastIndex;
  const nextStatus: PlaybackStatus = reachedEnd
    ? 'finished'
    : options?.forcePaused
      ? 'paused'
      : session.playbackStatus;

  return {
    ...session,
    feedIndex: nextIndex,
    playbackStatus: nextStatus,
    history: nextHistory,
  };
}

export function useSimulationResults(
  presetId: PresetId,
  config: Config,
): SimulationResultsController {
  const compatibility = useMemo(
    () => checkDemoCompatibility(presetId, config),
    [presetId, config],
  );

  const [source, setSource] = useState<SimulationDataSource>('demo');

  const [loaded, setLoaded] = useState<LoadedSequenceState>({
    presetId: null,
    snapshots: [],
    error: null,
  });

  const [demoSession, setDemoSession] = useState<DemoSessionState>(() =>
    buildDemoSession('none', presetId, [], 1000, 0),
  );

  const [backendSession, setBackendSession] = useState<BackendSessionState>(
    () => ({
      history: createEmptyHistoryState('backend-0', 'backend'),
      streamStatus: 'idle',
      streamError: null,
      invalidMessageCount: 0,
      lastInvalidMessageError: null,
    }),
  );

  const backendRunCounterRef = useRef(0);
  const streamManagerRef = useRef<SimulationStreamManager | null>(null);

  // Fermeture propre de toute connexion SSE au démontage
  useEffect(() => {
    return () => {
      streamManagerRef.current?.disconnect();
    };
  }, []);

  // Chargement à la demande de la séquence de démonstration réelle
  useEffect(() => {
    if (!compatibility.compatible) {
      return;
    }
    let cancelled = false;

    loadDemoSnapshots(compatibility.presetId)
      .then((snapshots) => {
        if (!cancelled) {
          setLoaded({
            presetId: compatibility.presetId,
            snapshots,
            error: null,
          });
        }
      })
      .catch(() => {
        if (!cancelled) {
          setLoaded({
            presetId: compatibility.presetId,
            snapshots: [],
            error:
              'Impossible de charger la séquence de snapshots de démonstration.',
          });
        }
      });

    return () => {
      cancelled = true;
    };
  }, [compatibility.compatible, compatibility.presetId]);

  const isLoadedForCurrent =
    compatibility.compatible && loaded.presetId === compatibility.presetId;
  const activeSnapshots = useMemo(
    () => (isLoadedForCurrent ? loaded.snapshots : []),
    [isLoadedForCurrent, loaded.snapshots],
  );
  const activeKey = isLoadedForCurrent
    ? `${compatibility.presetId}:${activeSnapshots.length}`
    : 'none';

  const fallbackDemoSession = useMemo(
    () =>
      buildDemoSession(
        activeKey,
        compatibility.presetId,
        activeSnapshots,
        demoSession.speedMs,
        0,
      ),
    [activeKey, compatibility.presetId, activeSnapshots, demoSession.speedMs],
  );

  const activeDemoSession =
    demoSession.key === activeKey ? demoSession : fallbackDemoSession;

  // Minuteur unique actif uniquement pendant la lecture locale (mode démo).
  // Naviguer dans l'historique n'interrompt pas la réception des snapshots suivants.
  useEffect(() => {
    if (
      source !== 'demo' ||
      !isLoadedForCurrent ||
      activeDemoSession.playbackStatus !== 'playing'
    ) {
      return;
    }

    const timerId = window.setInterval(() => {
      setDemoSession((prev) => {
        const base =
          prev.key === activeKey
            ? prev
            : buildDemoSession(
                activeKey,
                compatibility.presetId,
                activeSnapshots,
                prev.speedMs,
                0,
              );
        return advanceDemoSession(base, activeSnapshots);
      });
    }, activeDemoSession.speedMs);

    return () => window.clearInterval(timerId);
  }, [
    source,
    isLoadedForCurrent,
    activeDemoSession.playbackStatus,
    activeDemoSession.speedMs,
    activeKey,
    compatibility.presetId,
    activeSnapshots,
  ]);

  const updateDemoSession = useCallback(
    (updater: (current: DemoSessionState) => DemoSessionState) => {
      setDemoSession((prev) => {
        const base =
          prev.key === activeKey
            ? prev
            : buildDemoSession(
                activeKey,
                compatibility.presetId,
                activeSnapshots,
                prev.speedMs,
                0,
              );
        return updater(base);
      });
    },
    [activeKey, compatibility.presetId, activeSnapshots],
  );

  const play = useCallback(() => {
    if (source !== 'demo') {
      return;
    }
    updateDemoSession((current) => {
      if (activeSnapshots.length <= 1) {
        return {
          ...current,
          playbackStatus: activeSnapshots.length === 1 ? 'finished' : 'ready',
        };
      }
      if (
        current.playbackStatus === 'finished' ||
        current.feedIndex >= activeSnapshots.length - 1
      ) {
        return buildDemoSession(
          activeKey,
          compatibility.presetId,
          activeSnapshots,
          current.speedMs,
          current.runCounter + 1,
          'playing',
        );
      }
      return {
        ...current,
        playbackStatus: 'playing',
      };
    });
  }, [source, updateDemoSession, activeKey, compatibility.presetId, activeSnapshots]);

  const pause = useCallback(() => {
    if (source !== 'demo') {
      return;
    }
    updateDemoSession((current) =>
      current.playbackStatus === 'playing'
        ? { ...current, playbackStatus: 'paused' }
        : current,
    );
  }, [source, updateDemoSession]);

  const stepNext = useCallback(() => {
    if (source !== 'demo') {
      return;
    }
    updateDemoSession((current) =>
      advanceDemoSession(current, activeSnapshots, {
        forcePaused: true,
        followLatestAfterStep: true,
      }),
    );
  }, [source, updateDemoSession, activeSnapshots]);

  const reset = useCallback(() => {
    if (source !== 'demo') {
      return;
    }
    updateDemoSession((current) =>
      buildDemoSession(
        activeKey,
        compatibility.presetId,
        activeSnapshots,
        current.speedMs,
        current.runCounter + 1,
      ),
    );
  }, [source, updateDemoSession, activeKey, compatibility.presetId, activeSnapshots]);

  const setSpeed = useCallback(
    (speedMs: PlaybackSpeedMs) => {
      updateDemoSession((current) => ({ ...current, speedMs }));
    },
    [updateDemoSession],
  );

  const updateActiveHistory = useCallback(
    (updater: (history: SimulationHistoryState) => SimulationHistoryState) => {
      if (source === 'backend') {
        setBackendSession((prev) => ({
          ...prev,
          history: updater(prev.history),
        }));
      } else {
        updateDemoSession((current) => ({
          ...current,
          history: updater(current.history),
        }));
      }
    },
    [source, updateDemoSession],
  );

  const selectTick = useCallback(
    (tick: number) => {
      updateActiveHistory((history) => selectHistoryTick(history, tick));
    },
    [updateActiveHistory],
  );

  const selectIndex = useCallback(
    (index: number) => {
      updateActiveHistory((history) => selectHistoryIndex(history, index));
    },
    [updateActiveHistory],
  );

  const stepHistoryPrev = useCallback(() => {
    updateActiveHistory(stepHistoryPrevious);
  }, [updateActiveHistory]);

  const stepHistoryForward = useCallback(() => {
    updateActiveHistory(stepHistoryNext);
  }, [updateActiveHistory]);

  const followLatest = useCallback(() => {
    updateActiveHistory(followLatestHistory);
  }, [updateActiveHistory]);

  const ingestBackendResult = useCallback(
    (result: ResultatBackend, runId?: string) => {
      setBackendSession((prev) => ({
        ...prev,
        history: appendSimulationResult(
          prev.history,
          entryFromBackendResult(result),
          runId !== undefined ? { runId } : undefined,
        ),
      }));
    },
    [],
  );

  const connectBackendStream = useCallback(
    (options: ConnectBackendStreamOptions) => {
      if (!streamManagerRef.current) {
        streamManagerRef.current = createSimulationStreamManager();
      }
      const nextCounter = backendRunCounterRef.current + 1;
      backendRunCounterRef.current = nextCounter;
      const runId = options.runId ?? `backend-${nextCounter}`;

      setSource('backend');
      setBackendSession({
        history: resetSimulationHistory(
          runId,
          'backend',
          options.expectedSimulationId ?? null,
        ),
        streamStatus: 'connecting',
        streamError: null,
        invalidMessageCount: 0,
        lastInvalidMessageError: null,
      });

      streamManagerRef.current.connect({
        url: options.url,
        runId,
        eventName: options.eventName,
        withCredentials: options.withCredentials,
        closeOnCompleted: options.closeOnCompleted,
        eventSourceFactory: options.eventSourceFactory,
        onStatusChange: (status, eventRunId) => {
          setBackendSession((prev) =>
            prev.history.runId === eventRunId
              ? { ...prev, streamStatus: status }
              : prev,
          );
        },
        onResult: (result, eventRunId) => {
          setBackendSession((prev) => ({
            ...prev,
            streamError: null,
            history: appendSimulationResult(
              prev.history,
              entryFromBackendResult(result),
              { runId: eventRunId },
            ),
          }));
        },
        onInvalidMessage: (errorMsg, _rawData, eventRunId) => {
          setBackendSession((prev) =>
            prev.history.runId === eventRunId
              ? {
                  ...prev,
                  invalidMessageCount: prev.invalidMessageCount + 1,
                  lastInvalidMessageError: errorMsg,
                }
              : prev,
          );
        },
        onError: (errorMsg, eventRunId) => {
          setBackendSession((prev) =>
            prev.history.runId === eventRunId
              ? { ...prev, streamStatus: 'error', streamError: errorMsg }
              : prev,
          );
        },
      });
    },
    [],
  );

  const disconnectBackendStream = useCallback((returnToDemo = false) => {
    streamManagerRef.current?.disconnect();
    setBackendSession((prev) => ({
      ...prev,
      streamStatus: 'closed',
    }));
    if (returnToDemo) {
      setSource('demo');
    }
  }, []);

  const activeHistory =
    source === 'backend' ? backendSession.history : activeDemoSession.history;

  const currentResult = getViewedResult(activeHistory);
  const previousResult = getPreviousResultForViewed(activeHistory);
  const latestResult = getLatestResult(activeHistory);
  const viewedTick = getViewedTick(activeHistory);
  const latestTick = getLatestTick(activeHistory);
  const viewedIndex = getViewedIndex(activeHistory);
  const uniqueTicksCount = getUniqueTicksCount(activeHistory);
  const executedTicksCount = getExecutedTicksCount(activeHistory);
  const viewingLatest = isViewingLatest(activeHistory);

  const playback: PlaybackState = {
    currentIndex: activeDemoSession.feedIndex,
    totalSnapshots: activeSnapshots.length,
    status: activeDemoSession.playbackStatus,
    speedMs: activeDemoSession.speedMs,
  };

  return {
    source,
    compatibility,
    loading:
      source === 'demo'
        ? compatibility.compatible && !isLoadedForCurrent
        : backendSession.streamStatus === 'connecting',
    error:
      source === 'demo'
        ? isLoadedForCurrent
          ? loaded.error
          : null
        : backendSession.streamError,
    streamStatus: backendSession.streamStatus,
    invalidMessageCount: backendSession.invalidMessageCount,
    lastInvalidMessageError: backendSession.lastInvalidMessageError,

    currentResult,
    currentSnapshot: currentResult?.snapshot ?? null,
    previousSnapshot: previousResult?.snapshot ?? null,
    statistiques: currentResult?.statistiques ?? null,
    statistiquesCumulees: currentResult?.statistiquesCumulees ?? null,
    statistiquesVoitures: currentResult?.statistiquesVoitures ?? null,
    statistiquesStations: currentResult?.statistiquesStations ?? null,

    history: activeHistory,
    latestResult,
    viewedTick,
    latestTick,
    viewedIndex,
    uniqueTicksCount,
    executedTicksCount,
    messagesReceived: activeHistory.messagesReceived,
    isViewingLatest: viewingLatest,
    isCompleted: activeHistory.isCompleted,

    playback,
    play,
    pause,
    stepNext,
    reset,
    setSpeed,

    selectTick,
    selectIndex,
    stepHistoryPrev,
    stepHistoryNext: stepHistoryForward,
    followLatest,

    connectBackendStream,
    disconnectBackendStream,
    ingestBackendResult,
  };
}

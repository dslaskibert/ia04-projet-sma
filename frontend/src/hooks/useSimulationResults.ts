/**
 * Hook unifié pilotant le cycle complet de simulation avec le backend HTTP/SSE Go :
 * 1. Validation locale -> POST /api/simulation -> GET /api/map -> GET /api/events.
 * 2. Stockage ordonné et dédupliqué des ResultatBackend dans SimulationHistoryState.
 * 3. Contrôles locaux de lecture et navigation temporelle sur l'historique reçu
 *    (sans jamais interrompre le moteur Go ni la réception SSE).
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  DEFAULT_TICK_INTERVAL_MS,
  fetchSimulationMap,
  getSimulationEventsUrl,
  removeSimulationCar,
  setSimulationPaused,
  setStationBreakdown,
  spawnSimulationCar,
  startSimulation,
  toggleSimulationEdge,
  updateInfoBoardMode,
  updateSimulationSpeed,
} from '../services/simulationApi';
import type {
  ActiveInfoBoardMode,
  EngineTickIntervalMs,
} from '../services/simulationApi';
import { createSimulationStreamManager } from '../services/simulationStream';
import type {
  SimulationStreamManager,
  SimulationStreamOptions,
  StreamConnectionStatus,
} from '../services/simulationStream';
import type {
  Config,
  InfoBoardConfig,
  MapDefinition,
  ResultatBackend,
  SimulationDataSource,
  SimulationResultEntry,
  SimulationSnapshot,
  Statistiques,
  StatistiquesCumulees,
  StatistiquesStation,
  StatistiquesVoiture,
} from '../types';
import { getPresetById } from '../utils/configPresets';
import type { PresetId } from '../utils/configPresets';
import { resolveMapDescriptor } from '../utils/mapLoader';
import type { MapAttribution } from '../utils/mapLoader';
import {
  appendSimulationResult,
  createEmptyHistoryState,
  entryFromBackendResult,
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
import { areConfigsEqual } from '../utils/snapshotPlayback';
import type { PlaybackSpeedMs, PlaybackStatus } from '../utils/snapshotPlayback';
import { validateConfig } from '../utils/validateConfig';

export interface ActiveSimulationRun {
  runId: string;
  map: MapDefinition;
  mapTitle: string;
  mapAttribution?: MapAttribution;
  scenarioLabel: string;
  infoBoardConfig: InfoBoardConfig;
}

interface BackendSessionState {
  activeRun: ActiveSimulationRun | null;
  history: SimulationHistoryState;
  streamStatus: StreamConnectionStatus;
  streamError: string | null;
  streamClosedUnexpectedly: boolean;
  isBackendRunning: boolean;
  isEnginePaused: boolean;
  isUpdatingPause: boolean;
  engineTickIntervalMs: EngineTickIntervalMs;
  isUpdatingSpeed: boolean;
  infoBoardMode: ActiveInfoBoardMode;
  isUpdatingInfoBoard: boolean;
  isSpawningCar: boolean;
  isMutatingSelection: boolean;
  controlError: string | null;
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
  source: SimulationDataSource;
  activeRun: ActiveSimulationRun | null;
  isStarting: boolean;
  isBackendRunning: boolean;
  isEnginePaused: boolean;
  isUpdatingPause: boolean;
  startError: string | null;
  engineTickIntervalMs: EngineTickIntervalMs;
  isUpdatingSpeed: boolean;
  infoBoardMode: ActiveInfoBoardMode;
  isUpdatingInfoBoard: boolean;
  isSpawningCar: boolean;
  isMutatingSelection: boolean;
  controlError: string | null;
  streamStatus: StreamConnectionStatus;
  streamError: string | null;
  streamClosedUnexpectedly: boolean;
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

  /** Historique complet et métadonnées temporelles. */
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

  /** Contrôles de visualisation locale sur l'historique reçu. */
  visualPlaybackStatus: PlaybackStatus;
  speedMs: PlaybackSpeedMs;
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

  /** Cycle HTTP/SSE complet avec le backend Go. */
  launchSimulation: (
    config: Config,
    presetId: PresetId,
    tickIntervalMs?: EngineTickIntervalMs,
  ) => Promise<boolean>;
  toggleEnginePause: () => Promise<boolean>;
  changeEngineSpeed: (tickIntervalMs: EngineTickIntervalMs) => Promise<boolean>;
  changeInfoBoardMode: (mode: ActiveInfoBoardMode) => Promise<boolean>;
  addCar: () => Promise<boolean>;
  removeCar: (carId: string) => Promise<boolean>;
  changeStationBreakdown: (
    stationId: string,
    broken: boolean,
  ) => Promise<boolean>;
  toggleEdge: (
    fromNodeId: string,
    toNodeId: string,
    disabled: boolean,
  ) => Promise<boolean>;
  reconnectStream: () => void;
  clearStartError: () => void;
  connectBackendStream: (options: ConnectBackendStreamOptions) => void;
  disconnectBackendStream: () => void;
  ingestBackendResult: (result: ResultatBackend, runId?: string) => void;
}

function resolveScenarioLabel(config: Config, presetId: PresetId): string {
  const preset = getPresetById(presetId);
  if (areConfigsEqual(config, preset.config)) {
    return preset.label;
  }
  const mapDescriptor = resolveMapDescriptor(config.Map);
  return `Configuration personnalisée — ${mapDescriptor.title}`;
}

export function useSimulationResults(
  backendBaseUrl?: string,
): SimulationResultsController {
  const [isStarting, setIsStarting] = useState(false);
  const [startError, setStartError] = useState<string | null>(null);
  const [visualPlaying, setVisualPlaying] = useState(false);
  const [speedMs, setSpeedMsState] = useState<PlaybackSpeedMs>(1000);

  const [session, setSession] = useState<BackendSessionState>(() => ({
    activeRun: null,
    history: createEmptyHistoryState('idle-0', 'backend'),
    streamStatus: 'idle',
    streamError: null,
    streamClosedUnexpectedly: false,
    isBackendRunning: false,
    isEnginePaused: false,
    isUpdatingPause: false,
    engineTickIntervalMs: DEFAULT_TICK_INTERVAL_MS,
    isUpdatingSpeed: false,
    infoBoardMode: 'perfect',
    isUpdatingInfoBoard: false,
    isSpawningCar: false,
    isMutatingSelection: false,
    controlError: null,
    invalidMessageCount: 0,
    lastInvalidMessageError: null,
  }));

  const isStartingRef = useRef(false);
  const isBackendRunningRef = useRef(false);
  const isEnginePausedRef = useRef(false);
  const isUpdatingPauseRef = useRef(false);
  const isCompletedRef = useRef(false);
  const isUpdatingSpeedRef = useRef(false);
  const isUpdatingInfoBoardRef = useRef(false);
  const isSpawningCarRef = useRef(false);
  const isMutatingSelectionRef = useRef(false);
  const activeRunIdRef = useRef('idle-0');
  const runCounterRef = useRef(0);
  const streamManagerRef = useRef<SimulationStreamManager | null>(null);

  useEffect(() => {
    isBackendRunningRef.current = session.isBackendRunning;
    isEnginePausedRef.current = session.isEnginePaused;
    isCompletedRef.current = session.history.isCompleted;
    activeRunIdRef.current = session.history.runId;
  }, [
    session.isBackendRunning,
    session.isEnginePaused,
    session.history.isCompleted,
    session.history.runId,
  ]);

  // Fermeture propre de l'EventSource au démontage
  useEffect(() => {
    return () => {
      streamManagerRef.current?.disconnect();
    };
  }, []);

  // Minuteur de relecture visuelle locale (sans incidence sur le moteur Go ni sur le SSE)
  useEffect(() => {
    if (!visualPlaying) {
      return;
    }

    const timerId = window.setInterval(() => {
      setSession((prev) => {
        const count = prev.history.entries.length;
        const currentIdx = getViewedIndex(prev.history);
        if (count <= 1 || currentIdx >= count - 1) {
          setVisualPlaying(false);
          return prev;
        }
        const nextHistory = stepHistoryNext(prev.history);
        const nextIdx = getViewedIndex(nextHistory);
        if (nextIdx >= count - 1) {
          setVisualPlaying(false);
        }
        return {
          ...prev,
          history: nextHistory,
        };
      });
    }, speedMs);

    return () => window.clearInterval(timerId);
  }, [visualPlaying, speedMs]);

  const attachStream = useCallback(
    (
      runId: string,
      options: Omit<
        SimulationStreamOptions,
        'runId' | 'onResult' | 'onStatusChange' | 'onInvalidMessage' | 'onError'
      >,
    ) => {
      if (!streamManagerRef.current) {
        streamManagerRef.current = createSimulationStreamManager();
      }
      streamManagerRef.current.connect({
        url: options.url,
        runId,
        eventName: options.eventName,
        withCredentials: options.withCredentials,
        closeOnCompleted: options.closeOnCompleted ?? true,
        eventSourceFactory: options.eventSourceFactory,
        onStatusChange: (status, eventRunId) => {
          setSession((prev) => {
            if (prev.history.runId !== eventRunId) {
              return prev;
            }
            const clearError = status === 'open';
            return {
              ...prev,
              streamStatus: status,
              streamError: clearError ? null : prev.streamError,
              streamClosedUnexpectedly: clearError
                ? false
                : prev.streamClosedUnexpectedly,
            };
          });
        },
        onResult: (result, eventRunId) => {
          setSession((prev) => {
            if (prev.history.runId !== eventRunId) {
              return prev;
            }
            const nextHistory = appendSimulationResult(
              prev.history,
              entryFromBackendResult(result),
              { runId: eventRunId },
            );
            const completed = nextHistory.isCompleted;
            if (completed) {
              isBackendRunningRef.current = false;
              isEnginePausedRef.current = false;
              isUpdatingPauseRef.current = false;
              isCompletedRef.current = true;
              isUpdatingSpeedRef.current = false;
              isUpdatingInfoBoardRef.current = false;
              isSpawningCarRef.current = false;
              isMutatingSelectionRef.current = false;
            }
            return {
              ...prev,
              streamError: null,
              streamClosedUnexpectedly: false,
              isBackendRunning: completed ? false : prev.isBackendRunning,
              isEnginePaused: completed ? false : prev.isEnginePaused,
              isUpdatingPause: completed ? false : prev.isUpdatingPause,
              isUpdatingSpeed: completed ? false : prev.isUpdatingSpeed,
              isUpdatingInfoBoard: completed ? false : prev.isUpdatingInfoBoard,
              isSpawningCar: completed ? false : prev.isSpawningCar,
              isMutatingSelection: completed ? false : prev.isMutatingSelection,
              history: nextHistory,
            };
          });
        },
        onInvalidMessage: (errorMsg, _rawData, eventRunId) => {
          setSession((prev) =>
            prev.history.runId === eventRunId
              ? {
                  ...prev,
                  invalidMessageCount: prev.invalidMessageCount + 1,
                  lastInvalidMessageError: errorMsg,
                }
              : prev,
          );
        },
        onError: (errorMsg, eventRunId, closed = false) => {
          setSession((prev) => {
            if (prev.history.runId !== eventRunId) {
              return prev;
            }
            // Ignorer une erreur tardive si le flux est déjà terminé proprement
            if (prev.history.isCompleted) {
              return prev;
            }
            if (closed) {
              isBackendRunningRef.current = false;
            }
            return {
              ...prev,
              streamStatus: 'error',
              streamError: errorMsg,
              streamClosedUnexpectedly: closed
                ? true
                : prev.streamClosedUnexpectedly,
              isBackendRunning: closed ? false : prev.isBackendRunning,
            };
          });
        },
      });
    },
    [],
  );

  const launchSimulation = useCallback(
    async (
      targetConfig: Config,
      targetPresetId: PresetId,
      tickIntervalMs: EngineTickIntervalMs = DEFAULT_TICK_INTERVAL_MS,
    ): Promise<boolean> => {
      if (isStartingRef.current || isBackendRunningRef.current) {
        return false;
      }

      const validationErrors = validateConfig(targetConfig);
      if (Object.keys(validationErrors).length > 0) {
        setStartError(
          'Veuillez corriger les erreurs de configuration avant de lancer la simulation.',
        );
        return false;
      }

      isStartingRef.current = true;
      setIsStarting(true);
      setStartError(null);
      setVisualPlaying(false);

      // Fermer impérativement toute connexion SSE précédente avant le POST
      streamManagerRef.current?.disconnect();

      try {
        await startSimulation(targetConfig, {
          baseUrl: backendBaseUrl,
          tickIntervalMs,
        });

        let loadedMap: MapDefinition;
        try {
          loadedMap = await fetchSimulationMap({ baseUrl: backendBaseUrl });
        } catch (mapErr) {
          const msg =
            mapErr instanceof Error
              ? mapErr.message
              : 'Impossible de charger la carte depuis le backend.';
          setStartError(msg);
          return false;
        }

        const nextCounter = runCounterRef.current + 1;
        runCounterRef.current = nextCounter;
        const runId = `backend-${nextCounter}-${Date.now()}`;
        const descriptor = resolveMapDescriptor(targetConfig.Map);
        const scenarioLabel = resolveScenarioLabel(targetConfig, targetPresetId);

        const initialInfoBoardMode: ActiveInfoBoardMode =
          targetConfig.InfoBoard.Mode === 'delayed' ||
          targetConfig.InfoBoard.Mode === 'noisy' ||
          targetConfig.InfoBoard.Mode === 'relayed'
            ? targetConfig.InfoBoard.Mode
            : 'perfect';

        isBackendRunningRef.current = true;
        isEnginePausedRef.current = false;
        isUpdatingPauseRef.current = false;
        isCompletedRef.current = false;
        isUpdatingSpeedRef.current = false;
        isUpdatingInfoBoardRef.current = false;
        isSpawningCarRef.current = false;
        isMutatingSelectionRef.current = false;
        activeRunIdRef.current = runId;
        setSession({
          activeRun: {
            runId,
            map: loadedMap,
            mapTitle: descriptor.title,
            mapAttribution: descriptor.attribution,
            scenarioLabel,
            infoBoardConfig: { ...targetConfig.InfoBoard },
          },
          history: resetSimulationHistory(runId, 'backend', null),
          streamStatus: 'connecting',
          streamError: null,
          streamClosedUnexpectedly: false,
          isBackendRunning: true,
          isEnginePaused: false,
          isUpdatingPause: false,
          engineTickIntervalMs: tickIntervalMs,
          isUpdatingSpeed: false,
          infoBoardMode: initialInfoBoardMode,
          isUpdatingInfoBoard: false,
          isSpawningCar: false,
          isMutatingSelection: false,
          controlError: null,
          invalidMessageCount: 0,
          lastInvalidMessageError: null,
        });

        attachStream(runId, {
          url: getSimulationEventsUrl(backendBaseUrl),
          closeOnCompleted: true,
        });

        return true;
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : 'Impossible de démarrer la simulation sur le backend.';
        setStartError(msg);
        return false;
      } finally {
        isStartingRef.current = false;
        setIsStarting(false);
      }
    },
    [backendBaseUrl, attachStream],
  );

  const toggleEnginePause = useCallback(async (): Promise<boolean> => {
    if (!isBackendRunningRef.current || isUpdatingPauseRef.current) {
      return false;
    }

    const requestRunId = activeRunIdRef.current;
    const nextPaused = !isEnginePausedRef.current;
    isUpdatingPauseRef.current = true;
    setSession((prev) => ({
      ...prev,
      isUpdatingPause: true,
      controlError: null,
    }));

    try {
      const res = await setSimulationPaused(nextPaused, {
        baseUrl: backendBaseUrl,
      });
      if (activeRunIdRef.current === requestRunId && !isCompletedRef.current) {
        isEnginePausedRef.current = res.paused;
      }
      setSession((prev) =>
        prev.history.runId === requestRunId
          ? {
              ...prev,
              isEnginePaused: prev.history.isCompleted ? false : res.paused,
              isUpdatingPause: false,
            }
          : prev,
      );
      return true;
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Impossible de modifier l’état de pause de la simulation.';
      setSession((prev) => {
        if (prev.history.runId !== requestRunId) {
          return prev;
        }
        if (prev.history.isCompleted) {
          return { ...prev, isUpdatingPause: false };
        }
        return {
          ...prev,
          isUpdatingPause: false,
          controlError: msg,
        };
      });
      return false;
    } finally {
      if (activeRunIdRef.current === requestRunId) {
        isUpdatingPauseRef.current = false;
      }
    }
  }, [backendBaseUrl]);

  const changeEngineSpeed = useCallback(
    async (nextIntervalMs: EngineTickIntervalMs): Promise<boolean> => {
      if (!isBackendRunningRef.current || isUpdatingSpeedRef.current) {
        return false;
      }

      const requestRunId = activeRunIdRef.current;
      isUpdatingSpeedRef.current = true;
      setSession((prev) => ({
        ...prev,
        isUpdatingSpeed: true,
        controlError: null,
      }));

      try {
        const res = await updateSimulationSpeed(nextIntervalMs, {
          baseUrl: backendBaseUrl,
        });
        setSession((prev) =>
          prev.history.runId === requestRunId
            ? {
                ...prev,
                engineTickIntervalMs:
                  res.tickIntervalMs as EngineTickIntervalMs,
                isUpdatingSpeed: false,
              }
            : prev,
        );
        return true;
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : 'Impossible de modifier la vitesse du moteur.';
        setSession((prev) => {
          if (prev.history.runId !== requestRunId) {
            return prev;
          }
          if (prev.history.isCompleted) {
            return { ...prev, isUpdatingSpeed: false };
          }
          return {
            ...prev,
            isUpdatingSpeed: false,
            controlError: msg,
          };
        });
        return false;
      } finally {
        if (activeRunIdRef.current === requestRunId) {
          isUpdatingSpeedRef.current = false;
        }
      }
    },
    [backendBaseUrl],
  );

  const changeInfoBoardMode = useCallback(
    async (mode: ActiveInfoBoardMode): Promise<boolean> => {
      if (!isBackendRunningRef.current || isUpdatingInfoBoardRef.current) {
        return false;
      }

      const requestRunId = activeRunIdRef.current;
      isUpdatingInfoBoardRef.current = true;
      setSession((prev) => ({
        ...prev,
        isUpdatingInfoBoard: true,
        controlError: null,
      }));

      try {
        const res = await updateInfoBoardMode(mode, {
          baseUrl: backendBaseUrl,
        });
        setSession((prev) =>
          prev.history.runId === requestRunId
            ? {
                ...prev,
                infoBoardMode: res.mode,
                isUpdatingInfoBoard: false,
              }
            : prev,
        );
        return true;
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : 'Impossible de modifier le mode du tableau d’information.';
        setSession((prev) => {
          if (prev.history.runId !== requestRunId) {
            return prev;
          }
          if (prev.history.isCompleted) {
            return { ...prev, isUpdatingInfoBoard: false };
          }
          return {
            ...prev,
            isUpdatingInfoBoard: false,
            controlError: msg,
          };
        });
        return false;
      } finally {
        if (activeRunIdRef.current === requestRunId) {
          isUpdatingInfoBoardRef.current = false;
        }
      }
    },
    [backendBaseUrl],
  );

  const addCar = useCallback(async (): Promise<boolean> => {
    if (!isBackendRunningRef.current || isSpawningCarRef.current) {
      return false;
    }

    const requestRunId = activeRunIdRef.current;
    isSpawningCarRef.current = true;
    setSession((prev) => ({
      ...prev,
      isSpawningCar: true,
      controlError: null,
    }));

    try {
      await spawnSimulationCar({ baseUrl: backendBaseUrl });
      setSession((prev) =>
        prev.history.runId === requestRunId
          ? { ...prev, isSpawningCar: false }
          : prev,
      );
      return true;
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Impossible d’ajouter un véhicule.';
      setSession((prev) => {
        if (prev.history.runId !== requestRunId) {
          return prev;
        }
        if (prev.history.isCompleted) {
          return { ...prev, isSpawningCar: false };
        }
        return { ...prev, isSpawningCar: false, controlError: msg };
      });
      return false;
    } finally {
      if (activeRunIdRef.current === requestRunId) {
        isSpawningCarRef.current = false;
      }
    }
  }, [backendBaseUrl]);

  const runSelectionCommand = useCallback(
    async (
      command: () => Promise<unknown>,
      fallbackError: string,
    ): Promise<boolean> => {
      if (!isBackendRunningRef.current || isMutatingSelectionRef.current) {
        return false;
      }

      const requestRunId = activeRunIdRef.current;
      isMutatingSelectionRef.current = true;
      setSession((prev) => ({
        ...prev,
        isMutatingSelection: true,
        controlError: null,
      }));

      try {
        await command();
        setSession((prev) =>
          prev.history.runId === requestRunId
            ? { ...prev, isMutatingSelection: false }
            : prev,
        );
        return true;
      } catch (err) {
        const msg = err instanceof Error ? err.message : fallbackError;
        setSession((prev) => {
          if (prev.history.runId !== requestRunId) {
            return prev;
          }
          if (prev.history.isCompleted) {
            return { ...prev, isMutatingSelection: false };
          }
          return { ...prev, isMutatingSelection: false, controlError: msg };
        });
        return false;
      } finally {
        if (activeRunIdRef.current === requestRunId) {
          isMutatingSelectionRef.current = false;
        }
      }
    },
    [],
  );

  const removeCar = useCallback(
    (carId: string): Promise<boolean> =>
      runSelectionCommand(
        () => removeSimulationCar(carId, { baseUrl: backendBaseUrl }),
        'Impossible de supprimer le véhicule.',
      ),
    [backendBaseUrl, runSelectionCommand],
  );

  const changeStationBreakdown = useCallback(
    (stationId: string, broken: boolean): Promise<boolean> =>
      runSelectionCommand(
        () => setStationBreakdown(stationId, broken, { baseUrl: backendBaseUrl }),
        'Impossible de modifier l’état de panne de la station.',
      ),
    [backendBaseUrl, runSelectionCommand],
  );

  const toggleEdge = useCallback(
    (
      fromNodeId: string,
      toNodeId: string,
      disabled: boolean,
    ): Promise<boolean> =>
      runSelectionCommand(
        () =>
          toggleSimulationEdge(fromNodeId, toNodeId, disabled, {
            baseUrl: backendBaseUrl,
          }),
        'Impossible de modifier l’état de la voie.',
      ),
    [backendBaseUrl, runSelectionCommand],
  );

  const reconnectStream = useCallback(() => {
    const activeRun = session.activeRun;
    if (!activeRun || session.history.isCompleted) {
      return;
    }
    setSession((prev) => ({
      ...prev,
      streamStatus: 'connecting',
      streamError: null,
      streamClosedUnexpectedly: false,
      isBackendRunning: true,
    }));
    isBackendRunningRef.current = true;
    attachStream(activeRun.runId, {
      url: getSimulationEventsUrl(backendBaseUrl),
      closeOnCompleted: true,
    });
  }, [session.activeRun, session.history.isCompleted, backendBaseUrl, attachStream]);

  const clearStartError = useCallback(() => setStartError(null), []);

  const connectBackendStream = useCallback(
    (options: ConnectBackendStreamOptions) => {
      const nextCounter = runCounterRef.current + 1;
      runCounterRef.current = nextCounter;
      const runId = options.runId ?? `backend-${nextCounter}`;

      setVisualPlaying(false);
      isBackendRunningRef.current = true;
      setSession((prev) => ({
        ...prev,
        history: resetSimulationHistory(
          runId,
          'backend',
          options.expectedSimulationId ?? null,
        ),
        streamStatus: 'connecting',
        streamError: null,
        streamClosedUnexpectedly: false,
        isBackendRunning: true,
        invalidMessageCount: 0,
        lastInvalidMessageError: null,
      }));

      attachStream(runId, options);
    },
    [attachStream],
  );

  const disconnectBackendStream = useCallback(() => {
    streamManagerRef.current?.disconnect();
    isBackendRunningRef.current = false;
    setSession((prev) => ({
      ...prev,
      streamStatus: 'closed',
      isBackendRunning: false,
    }));
  }, []);

  const ingestBackendResult = useCallback(
    (result: ResultatBackend, runId?: string) => {
      setSession((prev) => ({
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

  const updateHistory = useCallback(
    (updater: (history: SimulationHistoryState) => SimulationHistoryState) => {
      setSession((prev) => ({
        ...prev,
        history: updater(prev.history),
      }));
    },
    [],
  );

  // Contrôles de visualisation locale uniquement (actifs uniquement après la fin de la simulation)
  const play = useCallback(() => {
    if (isBackendRunningRef.current || !isCompletedRef.current) {
      return;
    }
    setSession((prev) => {
      const count = prev.history.entries.length;
      if (count <= 1) {
        return prev;
      }
      const idx = getViewedIndex(prev.history);
      if (idx >= count - 1) {
        return {
          ...prev,
          history: selectHistoryIndex(prev.history, 0),
        };
      }
      return prev;
    });
    setVisualPlaying(true);
  }, []);

  const pause = useCallback(() => {
    setVisualPlaying(false);
  }, []);

  const stepNext = useCallback(() => {
    if (isBackendRunningRef.current || !isCompletedRef.current) {
      return;
    }
    setVisualPlaying(false);
    updateHistory(stepHistoryNext);
  }, [updateHistory]);

  const reset = useCallback(() => {
    if (isBackendRunningRef.current || !isCompletedRef.current) {
      return;
    }
    setVisualPlaying(false);
    updateHistory((history) => selectHistoryIndex(history, 0));
  }, [updateHistory]);

  const setSpeed = useCallback((nextSpeed: PlaybackSpeedMs) => {
    setSpeedMsState(nextSpeed);
  }, []);

  const selectTick = useCallback(
    (tick: number) => {
      if (isBackendRunningRef.current || !isCompletedRef.current) {
        return;
      }
      setVisualPlaying(false);
      updateHistory((history) => selectHistoryTick(history, tick));
    },
    [updateHistory],
  );

  const selectIndex = useCallback(
    (index: number) => {
      if (isBackendRunningRef.current || !isCompletedRef.current) {
        return;
      }
      setVisualPlaying(false);
      updateHistory((history) => selectHistoryIndex(history, index));
    },
    [updateHistory],
  );

  const stepHistoryPrev = useCallback(() => {
    if (isBackendRunningRef.current || !isCompletedRef.current) {
      return;
    }
    setVisualPlaying(false);
    updateHistory(stepHistoryPrevious);
  }, [updateHistory]);

  const stepHistoryForward = useCallback(() => {
    if (isBackendRunningRef.current || !isCompletedRef.current) {
      return;
    }
    setVisualPlaying(false);
    updateHistory(stepHistoryNext);
  }, [updateHistory]);

  const followLatest = useCallback(() => {
    setVisualPlaying(false);
    updateHistory(followLatestHistory);
  }, [updateHistory]);

  const history = session.history;
  const currentResult = getViewedResult(history);
  const previousResult = getPreviousResultForViewed(history);
  const latestResult = getLatestResult(history);
  const viewedTick = getViewedTick(history);
  const latestTick = getLatestTick(history);
  const viewedIndex = getViewedIndex(history);
  const uniqueTicksCount = getUniqueTicksCount(history);
  const executedTicksCount = getExecutedTicksCount(history);
  const viewingLatest = isViewingLatest(history);

  const visualPlaybackStatus: PlaybackStatus = visualPlaying
    ? 'playing'
    : uniqueTicksCount <= 1
      ? 'ready'
      : viewedIndex >= uniqueTicksCount - 1
        ? 'finished'
        : 'paused';

  return {
    source: 'backend',
    activeRun: session.activeRun,
    isStarting,
    isBackendRunning: session.isBackendRunning,
    isEnginePaused: session.isEnginePaused,
    isUpdatingPause: session.isUpdatingPause,
    startError,
    engineTickIntervalMs: session.engineTickIntervalMs,
    isUpdatingSpeed: session.isUpdatingSpeed,
    infoBoardMode: session.infoBoardMode,
    isUpdatingInfoBoard: session.isUpdatingInfoBoard,
    isSpawningCar: session.isSpawningCar,
    isMutatingSelection: session.isMutatingSelection,
    controlError: session.controlError,
    streamStatus: session.streamStatus,
    streamError: session.streamError,
    streamClosedUnexpectedly: session.streamClosedUnexpectedly,
    invalidMessageCount: session.invalidMessageCount,
    lastInvalidMessageError: session.lastInvalidMessageError,

    currentResult,
    currentSnapshot: currentResult?.snapshot ?? null,
    previousSnapshot: previousResult?.snapshot ?? null,
    statistiques: currentResult?.statistiques ?? null,
    statistiquesCumulees: currentResult?.statistiquesCumulees ?? null,
    statistiquesVoitures: currentResult?.statistiquesVoitures ?? null,
    statistiquesStations: currentResult?.statistiquesStations ?? null,

    history,
    latestResult,
    viewedTick,
    latestTick,
    viewedIndex,
    uniqueTicksCount,
    executedTicksCount,
    messagesReceived: history.messagesReceived,
    isViewingLatest: viewingLatest,
    isCompleted: history.isCompleted,

    visualPlaybackStatus,
    speedMs,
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

    launchSimulation,
    toggleEnginePause,
    changeEngineSpeed,
    changeInfoBoardMode,
    addCar,
    removeCar,
    changeStationBreakdown,
    toggleEdge,
    reconnectStream,
    clearStartError,
    connectBackendStream,
    disconnectBackendStream,
    ingestBackendResult,
  };
}

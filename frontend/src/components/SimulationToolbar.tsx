import {
  DEFAULT_TICK_INTERVAL_MS,
  ENGINE_SPEED_OPTIONS,
} from '../services/simulationApi';
import type {
  ActiveInfoBoardMode,
  EngineTickIntervalMs,
} from '../services/simulationApi';
import { PLAYBACK_SPEEDS } from '../utils/snapshotPlayback';
import type {
  PlaybackSpeedMs,
  PlaybackStatus,
} from '../utils/snapshotPlayback';

const INFOBOARD_MODE_OPTIONS: readonly {
  value: ActiveInfoBoardMode;
  label: string;
}[] = [
  { value: 'perfect', label: 'Parfait (perfect)' },
  { value: 'delayed', label: 'Retardé (delayed)' },
  { value: 'noisy', label: 'Bruité (noisy)' },
  { value: 'relayed', label: 'Relayé (relayed)' },
];

interface SimulationToolbarProps {
  isBackendRunning?: boolean;
  isEnginePaused?: boolean;
  isUpdatingPause?: boolean;
  onToggleEnginePause?: () => void;
  engineTickIntervalMs?: EngineTickIntervalMs;
  isUpdatingSpeed?: boolean;
  onEngineSpeedChange?: (tickIntervalMs: EngineTickIntervalMs) => void;
  infoBoardMode?: ActiveInfoBoardMode;
  isUpdatingInfoBoard?: boolean;
  onInfoBoardModeChange?: (mode: ActiveInfoBoardMode) => void;
  isSpawningCar?: boolean;
  onAddCar?: () => void;
  available?: boolean;
  playbackStatus?: PlaybackStatus;
  viewedIndex?: number;
  uniqueTicksCount?: number;
  speedMs?: PlaybackSpeedMs;
  onPlay?: () => void;
  onPause?: () => void;
  onStepNext?: () => void;
  onReset?: () => void;
  onSpeedChange?: (speedMs: PlaybackSpeedMs) => void;
}

/**
 * Pendant l'exécution : contrôles en temps réel du moteur (pause/reprise, vitesse, InfoBoard, ajout de véhicule).
 * Après la fin : contrôle uniquement la visualisation locale de l'historique reçu.
 */
export function SimulationToolbar({
  isBackendRunning = false,
  isEnginePaused = false,
  isUpdatingPause = false,
  onToggleEnginePause,
  engineTickIntervalMs = DEFAULT_TICK_INTERVAL_MS,
  isUpdatingSpeed = false,
  onEngineSpeedChange,
  infoBoardMode = 'perfect',
  isUpdatingInfoBoard = false,
  onInfoBoardModeChange,
  isSpawningCar = false,
  onAddCar,
  available = false,
  playbackStatus = 'ready',
  viewedIndex = 0,
  uniqueTicksCount = 0,
  speedMs = 1000,
  onPlay,
  onPause,
  onStepNext,
  onReset,
  onSpeedChange,
}: SimulationToolbarProps) {
  if (isBackendRunning) {
    return (
      <div
        className="toolbar"
        role="region"
        aria-label="Contrôles de la simulation en cours"
      >
        <button
          type="button"
          className={isEnginePaused ? 'active' : undefined}
          disabled={!isBackendRunning || isUpdatingPause}
          title={
            isEnginePaused
              ? 'Reprendre l’exécution de la simulation'
              : 'Mettre en pause l’exécution de la simulation'
          }
          onClick={onToggleEnginePause}
        >
          {isEnginePaused ? 'Reprendre' : 'Pause'}
        </button>

        <label className="toolbar-speed">
          <span>Vitesse du moteur</span>
          <select
            disabled={isUpdatingSpeed}
            value={String(engineTickIntervalMs)}
            title="Modifier l’intervalle réel entre deux ticks (un tick reste une minute simulée ; 0 ms = vitesse maximale)"
            onChange={(e) =>
              onEngineSpeedChange?.(
                Number(e.target.value) as EngineTickIntervalMs,
              )
            }
          >
            {ENGINE_SPEED_OPTIONS.map((opt) => (
              <option key={opt.value} value={String(opt.value)}>
                {opt.label}
              </option>
            ))}
          </select>
        </label>

        <label className="toolbar-speed">
          <span>Tableau d’info</span>
          <select
            disabled={isUpdatingInfoBoard}
            value={infoBoardMode}
            title="Modifier le mode du tableau d’information en cours de simulation"
            onChange={(e) =>
              onInfoBoardModeChange?.(e.target.value as ActiveInfoBoardMode)
            }
          >
            {INFOBOARD_MODE_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </label>

        <button
          type="button"
          disabled={isSpawningCar}
          title="Ajouter un véhicule selon la configuration initiale de la simulation"
          onClick={onAddCar}
        >
          Ajouter un véhicule
        </button>
      </div>
    );
  }

  const hasMultipleTicks = available && uniqueTicksCount > 1;
  const isPlaying = hasMultipleTicks && playbackStatus === 'playing';
  const canStepNext =
    hasMultipleTicks && viewedIndex >= 0 && viewedIndex < uniqueTicksCount - 1;
  const canReset = available && uniqueTicksCount > 0 && (viewedIndex > 0 || isPlaying);

  return (
    <div
      className="toolbar"
      role="region"
      aria-label="Contrôles de visualisation locale"
    >
      <button
        type="button"
        className={isPlaying ? 'active' : undefined}
        disabled={!hasMultipleTicks}
        title={
          isPlaying
            ? 'Mettre en pause la relecture visuelle locale'
            : 'Relire localement les ticks reçus'
        }
        onClick={isPlaying ? onPause : onPlay}
      >
        {isPlaying ? 'Ⅱ Pause' : '▶ Lire'}
      </button>

      <button
        type="button"
        disabled={!canStepNext}
        title="Avancer d’un tick dans la visualisation locale"
        onClick={onStepNext}
      >
        Tick suivant
      </button>

      <button
        type="button"
        disabled={!canReset}
        title="Revenir au premier tick dans la visualisation locale (sans effacer l’historique)"
        onClick={onReset}
      >
        Réinitialiser
      </button>

      <label className="toolbar-speed">
        <span>Vitesse de lecture</span>
        <select
          disabled={!hasMultipleTicks}
          value={String(speedMs)}
          title="Modifier la cadence de relecture visuelle locale"
          onChange={(e) =>
            onSpeedChange?.(Number(e.target.value) as PlaybackSpeedMs)
          }
        >
          {PLAYBACK_SPEEDS.map((opt) => (
            <option key={opt.value} value={String(opt.value)}>
              {opt.label}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}

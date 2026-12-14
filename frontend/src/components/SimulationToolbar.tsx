import { PLAYBACK_SPEEDS } from '../utils/snapshotPlayback';
import type {
  PlaybackSpeedMs,
  PlaybackStatus,
} from '../utils/snapshotPlayback';

interface SimulationToolbarProps {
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
 * Contrôles de visualisation locale sur l'historique reçu.
 * Ne pilote jamais le moteur Go ni l'interruption de la réception SSE.
 */
export function SimulationToolbar({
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
            ? 'Mettre en pause la relecture visuelle locale (sans interrompre le moteur ni le flux SSE)'
            : 'Relire localement les ticks reçus (sans incidence sur l’exécution du moteur)'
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

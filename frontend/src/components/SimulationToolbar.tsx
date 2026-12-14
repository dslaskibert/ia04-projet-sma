import type { SimulationDataSource } from '../types';
import { PLAYBACK_SPEEDS } from '../utils/snapshotPlayback';
import type {
  PlaybackSpeedMs,
  PlaybackStatus,
} from '../utils/snapshotPlayback';

interface SimulationToolbarProps {
  source?: SimulationDataSource;
  available?: boolean;
  playbackStatus?: PlaybackStatus;
  currentIndex?: number;
  totalSnapshots?: number;
  speedMs?: PlaybackSpeedMs;
  onPlay?: () => void;
  onPause?: () => void;
  onStepNext?: () => void;
  onReset?: () => void;
  onSpeedChange?: (speedMs: PlaybackSpeedMs) => void;
}

export function SimulationToolbar({
  source = 'demo',
  available = false,
  playbackStatus = 'ready',
  currentIndex = 0,
  totalSnapshots = 0,
  speedMs = 1000,
  onPlay,
  onPause,
  onStepNext,
  onReset,
  onSpeedChange,
}: SimulationToolbarProps) {
  const isDemo = source === 'demo';
  const isPlaying = isDemo && available && playbackStatus === 'playing';
  const isAtEnd =
    !isDemo ||
    !available ||
    totalSnapshots === 0 ||
    currentIndex >= totalSnapshots - 1 ||
    playbackStatus === 'finished';

  return (
    <div className="toolbar" role="region" aria-label="Contrôles de simulation">
      <button
        type="button"
        className={isPlaying ? 'active' : undefined}
        disabled={!isDemo || !available}
        title={
          !isDemo
            ? 'La lecture est pilotée par le flux temps réel du backend'
            : isPlaying
              ? 'Mettre en pause la lecture locale des snapshots'
              : 'Lancer ou reprendre la lecture locale des snapshots de démonstration'
        }
        onClick={isPlaying ? onPause : onPlay}
      >
        {isPlaying ? 'Ⅱ Pause' : '▶ Lire'}
      </button>

      <button
        type="button"
        disabled={isAtEnd}
        title="Avancer au snapshot suivant de la démonstration"
        onClick={onStepNext}
      >
        Tick suivant
      </button>

      <button
        type="button"
        disabled={!isDemo || !available || (currentIndex === 0 && !isPlaying)}
        title="Réinitialiser l’historique et revenir au premier snapshot de la démonstration"
        onClick={onReset}
      >
        Réinitialiser
      </button>

      <label className="toolbar-speed">
        <span>Vitesse de lecture</span>
        <select
          disabled={!isDemo || !available}
          value={String(speedMs)}
          title="Modifier la cadence de lecture locale"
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

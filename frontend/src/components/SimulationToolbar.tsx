import type { SimulationDataSource, SimulationStatus } from '../types';
import type { StreamConnectionStatus } from '../services/simulationStream';
import { PLAYBACK_SPEEDS } from '../utils/snapshotPlayback';
import type {
  PlaybackSpeedMs,
  PlaybackStatus,
} from '../utils/snapshotPlayback';

interface SimulationToolbarProps {
  source?: SimulationDataSource;
  streamStatus?: StreamConnectionStatus;
  available?: boolean;
  tick?: number | null;
  latestTick?: number | null;
  isViewingLatest?: boolean;
  simulationStatus?: SimulationStatus | null;
  playbackStatus?: PlaybackStatus;
  currentIndex?: number;
  totalSnapshots?: number;
  speedMs?: PlaybackSpeedMs;
  unavailableReason?: string | null;
  onPlay?: () => void;
  onPause?: () => void;
  onStepNext?: () => void;
  onReset?: () => void;
  onSpeedChange?: (speedMs: PlaybackSpeedMs) => void;
}

function getStatusText(
  source: SimulationDataSource,
  streamStatus: StreamConnectionStatus,
  available: boolean,
  playbackStatus: PlaybackStatus,
  simulationStatus: SimulationStatus | null,
  unavailableReason: string | null,
): string {
  if (source === 'backend') {
    if (simulationStatus === 'completed') {
      return 'Simulation backend terminée';
    }
    if (streamStatus === 'open') {
      return 'Flux backend connecté';
    }
    if (streamStatus === 'connecting') {
      return 'Connexion au flux backend…';
    }
    if (streamStatus === 'error') {
      return unavailableReason ?? 'Erreur de connexion au backend';
    }
    return 'Flux backend fermé';
  }
  if (!available) {
    return unavailableReason ?? 'Démonstration indisponible';
  }
  if (simulationStatus === 'completed' || playbackStatus === 'finished') {
    return 'Démonstration terminée';
  }
  if (playbackStatus === 'playing') {
    return 'Lecture locale en cours';
  }
  if (playbackStatus === 'paused') {
    return 'Lecture locale en pause';
  }
  return 'Démo prête (moteur non connecté)';
}

export function SimulationToolbar({
  source = 'demo',
  streamStatus = 'idle',
  available = false,
  tick = null,
  latestTick = null,
  isViewingLatest = true,
  simulationStatus = null,
  playbackStatus = 'ready',
  currentIndex = 0,
  totalSnapshots = 0,
  speedMs = 1000,
  unavailableReason = null,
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

  const tickText =
    tick === null
      ? 'Tick —'
      : !isViewingLatest && latestTick !== null
        ? `Tick ${tick} / ${latestTick} · ${tick} min`
        : `Tick ${tick} · ${tick} min`;

  const statusText = getStatusText(
    source,
    streamStatus,
    available,
    playbackStatus,
    simulationStatus,
    unavailableReason,
  );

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

      <span className="toolbar-spacer" />
      <b className="toolbar-tick">{tickText}</b>
      <span className="toolbar-status">{statusText}</span>
    </div>
  );
}

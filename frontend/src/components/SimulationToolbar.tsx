import type { SimulationStatus } from '../types';

const STATUS_LABELS: Record<SimulationStatus, string> = {
  idle: 'En attente',
  running: 'En cours',
  paused: 'En pause',
  stopped: 'Interrompue',
  completed: 'Terminée',
};

interface SimulationToolbarProps {
  tick?: number | null;
  status?: SimulationStatus | null;
}

export function SimulationToolbar({
  tick = null,
  status = null,
}: SimulationToolbarProps) {
  const unavailableHint =
    'Contrôle réservé aux étapes ultérieures (simulation non connectée)';

  const tickText =
    tick === null ? 'Tick —' : `Tick ${tick} · ${tick} min`;
  const statusText =
    status === null ? 'Non connectée' : STATUS_LABELS[status];

  return (
    <div className="toolbar" role="region" aria-label="Contrôles de simulation">
      <button type="button" disabled title={unavailableHint}>
        ▶ Lire
      </button>
      <button type="button" disabled title={unavailableHint}>
        Tick suivant
      </button>
      <button type="button" disabled title={unavailableHint}>
        Réinitialiser
      </button>
      <label className="toolbar-speed">
        <span>Vitesse de lecture</span>
        <select disabled defaultValue="1000" title={unavailableHint}>
          <option value="1000">1×</option>
          <option value="500">2×</option>
          <option value="200">5×</option>
        </select>
      </label>
      <span className="toolbar-spacer" />
      <b className="toolbar-tick">{tickText}</b>
      <span className="toolbar-status">{statusText}</span>
    </div>
  );
}

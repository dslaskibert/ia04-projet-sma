import type { CarState, StatistiquesVoiture } from '../types';
import {
  CAR_STATUS_LABELS,
  CAR_STRATEGY_LABELS,
  computeBatteryPercent,
  formatDecimalFr,
  formatOptionalId,
} from '../utils/agentInspection';
import { CAR_STATUS_COLORS } from '../utils/agentRenderer';

interface CarInspectorProps {
  car: CarState;
  stats?: StatistiquesVoiture | null;
  onSelectStation?: (stationId: string) => void;
  onClose: () => void;
}

const UNAVAILABLE_LABEL = 'Indisponible';

export function CarInspector({
  car,
  stats = null,
  onSelectStation,
  onClose,
}: CarInspectorProps) {
  const batteryPercent = computeBatteryPercent(
    car.batteryKWh,
    car.batteryCapacityKWh,
  );
  const statusColor = CAR_STATUS_COLORS[car.status] ?? CAR_STATUS_COLORS.moving;
  const batteryBarColor =
    batteryPercent === null
      ? 'var(--color-border-control)'
      : batteryPercent <= 20
        ? 'var(--color-status-stranded)'
        : batteryPercent <= 45
          ? 'var(--color-status-queued)'
          : 'var(--color-status-charging)';

  const renderStationValue = (stationId: string) => {
    if (stationId.trim() === '') {
      return <b>{formatOptionalId(stationId)}</b>;
    }
    if (!onSelectStation) {
      return <b>{stationId}</b>;
    }
    return (
      <button
        type="button"
        className="inspector-link-btn"
        onClick={() => onSelectStation(stationId)}
      >
        {stationId}
      </button>
    );
  };

  return (
    <div className="inspector-card" aria-label={`Inspection du véhicule ${car.id}`}>
      <div className="inspector-header">
        <div>
          <strong className="inspector-title">{car.id}</strong>
          <span className="inspector-badge">
            <i
              className="status-dot"
              style={{ backgroundColor: statusColor }}
              aria-hidden="true"
            />
            {CAR_STATUS_LABELS[car.status]}
          </span>
        </div>
        <button
          type="button"
          className="btn-secondary-small"
          onClick={onClose}
          aria-label="Fermer l’inspection"
        >
          Fermer
        </button>
      </div>

      <div className="inspector-group">
        <h4>Batterie</h4>
        <div className="battery-gauge-header">
          <span>Niveau de charge</span>
          <b>
            {batteryPercent !== null
              ? `${Math.round(batteryPercent)} %`
              : UNAVAILABLE_LABEL}
          </b>
        </div>
        <div
          className="battery-gauge-track"
          role="progressbar"
          aria-label="Pourcentage de batterie"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={batteryPercent !== null ? Math.round(batteryPercent) : undefined}
        >
          <span
            className="battery-gauge-fill"
            style={{
              width: `${batteryPercent ?? 0}%`,
              backgroundColor: batteryBarColor,
            }}
          />
        </div>
        <div className="metric-row">
          <span>Batterie actuelle</span>
          <b>{formatDecimalFr(car.batteryKWh, 1)} kWh</b>
        </div>
        <div className="metric-row">
          <span>Capacité maximale</span>
          <b>{formatDecimalFr(car.batteryCapacityKWh, 1)} kWh</b>
        </div>
      </div>

      <div className="inspector-group">
        <h4>Trajet et localisation</h4>
        <div className="metric-row">
          <span>Position actuelle</span>
          <b>{car.position.nodeId}</b>
        </div>
        <div className="metric-row">
          <span>Origine</span>
          <b>{car.originNodeId}</b>
        </div>
        <div className="metric-row">
          <span>Destination</span>
          <b>{car.destinationNodeId}</b>
        </div>
        <div className="metric-row">
          <span>Stratégie</span>
          <b>{CAR_STRATEGY_LABELS[car.strategy] ?? car.strategy}</b>
        </div>
        <div className="metric-row">
          <span>Station cible</span>
          {renderStationValue(car.targetStationId)}
        </div>
        <div className="metric-row">
          <span>Station actuelle</span>
          {renderStationValue(car.currentStationId)}
        </div>
        <div className="metric-row">
          <span>Changements de station</span>
          <b>{car.stationChanges}</b>
        </div>
      </div>

      <div className="inspector-group">
        <h4>Temps et distance</h4>
        <div className="metric-row">
          <span>Distance parcourue</span>
          <b>{formatDecimalFr(car.distanceKm, 2)} km</b>
        </div>
        <div className="metric-row">
          <span>Temps en circulation</span>
          <b>{car.travelTimeMin} min</b>
        </div>
        <div className="metric-row">
          <span>Temps d’attente</span>
          <b>{car.waitingTimeMin} min</b>
        </div>
        <div className="metric-row">
          <span>Temps de charge</span>
          <b>{car.chargingTimeMin} min</b>
        </div>
      </div>

      <div className="inspector-group">
        <h4>Statistiques individuelles (backend)</h4>
        <div className="metric-row">
          <span>Batterie minimale</span>
          <b className={stats ? undefined : 'metric-unavailable'}>
            {stats
              ? `${formatDecimalFr(stats.BatterieMinimum, 1)} kWh`
              : UNAVAILABLE_LABEL}
          </b>
        </div>
        <div className="metric-row">
          <span>Batterie moyenne</span>
          <b className={stats ? undefined : 'metric-unavailable'}>
            {stats
              ? `${formatDecimalFr(stats.BatterieMoyenne, 1)} kWh`
              : UNAVAILABLE_LABEL}
          </b>
        </div>
        <div className="metric-row">
          <span>Pannes de batterie</span>
          <b className={stats ? undefined : 'metric-unavailable'}>
            {stats ? stats.NombrePannesBatterie : UNAVAILABLE_LABEL}
          </b>
        </div>
        {!stats && (
          <p className="hint inspector-note">
            Indicateurs cumulés calculés par le backend (non connecté).
          </p>
        )}
      </div>
    </div>
  );
}

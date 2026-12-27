import type { CarState, StatistiquesVoiture } from '../types';
import {
  CAR_STATUS_LABELS,
  CAR_STRATEGY_LABELS,
  computeBatteryPercent,
  formatOptionalId,
} from '../utils/agentInspection';
import { CAR_STATUS_COLORS } from '../utils/agentRenderer';
import {
  formatIntegerFr,
  formatKm,
  formatKWh,
  formatMinutes,
  UNAVAILABLE_LABEL,
} from '../utils/statsFormatting';

interface CarInspectorProps {
  car: CarState;
  stats?: StatistiquesVoiture | null;
  canControl?: boolean;
  isActionPending?: boolean;
  onRemoveCar?: (carId: string) => void;
  onSelectStation?: (stationId: string) => void;
  onClose: () => void;
}

export function CarInspector({
  car,
  stats = null,
  canControl = false,
  isActionPending = false,
  onRemoveCar,
  onSelectStation,
  onClose,
}: CarInspectorProps) {
  const batteryCurrentKWh = stats ? stats.BatterieActuelle : car.batteryKWh;
  const distanceKm = stats ? stats.DistanceParcourue : car.distanceKm;
  const waitingTimeMin = stats ? stats.TempsAttente : car.waitingTimeMin;
  const chargingTimeMin = stats ? stats.TempsCharge : car.chargingTimeMin;

  const batteryPercent = computeBatteryPercent(
    batteryCurrentKWh,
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

  const isRemovalBlocked =
    car.status === 'queued' || car.status === 'charging';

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

      {canControl && onRemoveCar && (
        <div className="inspector-group">
          <h4>Actions en cours de simulation</h4>
          <div className="inspector-actions">
            <button
              type="button"
              className="btn-secondary-small btn-danger-small"
              disabled={isActionPending || isRemovalBlocked}
              onClick={() => onRemoveCar(car.id)}
            >
              Supprimer le véhicule
            </button>
          </div>
          {isRemovalBlocked && (
            <p className="hint inspector-note">
              {car.status === 'queued'
                ? 'Suppression indisponible tant que le véhicule est en file d’attente.'
                : 'Suppression indisponible tant que le véhicule est en charge.'}
            </p>
          )}
        </div>
      )}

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
          <b>{formatKWh(batteryCurrentKWh, 1)}</b>
        </div>
        <div className="metric-row">
          <span>Capacité maximale</span>
          <b>{formatKWh(car.batteryCapacityKWh, 1)}</b>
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
          <b>{formatIntegerFr(car.stationChanges)}</b>
        </div>
      </div>

      <div className="inspector-group">
        <h4>Temps et distance</h4>
        <div className="metric-row">
          <span>Distance parcourue</span>
          <b>{formatKm(distanceKm, 2)}</b>
        </div>
        <div className="metric-row">
          <span>Temps en circulation</span>
          <b>{formatMinutes(car.travelTimeMin)}</b>
        </div>
        <div className="metric-row">
          <span>Temps d’attente</span>
          <b>{formatMinutes(waitingTimeMin)}</b>
        </div>
        <div className="metric-row">
          <span>Temps de charge</span>
          <b>{formatMinutes(chargingTimeMin)}</b>
        </div>
      </div>

      <div className="inspector-group">
        <h4>Statistiques individuelles (backend)</h4>
        <div className="metric-row">
          <span>Batterie minimale</span>
          <b className={stats ? undefined : 'metric-unavailable'}>
            {stats ? formatKWh(stats.BatterieMinimum, 1) : UNAVAILABLE_LABEL}
          </b>
        </div>
        <div className="metric-row">
          <span>Batterie moyenne</span>
          <b className={stats ? undefined : 'metric-unavailable'}>
            {stats ? formatKWh(stats.BatterieMoyenne, 1) : UNAVAILABLE_LABEL}
          </b>
        </div>
        <div className="metric-row">
          <span>Pannes de batterie</span>
          <b className={stats ? undefined : 'metric-unavailable'}>
            {stats
              ? formatIntegerFr(stats.NombrePannesBatterie)
              : UNAVAILABLE_LABEL}
          </b>
        </div>
        {!stats && (
          <p className="hint inspector-note">
            Indicateurs cumulés calculés par le backend (indisponibles pour
            cette séquence).
          </p>
        )}
      </div>
    </div>
  );
}

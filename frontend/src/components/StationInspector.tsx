import type { StationState, StatistiquesStation } from '../types';
import {
  PUMP_STATUS_LABELS,
  STATION_STATUS_LABELS,
} from '../utils/agentInspection';
import { PUMP_STATUS_COLORS } from '../utils/agentRenderer';
import {
  formatDecimalFr,
  formatEuros,
  formatIntegerFr,
  formatKWh,
  formatMinutes,
  formatPercentFromRatio,
  formatPricePerKWh,
  UNAVAILABLE_LABEL,
} from '../utils/statsFormatting';

interface StationInspectorProps {
  station: StationState;
  stats?: StatistiquesStation | null;
  canControl?: boolean;
  isActionPending?: boolean;
  onSetStationBreakdown?: (stationId: string, broken: boolean) => void;
  onSelectCar?: (carId: string) => void;
  onClose: () => void;
}

export function StationInspector({
  station,
  stats = null,
  canControl = false,
  isActionPending = false,
  onSetStationBreakdown,
  onSelectCar,
  onClose,
}: StationInspectorProps) {
  const isOutOfService = station.status === 'out_of_service';
  const hasWorkingPump = station.pumps.some((pump) => pump.status !== 'broken');
  const hasBrokenPump = station.pumps.some((pump) => pump.status === 'broken');
  const canBreak = !isOutOfService || hasWorkingPump;
  const canRepair = isOutOfService || hasBrokenPump;
  const pumpsCount = stats ? stats.NombreBornes : station.pumps.length;
  const queueLength = stats ? stats.TailleFile : station.queueCarIds.length;
  const servedCars = stats ? stats.NombreVoituresServies : station.servedCars;
  const energySoldKWh = stats ? stats.EnergieFournie : station.energySoldKWh;

  const renderCarRef = (carId: string) => {
    if (!onSelectCar) {
      return <b>{carId}</b>;
    }
    return (
      <button
        type="button"
        className="inspector-link-btn"
        onClick={() => onSelectCar(carId)}
      >
        {carId}
      </button>
    );
  };

  return (
    <div
      className="inspector-card"
      aria-label={`Inspection de la station ${station.id}`}
    >
      <div className="inspector-header">
        <div>
          <strong className="inspector-title">{station.id}</strong>
          <span
            className={`inspector-badge${isOutOfService ? ' inspector-badge-danger' : ''}`}
          >
            <i
              className="status-dot"
              style={{
                backgroundColor: isOutOfService
                  ? 'var(--color-status-stranded)'
                  : 'var(--color-status-charging)',
              }}
              aria-hidden="true"
            />
            {STATION_STATUS_LABELS[station.status] ?? station.status}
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

      {canControl && onSetStationBreakdown && (
        <div className="inspector-group">
          <h4>Actions en cours de simulation</h4>
          <div className="inspector-actions">
            <button
              type="button"
              className="btn-secondary-small btn-danger-small"
              disabled={isActionPending || !canBreak}
              onClick={() => onSetStationBreakdown(station.id, true)}
            >
              Mettre en panne
            </button>
            <button
              type="button"
              className="btn-secondary-small"
              disabled={isActionPending || !canRepair}
              onClick={() => onSetStationBreakdown(station.id, false)}
            >
              Réparer
            </button>
          </div>
        </div>
      )}

      <div className="inspector-group">
        <h4>Informations générales</h4>
        <div className="metric-row">
          <span>Position (nœud)</span>
          <b>{station.nodeId}</b>
        </div>
        <div className="metric-row">
          <span>Prix actuel</span>
          <b>{formatPricePerKWh(station.pricePerKWh, 2)}</b>
        </div>
        <div className="metric-row">
          <span>Nombre de bornes</span>
          <b>{formatIntegerFr(pumpsCount)}</b>
        </div>
      </div>

      <div className="inspector-group">
        <h4>Bornes de recharge</h4>
        {station.pumps.length === 0 ? (
          <p className="hint">Aucune borne déclarée.</p>
        ) : (
          <ul className="pump-list">
            {station.pumps.map((pump) => (
              <li
                key={pump.id}
                className={`pump-item pump-item-${pump.status}`}
              >
                <div className="pump-item-main">
                  <span className="pump-id">
                    <i
                      className="status-dot"
                      style={{ backgroundColor: PUMP_STATUS_COLORS[pump.status] }}
                      aria-hidden="true"
                    />
                    <strong>{pump.id}</strong>
                  </span>
                  <span className={`pump-status-pill pump-status-${pump.status}`}>
                    {PUMP_STATUS_LABELS[pump.status] ?? pump.status}
                  </span>
                </div>
                <div className="pump-item-meta">
                  <span>{formatDecimalFr(pump.powerKW, 0)} kW</span>
                  <span>
                    {pump.carId !== '' ? renderCarRef(pump.carId) : 'Libre'}
                  </span>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="inspector-group">
        <h4>File d’attente ({formatIntegerFr(queueLength)})</h4>
        {station.queueCarIds.length === 0 ? (
          <p className="hint inspector-note">Aucun véhicule en attente.</p>
        ) : (
          <ol className="queue-list">
            {station.queueCarIds.map((carId) => (
              <li key={carId}>{renderCarRef(carId)}</li>
            ))}
          </ol>
        )}
      </div>

      <div className="inspector-group">
        <h4>Activité et recettes</h4>
        <div className="metric-row">
          <span>Véhicules servis</span>
          <b>{formatIntegerFr(servedCars)}</b>
        </div>
        <div className="metric-row">
          <span>Énergie fournie</span>
          <b>{formatKWh(energySoldKWh, 2)}</b>
        </div>
        <div className="metric-row">
          <span>Recettes cumulées</span>
          <b>{formatEuros(station.revenue, 2)}</b>
        </div>
        <div className="metric-row">
          <span>Attente cumulée</span>
          <b>{formatMinutes(station.totalWaitingMin)}</b>
        </div>
        <div className="metric-row">
          <span>Attentes terminées</span>
          <b>{formatIntegerFr(station.completedWaits)}</b>
        </div>
      </div>

      <div className="inspector-group">
        <h4>Statistiques individuelles (backend)</h4>
        <div className="metric-row">
          <span>Bornes occupées</span>
          <b className={stats ? undefined : 'metric-unavailable'}>
            {stats ? formatIntegerFr(stats.BornesOccupees) : UNAVAILABLE_LABEL}
          </b>
        </div>
        <div className="metric-row">
          <span>Bornes disponibles</span>
          <b className={stats ? undefined : 'metric-unavailable'}>
            {stats
              ? formatIntegerFr(stats.BornesDisponibles)
              : UNAVAILABLE_LABEL}
          </b>
        </div>
        <div className="metric-row">
          <span>Taux d’occupation</span>
          <b className={stats ? undefined : 'metric-unavailable'}>
            {stats
              ? formatPercentFromRatio(stats.TauxOccupation, 1)
              : UNAVAILABLE_LABEL}
          </b>
        </div>
        <div className="metric-row">
          <span>Occupation moy. / max</span>
          <b className={stats ? undefined : 'metric-unavailable'}>
            {stats
              ? `${formatPercentFromRatio(stats.TauxOccupationMoyen, 1)} / ${formatPercentFromRatio(stats.TauxOccupationMaximal, 1)}`
              : UNAVAILABLE_LABEL}
          </b>
        </div>
        <div className="metric-row">
          <span>File moy. / max</span>
          <b className={stats ? undefined : 'metric-unavailable'}>
            {stats
              ? `${formatDecimalFr(stats.TailleMoyenneFile, 1)} / ${formatIntegerFr(stats.TailleMaximaleFile)}`
              : UNAVAILABLE_LABEL}
          </b>
        </div>
        <div className="metric-row">
          <span>Attente moyenne</span>
          <b className={stats ? undefined : 'metric-unavailable'}>
            {stats
              ? formatMinutes(stats.TempsMoyenAttente, 1)
              : UNAVAILABLE_LABEL}
          </b>
        </div>
        <div className="metric-row">
          <span>Saturation (durée / ép.)</span>
          <b className={stats ? undefined : 'metric-unavailable'}>
            {stats
              ? `${formatMinutes(stats.TempsTotalSaturation)} (${formatIntegerFr(stats.NombreEpisodesSaturation)})`
              : UNAVAILABLE_LABEL}
          </b>
        </div>
        {!stats && (
          <p className="hint inspector-note">
            Indicateurs calculés par le backend (indisponibles pour cette
            séquence).
          </p>
        )}
      </div>
    </div>
  );
}

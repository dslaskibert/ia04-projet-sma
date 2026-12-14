import type { BatterieExtreme, Statistiques } from '../types';
import {
  EMPTY_DASH,
  formatDecimalFr,
  formatIntegerFr,
  formatKWh,
  formatPercentFromRatio,
} from '../utils/statsFormatting';
import { CAR_STATUS_ITEMS } from './carStatusMeta';

interface InstantaneousStatsSectionProps {
  statistiques: Statistiques | null;
  onSelectCar?: (carId: string) => void;
}

export function InstantaneousStatsSection({
  statistiques,
  onSelectCar,
}: InstantaneousStatsSectionProps) {
  const totalCars = statistiques?.NombreVoitures ?? 0;

  const renderBatteryExtreme = (extreme: BatterieExtreme | null) => {
    if (!statistiques || !extreme) {
      return <b>{EMPTY_DASH}</b>;
    }
    if (totalCars === 0 || extreme.ID.trim() === '') {
      return <b className="metric-unavailable">Aucun véhicule</b>;
    }

    const formattedValue = formatKWh(extreme.Batterie, 1);
    if (!onSelectCar) {
      return (
        <b>
          {formattedValue} · {extreme.ID}
        </b>
      );
    }

    return (
      <span className="metric-extreme-value">
        <b>{formattedValue}</b>
        <span aria-hidden="true">·</span>
        <button
          type="button"
          className="inspector-link-btn"
          title={`Inspecter le véhicule ${extreme.ID}`}
          onClick={() => onSelectCar(extreme.ID)}
        >
          {extreme.ID}
        </button>
      </span>
    );
  };

  return (
    <div className="stats-section" aria-label="Statistiques instantanées">
      <h3>Véhicules</h3>
      <div className="status-bar" aria-hidden="true">
        {statistiques && totalCars > 0
          ? CAR_STATUS_ITEMS.map((item) => {
              const count = statistiques[item.statKey];
              const widthPercent = (100 * count) / totalCars;

              return (
                <span
                  key={item.status}
                  style={{
                    width: `${widthPercent}%`,
                    backgroundColor: item.colorVar,
                  }}
                />
              );
            })
          : null}
      </div>

      <div>
        {CAR_STATUS_ITEMS.map((item) => (
          <div className="metric-row" key={item.status}>
            <span>
              <i
                className="status-dot"
                style={{ backgroundColor: item.colorVar }}
                aria-hidden="true"
              />
              {item.label}
            </span>
            <b>
              {statistiques
                ? formatIntegerFr(statistiques[item.statKey])
                : EMPTY_DASH}
            </b>
          </div>
        ))}
      </div>

      <h3>Batteries</h3>
      <div>
        <div className="metric-row">
          <span>Moyenne</span>
          <b>
            {statistiques && totalCars > 0
              ? formatKWh(statistiques.BatterieMoyenne, 1)
              : statistiques
                ? 'Aucun véhicule'
                : EMPTY_DASH}
          </b>
        </div>
        <div className="metric-row">
          <span>Minimum</span>
          {renderBatteryExtreme(statistiques?.BatterieMinimum ?? null)}
        </div>
        <div className="metric-row">
          <span>Maximum</span>
          {renderBatteryExtreme(statistiques?.BatterieMaximum ?? null)}
        </div>
      </div>

      <h3>Stations et bornes</h3>
      <div>
        <div className="metric-row">
          <span>Stations disponibles</span>
          <b>
            {statistiques
              ? formatIntegerFr(statistiques.StationsDisponibles)
              : EMPTY_DASH}
          </b>
        </div>
        <div className="metric-row">
          <span>Stations saturées</span>
          <b>
            {statistiques
              ? formatIntegerFr(statistiques.StationsSaturees)
              : EMPTY_DASH}
          </b>
        </div>
        <div className="metric-row">
          <span>Bornes occupées</span>
          <b>
            {statistiques
              ? formatIntegerFr(statistiques.BornesOccupees)
              : EMPTY_DASH}
          </b>
        </div>
        <div className="metric-row">
          <span>Bornes disponibles</span>
          <b>
            {statistiques
              ? formatIntegerFr(statistiques.BornesDisponibles)
              : EMPTY_DASH}
          </b>
        </div>
        <div className="metric-row">
          <span>Taux d’occupation</span>
          <b>
            {statistiques
              ? formatPercentFromRatio(statistiques.TauxOccupation, 1)
              : EMPTY_DASH}
          </b>
        </div>
      </div>

      <h3>Files d’attente</h3>
      <div>
        <div className="metric-row">
          <span>Total</span>
          <b>
            {statistiques
              ? formatIntegerFr(statistiques.TailleTotaleFiles)
              : EMPTY_DASH}
          </b>
        </div>
        <div className="metric-row">
          <span>Moyenne par station</span>
          <b>
            {statistiques
              ? formatDecimalFr(statistiques.TailleMoyenneFiles, 1)
              : EMPTY_DASH}
          </b>
        </div>
        <div className="metric-row">
          <span>Maximum</span>
          <b>
            {statistiques
              ? formatIntegerFr(statistiques.TailleMaximaleFile)
              : EMPTY_DASH}
          </b>
        </div>
      </div>
    </div>
  );
}

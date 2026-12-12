import type { Statistiques } from '../types';
import { CAR_STATUS_ITEMS } from './carStatusMeta';

interface StatsPanelProps {
  statistiques?: Statistiques | null;
}

const EMPTY_VALUE = '—';

function formatBattery(value: number): string {
  return `${value.toFixed(1)} kWh`;
}

export function StatsPanel({ statistiques = null }: StatsPanelProps) {
  const totalCars = statistiques?.NombreVoitures ?? 0;

  return (
    <section aria-label="Statistiques de la simulation">
      <h2>État de la simulation</h2>

      <div className="stats-summary">
        <div>
          <div className="stats-big">
            {statistiques ? statistiques.NombreVoitures : EMPTY_VALUE}
          </div>
          <small>Véhicules</small>
        </div>
        <div>
          <div className="stats-big">
            {statistiques ? statistiques.NombreStations : EMPTY_VALUE}
          </div>
          <small>Stations</small>
        </div>
      </div>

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
            <b>{statistiques ? statistiques[item.statKey] : EMPTY_VALUE}</b>
          </div>
        ))}
      </div>

      <h3>Batteries</h3>
      <div>
        <div className="metric-row">
          <span>Moyenne</span>
          <b>
            {statistiques
              ? formatBattery(statistiques.BatterieMoyenne)
              : EMPTY_VALUE}
          </b>
        </div>
        <div className="metric-row">
          <span>Minimum</span>
          <b>
            {statistiques
              ? `${formatBattery(statistiques.BatterieMinimum.Batterie)} · ${statistiques.BatterieMinimum.ID}`
              : EMPTY_VALUE}
          </b>
        </div>
        <div className="metric-row">
          <span>Maximum</span>
          <b>
            {statistiques
              ? `${formatBattery(statistiques.BatterieMaximum.Batterie)} · ${statistiques.BatterieMaximum.ID}`
              : EMPTY_VALUE}
          </b>
        </div>
      </div>

      <h3>Occupation des stations</h3>
      <div>
        <div className="metric-row">
          <span>Stations disponibles</span>
          <b>
            {statistiques ? statistiques.StationsDisponibles : EMPTY_VALUE}
          </b>
        </div>
        <div className="metric-row">
          <span>Stations saturées</span>
          <b>{statistiques ? statistiques.StationsSaturees : EMPTY_VALUE}</b>
        </div>
        <div className="metric-row">
          <span>Bornes occupées</span>
          <b>{statistiques ? statistiques.BornesOccupees : EMPTY_VALUE}</b>
        </div>
        <div className="metric-row">
          <span>Bornes disponibles</span>
          <b>{statistiques ? statistiques.BornesDisponibles : EMPTY_VALUE}</b>
        </div>
        <div className="metric-row">
          <span>Taux d’occupation</span>
          <b>
            {statistiques
              ? `${(statistiques.TauxOccupation * 100).toFixed(1)} %`
              : EMPTY_VALUE}
          </b>
        </div>
      </div>

      <h3>Files d’attente</h3>
      <div>
        <div className="metric-row">
          <span>Total</span>
          <b>{statistiques ? statistiques.TailleTotaleFiles : EMPTY_VALUE}</b>
        </div>
        <div className="metric-row">
          <span>Moyenne par station</span>
          <b>
            {statistiques
              ? statistiques.TailleMoyenneFiles.toFixed(1)
              : EMPTY_VALUE}
          </b>
        </div>
        <div className="metric-row">
          <span>Maximum</span>
          <b>{statistiques ? statistiques.TailleMaximaleFile : EMPTY_VALUE}</b>
        </div>
      </div>
    </section>
  );
}

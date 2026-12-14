import { useMemo, useState } from 'react';
import type { StatistiquesStation } from '../../types';
import {
  buildStationComparisonCharts,
  sortStationStats,
} from '../../utils/resultsData';
import type { SortDirection, StationSortKey } from '../../utils/resultsData';
import {
  formatDecimalFr,
  formatIntegerFr,
  formatKWh,
  formatMinutes,
  formatPercentFromRatio,
} from '../../utils/statsFormatting';
import { SimpleBarChart } from '../charts/SimpleBarChart';

interface StationComparisonSectionProps {
  stations: readonly StatistiquesStation[] | null;
  selectedStationId?: string | null;
  onSelectStation?: (stationId: string) => void;
}

const STATION_COLUMNS: readonly {
  key: StationSortKey;
  label: string;
  align?: 'left' | 'right';
}[] = [
  { key: 'ID', label: 'Station', align: 'left' },
  { key: 'NombreBornes', label: 'Bornes', align: 'right' },
  { key: 'BornesOccupees', label: 'Occup.', align: 'right' },
  { key: 'BornesDisponibles', label: 'Dispo.', align: 'right' },
  { key: 'TauxOccupation', label: 'Occup. (%)', align: 'right' },
  { key: 'TauxOccupationMoyen', label: 'Occup. moy. (%)', align: 'right' },
  { key: 'TauxOccupationMaximal', label: 'Occup. max (%)', align: 'right' },
  { key: 'TailleFile', label: 'File', align: 'right' },
  { key: 'TailleMoyenneFile', label: 'File moy.', align: 'right' },
  { key: 'TailleMaximaleFile', label: 'File max', align: 'right' },
  { key: 'NombreVoituresServies', label: 'Servis', align: 'right' },
  { key: 'TempsMoyenAttente', label: 'Attente moy.', align: 'right' },
  { key: 'TempsTotalSaturation', label: 'Saturation', align: 'right' },
  { key: 'NombreEpisodesSaturation', label: 'Ép. sat.', align: 'right' },
  { key: 'EnergieFournie', label: 'Énergie', align: 'right' },
];

export function StationComparisonSection({
  stations,
  selectedStationId = null,
  onSelectStation,
}: StationComparisonSectionProps) {
  const [sortKey, setSortKey] = useState<StationSortKey>('ID');
  const [sortDirection, setSortDirection] = useState<SortDirection>('asc');

  const barData = useMemo(
    () => buildStationComparisonCharts(stations),
    [stations],
  );

  const sortedStations = useMemo(
    () => (stations ? sortStationStats(stations, sortKey, sortDirection) : []),
    [stations, sortKey, sortDirection],
  );

  const handleSort = (key: StationSortKey) => {
    if (key === sortKey) {
      setSortDirection((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDirection(key === 'ID' ? 'asc' : 'desc');
    }
  };

  if (!stations || stations.length === 0) {
    return (
      <section className="results-section" aria-label="Comparaison des stations">
        <h3>Comparaison entre stations</h3>
        <p className="hint">
          Aucune statistique individuelle de station disponible.
        </p>
      </section>
    );
  }

  return (
    <section className="results-section" aria-label="Comparaison des stations">
      <h3>Comparaison entre stations</h3>

      <div className="charts-grid">
        <SimpleBarChart
          title="Taux moyen d’occupation"
          unit="%"
          data={barData.averageOccupancy}
          color="#38845b"
          yMax={100}
          decimals={1}
          onSelectBar={onSelectStation}
        />
        <SimpleBarChart
          title="Temps moyen d’attente"
          unit="min"
          data={barData.averageWaitTime}
          color="#775b9b"
          decimals={1}
          onSelectBar={onSelectStation}
        />
        <SimpleBarChart
          title="Véhicules servis"
          unit="véh."
          data={barData.servedCars}
          color="#3979a5"
          decimals={0}
          onSelectBar={onSelectStation}
        />
        <SimpleBarChart
          title="Énergie fournie"
          unit="kWh"
          data={barData.energyDelivered}
          color="#32684b"
          decimals={2}
          onSelectBar={onSelectStation}
        />
        <SimpleBarChart
          title="Temps total de saturation"
          unit="min"
          data={barData.totalSaturation}
          color="#b74b43"
          decimals={0}
          onSelectBar={onSelectStation}
        />
      </div>

      <h4 className="results-table-heading">
        Indicateurs par station ({sortedStations.length})
      </h4>
      <div className="table-scroll">
        <table className="results-table results-table-compact">
          <thead>
            <tr>
              {STATION_COLUMNS.map((col) => {
                const isActive = sortKey === col.key;
                const ariaSort = isActive
                  ? sortDirection === 'asc'
                    ? 'ascending'
                    : 'descending'
                  : 'none';
                return (
                  <th
                    key={col.key}
                    aria-sort={ariaSort}
                    className={col.align === 'right' ? 'col-num' : undefined}
                  >
                    <button
                      type="button"
                      className="table-sort-btn"
                      onClick={() => handleSort(col.key)}
                    >
                      {col.label}
                      {isActive && (
                        <span className="sort-arrow" aria-hidden="true">
                          {sortDirection === 'asc' ? ' ▲' : ' ▼'}
                        </span>
                      )}
                    </button>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {sortedStations.map((station) => {
              const isSelected = selectedStationId === station.ID;
              return (
                <tr
                  key={station.ID}
                  className={isSelected ? 'row-selected' : undefined}
                >
                  <td>
                    {onSelectStation ? (
                      <button
                        type="button"
                        className="inspector-link-btn"
                        title={`Consulter l’évolution de ${station.ID}`}
                        onClick={() => onSelectStation(station.ID)}
                      >
                        {station.ID}
                      </button>
                    ) : (
                      station.ID
                    )}
                  </td>
                  <td className="col-num">
                    {formatIntegerFr(station.NombreBornes)}
                  </td>
                  <td className="col-num">
                    {formatIntegerFr(station.BornesOccupees)}
                  </td>
                  <td className="col-num">
                    {formatIntegerFr(station.BornesDisponibles)}
                  </td>
                  <td className="col-num">
                    {formatPercentFromRatio(station.TauxOccupation, 1)}
                  </td>
                  <td className="col-num">
                    {formatPercentFromRatio(station.TauxOccupationMoyen, 1)}
                  </td>
                  <td className="col-num">
                    {formatPercentFromRatio(station.TauxOccupationMaximal, 1)}
                  </td>
                  <td className="col-num">
                    {formatIntegerFr(station.TailleFile)}
                  </td>
                  <td className="col-num">
                    {formatDecimalFr(station.TailleMoyenneFile, 1)}
                  </td>
                  <td className="col-num">
                    {formatIntegerFr(station.TailleMaximaleFile)}
                  </td>
                  <td className="col-num">
                    {formatIntegerFr(station.NombreVoituresServies)}
                  </td>
                  <td className="col-num">
                    {formatMinutes(station.TempsMoyenAttente, 1)}
                  </td>
                  <td className="col-num">
                    {formatMinutes(station.TempsTotalSaturation)}
                  </td>
                  <td className="col-num">
                    {formatIntegerFr(station.NombreEpisodesSaturation)}
                  </td>
                  <td className="col-num">
                    {formatKWh(station.EnergieFournie, 2)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

import { useMemo, useState } from 'react';
import type { StatistiquesVoiture } from '../../types';
import { filterAndSortCarStats } from '../../utils/resultsData';
import type { CarSortKey, SortDirection } from '../../utils/resultsData';
import {
  formatIntegerFr,
  formatKm,
  formatKWh,
  formatMinutes,
} from '../../utils/statsFormatting';

interface VehicleComparisonSectionProps {
  cars: readonly StatistiquesVoiture[] | null;
  removedCarIds?: ReadonlySet<string>;
  selectedCarId?: string | null;
  onSelectCar?: (carId: string) => void;
}

const CAR_COLUMNS: readonly {
  key: CarSortKey;
  label: string;
  align?: 'left' | 'right';
}[] = [
  { key: 'ID', label: 'Véhicule', align: 'left' },
  { key: 'DistanceParcourue', label: 'Distance', align: 'right' },
  { key: 'TempsAttente', label: 'Attente', align: 'right' },
  { key: 'TempsCharge', label: 'Charge', align: 'right' },
  { key: 'BatterieActuelle', label: 'Batterie actuelle', align: 'right' },
  { key: 'BatterieMinimum', label: 'Batterie min.', align: 'right' },
  { key: 'BatterieMoyenne', label: 'Batterie moy.', align: 'right' },
  { key: 'NombrePannesBatterie', label: 'Pannes', align: 'right' },
];

export function VehicleComparisonSection({
  cars,
  removedCarIds,
  selectedCarId = null,
  onSelectCar,
}: VehicleComparisonSectionProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [sortKey, setSortKey] = useState<CarSortKey>('ID');
  const [sortDirection, setSortDirection] = useState<SortDirection>('asc');

  const displayedCars = useMemo(
    () =>
      cars
        ? filterAndSortCarStats(cars, searchQuery, sortKey, sortDirection)
        : [],
    [cars, searchQuery, sortKey, sortDirection],
  );

  const handleSort = (key: CarSortKey) => {
    if (key === sortKey) {
      setSortDirection((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDirection(key === 'ID' ? 'asc' : 'desc');
    }
  };

  if (!cars || cars.length === 0) {
    return (
      <section className="results-section" aria-label="Comparaison des véhicules">
        <h3>Comparaison entre véhicules</h3>
        <p className="hint">
          Aucune statistique individuelle de véhicule disponible.
        </p>
      </section>
    );
  }

  return (
    <section className="results-section" aria-label="Comparaison des véhicules">
      <div className="results-table-header">
        <h3>Comparaison entre véhicules</h3>
        <div className="results-search-bar">
          <label htmlFor="results-car-search">Rechercher</label>
          <input
            id="results-car-search"
            type="search"
            className="results-search-input"
            placeholder="Identifiant (ex. car-42)"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
          <span className="results-search-count">
            {displayedCars.length} / {cars.length} véhicules
          </span>
        </div>
      </div>

      <div className="table-scroll table-scroll-tall">
        <table className="results-table results-table-compact">
          <thead>
            <tr>
              {CAR_COLUMNS.map((col) => {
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
            {displayedCars.length === 0 ? (
              <tr>
                <td colSpan={CAR_COLUMNS.length} className="results-empty">
                  Aucun véhicule ne correspond à « {searchQuery} ».
                </td>
              </tr>
            ) : (
              displayedCars.map((car) => {
                const isSelected = selectedCarId === car.ID;
                return (
                  <tr
                    key={car.ID}
                    className={isSelected ? 'row-selected' : undefined}
                  >
                    <td>
                      {onSelectCar ? (
                        <button
                          type="button"
                          className="inspector-link-btn"
                          title={`Consulter l’évolution de ${car.ID}`}
                          onClick={() => onSelectCar(car.ID)}
                        >
                          {car.ID}
                        </button>
                      ) : (
                        car.ID
                      )}
                      {removedCarIds?.has(car.ID) && (
                        <span className="car-removed-tag">Retiré</span>
                      )}
                    </td>
                    <td className="col-num">
                      {formatKm(car.DistanceParcourue, 2)}
                    </td>
                    <td className="col-num">
                      {formatMinutes(car.TempsAttente)}
                    </td>
                    <td className="col-num">
                      {formatMinutes(car.TempsCharge)}
                    </td>
                    <td className="col-num">
                      {formatKWh(car.BatterieActuelle, 1)}
                    </td>
                    <td className="col-num">
                      {formatKWh(car.BatterieMinimum, 1)}
                    </td>
                    <td className="col-num">
                      {formatKWh(car.BatterieMoyenne, 1)}
                    </td>
                    <td className="col-num">
                      {formatIntegerFr(car.NombrePannesBatterie)}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}

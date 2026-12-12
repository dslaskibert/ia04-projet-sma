import type { CarsConfig, ConfigCarStrategy } from '../../types';
import {
  formatNumberInput,
  fractionToPercent,
  parseNumberInput,
  percentToFraction,
} from '../../utils/configConversions';
import { hasErrorsWithPrefix } from '../../utils/validateConfig';
import type { ConfigErrors } from '../../utils/validateConfig';

interface CarsSectionProps {
  cars: CarsConfig;
  errors: ConfigErrors;
  onChange: (nextCars: CarsConfig) => void;
}

export function CarsSection({ cars, errors, onChange }: CarsSectionProps) {
  const hasAdvancedErrors = hasErrorsWithPrefix(errors, [
    'Cars.InitialBatteryMax',
    'Cars.ConsumptionKWhPerKm',
    'Cars.SpeedKmH',
  ]);

  const initialBatteryPct = fractionToPercent(cars.InitialBattery);
  const initialBatteryMaxPct = fractionToPercent(cars.InitialBatteryMax ?? 0);
  const thresholdPct = fractionToPercent(cars.BatteryThreshold);

  const sliderCountValue =
    Number.isFinite(cars.Count) && cars.Count >= 0
      ? Math.min(300, Math.round(cars.Count))
      : 0;

  return (
    <section className="config-section" aria-labelledby="config-cars-title">
      <h3 id="config-cars-title">Véhicules</h3>

      <div className="config-grid">
        <div className="config-field">
          <label htmlFor="cfg-cars-count">Nombre de véhicules</label>
          <div className="slider-input-row">
            <input
              type="range"
              min={0}
              max={300}
              step={1}
              aria-label="Curseur du nombre de véhicules"
              value={sliderCountValue}
              onChange={(e) =>
                onChange({ ...cars, Count: Number(e.target.value) })
              }
            />
            <input
              id="cfg-cars-count"
              type="number"
              step="1"
              value={formatNumberInput(cars.Count)}
              aria-invalid={Boolean(errors['Cars.Count'])}
              onChange={(e) =>
                onChange({ ...cars, Count: parseNumberInput(e.target.value) })
              }
            />
          </div>
          {errors['Cars.Count'] && (
            <span className="field-error" role="alert">
              {errors['Cars.Count']}
            </span>
          )}
        </div>

        <div className="config-field">
          <label htmlFor="cfg-cars-strategy">
            Stratégie de sélection des stations
          </label>
          <select
            id="cfg-cars-strategy"
            value={cars.Strategy ?? ''}
            aria-invalid={Boolean(errors['Cars.Strategy'])}
            onChange={(e) =>
              onChange({
                ...cars,
                Strategy: e.target.value as ConfigCarStrategy,
              })
            }
          >
            <option value="">Mixte (4 stratégies à tour de rôle)</option>
            <option value="mixte">Mixte (explicite)</option>
            <option value="nearest">Station la plus proche (nearest)</option>
            <option value="cheapest">Prix le plus bas (cheapest)</option>
            <option value="shortest_queue">
              File la plus courte (shortest_queue)
            </option>
            <option value="combined">Combinée (combined)</option>
          </select>
          {errors['Cars.Strategy'] && (
            <span className="field-error" role="alert">
              {errors['Cars.Strategy']}
            </span>
          )}
        </div>

        <div className="config-field">
          <label htmlFor="cfg-cars-init-battery">Batterie initiale (%)</label>
          <input
            id="cfg-cars-init-battery"
            type="number"
            step="1"
            value={formatNumberInput(initialBatteryPct)}
            aria-invalid={Boolean(errors['Cars.InitialBattery'])}
            onChange={(e) =>
              onChange({
                ...cars,
                InitialBattery: percentToFraction(
                  parseNumberInput(e.target.value),
                ),
              })
            }
          />
          <span className="field-hint">
            Convertie en fraction [0, 1] pour le moteur.
          </span>
          {errors['Cars.InitialBattery'] && (
            <span className="field-error" role="alert">
              {errors['Cars.InitialBattery']}
            </span>
          )}
        </div>

        <div className="config-field">
          <label htmlFor="cfg-cars-threshold">
            Seuil de recherche de recharge (%)
          </label>
          <input
            id="cfg-cars-threshold"
            type="number"
            step="1"
            value={formatNumberInput(thresholdPct)}
            aria-invalid={Boolean(errors['Cars.BatteryThreshold'])}
            onChange={(e) =>
              onChange({
                ...cars,
                BatteryThreshold: percentToFraction(
                  parseNumberInput(e.target.value),
                ),
              })
            }
          />
          <span className="field-hint">
            En dessous de ce seuil, le véhicule cherche une station.
          </span>
          {errors['Cars.BatteryThreshold'] && (
            <span className="field-error" role="alert">
              {errors['Cars.BatteryThreshold']}
            </span>
          )}
        </div>

        <div className="config-field">
          <label htmlFor="cfg-cars-max-battery">
            Capacité maximale de la batterie (kWh)
          </label>
          <input
            id="cfg-cars-max-battery"
            type="number"
            step="any"
            value={formatNumberInput(cars.MaxBatteryKWh)}
            aria-invalid={Boolean(errors['Cars.MaxBatteryKWh'])}
            onChange={(e) =>
              onChange({
                ...cars,
                MaxBatteryKWh: parseNumberInput(e.target.value),
              })
            }
          />
          {errors['Cars.MaxBatteryKWh'] && (
            <span className="field-error" role="alert">
              {errors['Cars.MaxBatteryKWh']}
            </span>
          )}
        </div>
      </div>

      <details className="config-details" open={hasAdvancedErrors || undefined}>
        <summary>
          <span>Paramètres avancés des véhicules</span>
          {hasAdvancedErrors && (
            <span className="summary-error-badge">Erreurs à corriger</span>
          )}
        </summary>

        <div className="config-details-body">
          <div className="config-grid">
            <div className="config-field">
              <label htmlFor="cfg-cars-init-battery-max">
                Batterie initiale maximale (%)
              </label>
              <input
                id="cfg-cars-init-battery-max"
                type="number"
                step="1"
                value={formatNumberInput(initialBatteryMaxPct)}
                aria-invalid={Boolean(errors['Cars.InitialBatteryMax'])}
                onChange={(e) =>
                  onChange({
                    ...cars,
                    InitialBatteryMax: percentToFraction(
                      parseNumberInput(e.target.value),
                    ),
                  })
                }
              />
              <span className="field-hint">
                0 % = batterie initiale fixe ; sinon tirage aléatoire entre la
                batterie initiale et cette valeur.
              </span>
              {errors['Cars.InitialBatteryMax'] && (
                <span className="field-error" role="alert">
                  {errors['Cars.InitialBatteryMax']}
                </span>
              )}
            </div>

            <div className="config-field">
              <label htmlFor="cfg-cars-consumption">
                Consommation énergétique (kWh/km)
              </label>
              <input
                id="cfg-cars-consumption"
                type="number"
                step="any"
                value={formatNumberInput(cars.ConsumptionKWhPerKm)}
                aria-invalid={Boolean(errors['Cars.ConsumptionKWhPerKm'])}
                onChange={(e) =>
                  onChange({
                    ...cars,
                    ConsumptionKWhPerKm: parseNumberInput(e.target.value),
                  })
                }
              />
              {errors['Cars.ConsumptionKWhPerKm'] && (
                <span className="field-error" role="alert">
                  {errors['Cars.ConsumptionKWhPerKm']}
                </span>
              )}
            </div>

            <div className="config-field">
              <label htmlFor="cfg-cars-speed">Vitesse (km/h)</label>
              <input
                id="cfg-cars-speed"
                type="number"
                step="any"
                value={formatNumberInput(cars.SpeedKmH ?? 0)}
                aria-invalid={Boolean(errors['Cars.SpeedKmH'])}
                onChange={(e) =>
                  onChange({
                    ...cars,
                    SpeedKmH: parseNumberInput(e.target.value),
                  })
                }
              />
              <span className="field-hint">
                0 km/h = déplacement de 1 nœud par tick.
              </span>
              {errors['Cars.SpeedKmH'] && (
                <span className="field-error" role="alert">
                  {errors['Cars.SpeedKmH']}
                </span>
              )}
            </div>
          </div>
        </div>
      </details>
    </section>
  );
}

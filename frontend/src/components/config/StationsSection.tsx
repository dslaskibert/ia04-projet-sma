import type { PricingPolicy, StationsConfig } from '../../types';
import {
  formatNumberInput,
  fractionToPercent,
  parseNumberInput,
  percentToFraction,
} from '../../utils/configConversions';
import { hasErrorsWithPrefix } from '../../utils/validateConfig';
import type { ConfigErrors } from '../../utils/validateConfig';

interface StationsSectionProps {
  stations: StationsConfig;
  gridEnabled: boolean;
  errors: ConfigErrors;
  onChange: (nextStations: StationsConfig) => void;
}

export function StationsSection({
  stations,
  gridEnabled,
  errors,
  onChange,
}: StationsSectionProps) {
  const effectivePolicy: PricingPolicy =
    stations.Pricing.Policy === '' ? 'fixed' : stations.Pricing.Policy;

  const hasAdvancedErrors = hasErrorsWithPrefix(errors, [
    'Stations.Pricing.MinEurosPerKWh',
    'Stations.Pricing.MaxEurosPerKWh',
    'Stations.Failures',
  ]);

  const updatePricing = (patch: Partial<StationsConfig['Pricing']>) => {
    onChange({
      ...stations,
      Pricing: { ...stations.Pricing, ...patch },
    });
  };

  const updateFailures = (patch: Partial<StationsConfig['Failures']>) => {
    onChange({
      ...stations,
      Failures: { ...stations.Failures, ...patch },
    });
  };

  return (
    <section className="config-section" aria-labelledby="config-stations-title">
      <h3 id="config-stations-title">Stations de recharge</h3>

      <div className="config-grid">
        <div className="config-field">
          <label htmlFor="cfg-stations-pumps">Bornes par station</label>
          <input
            id="cfg-stations-pumps"
            type="number"
            step="1"
            value={formatNumberInput(stations.PumpsPerStation)}
            aria-invalid={Boolean(errors['Stations.PumpsPerStation'])}
            onChange={(e) =>
              onChange({
                ...stations,
                PumpsPerStation: parseNumberInput(e.target.value),
              })
            }
          />
          {errors['Stations.PumpsPerStation'] && (
            <span className="field-error" role="alert">
              {errors['Stations.PumpsPerStation']}
            </span>
          )}
        </div>

        <div className="config-field">
          <label htmlFor="cfg-stations-power">Puissance des bornes (kW)</label>
          <input
            id="cfg-stations-power"
            type="number"
            step="any"
            value={formatNumberInput(stations.PumpPowerKW)}
            aria-invalid={Boolean(errors['Stations.PumpPowerKW'])}
            onChange={(e) =>
              onChange({
                ...stations,
                PumpPowerKW: parseNumberInput(e.target.value),
              })
            }
          />
          {errors['Stations.PumpPowerKW'] && (
            <span className="field-error" role="alert">
              {errors['Stations.PumpPowerKW']}
            </span>
          )}
        </div>

        <div className="config-field">
          <label htmlFor="cfg-stations-price">Prix de recharge (€/kWh)</label>
          <input
            id="cfg-stations-price"
            type="number"
            step="0.01"
            value={formatNumberInput(stations.PriceEurosPerKWh)}
            aria-invalid={Boolean(errors['Stations.PriceEurosPerKWh'])}
            onChange={(e) =>
              onChange({
                ...stations,
                PriceEurosPerKWh: parseNumberInput(e.target.value),
              })
            }
          />
          <span className="field-hint">
            {gridEnabled
              ? 'Avec réseau électrique actif, le prix de base suit prix de gros + marge (ce champ reste validé par le moteur).'
              : 'Prix de base facturé par les stations sans réseau électrique.'}
          </span>
          {errors['Stations.PriceEurosPerKWh'] && (
            <span className="field-error" role="alert">
              {errors['Stations.PriceEurosPerKWh']}
            </span>
          )}
        </div>

        <div className="config-field">
          <label htmlFor="cfg-stations-policy">Politique tarifaire</label>
          <select
            id="cfg-stations-policy"
            value={effectivePolicy}
            aria-invalid={Boolean(errors['Stations.Pricing.Policy'])}
            onChange={(e) =>
              updatePricing({ Policy: e.target.value as PricingPolicy })
            }
          >
            <option value="fixed">Prix fixe (fixed)</option>
            <option value="congestion">
              Péage de congestion — Naor (congestion)
            </option>
            <option value="tatonnement">
              Tâtonnement — Walras (tatonnement)
            </option>
          </select>
          {errors['Stations.Pricing.Policy'] && (
            <span className="field-error" role="alert">
              {errors['Stations.Pricing.Policy']}
            </span>
          )}
        </div>

        {effectivePolicy === 'congestion' && (
          <div className="config-field">
            <label htmlFor="cfg-pricing-vot">Valeur du temps (€/h)</label>
            <input
              id="cfg-pricing-vot"
              type="number"
              step="0.5"
              value={formatNumberInput(stations.Pricing.ValueOfTimeEurosPerHour)}
              aria-invalid={Boolean(
                errors['Stations.Pricing.ValueOfTimeEurosPerHour'],
              )}
              onChange={(e) =>
                updatePricing({
                  ValueOfTimeEurosPerHour: parseNumberInput(e.target.value),
                })
              }
            />
            <span className="field-hint">
              Coefficient utilisé pour le calcul du péage de congestion.
            </span>
            {errors['Stations.Pricing.ValueOfTimeEurosPerHour'] && (
              <span className="field-error" role="alert">
                {errors['Stations.Pricing.ValueOfTimeEurosPerHour']}
              </span>
            )}
          </div>
        )}

        {effectivePolicy === 'tatonnement' && (
          <>
            <div className="config-field">
              <label htmlFor="cfg-pricing-adjust">
                Vitesse d’ajustement (par minute)
              </label>
              <input
                id="cfg-pricing-adjust"
                type="number"
                step="0.01"
                value={formatNumberInput(stations.Pricing.AdjustSpeed)}
                aria-invalid={Boolean(errors['Stations.Pricing.AdjustSpeed'])}
                onChange={(e) =>
                  updatePricing({
                    AdjustSpeed: parseNumberInput(e.target.value),
                  })
                }
              />
              <span className="field-hint">Valeur dans ]0, 1].</span>
              {errors['Stations.Pricing.AdjustSpeed'] && (
                <span className="field-error" role="alert">
                  {errors['Stations.Pricing.AdjustSpeed']}
                </span>
              )}
            </div>

            <div className="config-field">
              <label htmlFor="cfg-pricing-occupancy">Occupation cible (%)</label>
              <input
                id="cfg-pricing-occupancy"
                type="number"
                step="1"
                value={formatNumberInput(
                  fractionToPercent(stations.Pricing.TargetOccupancy),
                )}
                aria-invalid={Boolean(
                  errors['Stations.Pricing.TargetOccupancy'],
                )}
                onChange={(e) =>
                  updatePricing({
                    TargetOccupancy: percentToFraction(
                      parseNumberInput(e.target.value),
                    ),
                  })
                }
              />
              <span className="field-hint">
                Valeur dans ]0 %, 100 %], convertie en fraction.
              </span>
              {errors['Stations.Pricing.TargetOccupancy'] && (
                <span className="field-error" role="alert">
                  {errors['Stations.Pricing.TargetOccupancy']}
                </span>
              )}
            </div>
          </>
        )}
      </div>

      <details className="config-details" open={hasAdvancedErrors || undefined}>
        <summary>
          <span>Bornes de prix et pannes des bornes</span>
          {hasAdvancedErrors && (
            <span className="summary-error-badge">Erreurs à corriger</span>
          )}
        </summary>

        <div className="config-details-body">
          <div className="config-grid">
            <div className="config-field">
              <label htmlFor="cfg-pricing-min">Prix minimum (€/kWh)</label>
              <input
                id="cfg-pricing-min"
                type="number"
                step="0.01"
                value={formatNumberInput(stations.Pricing.MinEurosPerKWh)}
                aria-invalid={Boolean(
                  errors['Stations.Pricing.MinEurosPerKWh'],
                )}
                onChange={(e) =>
                  updatePricing({
                    MinEurosPerKWh: parseNumberInput(e.target.value),
                  })
                }
              />
              <span className="field-hint">
                Compris entre 0 et le prix de recharge de base.
              </span>
              {errors['Stations.Pricing.MinEurosPerKWh'] && (
                <span className="field-error" role="alert">
                  {errors['Stations.Pricing.MinEurosPerKWh']}
                </span>
              )}
            </div>

            <div className="config-field">
              <label htmlFor="cfg-pricing-max">Prix maximum (€/kWh)</label>
              <input
                id="cfg-pricing-max"
                type="number"
                step="0.01"
                value={formatNumberInput(stations.Pricing.MaxEurosPerKWh)}
                aria-invalid={Boolean(
                  errors['Stations.Pricing.MaxEurosPerKWh'],
                )}
                onChange={(e) =>
                  updatePricing({
                    MaxEurosPerKWh: parseNumberInput(e.target.value),
                  })
                }
              />
              <span className="field-hint">
                0 = pas de maximum ; sinon supérieur ou égal au prix de base.
              </span>
              {errors['Stations.Pricing.MaxEurosPerKWh'] && (
                <span className="field-error" role="alert">
                  {errors['Stations.Pricing.MaxEurosPerKWh']}
                </span>
              )}
            </div>

            <div className="config-field">
              <label htmlFor="cfg-failures-rate">
                Fréquence des pannes (pannes/borne/h)
              </label>
              <input
                id="cfg-failures-rate"
                type="number"
                step="0.01"
                value={formatNumberInput(stations.Failures.RatePerHour)}
                aria-invalid={Boolean(errors['Stations.Failures.RatePerHour'])}
                onChange={(e) =>
                  updateFailures({
                    RatePerHour: parseNumberInput(e.target.value),
                  })
                }
              />
              <span className="field-hint">
                0 = jamais de panne (valeur dans [0, 60]).
              </span>
              {errors['Stations.Failures.RatePerHour'] && (
                <span className="field-error" role="alert">
                  {errors['Stations.Failures.RatePerHour']}
                </span>
              )}
            </div>

            <div className="config-field">
              <label htmlFor="cfg-failures-repair">
                Durée de réparation (min)
              </label>
              <input
                id="cfg-failures-repair"
                type="number"
                step="1"
                value={formatNumberInput(stations.Failures.RepairMinutes)}
                aria-invalid={Boolean(
                  errors['Stations.Failures.RepairMinutes'],
                )}
                onChange={(e) =>
                  updateFailures({
                    RepairMinutes: parseNumberInput(e.target.value),
                  })
                }
              />
              <span className="field-hint">
                Requise (&gt; 0) lorsque la fréquence des pannes est &gt; 0.
              </span>
              {errors['Stations.Failures.RepairMinutes'] && (
                <span className="field-error" role="alert">
                  {errors['Stations.Failures.RepairMinutes']}
                </span>
              )}
            </div>
          </div>
        </div>
      </details>
    </section>
  );
}

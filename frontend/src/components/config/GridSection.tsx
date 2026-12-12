import type { GridConfig, HourRange } from '../../types';
import {
  formatNumberInput,
  parseNumberInput,
} from '../../utils/configConversions';
import { hasErrorsWithPrefix } from '../../utils/validateConfig';
import type { ConfigErrors } from '../../utils/validateConfig';

interface GridSectionProps {
  grid: GridConfig | null | undefined;
  errors: ConfigErrors;
  onToggle: (enabled: boolean) => void;
  onChange: (nextGrid: GridConfig) => void;
}

export function GridSection({
  grid,
  errors,
  onToggle,
  onChange,
}: GridSectionProps) {
  const enabled = grid !== null && grid !== undefined;
  const hasGridErrors = hasErrorsWithPrefix(errors, ['Grid']);

  const updateHourRange = (
    field: 'OffPeakHours' | 'PeakHours',
    index: number,
    boundIndex: 0 | 1,
    rawValue: string,
  ) => {
    if (!grid) {
      return;
    }
    const current = grid[field] ?? [];
    const next: HourRange[] = current.map((range, i) => {
      if (i !== index) {
        return [range[0], range[1]];
      }
      const updated: HourRange = [range[0], range[1]];
      updated[boundIndex] = parseNumberInput(rawValue);
      return updated;
    });
    onChange({ ...grid, [field]: next });
  };

  const addHourRange = (field: 'OffPeakHours' | 'PeakHours') => {
    if (!grid) {
      return;
    }
    const current = grid[field] ?? [];
    const defaultRange: HourRange =
      field === 'OffPeakHours' ? [0, 6] : [12, 14];
    onChange({ ...grid, [field]: [...current, defaultRange] });
  };

  const removeHourRange = (
    field: 'OffPeakHours' | 'PeakHours',
    index: number,
  ) => {
    if (!grid) {
      return;
    }
    const current = grid[field] ?? [];
    onChange({ ...grid, [field]: current.filter((_, i) => i !== index) });
  };

  return (
    <section className="config-section" aria-labelledby="config-grid-title">
      <div className="config-section-header">
        <h3 id="config-grid-title">Réseau électrique</h3>
        <label className="checkbox-label">
          <input
            id="cfg-grid-enabled"
            type="checkbox"
            checked={enabled}
            onChange={(e) => onToggle(e.target.checked)}
          />
          <span>Activer le réseau électrique</span>
        </label>
      </div>

      {!enabled ? (
        <p className="hint">
          Réseau électrique désactivé (Grid = null dans le contrat Go) :
          puissance illimitée et tarif de base fixe des stations.
        </p>
      ) : (
        <details className="config-details" open={hasGridErrors || undefined}>
          <summary>
            <span>Paramètres du réseau électrique et tranches horaires</span>
            {hasGridErrors && (
              <span className="summary-error-badge">Erreurs à corriger</span>
            )}
          </summary>

          <div className="config-details-body">
            <div className="config-grid">
              <div className="config-field">
                <label htmlFor="cfg-grid-capacity">Capacité maximale (kW)</label>
                <input
                  id="cfg-grid-capacity"
                  type="number"
                  step="any"
                  value={formatNumberInput(grid.CapacityKW)}
                  aria-invalid={Boolean(errors['Grid.CapacityKW'])}
                  onChange={(e) =>
                    onChange({
                      ...grid,
                      CapacityKW: parseNumberInput(e.target.value),
                    })
                  }
                />
                <span className="field-hint">
                  0 kW = pas de limite globale de puissance.
                </span>
                {errors['Grid.CapacityKW'] && (
                  <span className="field-error" role="alert">
                    {errors['Grid.CapacityKW']}
                  </span>
                )}
              </div>

              <div className="config-field">
                <label htmlFor="cfg-grid-margin">Marge des stations (€/kWh)</label>
                <input
                  id="cfg-grid-margin"
                  type="number"
                  step="0.01"
                  value={formatNumberInput(grid.StationMarginEurosPerKWh)}
                  aria-invalid={Boolean(errors['Grid.StationMarginEurosPerKWh'])}
                  onChange={(e) =>
                    onChange({
                      ...grid,
                      StationMarginEurosPerKWh: parseNumberInput(e.target.value),
                    })
                  }
                />
                <span className="field-hint">
                  Ajoutée au prix de gros pour définir le prix de base.
                </span>
                {errors['Grid.StationMarginEurosPerKWh'] && (
                  <span className="field-error" role="alert">
                    {errors['Grid.StationMarginEurosPerKWh']}
                  </span>
                )}
              </div>

              <div className="config-field">
                <label htmlFor="cfg-grid-offpeak">
                  Prix de gros — heures creuses (€/kWh)
                </label>
                <input
                  id="cfg-grid-offpeak"
                  type="number"
                  step="0.01"
                  value={formatNumberInput(grid.OffPeakEurosPerKWh)}
                  aria-invalid={Boolean(errors['Grid.OffPeakEurosPerKWh'])}
                  onChange={(e) =>
                    onChange({
                      ...grid,
                      OffPeakEurosPerKWh: parseNumberInput(e.target.value),
                    })
                  }
                />
                {errors['Grid.OffPeakEurosPerKWh'] && (
                  <span className="field-error" role="alert">
                    {errors['Grid.OffPeakEurosPerKWh']}
                  </span>
                )}
              </div>

              <div className="config-field">
                <label htmlFor="cfg-grid-normal">
                  Prix de gros — heures normales (€/kWh)
                </label>
                <input
                  id="cfg-grid-normal"
                  type="number"
                  step="0.01"
                  value={formatNumberInput(grid.NormalEurosPerKWh)}
                  aria-invalid={Boolean(errors['Grid.NormalEurosPerKWh'])}
                  onChange={(e) =>
                    onChange({
                      ...grid,
                      NormalEurosPerKWh: parseNumberInput(e.target.value),
                    })
                  }
                />
                {errors['Grid.NormalEurosPerKWh'] && (
                  <span className="field-error" role="alert">
                    {errors['Grid.NormalEurosPerKWh']}
                  </span>
                )}
              </div>

              <div className="config-field">
                <label htmlFor="cfg-grid-peak">
                  Prix de gros — heures de pointe (€/kWh)
                </label>
                <input
                  id="cfg-grid-peak"
                  type="number"
                  step="0.01"
                  value={formatNumberInput(grid.PeakEurosPerKWh)}
                  aria-invalid={Boolean(errors['Grid.PeakEurosPerKWh'])}
                  onChange={(e) =>
                    onChange({
                      ...grid,
                      PeakEurosPerKWh: parseNumberInput(e.target.value),
                    })
                  }
                />
                {errors['Grid.PeakEurosPerKWh'] && (
                  <span className="field-error" role="alert">
                    {errors['Grid.PeakEurosPerKWh']}
                  </span>
                )}
              </div>
            </div>

            <div className="config-subblock">
              <strong className="config-subtitle">
                Tranches d’heures creuses [début, fin[
              </strong>
              <p className="hint">
                Exemple : [22, 6] couvre de 22h à 6h. Une heure ne peut pas être
                à la fois creuse et de pointe.
              </p>
              {(grid.OffPeakHours ?? []).map((range, index) => {
                const rowError = errors[`Grid.OffPeakHours.${index}`];
                return (
                  <div className="config-list-item" key={index}>
                    <div className="config-pair-row">
                      <span className="config-row-label">
                        Tranche {index + 1}
                      </span>
                      <label className="inline-field">
                        <span>Début (h)</span>
                        <input
                          type="number"
                          step="1"
                          aria-label={`Heures creuses tranche ${index + 1} début`}
                          value={formatNumberInput(range[0])}
                          aria-invalid={Boolean(rowError)}
                          onChange={(e) =>
                            updateHourRange(
                              'OffPeakHours',
                              index,
                              0,
                              e.target.value,
                            )
                          }
                        />
                      </label>
                      <label className="inline-field">
                        <span>Fin (h)</span>
                        <input
                          type="number"
                          step="1"
                          aria-label={`Heures creuses tranche ${index + 1} fin`}
                          value={formatNumberInput(range[1])}
                          aria-invalid={Boolean(rowError)}
                          onChange={(e) =>
                            updateHourRange(
                              'OffPeakHours',
                              index,
                              1,
                              e.target.value,
                            )
                          }
                        />
                      </label>
                      <button
                        type="button"
                        className="btn-secondary-small"
                        onClick={() => removeHourRange('OffPeakHours', index)}
                      >
                        Retirer
                      </button>
                    </div>
                    {rowError && (
                      <span className="field-error" role="alert">
                        {rowError}
                      </span>
                    )}
                  </div>
                );
              })}
              <button
                type="button"
                className="btn-secondary-small"
                onClick={() => addHourRange('OffPeakHours')}
              >
                + Ajouter une tranche creuse
              </button>
            </div>

            <div className="config-subblock">
              <strong className="config-subtitle">
                Tranches d’heures de pointe [début, fin[
              </strong>
              {(grid.PeakHours ?? []).map((range, index) => {
                const rowError = errors[`Grid.PeakHours.${index}`];
                return (
                  <div className="config-list-item" key={index}>
                    <div className="config-pair-row">
                      <span className="config-row-label">
                        Tranche {index + 1}
                      </span>
                      <label className="inline-field">
                        <span>Début (h)</span>
                        <input
                          type="number"
                          step="1"
                          aria-label={`Heures de pointe tranche ${index + 1} début`}
                          value={formatNumberInput(range[0])}
                          aria-invalid={Boolean(rowError)}
                          onChange={(e) =>
                            updateHourRange(
                              'PeakHours',
                              index,
                              0,
                              e.target.value,
                            )
                          }
                        />
                      </label>
                      <label className="inline-field">
                        <span>Fin (h)</span>
                        <input
                          type="number"
                          step="1"
                          aria-label={`Heures de pointe tranche ${index + 1} fin`}
                          value={formatNumberInput(range[1])}
                          aria-invalid={Boolean(rowError)}
                          onChange={(e) =>
                            updateHourRange(
                              'PeakHours',
                              index,
                              1,
                              e.target.value,
                            )
                          }
                        />
                      </label>
                      <button
                        type="button"
                        className="btn-secondary-small"
                        onClick={() => removeHourRange('PeakHours', index)}
                      >
                        Retirer
                      </button>
                    </div>
                    {rowError && (
                      <span className="field-error" role="alert">
                        {rowError}
                      </span>
                    )}
                  </div>
                );
              })}
              <button
                type="button"
                className="btn-secondary-small"
                onClick={() => addHourRange('PeakHours')}
              >
                + Ajouter une tranche de pointe
              </button>
            </div>
          </div>
        </details>
      )}
    </section>
  );
}

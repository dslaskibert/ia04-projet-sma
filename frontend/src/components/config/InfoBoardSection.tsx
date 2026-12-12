import type { InfoBoardConfig, InfoBoardMode } from '../../types';
import {
  formatNumberInput,
  parseNumberInput,
} from '../../utils/configConversions';
import { hasErrorsWithPrefix } from '../../utils/validateConfig';
import type { ConfigErrors } from '../../utils/validateConfig';

interface InfoBoardSectionProps {
  infoBoard: InfoBoardConfig;
  errors: ConfigErrors;
  onChange: (nextInfoBoard: InfoBoardConfig) => void;
}

const MODE_LABELS: Record<Exclude<InfoBoardMode, ''>, string> = {
  perfect: 'Parfait (perfect)',
  delayed: 'Retardé (delayed)',
  noisy: 'Bruité (noisy)',
  relayed: 'Relayé par les véhicules (relayed)',
};

export function InfoBoardSection({
  infoBoard,
  errors,
  onChange,
}: InfoBoardSectionProps) {
  const effectiveMode: Exclude<InfoBoardMode, ''> =
    infoBoard.Mode && infoBoard.Mode in MODE_LABELS
      ? (infoBoard.Mode as Exclude<InfoBoardMode, ''>)
      : 'perfect';

  const hasInfoBoardErrors = hasErrorsWithPrefix(errors, ['InfoBoard']);

  return (
    <section
      className="config-section"
      aria-labelledby="config-infoboard-title"
    >
      <h3 id="config-infoboard-title">Tableau d’information</h3>

      <details className="config-details" open={hasInfoBoardErrors || undefined}>
        <summary>
          <span>Mode d’information : {MODE_LABELS[effectiveMode]}</span>
          {hasInfoBoardErrors && (
            <span className="summary-error-badge">Erreurs à corriger</span>
          )}
        </summary>

        <div className="config-details-body">
          <div className="config-grid">
            <div className="config-field">
              <label htmlFor="cfg-infoboard-mode">Qualité de l’information</label>
              <select
                id="cfg-infoboard-mode"
                value={effectiveMode}
                aria-invalid={Boolean(errors['InfoBoard.Mode'])}
                onChange={(e) =>
                  onChange({
                    ...infoBoard,
                    Mode: e.target.value as InfoBoardMode,
                  })
                }
              >
                <option value="perfect">Parfait (perfect)</option>
                <option value="delayed">Retardé (delayed)</option>
                <option value="noisy">Bruité (noisy)</option>
                <option value="relayed">Relayé par les véhicules (relayed)</option>
              </select>
              {errors['InfoBoard.Mode'] && (
                <span className="field-error" role="alert">
                  {errors['InfoBoard.Mode']}
                </span>
              )}
            </div>

            {effectiveMode === 'delayed' && (
              <div className="config-field">
                <label htmlFor="cfg-infoboard-delay">Retard (ticks)</label>
                <input
                  id="cfg-infoboard-delay"
                  type="number"
                  step="1"
                  value={formatNumberInput(infoBoard.DelayTicks ?? 0)}
                  aria-invalid={Boolean(errors['InfoBoard.DelayTicks'])}
                  onChange={(e) =>
                    onChange({
                      ...infoBoard,
                      DelayTicks: parseNumberInput(e.target.value),
                    })
                  }
                />
                <span className="field-hint">
                  Décalage en minutes simulées des informations diffusées.
                </span>
                {errors['InfoBoard.DelayTicks'] && (
                  <span className="field-error" role="alert">
                    {errors['InfoBoard.DelayTicks']}
                  </span>
                )}
              </div>
            )}

            {effectiveMode === 'noisy' && (
              <>
                <div className="config-field">
                  <label htmlFor="cfg-infoboard-noise-queue">
                    Bruit sur la file d’attente (écart-type)
                  </label>
                  <input
                    id="cfg-infoboard-noise-queue"
                    type="number"
                    step="0.1"
                    value={formatNumberInput(infoBoard.NoiseQueueStd ?? 0)}
                    aria-invalid={Boolean(errors['InfoBoard.NoiseQueueStd'])}
                    onChange={(e) =>
                      onChange({
                        ...infoBoard,
                        NoiseQueueStd: parseNumberInput(e.target.value),
                      })
                    }
                  />
                  {errors['InfoBoard.NoiseQueueStd'] && (
                    <span className="field-error" role="alert">
                      {errors['InfoBoard.NoiseQueueStd']}
                    </span>
                  )}
                </div>

                <div className="config-field">
                  <label htmlFor="cfg-infoboard-noise-price">
                    Bruit sur le prix (écart-type, €/kWh)
                  </label>
                  <input
                    id="cfg-infoboard-noise-price"
                    type="number"
                    step="0.01"
                    value={formatNumberInput(infoBoard.NoisePriceStd ?? 0)}
                    aria-invalid={Boolean(errors['InfoBoard.NoisePriceStd'])}
                    onChange={(e) =>
                      onChange({
                        ...infoBoard,
                        NoisePriceStd: parseNumberInput(e.target.value),
                      })
                    }
                  />
                  {errors['InfoBoard.NoisePriceStd'] && (
                    <span className="field-error" role="alert">
                      {errors['InfoBoard.NoisePriceStd']}
                    </span>
                  )}
                </div>
              </>
            )}

            {effectiveMode === 'relayed' && (
              <div className="config-field">
                <label htmlFor="cfg-infoboard-relay">
                  Rafraîchissement périodique (ticks)
                </label>
                <input
                  id="cfg-infoboard-relay"
                  type="number"
                  step="1"
                  value={formatNumberInput(infoBoard.RelayRefreshTicks ?? 0)}
                  aria-invalid={Boolean(errors['InfoBoard.RelayRefreshTicks'])}
                  onChange={(e) =>
                    onChange({
                      ...infoBoard,
                      RelayRefreshTicks: parseNumberInput(e.target.value),
                    })
                  }
                />
                <span className="field-hint">
                  0 = mise à jour assurée à 100 % par les véhicules.
                </span>
                {errors['InfoBoard.RelayRefreshTicks'] && (
                  <span className="field-error" role="alert">
                    {errors['InfoBoard.RelayRefreshTicks']}
                  </span>
                )}
              </div>
            )}
          </div>
        </div>
      </details>
    </section>
  );
}

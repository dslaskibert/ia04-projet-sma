import type { Config } from '../../types';
import {
  formatNumberInput,
  parseNumberInput,
} from '../../utils/configConversions';
import type { ConfigErrors } from '../../utils/validateConfig';

interface GeneralSectionProps {
  config: Config;
  errors: ConfigErrors;
  onChange: (patch: Partial<Pick<Config, 'Seed' | 'MaxTicks' | 'StartHour'>>) => void;
}

export function GeneralSection({
  config,
  errors,
  onChange,
}: GeneralSectionProps) {
  return (
    <section className="config-section" aria-labelledby="config-general-title">
      <h3 id="config-general-title">Paramètres généraux</h3>
      <p className="hint config-section-hint">
        Un tick correspond exactement à une minute simulée.
      </p>

      <div className="config-grid">
        <div className="config-field">
          <label htmlFor="cfg-seed">Graine aléatoire</label>
          <input
            id="cfg-seed"
            type="number"
            step="1"
            value={formatNumberInput(config.Seed)}
            aria-invalid={Boolean(errors['Seed'])}
            onChange={(e) => onChange({ Seed: parseNumberInput(e.target.value) })}
          />
          <span className="field-hint">
            Garantit la reproductibilité des tirages aléatoires.
          </span>
          {errors['Seed'] && (
            <span className="field-error" role="alert">
              {errors['Seed']}
            </span>
          )}
        </div>

        <div className="config-field">
          <label htmlFor="cfg-max-ticks">Durée de la simulation (ticks)</label>
          <input
            id="cfg-max-ticks"
            type="number"
            step="1"
            value={formatNumberInput(config.MaxTicks)}
            aria-invalid={Boolean(errors['MaxTicks'])}
            onChange={(e) =>
              onChange({ MaxTicks: parseNumberInput(e.target.value) })
            }
          />
          <span className="field-hint">
            Nombre total de minutes simulées (entier &gt; 0).
          </span>
          {errors['MaxTicks'] && (
            <span className="field-error" role="alert">
              {errors['MaxTicks']}
            </span>
          )}
        </div>

        <div className="config-field">
          <label htmlFor="cfg-start-hour">Heure de départ (h)</label>
          <input
            id="cfg-start-hour"
            type="number"
            step="1"
            value={formatNumberInput(config.StartHour)}
            aria-invalid={Boolean(errors['StartHour'])}
            onChange={(e) =>
              onChange({ StartHour: parseNumberInput(e.target.value) })
            }
          />
          <span className="field-hint">
            Heure de la journée au tick 1, entre 0 et 23.
          </span>
          {errors['StartHour'] && (
            <span className="field-error" role="alert">
              {errors['StartHour']}
            </span>
          )}
        </div>
      </div>
    </section>
  );
}

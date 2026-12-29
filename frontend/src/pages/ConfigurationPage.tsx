import { useState } from 'react';
import { CarsSection } from '../components/config/CarsSection';
import { GeneralSection } from '../components/config/GeneralSection';
import { GridSection } from '../components/config/GridSection';
import { InfoBoardSection } from '../components/config/InfoBoardSection';
import { MapSection } from '../components/config/MapSection';
import { StationsSection } from '../components/config/StationsSection';
import { DEFAULT_TICK_INTERVAL_MS } from '../services/simulationApi';
import type { EngineTickIntervalMs } from '../services/simulationApi';
import type { Config, GridConfig } from '../types';
import {
  CONFIG_PRESETS,
  createDefaultGridConfig,
  getPresetById,
} from '../utils/configPresets';
import type { PresetId } from '../utils/configPresets';
import { validateConfig } from '../utils/validateConfig';

interface ConfigurationPageProps {
  presetId: PresetId;
  config: Config;
  initialTickIntervalMs?: EngineTickIntervalMs;
  isStarting?: boolean;
  isBackendRunning?: boolean;
  startError?: string | null;
  onSelectPreset: (presetId: PresetId) => void;
  onResetPreset: () => void;
  onChangeConfig: (nextConfig: Config) => void;
  onChangeInitialTickIntervalMs?: (tickIntervalMs: EngineTickIntervalMs) => void;
  onLaunchSimulation?: () => void;
}

export function ConfigurationPage({
  presetId,
  config,
  initialTickIntervalMs = DEFAULT_TICK_INTERVAL_MS,
  isStarting = false,
  isBackendRunning = false,
  startError = null,
  onSelectPreset,
  onResetPreset,
  onChangeConfig,
  onChangeInitialTickIntervalMs,
  onLaunchSimulation,
}: ConfigurationPageProps) {
  const [savedGrid, setSavedGrid] = useState<GridConfig>(() =>
    createDefaultGridConfig(),
  );

  const preset = getPresetById(presetId);
  const errors = validateConfig(config);
  const errorCount = Object.keys(errors).length;

  const handleToggleGrid = (enabled: boolean) => {
    if (!enabled) {
      if (config.Grid) {
        setSavedGrid({
          ...config.Grid,
          OffPeakHours: config.Grid.OffPeakHours
            ? config.Grid.OffPeakHours.map(([s, e]) => [s, e])
            : [],
          PeakHours: config.Grid.PeakHours
            ? config.Grid.PeakHours.map(([s, e]) => [s, e])
            : [],
        });
      }
      onChangeConfig({ ...config, Grid: null });
      return;
    }
    onChangeConfig({
      ...config,
      Grid: {
        ...savedGrid,
        OffPeakHours: savedGrid.OffPeakHours
          ? savedGrid.OffPeakHours.map(([s, e]) => [s, e])
          : [],
        PeakHours: savedGrid.PeakHours
          ? savedGrid.PeakHours.map(([s, e]) => [s, e])
          : [],
      },
    });
  };

  return (
    <main className="page-panel">
      <h2>Configuration de la simulation</h2>
      <p className="hint">
        Sélectionnez un scénario de référence issu du dépôt ou ajustez les
        paramètres du moteur. La configuration est conservée localement lors de
        la navigation.
      </p>

      <section className="config-preset-bar" aria-label="Scénario prédéfini">
        <div className="config-field config-preset-select">
          <label htmlFor="cfg-preset">Scénario prédéfini</label>
          <select
            id="cfg-preset"
            value={presetId}
            onChange={(e) => onSelectPreset(e.target.value as PresetId)}
          >
            {CONFIG_PRESETS.map((item) => (
              <option key={item.id} value={item.id}>
                {item.label} ({item.sourceFile})
              </option>
            ))}
          </select>
          <span className="field-hint">{preset.description}</span>
        </div>

        <button type="button" onClick={onResetPreset}>
          Restaurer le scénario
        </button>
      </section>

      <form
        className="config-form"
        noValidate
        onSubmit={(e) => e.preventDefault()}
      >
        <GeneralSection
          config={config}
          errors={errors}
          initialTickIntervalMs={initialTickIntervalMs}
          onChange={(patch) => onChangeConfig({ ...config, ...patch })}
          onChangeInitialTickIntervalMs={onChangeInitialTickIntervalMs}
        />

        <MapSection
          map={config.Map}
          errors={errors}
          onChange={(nextMap) => onChangeConfig({ ...config, Map: nextMap })}
        />

        <CarsSection
          cars={config.Cars}
          errors={errors}
          onChange={(nextCars) => onChangeConfig({ ...config, Cars: nextCars })}
        />

        <StationsSection
          stations={config.Stations}
          gridEnabled={Boolean(config.Grid)}
          errors={errors}
          onChange={(nextStations) =>
            onChangeConfig({ ...config, Stations: nextStations })
          }
        />

        <GridSection
          grid={config.Grid}
          errors={errors}
          onToggle={handleToggleGrid}
          onChange={(nextGrid) =>
            onChangeConfig({ ...config, Grid: nextGrid })
          }
        />

        <InfoBoardSection
          infoBoard={config.InfoBoard}
          errors={errors}
          onChange={(nextInfoBoard) =>
            onChangeConfig({ ...config, InfoBoard: nextInfoBoard })
          }
        />

        <div className="config-footer-bar">
          <div className="config-validation-status" role="status">
            {errorCount === 0 ? (
              <span className="status-valid">
                Configuration valide selon les règles du moteur Go.
              </span>
            ) : (
              <span className="status-invalid">
                {errorCount === 1
                  ? '1 erreur de validation à corriger.'
                  : `${errorCount} erreurs de validation à corriger.`}
              </span>
            )}
          </div>

          <div className="page-actions">
            <button
              type="button"
              className="active"
              disabled={
                errorCount > 0 ||
                isStarting ||
                isBackendRunning ||
                !onLaunchSimulation
              }
              title={
                errorCount > 0
                  ? 'Corrigez les erreurs de configuration avant de lancer'
                  : isBackendRunning
                    ? 'Une simulation est déjà en cours d’exécution sur le backend'
                    : 'Envoyer la configuration au backend Go et démarrer la simulation'
              }
              onClick={() => onLaunchSimulation?.()}
            >
              {isStarting ? 'Démarrage en cours…' : 'Lancer la simulation'}
            </button>
            {isBackendRunning && (
              <span className="hint" role="status">
                Une simulation est déjà en cours sur le backend.
              </span>
            )}
          </div>

          {startError && (
            <p className="field-error config-launch-error" role="alert">
              {startError}
            </p>
          )}
        </div>
      </form>
    </main>
  );
}

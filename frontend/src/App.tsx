import { useState } from 'react';
import { Header } from './components/Header';
import type { AppPage } from './components/navigationItems';
import { useSimulationResults } from './hooks/useSimulationResults';
import { ConfigurationPage } from './pages/ConfigurationPage';
import { ResultsPage } from './pages/ResultsPage';
import { SimulationPage } from './pages/SimulationPage';
import { DEFAULT_TICK_INTERVAL_MS } from './services/simulationApi';
import type { EngineTickIntervalMs } from './services/simulationApi';
import type { Config } from './types';
import {
  createConfigFromPreset,
  DEFAULT_PRESET_ID,
} from './utils/configPresets';
import type { PresetId } from './utils/configPresets';

interface AppProps {
  initialPage?: AppPage;
  initialPresetId?: PresetId;
  backendBaseUrl?: string;
}

export function App({
  initialPage = 'simulation',
  initialPresetId = DEFAULT_PRESET_ID,
  backendBaseUrl,
}: AppProps) {
  const [currentPage, setCurrentPage] = useState<AppPage>(initialPage);
  const [presetId, setPresetId] = useState<PresetId>(initialPresetId);
  const [config, setConfig] = useState<Config>(() =>
    createConfigFromPreset(initialPresetId),
  );
  const [initialTickIntervalMs, setInitialTickIntervalMs] =
    useState<EngineTickIntervalMs>(DEFAULT_TICK_INTERVAL_MS);
  const results = useSimulationResults(backendBaseUrl);

  const handleSelectPreset = (nextPresetId: PresetId) => {
    setPresetId(nextPresetId);
    setConfig(createConfigFromPreset(nextPresetId));
    results.clearStartError();
  };

  const handleResetPreset = () => {
    setConfig(createConfigFromPreset(presetId));
    setInitialTickIntervalMs(DEFAULT_TICK_INTERVAL_MS);
    results.clearStartError();
  };

  const handleChangeConfig = (nextConfig: Config) => {
    setConfig(nextConfig);
    if (results.startError) {
      results.clearStartError();
    }
  };

  const handleLaunchSimulation = async () => {
    const started = await results.launchSimulation(
      config,
      presetId,
      initialTickIntervalMs,
    );
    if (started) {
      setCurrentPage('simulation');
    }
  };

  return (
    <>
      <Header currentPage={currentPage} onNavigate={setCurrentPage} />
      {currentPage === 'config' && (
        <ConfigurationPage
          presetId={presetId}
          config={config}
          initialTickIntervalMs={initialTickIntervalMs}
          isStarting={results.isStarting}
          isBackendRunning={results.isBackendRunning}
          startError={results.startError}
          onSelectPreset={handleSelectPreset}
          onResetPreset={handleResetPreset}
          onChangeConfig={handleChangeConfig}
          onChangeInitialTickIntervalMs={setInitialTickIntervalMs}
          onLaunchSimulation={handleLaunchSimulation}
        />
      )}
      {currentPage === 'simulation' && <SimulationPage results={results} />}
      {currentPage === 'results' && (
        <ResultsPage presetId={presetId} results={results} />
      )}
    </>
  );
}

export default App;

import { useState } from 'react';
import { Header } from './components/Header';
import type { AppPage } from './components/navigationItems';
import { useSimulationResults } from './hooks/useSimulationResults';
import { ConfigurationPage } from './pages/ConfigurationPage';
import { ResultsPage } from './pages/ResultsPage';
import { SimulationPage } from './pages/SimulationPage';
import type { Config } from './types';
import {
  createConfigFromPreset,
  DEFAULT_PRESET_ID,
} from './utils/configPresets';
import type { PresetId } from './utils/configPresets';

interface AppProps {
  initialPage?: AppPage;
  initialPresetId?: PresetId;
}

export function App({
  initialPage = 'simulation',
  initialPresetId = DEFAULT_PRESET_ID,
}: AppProps) {
  const [currentPage, setCurrentPage] = useState<AppPage>(initialPage);
  const [presetId, setPresetId] = useState<PresetId>(initialPresetId);
  const [config, setConfig] = useState<Config>(() =>
    createConfigFromPreset(initialPresetId),
  );
  const results = useSimulationResults(presetId, config);

  const handleSelectPreset = (nextPresetId: PresetId) => {
    setPresetId(nextPresetId);
    setConfig(createConfigFromPreset(nextPresetId));
  };

  const handleResetPreset = () => {
    setConfig(createConfigFromPreset(presetId));
  };

  return (
    <>
      <Header currentPage={currentPage} onNavigate={setCurrentPage} />
      {currentPage === 'config' && (
        <ConfigurationPage
          presetId={presetId}
          config={config}
          onSelectPreset={handleSelectPreset}
          onResetPreset={handleResetPreset}
          onChangeConfig={setConfig}
        />
      )}
      {currentPage === 'simulation' && (
        <SimulationPage
          presetId={presetId}
          config={config}
          results={results}
          onResetPreset={handleResetPreset}
        />
      )}
      {currentPage === 'results' && (
        <ResultsPage presetId={presetId} results={results} />
      )}
    </>
  );
}

export default App;

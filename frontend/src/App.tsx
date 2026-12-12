import { useState } from 'react';
import { Header } from './components/Header';
import type { AppPage } from './components/navigationItems';
import { ConfigurationPage } from './pages/ConfigurationPage';
import { ResultsPage } from './pages/ResultsPage';
import { SimulationPage } from './pages/SimulationPage';

interface AppProps {
  initialPage?: AppPage;
}

export function App({ initialPage = 'simulation' }: AppProps) {
  const [currentPage, setCurrentPage] = useState<AppPage>(initialPage);

  return (
    <>
      <Header currentPage={currentPage} onNavigate={setCurrentPage} />
      {currentPage === 'config' && <ConfigurationPage />}
      {currentPage === 'simulation' && <SimulationPage />}
      {currentPage === 'results' && <ResultsPage />}
    </>
  );
}

export default App;

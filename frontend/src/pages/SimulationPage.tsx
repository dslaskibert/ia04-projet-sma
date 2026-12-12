import { InspectorPanel } from '../components/InspectorPanel';
import { MapPanel } from '../components/MapPanel';
import { SimulationToolbar } from '../components/SimulationToolbar';
import { StatsPanel } from '../components/StatsPanel';
import { useDemoMap } from '../hooks/useDemoMap';
import type { MapConfig } from '../types';

interface SimulationPageProps {
  mapConfig: MapConfig;
}

export function SimulationPage({ mapConfig }: SimulationPageProps) {
  const { descriptor, map, loading, error } = useDemoMap(mapConfig);

  return (
    <div>
      <SimulationToolbar tick={null} status={null} />
      <main className="sim-main">
        <MapPanel
          map={map}
          title={descriptor.title}
          subtitle={descriptor.subtitle}
          attribution={descriptor.attribution}
          loading={loading}
          error={error}
        />
        <aside className="sim-aside">
          <StatsPanel statistiques={null} />
          <InspectorPanel />
          <footer className="aside-footer">
            Aperçu cartographique local · moteur non connecté
          </footer>
        </aside>
      </main>
    </div>
  );
}

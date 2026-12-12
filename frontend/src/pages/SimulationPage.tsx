import { InspectorPanel } from '../components/InspectorPanel';
import { MapPanel } from '../components/MapPanel';
import { SimulationToolbar } from '../components/SimulationToolbar';
import { StatsPanel } from '../components/StatsPanel';

export function SimulationPage() {
  return (
    <div>
      <SimulationToolbar tick={null} status={null} />
      <main className="sim-main">
        <MapPanel />
        <aside className="sim-aside">
          <StatsPanel statistiques={null} />
          <InspectorPanel />
          <footer className="aside-footer">
            Structure visuelle · aucune donnée simulée
          </footer>
        </aside>
      </main>
    </div>
  );
}

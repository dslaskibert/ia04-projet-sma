import { useState } from 'react';
import type { Statistiques, StatistiquesCumulees } from '../types';
import { EMPTY_DASH, formatIntegerFr } from '../utils/statsFormatting';
import { CumulativeStatsSection } from './CumulativeStatsSection';
import { InstantaneousStatsSection } from './InstantaneousStatsSection';

export type StatsTab = 'instant' | 'cumulative';

interface StatsPanelProps {
  statistiques?: Statistiques | null;
  statistiquesCumulees?: StatistiquesCumulees | null;
  defaultTab?: StatsTab;
  onSelectCar?: (carId: string) => void;
}

export function StatsPanel({
  statistiques = null,
  statistiquesCumulees = null,
  defaultTab = 'instant',
  onSelectCar,
}: StatsPanelProps) {
  const [activeTab, setActiveTab] = useState<StatsTab>(defaultTab);

  return (
    <section aria-label="Statistiques de la simulation">
      <h2>État de la simulation</h2>

      <div className="stats-summary">
        <div>
          <div className="stats-big">
            {statistiques
              ? formatIntegerFr(statistiques.NombreVoitures)
              : EMPTY_DASH}
          </div>
          <small>Véhicules</small>
        </div>
        <div>
          <div className="stats-big">
            {statistiques
              ? formatIntegerFr(statistiques.NombreStations)
              : EMPTY_DASH}
          </div>
          <small>Stations</small>
        </div>
      </div>

      <div
        className="stats-tabs"
        role="tablist"
        aria-label="Type d’indicateurs statistiques"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'instant'}
          className={activeTab === 'instant' ? 'stats-tab active' : 'stats-tab'}
          onClick={() => setActiveTab('instant')}
        >
          Instantanées
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'cumulative'}
          className={
            activeTab === 'cumulative' ? 'stats-tab active' : 'stats-tab'
          }
          onClick={() => setActiveTab('cumulative')}
        >
          Cumulées
        </button>
      </div>

      <div role="tabpanel">
        {activeTab === 'instant' ? (
          <InstantaneousStatsSection
            statistiques={statistiques}
            onSelectCar={onSelectCar}
          />
        ) : (
          <CumulativeStatsSection statistiquesCumulees={statistiquesCumulees} />
        )}
      </div>
    </section>
  );
}

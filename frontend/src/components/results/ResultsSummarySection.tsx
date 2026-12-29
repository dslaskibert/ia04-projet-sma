import type {
  SimulationDataSource,
  SimulationResultEntry,
} from '../../types';
import {
  EMPTY_DASH,
  formatIntegerFr,
  formatKm,
  formatMinutes,
  formatPercentFromRatio,
} from '../../utils/statsFormatting';
import { CumulativeStatsSection } from '../CumulativeStatsSection';

interface ResultsSummarySectionProps {
  latest: SimulationResultEntry;
  source: SimulationDataSource;
  isCompleted: boolean;
  scenarioLabel: string;
  isExcerpt: boolean;
  excerptNote: string | null;
}

export function ResultsSummarySection({
  latest,
  source,
  isCompleted,
  scenarioLabel,
  isExcerpt,
  excerptNote,
}: ResultsSummarySectionProps) {
  const stats = latest.statistiques;
  const cumul = latest.statistiquesCumulees;
  const lastTick = latest.snapshot.simulation.tick;

  return (
    <section
      className="results-section"
      aria-label="Résumé de la simulation"
    >
      <div className="results-status-bar">
        <strong>{scenarioLabel}</strong>
      </div>

      {source === 'demo' && isExcerpt && excerptNote && (
        <p className="results-excerpt-note" role="note">
          <strong>Démonstration abrégée :</strong> {excerptNote}
        </p>
      )}

      {!isCompleted && (
        <p className="hint results-provisional-hint">
          La simulation n’a pas encore atteint son état final (<code>completed</code>).
          Les indicateurs ci-dessous reflètent l’historique disponible jusqu’au tick{' '}
          {lastTick}.
        </p>
      )}

      <div className="results-kpi-grid">
        <div className="results-kpi-card">
          <span className="results-kpi-label">Durée simulée</span>
          <strong className="results-kpi-value">
            {cumul ? formatMinutes(cumul.DureeSimulee) : EMPTY_DASH}
          </strong>
        </div>
        <div className="results-kpi-card">
          <span className="results-kpi-label">
            Véhicules (dernier tick) / Stations
          </span>
          <strong className="results-kpi-value">
            {stats
              ? `${formatIntegerFr(stats.NombreVoitures)} / ${formatIntegerFr(stats.NombreStations)}`
              : EMPTY_DASH}
          </strong>
        </div>
        <div className="results-kpi-card">
          <span className="results-kpi-label">
            Véhicules arrivés (dernier tick)
          </span>
          <strong className="results-kpi-value">
            {stats ? formatIntegerFr(stats.VoituresArrivees) : EMPTY_DASH}
          </strong>
        </div>
        <div className="results-kpi-card">
          <span className="results-kpi-label">Véhicules immobilisés</span>
          <strong className="results-kpi-value">
            {cumul
              ? formatIntegerFr(cumul.NombreTotalVoituresImmobilisees)
              : stats
                ? formatIntegerFr(stats.VoituresImmobilisees)
                : EMPTY_DASH}
          </strong>
        </div>
        <div className="results-kpi-card">
          <span className="results-kpi-label">Temps moyen d’attente</span>
          <strong className="results-kpi-value">
            {cumul ? formatMinutes(cumul.TempsMoyenAttente, 1) : EMPTY_DASH}
          </strong>
        </div>
        <div className="results-kpi-card">
          <span className="results-kpi-label">Taux d’occupation moyen</span>
          <strong className="results-kpi-value">
            {cumul
              ? formatPercentFromRatio(cumul.TauxOccupationMoyen, 1)
              : EMPTY_DASH}
          </strong>
        </div>
        <div className="results-kpi-card">
          <span className="results-kpi-label">Distance totale</span>
          <strong className="results-kpi-value">
            {cumul ? formatKm(cumul.DistanceTotaleParcourue, 2) : EMPTY_DASH}
          </strong>
        </div>
        <div className="results-kpi-card">
          <span className="results-kpi-label">Distance moyenne</span>
          <strong className="results-kpi-value">
            {cumul ? formatKm(cumul.DistanceMoyenneParcourue, 2) : EMPTY_DASH}
          </strong>
        </div>
      </div>

      <details className="config-details results-cumul-details" open>
        <summary>
          <span>Détail complet des indicateurs cumulés (11 indicateurs)</span>
        </summary>
        <div className="config-details-body">
          <CumulativeStatsSection statistiquesCumulees={cumul} />
        </div>
      </details>
    </section>
  );
}

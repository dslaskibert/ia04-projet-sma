import type { StatistiquesCumulees } from '../types';
import {
  EMPTY_DASH,
  formatIntegerFr,
  formatKm,
  formatMinutes,
  formatPercentFromRatio,
} from '../utils/statsFormatting';

interface CumulativeStatsSectionProps {
  statistiquesCumulees: StatistiquesCumulees | null;
}

export function CumulativeStatsSection({
  statistiquesCumulees,
}: CumulativeStatsSectionProps) {
  return (
    <div className="stats-section" aria-label="Statistiques cumulées">
      <p className="hint stats-section-caption">
        Valeurs cumulées par le backend depuis le début de la simulation jusqu’au
        tick affiché.
      </p>

      <h3>Exécution</h3>
      <div>
        <div className="metric-row">
          <span>Ticks exécutés</span>
          <b>
            {statistiquesCumulees
              ? formatIntegerFr(statistiquesCumulees.NombreTicksExecutes)
              : EMPTY_DASH}
          </b>
        </div>
        <div className="metric-row">
          <span>Durée simulée</span>
          <b>
            {statistiquesCumulees
              ? formatMinutes(statistiquesCumulees.DureeSimulee)
              : EMPTY_DASH}
          </b>
        </div>
      </div>

      <h3>Distance parcourue</h3>
      <div>
        <div className="metric-row">
          <span>Distance totale</span>
          <b>
            {statistiquesCumulees
              ? formatKm(statistiquesCumulees.DistanceTotaleParcourue, 2)
              : EMPTY_DASH}
          </b>
        </div>
        <div className="metric-row">
          <span>Distance moyenne</span>
          <b>
            {statistiquesCumulees
              ? formatKm(statistiquesCumulees.DistanceMoyenneParcourue, 2)
              : EMPTY_DASH}
          </b>
        </div>
      </div>

      <h3>Attente et charge</h3>
      <div>
        <div className="metric-row">
          <span>Temps total d’attente</span>
          <b>
            {statistiquesCumulees
              ? formatMinutes(statistiquesCumulees.TempsTotalAttente)
              : EMPTY_DASH}
          </b>
        </div>
        <div className="metric-row">
          <span>Temps moyen d’attente</span>
          <b>
            {statistiquesCumulees
              ? formatMinutes(statistiquesCumulees.TempsMoyenAttente, 1)
              : EMPTY_DASH}
          </b>
        </div>
        <div className="metric-row">
          <span>Temps maximal d’attente</span>
          <b>
            {statistiquesCumulees
              ? formatMinutes(statistiquesCumulees.TempsMaximalAttente)
              : EMPTY_DASH}
          </b>
        </div>
        <div className="metric-row">
          <span>Temps total de charge</span>
          <b>
            {statistiquesCumulees
              ? formatMinutes(statistiquesCumulees.TempsTotalCharge)
              : EMPTY_DASH}
          </b>
        </div>
      </div>

      <h3>Occupation et immobilisations</h3>
      <div>
        <div className="metric-row">
          <span>Taux d’occupation moyen</span>
          <b>
            {statistiquesCumulees
              ? formatPercentFromRatio(
                  statistiquesCumulees.TauxOccupationMoyen,
                  1,
                )
              : EMPTY_DASH}
          </b>
        </div>
        <div className="metric-row">
          <span>Taux d’occupation maximal</span>
          <b>
            {statistiquesCumulees
              ? formatPercentFromRatio(
                  statistiquesCumulees.TauxOccupationMaximal,
                  1,
                )
              : EMPTY_DASH}
          </b>
        </div>
        <div className="metric-row">
          <span>Véhicules immobilisés</span>
          <b>
            {statistiquesCumulees
              ? formatIntegerFr(
                  statistiquesCumulees.NombreTotalVoituresImmobilisees,
                )
              : EMPTY_DASH}
          </b>
        </div>
      </div>
    </div>
  );
}

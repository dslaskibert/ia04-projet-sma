import { useMemo, useState } from 'react';
import { SimpleLineChart } from '../components/charts/SimpleLineChart';
import { AgentEvolutionSection } from '../components/results/AgentEvolutionSection';
import type { EvolutionAgentKind } from '../components/results/AgentEvolutionSection';
import { ResultsSummarySection } from '../components/results/ResultsSummarySection';
import { StationComparisonSection } from '../components/results/StationComparisonSection';
import { VehicleComparisonSection } from '../components/results/VehicleComparisonSection';
import type { SimulationResultsController } from '../hooks/useSimulationResults';
import { DEFAULT_PRESET_ID, getPresetById } from '../utils/configPresets';
import type { PresetId } from '../utils/configPresets';
import {
  buildSimulationTimeSeries,
  collectHistoricalCarStats,
} from '../utils/resultsData';

interface ResultsPageProps {
  presetId?: PresetId;
  results?: SimulationResultsController | null;
}

export function ResultsPage({
  presetId = DEFAULT_PRESET_ID,
  results = null,
}: ResultsPageProps) {
  const entries = useMemo(
    () => (results ? results.history.entries : []),
    [results],
  );
  const latest = results ? results.latestResult : null;
  const runId = results?.history.runId ?? 'none';

  const [evolutionSelection, setEvolutionSelection] = useState<{
    runId: string;
    kind: EvolutionAgentKind;
    id: string;
  }>({ runId, kind: 'car', id: '' });

  const activeSelection =
    evolutionSelection.runId === runId
      ? evolutionSelection
      : { runId, kind: 'car' as EvolutionAgentKind, id: '' };

  const timeSeries = useMemo(
    () => buildSimulationTimeSeries(entries),
    [entries],
  );

  const historicalCars = useMemo(
    () => collectHistoricalCarStats(entries),
    [entries],
  );

  const scenarioLabel =
    results?.activeRun?.scenarioLabel ?? getPresetById(presetId).label;

  const handleSelectStation = (stationId: string) => {
    setEvolutionSelection({ runId, kind: 'station', id: stationId });
  };

  const handleSelectCar = (carId: string) => {
    setEvolutionSelection({ runId, kind: 'car', id: carId });
  };

  return (
    <main className="page-panel results-page">
      <h2>Résultats et graphiques</h2>

      {!results || entries.length === 0 || !latest ? (
        <section className="results-empty-state" aria-label="Aucun résultat">
          <p className="results-empty">
            Aucun résultat enregistré pour le moment.
          </p>
          <p className="hint">
            Lancez une simulation depuis l’onglet Configuration pour collecter
            les résultats produits par le backend Go.
          </p>
        </section>
      ) : (
        <>
          <ResultsSummarySection
            latest={latest}
            source={results.source}
            isCompleted={results.isCompleted}
            scenarioLabel={scenarioLabel}
            isExcerpt={false}
            excerptNote={null}
          />

          <section
            className="results-section"
            aria-label="Graphiques d’évolution temporelle"
          >
            <h3>Évolution temporelle</h3>
            <div className="charts-grid">
              <SimpleLineChart
                title="États des véhicules"
                unit="véh."
                series={timeSeries.carStatuses}
                yMin={0}
                decimals={0}
              />
              <SimpleLineChart
                title="Batteries"
                unit="kWh"
                series={timeSeries.batteries}
                yMin={0}
                decimals={1}
              />
              <SimpleLineChart
                title="Occupation des stations"
                unit="%"
                series={timeSeries.stationOccupation}
                yMin={0}
                yMax={100}
                decimals={1}
              />
              <SimpleLineChart
                title="Files d’attente"
                unit="véh."
                series={timeSeries.queues}
                yMin={0}
                decimals={1}
              />
              <SimpleLineChart
                title="Temps cumulés d’attente et de charge"
                unit="min"
                series={timeSeries.cumulativeTimes}
                yMin={0}
                decimals={0}
              />
              <SimpleLineChart
                title="Temps moyen d’attente"
                unit="min"
                series={timeSeries.averageWaitTime}
                yMin={0}
                decimals={1}
              />
              <SimpleLineChart
                title="Distance totale parcourue"
                unit="km"
                series={timeSeries.totalDistance}
                yMin={0}
                decimals={1}
              />
              <SimpleLineChart
                title="Distance moyenne parcourue"
                unit="km"
                series={timeSeries.averageDistance}
                yMin={0}
                decimals={2}
              />
            </div>
          </section>

          <StationComparisonSection
            stations={latest.statistiquesStations}
            selectedStationId={
              activeSelection.kind === 'station' ? activeSelection.id : null
            }
            onSelectStation={handleSelectStation}
          />

          <VehicleComparisonSection
            cars={historicalCars.cars}
            removedCarIds={historicalCars.removedCarIds}
            selectedCarId={
              activeSelection.kind === 'car' ? activeSelection.id : null
            }
            onSelectCar={handleSelectCar}
          />

          <AgentEvolutionSection
            entries={entries}
            latest={latest}
            agentKind={activeSelection.kind}
            selectedId={activeSelection.id}
            onChangeKind={(kind) =>
              setEvolutionSelection({ runId, kind, id: '' })
            }
            onChangeId={(id) =>
              setEvolutionSelection({
                runId,
                kind: activeSelection.kind,
                id,
              })
            }
          />
        </>
      )}
    </main>
  );
}

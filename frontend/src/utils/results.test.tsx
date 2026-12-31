import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { SimpleBarChart } from '../components/charts/SimpleBarChart';
import { SimpleLineChart } from '../components/charts/SimpleLineChart';
import { AgentEvolutionSection } from '../components/results/AgentEvolutionSection';
import { ResultsSummarySection } from '../components/results/ResultsSummarySection';
import { StationComparisonSection } from '../components/results/StationComparisonSection';
import { VehicleComparisonSection } from '../components/results/VehicleComparisonSection';
import type { SimulationResultsController } from '../hooks/useSimulationResults';
import { minimalResultatBackend, minimalSnapshot } from '../mocks/contracts.fixture';
import { ResultsPage } from '../pages/ResultsPage';
import type { SimulationResultEntry, StatistiquesStation, StatistiquesVoiture } from '../types';
import {
  buildCarEvolution,
  buildSimulationTimeSeries,
  buildStationComparisonCharts,
  buildStationEvolution,
  collectHistoricalCarStats,
  compareNaturalId,
  filterAndSortCarStats,
  normalizeOrderedHistory,
  sortStationStats,
} from './resultsData';
import {
  appendSimulationResult,
  createEmptyHistoryState,
  entryFromBackendResult,
  entryFromDemoSnapshot,
  selectHistoryTick,
} from './simulationHistory';
import { loadDemoResults } from './snapshotPlayback';

function makeEntryAtTick(
  tick: number,
  status: 'running' | 'completed' = 'running',
  withStats = true,
): SimulationResultEntry {
  const snapshot = {
    ...minimalSnapshot,
    simulation: { ...minimalSnapshot.simulation, tick, status },
  };
  if (!withStats) {
    return entryFromDemoSnapshot(snapshot);
  }
  return entryFromBackendResult({
    ...minimalResultatBackend,
    Snapshot: snapshot,
    Statistiques: {
      ...minimalResultatBackend.Statistiques,
      TauxOccupation: Math.min(1, tick / 10),
    },
    StatistiquesCumulees: {
      ...minimalResultatBackend.StatistiquesCumulees,
      NombreTicksExecutes: tick,
      DureeSimulee: tick,
      DistanceTotaleParcourue: tick * 2.5,
      DistanceMoyenneParcourue: (tick * 2.5) / 3,
    },
  });
}

describe('Construction des séries temporelles, ordre des ticks et valeurs manquantes', () => {
  it('trie les ticks, déduplique un tick répété completed et construit les 8 groupes de séries', () => {
    const entries = [
      makeEntryAtTick(3, 'running'),
      makeEntryAtTick(1, 'running'),
      makeEntryAtTick(2, 'running'),
      makeEntryAtTick(3, 'completed'),
    ];

    const ordered = normalizeOrderedHistory(entries);
    expect(ordered.map((e) => e.snapshot.simulation.tick)).toEqual([1, 2, 3]);
    expect(ordered[2].snapshot.simulation.status).toBe('completed');

    const bundle = buildSimulationTimeSeries(entries);
    expect(bundle.ticks).toEqual([1, 2, 3]);
    expect(bundle.carStatuses).toHaveLength(6);
    expect(bundle.batteries).toHaveLength(3);
    expect(bundle.stationOccupation).toHaveLength(2);
    expect(bundle.queues).toHaveLength(3);
    expect(bundle.cumulativeTimes).toHaveLength(2);
    expect(bundle.averageWaitTime).toHaveLength(1);
    expect(bundle.totalDistance).toHaveLength(1);
    expect(bundle.averageDistance).toHaveLength(1);

    // Taux d'occupation instantané converti de [0, 1] vers % (10%, 20%, 30%)
    expect(bundle.stationOccupation[0].points.map((p) => p.value)).toEqual([
      10, 20, 30,
    ]);
  });

  it('préserve les valeurs manquantes à null sans jamais les remplacer par 0 et gère 240 ticks', () => {
    const entries = [
      makeEntryAtTick(1, 'running', true),
      makeEntryAtTick(2, 'running', false), // statistiques backend absentes
      makeEntryAtTick(3, 'running', true),
    ];

    const bundle = buildSimulationTimeSeries(entries);
    expect(bundle.batteries[0].points.map((p) => p.value)).toEqual([
      26,
      null,
      26,
    ]);
    expect(bundle.totalDistance[0].points.map((p) => p.value)).toEqual([
      2.5,
      null,
      7.5,
    ]);

    // Vérifie que SimpleLineChart coupe la ligne en deux segments (deux <circle> isolés) sans tracer de 0
    const chartHtml = renderToStaticMarkup(
      <SimpleLineChart
        title="Distance totale"
        unit="km"
        series={bundle.totalDistance}
      />,
    );
    expect(chartHtml).toContain('<circle');
    expect(chartHtml).not.toContain('<animate');
    expect(chartHtml).not.toContain('transition');

    // Scénario 240 ticks
    const longHistory: SimulationResultEntry[] = [];
    for (let t = 1; t <= 240; t++) {
      longHistory.push(makeEntryAtTick(t, t === 240 ? 'completed' : 'running'));
    }
    const longBundle = buildSimulationTimeSeries(longHistory);
    expect(longBundle.ticks).toHaveLength(240);
    expect(longBundle.ticks[0]).toBe(1);
    expect(longBundle.ticks[239]).toBe(240);
  });
});

describe('Comparaison des stations, tri et recherche des véhicules, évolution individuelle', () => {
  it('trie les stations et véhicules avec ordre naturel sur les IDs et filtre par recherche', () => {
    expect(compareNaturalId('car-2', 'car-10')).toBeLessThan(0);
    expect(compareNaturalId('station-2', 'station-10')).toBeLessThan(0);

    const stations: StatistiquesStation[] = [
      { ...minimalResultatBackend.StatistiquesStations[0], ID: 'station-10', EnergieFournie: 20 },
      { ...minimalResultatBackend.StatistiquesStations[0], ID: 'station-2', EnergieFournie: 50 },
      { ...minimalResultatBackend.StatistiquesStations[1], ID: 'station-1', EnergieFournie: 10 },
    ];

    expect(sortStationStats(stations, 'ID', 'asc').map((s) => s.ID)).toEqual([
      'station-1',
      'station-2',
      'station-10',
    ]);
    expect(
      sortStationStats(stations, 'EnergieFournie', 'desc').map((s) => s.ID),
    ).toEqual(['station-2', 'station-10', 'station-1']);

    const bars = buildStationComparisonCharts(stations);
    expect(bars.energyDelivered.map((b) => b.id)).toEqual([
      'station-1',
      'station-2',
      'station-10',
    ]);

    const cars: StatistiquesVoiture[] = [
      { ...minimalResultatBackend.StatistiquesVoitures[0], ID: 'car-10', DistanceParcourue: 3 },
      { ...minimalResultatBackend.StatistiquesVoitures[1], ID: 'car-2', DistanceParcourue: 12 },
      { ...minimalResultatBackend.StatistiquesVoitures[2], ID: 'car-1', DistanceParcourue: 7 },
    ];

    expect(filterAndSortCarStats(cars, '', 'ID', 'asc').map((c) => c.ID)).toEqual([
      'car-1',
      'car-2',
      'car-10',
    ]);
    expect(
      filterAndSortCarStats(cars, 'car-1', 'DistanceParcourue', 'desc').map(
        (c) => c.ID,
      ),
    ).toEqual(['car-1', 'car-10']);
  });

  it('extrait l’évolution individuelle d’un seul véhicule ou d’une seule station', async () => {
    const expResults = await loadDemoResults('experience');
    let history = createEmptyHistoryState('demo-experience-0', 'demo');
    for (const res of expResults) {
      history = appendSimulationResult(history, entryFromBackendResult(res), {
        runId: 'demo-experience-0',
      });
    }

    const carEvo = buildCarEvolution(history.entries, 'car-42');
    expect(carEvo.ticks).toHaveLength(25);
    expect(carEvo.latest?.ID).toBe('car-42');
    expect(carEvo.batteries[0].points[24].value).toBeCloseTo(14.754955, 4);

    const stationEvo = buildStationEvolution(history.entries, 'station-1');
    expect(stationEvo.ticks).toHaveLength(25);
    expect(stationEvo.latest?.ID).toBe('station-1');

    const latest = history.entries[history.entries.length - 1];
    const evoHtml = renderToStaticMarkup(
      <AgentEvolutionSection
        entries={history.entries}
        latest={latest}
        agentKind="car"
        selectedId="car-42"
        onChangeKind={() => undefined}
        onChangeId={() => undefined}
      />,
    );
    expect(evoHtml).toContain('Batterie — car-42');
    expect(evoHtml).toContain('Distance parcourue — car-42');
    expect(evoHtml).not.toContain('Batterie — car-1');
  });
});

describe('Rendu de la page Résultats, états provisoire/final, sans données et préservation de l’historique', () => {
  it('affiche un état vide simple sans données et gère les graphiques sans données', () => {
    const emptyPage = renderToStaticMarkup(<ResultsPage />);
    expect(emptyPage).toContain('Résultats et graphiques');
    expect(emptyPage).toContain('Aucun résultat enregistré pour le moment.');

    const emptyLine = renderToStaticMarkup(
      <SimpleLineChart
        title="Vide"
        unit="kWh"
        series={[{ id: 'a', label: 'A', color: '#32684b', points: [{ tick: 1, value: null }] }]}
      />,
    );
    expect(emptyLine).toContain('Données indisponibles pour ce graphique.');

    const emptyBar = renderToStaticMarkup(
      <SimpleBarChart title="Vide" unit="%" data={[]} />,
    );
    expect(emptyBar).toContain('Données indisponibles pour ce graphique.');
  });

  it('distingue résultats provisoires et finaux, identifie les démos abrégées et utilise tout l’historique', async () => {
    const expResults = await loadDemoResults('experience');
    let history = createEmptyHistoryState('demo-experience-0', 'demo');
    for (let i = 0; i < 10; i++) {
      history = appendSimulationResult(
        history,
        entryFromBackendResult(expResults[i]),
      );
    }

    // Même si la page Simulation consulte un tick antérieur (tick 3), Résultats affiche tout l'historique (tick 10)
    history = selectHistoryTick(history, 3);
    const provisionalHtml = renderToStaticMarkup(
      <ResultsSummarySection
        latest={history.entries[history.entries.length - 1]}
        source="demo"
        isCompleted={history.isCompleted}
        scenarioLabel="Compiègne — Centre-ville"
        isExcerpt={true}
        excerptNote="Extrait réel de démonstration (25 premiers ticks sur 180) exécuté par le moteur Go."
      />,
    );
    expect(provisionalHtml).toContain('Compiègne — Centre-ville');
    expect(provisionalHtml).toContain('Démonstration abrégée');
    expect(provisionalHtml).toContain('jusqu’au tick 10');
    expect(provisionalHtml).not.toContain('Résultats provisoires');
    expect(provisionalHtml).not.toContain('Démonstration locale (résultats réels Go)');
    expect(provisionalHtml).not.toContain('Valeurs cumulées par le backend');

    // Réception jusqu'au snapshot terminal completed
    for (let i = 10; i < expResults.length; i++) {
      history = appendSimulationResult(
        history,
        entryFromBackendResult(expResults[i]),
      );
    }

    const latest = history.entries[history.entries.length - 1];

    const controllerStub = {
      source: 'backend',
      activeRun: {
        runId: 'backend-1',
        map: { version: 'v1', nodes: [], edges: [] },
        mapTitle: 'Compiègne — Centre-ville',
        scenarioLabel: 'Compiègne — Centre-ville',
        infoBoardConfig: {
          Mode: 'perfect',
          DelayTicks: 0,
          NoiseQueueStd: 0,
          NoisePriceStd: 0,
          RelayRefreshTicks: 0,
        },
      },
      isStarting: false,
      isBackendRunning: false,
      isEnginePaused: false,
      isUpdatingPause: false,
      startError: null,
      engineTickIntervalMs: 250,
      isUpdatingSpeed: false,
      infoBoardMode: 'perfect',
      isUpdatingInfoBoard: false,
      isSpawningCar: false,
      isMutatingSelection: false,
      controlError: null,
      streamStatus: 'closed',
      streamError: null,
      streamClosedUnexpectedly: false,
      invalidMessageCount: 0,
      lastInvalidMessageError: null,
      currentResult: history.entries[2], // tick 3 sélectionné sur Simulation
      currentSnapshot: history.entries[2].snapshot,
      previousSnapshot: history.entries[1].snapshot,
      statistiques: history.entries[2].statistiques,
      statistiquesCumulees: history.entries[2].statistiquesCumulees,
      statistiquesVoitures: history.entries[2].statistiquesVoitures,
      statistiquesStations: history.entries[2].statistiquesStations,
      history,
      latestResult: latest,
      viewedTick: 3,
      latestTick: 25,
      viewedIndex: 2,
      uniqueTicksCount: 25,
      executedTicksCount: 25,
      messagesReceived: 26,
      isViewingLatest: false,
      isCompleted: true,
      visualPlaybackStatus: 'finished',
      speedMs: 1000,
      play: () => undefined,
      pause: () => undefined,
      stepNext: () => undefined,
      reset: () => undefined,
      setSpeed: () => undefined,
      selectTick: () => undefined,
      selectIndex: () => undefined,
      stepHistoryPrev: () => undefined,
      stepHistoryNext: () => undefined,
      followLatest: () => undefined,
      launchSimulation: async () => true,
      toggleEnginePause: async () => true,
      changeEngineSpeed: async () => true,
      changeInfoBoardMode: async () => true,
      addCar: async () => true,
      removeCar: async () => true,
      changeStationBreakdown: async () => true,
      toggleEdge: async () => true,
      reconnectStream: () => undefined,
      clearStartError: () => undefined,
      connectBackendStream: () => undefined,
      disconnectBackendStream: () => undefined,
      ingestBackendResult: () => undefined,
    } satisfies SimulationResultsController;

    const fullPageHtml = renderToStaticMarkup(
      <ResultsPage presetId="experience" results={controllerStub} />,
    );

    expect(fullPageHtml).toContain('Compiègne — Centre-ville');
    expect(fullPageHtml).not.toContain('Résultats finaux');
    expect(fullPageHtml).not.toContain('26 messages');
    expect(fullPageHtml).not.toContain('Démonstration locale (résultats réels Go)');
    expect(fullPageHtml).not.toContain('Valeurs cumulées par le backend');
    expect(fullPageHtml).toContain('817,69 km');
    expect(fullPageHtml).toContain('États des véhicules');
    expect(fullPageHtml).toContain('Batteries');
    expect(fullPageHtml).toContain('Occupation des stations');
    expect(fullPageHtml).toContain('Files d’attente');
    expect(fullPageHtml).toContain('Temps cumulés d’attente et de charge');
    expect(fullPageHtml).toContain('Temps moyen d’attente');
    expect(fullPageHtml).toContain('Distance totale parcourue');
    expect(fullPageHtml).toContain('Distance moyenne parcourue');
    expect(fullPageHtml).toContain('Comparaison entre stations');
    expect(fullPageHtml).toContain('Comparaison entre véhicules');
    expect(fullPageHtml).toContain('Évolution individuelle d’un agent');
    expect(fullPageHtml).not.toContain('<animate');

    // Vérifie les tables dédiées (14 indicateurs station, 7 indicateurs véhicule)
    const stationTableHtml = renderToStaticMarkup(
      <StationComparisonSection stations={latest.statistiquesStations} />,
    );
    expect(stationTableHtml).toContain('station-1');
    expect(stationTableHtml).toContain('Ép. sat.');

    const carTableHtml = renderToStaticMarkup(
      <VehicleComparisonSection cars={latest.statistiquesVoitures} />,
    );
    expect(carTableHtml).toContain('80 / 80 véhicules');
    expect(carTableHtml).toContain('car-42');
  });

  it('inclut les véhicules retirés et ajoutés dans les résultats finaux avec marqueur Retiré et sans valeurs inventées', () => {
    const car1: StatistiquesVoiture = {
      ...minimalResultatBackend.StatistiquesVoitures[0],
      ID: 'car-1',
      DistanceParcourue: 5,
    };
    const car2Tick1: StatistiquesVoiture = {
      ...minimalResultatBackend.StatistiquesVoitures[1],
      ID: 'car-2',
      DistanceParcourue: 2,
      BatterieActuelle: 30,
    };
    const car2Tick2: StatistiquesVoiture = {
      ...car2Tick1,
      DistanceParcourue: 4.5,
      BatterieActuelle: 27,
    };
    const car4Tick2: StatistiquesVoiture = {
      ...minimalResultatBackend.StatistiquesVoitures[2],
      ID: 'car-4',
      DistanceParcourue: 1,
      BatterieActuelle: 50,
    };
    const car4Tick3: StatistiquesVoiture = {
      ...car4Tick2,
      DistanceParcourue: 3,
      BatterieActuelle: 46,
    };

    const makeDynamicEntry = (
      tick: number,
      status: 'running' | 'completed',
      cars: StatistiquesVoiture[],
    ): SimulationResultEntry =>
      entryFromBackendResult({
        ...minimalResultatBackend,
        Snapshot: {
          ...minimalSnapshot,
          simulation: { ...minimalSnapshot.simulation, tick, status },
        },
        StatistiquesVoitures: cars,
      });

    // Tick 1 : car-1, car-2
    // Tick 2 : car-1, car-2, car-4 (ajouté)
    // Tick 3 (running + completed) : car-1, car-4 (car-2 retiré)
    const entries = [
      makeDynamicEntry(1, 'running', [car1, car2Tick1]),
      makeDynamicEntry(2, 'running', [car1, car2Tick2, car4Tick2]),
      makeDynamicEntry(3, 'running', [{ ...car1, DistanceParcourue: 8 }, car4Tick3]),
      makeDynamicEntry(3, 'completed', [{ ...car1, DistanceParcourue: 8 }, car4Tick3]),
    ];

    const { cars, removedCarIds } = collectHistoricalCarStats(entries);
    expect(cars.map((c) => c.ID)).toEqual(['car-1', 'car-2', 'car-4']);
    expect(cars.find((c) => c.ID === 'car-2')?.DistanceParcourue).toBe(4.5);
    expect(removedCarIds.has('car-2')).toBe(true);
    expect(removedCarIds.has('car-1')).toBe(false);
    expect(removedCarIds.has('car-4')).toBe(false);

    // Pas de valeurs inventées après suppression (car-2 au tick 3 = null) ni avant ajout (car-4 au tick 1 = null)
    const car2Evo = buildCarEvolution(entries, 'car-2');
    expect(car2Evo.ticks).toEqual([1, 2, 3]);
    expect(car2Evo.distance[0].points.map((p) => p.value)).toEqual([2, 4.5, null]);
    expect(car2Evo.latest?.DistanceParcourue).toBe(4.5);

    const car4Evo = buildCarEvolution(entries, 'car-4');
    expect(car4Evo.distance[0].points.map((p) => p.value)).toEqual([null, 1, 3]);

    // Table de comparaison : inclut car-2 avec le marqueur "Retiré"
    const tableHtml = renderToStaticMarkup(
      <VehicleComparisonSection cars={cars} removedCarIds={removedCarIds} />,
    );
    expect(tableHtml).toContain('3 / 3 véhicules');
    expect(tableHtml).toContain('car-2');
    expect(tableHtml).toContain('4,50 km');
    expect(tableHtml).toContain('Retiré');

    // Évolution individuelle : permet de sélectionner car-2 avec le marqueur "Retiré"
    const evoHtml = renderToStaticMarkup(
      <AgentEvolutionSection
        entries={entries}
        latest={entries[3]}
        agentKind="car"
        selectedId="car-2"
        onChangeKind={() => undefined}
        onChangeId={() => undefined}
      />,
    );
    expect(evoHtml).toContain('Véhicule (3)');
    expect(evoHtml).toContain('car-2 (Retiré)');
    expect(evoHtml).toContain('Batterie — car-2');
  });
});

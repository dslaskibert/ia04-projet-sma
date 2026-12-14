import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { CarInspector } from '../components/CarInspector';
import { CumulativeStatsSection } from '../components/CumulativeStatsSection';
import { InstantaneousStatsSection } from '../components/InstantaneousStatsSection';
import { StationInspector } from '../components/StationInspector';
import { StatsPanel } from '../components/StatsPanel';
import { minimalResultatBackend } from '../mocks/contracts.fixture';
import { validateResultatBackend } from '../services/simulationStream';
import type { Statistiques, StatistiquesCumulees } from '../types';
import { resolveSelectedAgent } from './agentInspection';
import {
  appendSimulationResult,
  createEmptyHistoryState,
  entryFromBackendResult,
  followLatestHistory,
  getViewedResult,
  resetSimulationHistory,
  selectHistoryTick,
} from './simulationHistory';
import { loadDemoResults } from './snapshotPlayback';
import {
  EMPTY_DASH,
  formatDecimalFr,
  formatEuros,
  formatIntegerFr,
  formatKm,
  formatKWh,
  formatMinutes,
  formatPercentFromRatio,
  formatPricePerKWh,
  UNAVAILABLE_LABEL,
} from './statsFormatting';

describe('Formatage français et distinction zéro / indisponible', () => {
  it('formate chaque unité au format français et convertit correctement les ratios [0, 1] en pourcentages', () => {
    expect(formatKWh(17.74, 1)).toBe('17,7 kWh');
    expect(formatKWh(15, 2)).toBe('15,00 kWh');
    expect(formatKm(817.686, 2)).toBe('817,69 km');
    expect(formatMinutes(21)).toBe('21 min');
    expect(formatMinutes(2.5, 1)).toBe('2,5 min');
    expect(formatPercentFromRatio(0.666666, 1)).toBe('66,7 %');
    expect(formatPercentFromRatio(1, 1)).toBe('100,0 %');
    expect(formatEuros(5.7, 2)).toBe('5,70 €');
    expect(formatPricePerKWh(0.38, 2)).toBe('0,38 €/kWh');
    expect(formatIntegerFr(80)).toBe('80');
    expect(formatDecimalFr(1.25, 1)).toBe('1,3');
  });

  it('ne confond jamais la valeur 0 réelle avec une donnée indisponible', () => {
    expect(formatKWh(0, 1)).toBe('0,0 kWh');
    expect(formatKm(0, 2)).toBe('0,00 km');
    expect(formatMinutes(0)).toBe('0 min');
    expect(formatPercentFromRatio(0, 1)).toBe('0,0 %');
    expect(formatEuros(0, 2)).toBe('0,00 €');
    expect(formatIntegerFr(0)).toBe('0');
    expect(formatDecimalFr(-0, 1)).toBe('0,0');

    expect(formatKWh(null, 1, UNAVAILABLE_LABEL)).toBe(UNAVAILABLE_LABEL);
    expect(formatKm(undefined, 2)).toBe(EMPTY_DASH);
    expect(formatMinutes(Number.NaN)).toBe(EMPTY_DASH);
    expect(formatPercentFromRatio(null, 1, UNAVAILABLE_LABEL)).toBe(
      UNAVAILABLE_LABEL,
    );
    expect(formatIntegerFr(null)).toBe(EMPTY_DASH);
  });
});

describe('Chargement des ResultatBackend réels et conformité au contrat Go', () => {
  it('charge et valide les 3 scénarios pré-calculés par le backend Go (ConsommerSnapshots)', async () => {
    const expectations = [
      { presetId: 'minimal' as const, messages: 51, uniqueTicks: 50, cars: 3, stations: 2 },
      { presetId: 'experience' as const, messages: 26, uniqueTicks: 25, cars: 80, stations: 4 },
      { presetId: 'compiegne_large' as const, messages: 26, uniqueTicks: 25, cars: 150, stations: 8 },
    ];

    for (const exp of expectations) {
      const results = await loadDemoResults(exp.presetId);
      expect(results).toHaveLength(exp.messages);

      const firstCheck = validateResultatBackend(results[0]);
      const lastCheck = validateResultatBackend(results[results.length - 1]);
      expect(firstCheck.ok).toBe(true);
      expect(lastCheck.ok).toBe(true);

      const last = results[results.length - 1];
      expect(last.Snapshot.simulation.status).toBe('completed');
      expect(last.Statistiques.NombreVoitures).toBe(exp.cars);
      expect(last.Statistiques.NombreStations).toBe(exp.stations);
      expect(last.StatistiquesCumulees.NombreTicksExecutes).toBe(exp.uniqueTicks);
      expect(last.StatistiquesVoitures).toHaveLength(exp.cars);
      expect(last.StatistiquesStations).toHaveLength(exp.stations);
    }
  });
});

describe('Affichage des 51 indicateurs dans les panneaux et inspecteurs', () => {
  it('affiche les 19 indicateurs instantanés avec identifiants cliquables pour batterie min/max', () => {
    const html = renderToStaticMarkup(
      <StatsPanel
        statistiques={minimalResultatBackend.Statistiques}
        statistiquesCumulees={minimalResultatBackend.StatistiquesCumulees}
        defaultTab="instant"
        onSelectCar={() => undefined}
      />,
    );

    expect(html).toContain('Instantanées');
    expect(html).toContain('Cumulées');
    expect(html).toContain('26,0 kWh');
    expect(html).toContain('12,0 kWh');
    expect(html).toContain('48,0 kWh');
    expect(html).toContain('title="Inspecter le véhicule car-3"');
    expect(html).toContain('title="Inspecter le véhicule car-1"');
    expect(html).toContain('Stations disponibles');
    expect(html).toContain('Stations saturées');
    expect(html).toContain('Bornes occupées');
    expect(html).toContain('Bornes disponibles');
    expect(html).toContain('50,0 %');
    expect(html).toContain('0,5');
  });

  it('distingue absence de véhicules (NombreVoitures = 0) et statistiques indisponibles (null)', () => {
    const zeroCarsStats: Statistiques = {
      NombreVoitures: 0,
      NombreStations: 1,
      VoituresEnCirculation: 0,
      VoituresVersStation: 0,
      VoituresEnAttente: 0,
      VoituresEnCharge: 0,
      VoituresImmobilisees: 0,
      VoituresArrivees: 0,
      BatterieMoyenne: 0,
      BatterieMinimum: { Batterie: 0, ID: '' },
      BatterieMaximum: { Batterie: 0, ID: '' },
      StationsDisponibles: 1,
      StationsSaturees: 0,
      BornesOccupees: 0,
      BornesDisponibles: 2,
      TauxOccupation: 0,
      TailleTotaleFiles: 0,
      TailleMoyenneFiles: 0,
      TailleMaximaleFile: 0,
    };

    const zeroHtml = renderToStaticMarkup(
      <InstantaneousStatsSection statistiques={zeroCarsStats} />,
    );
    expect(zeroHtml).toContain('Aucun véhicule');
    expect(zeroHtml).toContain('0,0 %');
    expect(zeroHtml).not.toContain('Indisponible');

    const nullHtml = renderToStaticMarkup(
      <InstantaneousStatsSection statistiques={null} />,
    );
    expect(nullHtml).toContain(EMPTY_DASH);
    expect(nullHtml).not.toContain('0,0 %');
  });

  it('affiche les 11 indicateurs cumulés de StatistiquesCumulees', () => {
    const cumul: StatistiquesCumulees = {
      NombreTicksExecutes: 25,
      DureeSimulee: 25,
      TempsTotalAttente: 21,
      TempsMoyenAttente: 3.5,
      TempsMaximalAttente: 6,
      TempsTotalCharge: 57,
      TauxOccupationMoyen: 0.2133,
      TauxOccupationMaximal: 0.6667,
      NombreTotalVoituresImmobilisees: 0,
      DistanceTotaleParcourue: 817.69,
      DistanceMoyenneParcourue: 10.22,
    };

    const html = renderToStaticMarkup(
      <StatsPanel
        statistiques={minimalResultatBackend.Statistiques}
        statistiquesCumulees={cumul}
        defaultTab="cumulative"
      />,
    );

    expect(html).toContain('Ticks exécutés');
    expect(html).toContain('25');
    expect(html).toContain('25 min');
    expect(html).toContain('817,69 km');
    expect(html).toContain('10,22 km');
    expect(html).toContain('21 min');
    expect(html).toContain('3,5 min');
    expect(html).toContain('6 min');
    expect(html).toContain('57 min');
    expect(html).toContain('21,3 %');
    expect(html).toContain('66,7 %');
    expect(html).toContain('Véhicules immobilisés');

    const emptyCumulHtml = renderToStaticMarkup(
      <CumulativeStatsSection statistiquesCumulees={null} />,
    );
    expect(emptyCumulHtml).toContain(EMPTY_DASH);
    expect(emptyCumulHtml).not.toContain('0 min');
  });

  it('affiche les 7 indicateurs individuels d’un véhicule et les 14 indicateurs d’une station sans duplication', () => {
    const car = minimalResultatBackend.Snapshot.cars[1]; // car-2
    const carStats = minimalResultatBackend.StatistiquesVoitures[1];
    const carHtml = renderToStaticMarkup(
      <CarInspector car={car} stats={carStats} onClose={() => undefined} />,
    );

    expect(carHtml).toContain('18,0 kWh');
    expect(carHtml).toContain('4,00 km');
    expect(carHtml).toContain('2 min');
    expect(carHtml).toContain('Batterie minimale');
    expect(carHtml).toContain('Batterie moyenne');
    expect(carHtml).toContain('Pannes de batterie');
    expect(carHtml).not.toContain(UNAVAILABLE_LABEL);
    // Vérifie l'absence de duplication de "Distance parcourue"
    expect(carHtml.match(/Distance parcourue/g)).toHaveLength(1);
    expect(carHtml.match(/Batterie actuelle/g)).toHaveLength(1);

    const station = minimalResultatBackend.Snapshot.stations[0]; // station-1
    const stationStats = minimalResultatBackend.StatistiquesStations[0];
    const stationHtml = renderToStaticMarkup(
      <StationInspector
        station={station}
        stats={stationStats}
        onClose={() => undefined}
      />,
    );

    expect(stationHtml).toContain('Bornes occupées');
    expect(stationHtml).toContain('Bornes disponibles');
    expect(stationHtml).toContain('Taux d’occupation');
    expect(stationHtml).toContain('50,0 %');
    expect(stationHtml).toContain('1,0 / 1');
    expect(stationHtml).toContain('2,0 min');
    expect(stationHtml).toContain('0 min (0)');
    expect(stationHtml).toContain('15,00 kWh');
    expect(stationHtml).toContain('5,70 €');
    expect(stationHtml).toContain('0,38 €/kWh');
    expect(stationHtml).not.toContain(UNAVAILABLE_LABEL);
    // Vérifie l'absence de duplication de "Nombre de bornes" et "Énergie fournie"
    expect(stationHtml.match(/Nombre de bornes/g)).toHaveLength(1);
    expect(stationHtml.match(/Énergie fournie/g)).toHaveLength(1);
  });

  it('synchronise instantanées, cumulées et individuelles lors de la lecture, navigation historique et réinitialisation', async () => {
    const expResults = await loadDemoResults('experience');
    let history = createEmptyHistoryState('demo-experience-0', 'demo');

    // Ingestion progressive des 10 premiers résultats
    for (let i = 0; i < 10; i++) {
      history = appendSimulationResult(
        history,
        entryFromBackendResult(expResults[i]),
        { runId: 'demo-experience-0' },
      );
    }

    const atTick10 = getViewedResult(history)!;
    expect(atTick10.snapshot.simulation.tick).toBe(10);
    expect(atTick10.statistiquesCumulees?.NombreTicksExecutes).toBe(10);

    // Consultation historique du tick 3
    history = selectHistoryTick(history, 3);
    const atTick3 = getViewedResult(history)!;
    expect(atTick3.snapshot.simulation.tick).toBe(3);
    expect(atTick3.statistiquesCumulees?.NombreTicksExecutes).toBe(3);
    expect(atTick3.statistiquesCumulees?.DistanceTotaleParcourue).toBeLessThan(
      atTick10.statistiquesCumulees!.DistanceTotaleParcourue,
    );

    // Résolution d'un agent et de ses statistiques au tick 3
    const resolvedCarTick3 = resolveSelectedAgent(
      { kind: 'car', id: 'car-1' },
      atTick3.snapshot,
      atTick3.statistiquesVoitures,
      atTick3.statistiquesStations,
    );
    expect(resolvedCarTick3.status).toBe('car');
    if (resolvedCarTick3.status === 'car') {
      expect(resolvedCarTick3.stats?.ID).toBe('car-1');
    }

    // Réception en arrière-plan jusqu'au tick 25 completed pendant la consultation du tick 3
    for (let i = 10; i < expResults.length; i++) {
      history = appendSimulationResult(
        history,
        entryFromBackendResult(expResults[i]),
        { runId: 'demo-experience-0' },
      );
    }
    expect(getViewedResult(history)?.snapshot.simulation.tick).toBe(3);

    // Retour au dernier tick : affiche les statistiques finales du tick 25 completed
    history = followLatestHistory(history);
    const atFinal = getViewedResult(history)!;
    expect(atFinal.snapshot.simulation.tick).toBe(25);
    expect(atFinal.snapshot.simulation.status).toBe('completed');
    expect(atFinal.statistiques?.TauxOccupation).toBeCloseTo(2 / 3, 5);
    expect(atFinal.statistiquesCumulees?.TempsTotalCharge).toBe(57);

    // Réinitialisation pour changement de scénario
    const reset = resetSimulationHistory('demo-minimal-0', 'demo');
    expect(reset.entries).toHaveLength(0);
    expect(getViewedResult(reset)).toBeNull();
  });
});

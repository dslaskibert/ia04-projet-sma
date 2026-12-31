import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { App } from './App';
import { CAR_STATUS_ITEMS } from './components/carStatusMeta';
import { NAV_ITEMS } from './components/navigationItems';
import { StatsPanel } from './components/StatsPanel';
import type { SimulationResultsController } from './hooks/useSimulationResults';
import {
  minimalMapDefinition,
  minimalResultatBackend,
} from './mocks/contracts.fixture';
import { ConfigurationPage } from './pages/ConfigurationPage';
import { SimulationPage } from './pages/SimulationPage';
import { createConfigFromPreset } from './utils/configPresets';
import {
  appendSimulationResult,
  createEmptyHistoryState,
  entryFromBackendResult,
} from './utils/simulationHistory';

describe('Structure visuelle, navigation et configuration', () => {
  it('affiche la page Simulation par défaut avec en-tête, barre de contrôles, carte, légende, statistiques et inspection', () => {
    const html = renderToStaticMarkup(<App />);

    expect(html).toContain('Simulation de véhicules électriques');
    expect(html).not.toContain('IA04 · Systèmes multi-agents · UTC');
    expect(html).toContain('Configuration');
    expect(html).toContain('Simulation');
    expect(html).toContain('Résultats');
    expect(html).toContain('aria-current="page">Simulation<');
    expect(html).not.toContain('Aucune simulation lancée');
    expect(html).not.toContain('Configurer et lancer');
    expect(html).not.toContain('Mode démonstration · moteur non connecté');
    expect(html).not.toContain('Tick —');
    expect(html).toContain('État de la simulation');
    expect(html).toContain('Agent sélectionné');

    for (const item of CAR_STATUS_ITEMS) {
      expect(html).toContain(item.label);
    }
    expect(html).toContain('Route coupée');
  });

  it('désactive les contrôles pendant le chargement initial avant disponibilité des snapshots', () => {
    const html = renderToStaticMarkup(<App initialPage="simulation" />);

    expect(html).toContain('disabled=""');
    expect(html).toContain('▶ Lire');
    expect(html).toContain('Tick suivant');
    expect(html).toContain('Réinitialiser');
    expect(html).toContain('Vitesse de lecture');
    expect(html).toContain('Historique');
    expect(html).toContain('Dernier tick');
    expect(html).toContain('aria-label="Recentrer la carte"');
    expect(html).toContain('aria-label="Dézoomer"');
    expect(html).toContain('aria-label="Zoomer"');
  });

  it('affiche le formulaire de Configuration avec presets, sections et bouton Lancer actif si valide', () => {
    const html = renderToStaticMarkup(
      <App initialPage="config" initialPresetId="minimal" />,
    );

    expect(html).toContain('aria-current="page">Configuration<');
    expect(html).toContain('Configuration de la simulation');
    expect(html).toContain('Grille simple (configs/minimal.yaml)');
    expect(html).toContain('Compiègne — Centre-ville (configs/experience.yaml)');
    expect(html).toContain('Compiègne — Grande carte (configs/compiegne_large.yaml)');
    expect(html).toContain('Restaurer le scénario');
    expect(html).toContain('Un tick correspond exactement à une minute simulée.');
    expect(html).toContain('Vitesse initiale du moteur');
    expect(html).toContain('250 ms (normal)');
    expect(html).toContain('0 ms (vitesse maximale)');
    expect(html).toContain('Paramètres généraux');
    expect(html).toContain('Paramètres avancés des véhicules');
    expect(html).toContain('Bornes de prix et pannes des bornes');
    expect(html).toContain('Positions des stations sur la grille');
    expect(html).toContain('Stations de recharge');
    expect(html).toContain('Réseau électrique');
    expect(html).toContain('Tableau d’information');
    expect(html).not.toContain('<details');
    expect(html).toContain('Configuration valide selon les règles du moteur Go.');
    expect(html).toContain('Lancer la simulation');
    expect(html).not.toContain('Envoi au backend non encore connecté');
    expect(html).not.toContain('Zone de la carte');
  });

  it('affiche les erreurs de validation près des champs lorsque la configuration est invalide', () => {
    const invalid = createConfigFromPreset('experience');
    invalid.MaxTicks = 0;
    invalid.Cars.InitialBattery = 1.5;

    const html = renderToStaticMarkup(
      <ConfigurationPage
        presetId="experience"
        config={invalid}
        onSelectPreset={() => undefined}
        onResetPreset={() => undefined}
        onChangeConfig={() => undefined}
      />,
    );

    expect(html).toContain('2 erreurs de validation à corriger.');
    expect(html).toContain('La durée doit être un entier strictement supérieur à 0.');
    expect(html).toContain('La batterie initiale doit être comprise entre 0 % et 100 %.');
    expect(html).toContain('Zone de Compiègne');
    expect(html).not.toContain('data/compiegne.json" type="text"');
  });

  it('affiche l’état vide initial de la page Résultats avant chargement des données', () => {
    const html = renderToStaticMarkup(<App initialPage="results" />);

    expect(html).toContain('aria-current="page">Résultats<');
    expect(html).toContain('Résultats et graphiques');
    expect(html).toContain('Aucun résultat enregistré pour le moment.');
    expect(html).not.toContain('Zone de la carte');
  });

  it('expose exactement les trois entrées de navigation prévues par la référence V4', () => {
    expect(NAV_ITEMS.map((item) => item.label)).toEqual([
      'Configuration',
      'Simulation',
      'Résultats',
    ]);
  });

  it('affiche les valeurs du contrat Statistiques au format français sans recalcul côté frontend lorsqu’une fixture est fournie', () => {
    const html = renderToStaticMarkup(
      <StatsPanel
        statistiques={minimalResultatBackend.Statistiques}
        statistiquesCumulees={minimalResultatBackend.StatistiquesCumulees}
      />,
    );

    expect(html).toContain('26,0 kWh');
    expect(html).toContain('12,0 kWh · car-3');
    expect(html).toContain('48,0 kWh · car-1');
    expect(html).toContain('50,0 %');
  });

  it('sépare les contrôles du moteur en cours de simulation et la lecture locale après complétion', () => {
    let history = createEmptyHistoryState('run-1', 'backend', 'sim-001');
    history = appendSimulationResult(
      history,
      entryFromBackendResult({
        ...minimalResultatBackend,
        Snapshot: {
          ...minimalResultatBackend.Snapshot,
          simulation: {
            ...minimalResultatBackend.Snapshot.simulation,
            tick: 1,
            status: 'running',
          },
        },
      }),
    );
    history = appendSimulationResult(
      history,
      entryFromBackendResult({
        ...minimalResultatBackend,
        Snapshot: {
          ...minimalResultatBackend.Snapshot,
          simulation: {
            ...minimalResultatBackend.Snapshot.simulation,
            tick: 2,
            status: 'running',
          },
        },
      }),
    );

    const latestRunning = history.entries[1];
    const baseController: SimulationResultsController = {
      source: 'backend',
      activeRun: {
        runId: 'run-1',
        map: minimalMapDefinition,
        mapTitle: 'Grille simple',
        scenarioLabel: 'Grille simple',
        infoBoardConfig: {
          Mode: 'perfect',
          DelayTicks: 0,
          NoiseQueueStd: 0,
          NoisePriceStd: 0,
          RelayRefreshTicks: 0,
        },
      },
      isStarting: false,
      isBackendRunning: true,
      isEnginePaused: false,
      isUpdatingPause: false,
      startError: null,
      engineTickIntervalMs: 500,
      isUpdatingSpeed: false,
      infoBoardMode: 'perfect',
      isUpdatingInfoBoard: false,
      isSpawningCar: false,
      isMutatingSelection: false,
      controlError: null,
      streamStatus: 'open',
      streamError: null,
      streamClosedUnexpectedly: false,
      invalidMessageCount: 0,
      lastInvalidMessageError: null,
      currentResult: latestRunning,
      currentSnapshot: latestRunning.snapshot,
      previousSnapshot: history.entries[0].snapshot,
      statistiques: latestRunning.statistiques,
      statistiquesCumulees: latestRunning.statistiquesCumulees,
      statistiquesVoitures: latestRunning.statistiquesVoitures,
      statistiquesStations: latestRunning.statistiquesStations,
      history,
      latestResult: latestRunning,
      viewedTick: 2,
      latestTick: 2,
      viewedIndex: 1,
      uniqueTicksCount: 2,
      executedTicksCount: 2,
      messagesReceived: 2,
      isViewingLatest: true,
      isCompleted: false,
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
    };

    // Pendant la simulation : contrôles temps réel visibles, lecture locale masquée
    const runningHtml = renderToStaticMarkup(
      <SimulationPage results={baseController} />,
    );
    expect(runningHtml).toContain('>Pause</button>');
    expect(runningHtml).not.toContain('>Reprendre</button>');
    expect(runningHtml).toContain('Vitesse du moteur');
    expect(runningHtml).toContain('Tableau d’info');
    expect(runningHtml).toContain('Parfait (perfect)');
    expect(runningHtml).toContain('Retardé (delayed)');
    expect(runningHtml).toContain('Bruité (noisy)');
    expect(runningHtml).toContain('Relayé (relayed)');
    expect(runningHtml).toContain('Ajouter un véhicule');
    expect(runningHtml).toContain('1000 ms (très lent)');
    expect(runningHtml).toContain('500 ms (lent)');
    expect(runningHtml).toContain('250 ms (normal)');
    expect(runningHtml).toContain('100 ms (rapide)');
    expect(runningHtml).toContain('50 ms (très rapide)');
    expect(runningHtml).toContain('0 ms (vitesse maximale)');
    expect(runningHtml).not.toContain('▶ Lire');
    expect(runningHtml).not.toContain('Tick suivant');
    expect(runningHtml).not.toContain('Réinitialiser');
    expect(runningHtml).not.toContain('Vitesse de lecture');
    expect(runningHtml).not.toContain('Navigation dans l’historique des ticks');

    // Avertissements InfoBoard delayed (DelayTicks=0) et noisy (paramètres à 0) basés sur la config initiale
    const delayedWarningHtml = renderToStaticMarkup(
      <SimulationPage
        results={{
          ...baseController,
          infoBoardMode: 'delayed',
        }}
      />,
    );
    expect(delayedWarningHtml).toContain('délai configuré de 0 tick');

    const noisyAllZeroHtml = renderToStaticMarkup(
      <SimulationPage
        results={{
          ...baseController,
          infoBoardMode: 'noisy',
        }}
      />,
    );
    expect(noisyAllZeroHtml).toContain('paramètres de bruit nuls');

    const noisyPriceOnlyZeroHtml = renderToStaticMarkup(
      <SimulationPage
        results={{
          ...baseController,
          infoBoardMode: 'noisy',
          activeRun: {
            ...baseController.activeRun!,
            infoBoardConfig: {
              ...baseController.activeRun!.infoBoardConfig,
              NoiseQueueStd: 1.5,
              NoisePriceStd: 0,
            },
          },
        }}
      />,
    );
    expect(noisyPriceOnlyZeroHtml).toContain('bruit de prix nul');

    const noisyConfiguredHtml = renderToStaticMarkup(
      <SimulationPage
        results={{
          ...baseController,
          infoBoardMode: 'noisy',
          activeRun: {
            ...baseController.activeRun!,
            infoBoardConfig: {
              ...baseController.activeRun!.infoBoardConfig,
              NoiseQueueStd: 1.5,
              NoisePriceStd: 0.05,
            },
          },
        }}
      />,
    );
    expect(noisyConfiguredHtml).not.toContain('aucune perturbation');

    // Simulation en pause : le bouton passe à Reprendre
    const pausedHtml = renderToStaticMarkup(
      <SimulationPage
        results={{
          ...baseController,
          isEnginePaused: true,
        }}
      />,
    );
    expect(pausedHtml).toContain('class="active"');
    expect(pausedHtml).toContain('>Reprendre</button>');

    // Requête en cours et erreur HTTP : contrôles désactivés et message d'erreur affiché
    const pendingErrorHtml = renderToStaticMarkup(
      <SimulationPage
        results={{
          ...baseController,
          isUpdatingPause: true,
          isUpdatingSpeed: true,
          controlError: 'la simulation est terminée',
        }}
      />,
    );
    expect(pendingErrorHtml).toContain('disabled="" title="Mettre en pause l’exécution de la simulation">Pause</button>');
    expect(pendingErrorHtml).toContain('<select disabled=""');
    expect(pendingErrorHtml).toContain('la simulation est terminée');

    // Après complétion : contrôles de lecture locale et historique libérés, contrôles moteur masqués
    const completedHistory = appendSimulationResult(
      history,
      entryFromBackendResult({
        ...minimalResultatBackend,
        Snapshot: {
          ...minimalResultatBackend.Snapshot,
          simulation: {
            ...minimalResultatBackend.Snapshot.simulation,
            tick: 2,
            status: 'completed',
          },
        },
      }),
    );
    const completedHtml = renderToStaticMarkup(
      <SimulationPage
        results={{
          ...baseController,
          isBackendRunning: false,
          isCompleted: true,
          streamStatus: 'closed',
          history: completedHistory,
          latestResult: completedHistory.entries[1],
          currentResult: completedHistory.entries[1],
        }}
      />,
    );
    expect(completedHtml).not.toContain('>Pause</button>');
    expect(completedHtml).not.toContain('>Reprendre</button>');
    expect(completedHtml).not.toContain('Vitesse du moteur');
    expect(completedHtml).not.toContain('Tableau d’info');
    expect(completedHtml).not.toContain('Ajouter un véhicule');
    expect(completedHtml).toContain('▶ Lire');
    expect(completedHtml).toContain('Réinitialiser');
    expect(completedHtml).toContain('Vitesse de lecture');
    expect(completedHtml).toContain('Navigation dans l’historique des ticks');
    expect(completedHtml).toContain('aria-valuetext="Tick 2 sur 2"');
  });
});

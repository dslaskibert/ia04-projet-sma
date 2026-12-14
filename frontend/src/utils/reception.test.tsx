import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { HistoryNavigationBar } from '../components/HistoryNavigationBar';
import { minimalResultatBackend } from '../mocks/contracts.fixture';
import {
  createSimulationStreamManager,
  parseResultatBackendMessage,
} from '../services/simulationStream';
import type {
  EventSourceLike,
  StreamConnectionStatus,
} from '../services/simulationStream';
import type { ResultatBackend, SimulationStatus } from '../types';
import {
  appendSimulationResult,
  createEmptyHistoryState,
  entryFromBackendResult,
  entryFromDemoSnapshot,
  followLatestHistory,
  getExecutedTicksCount,
  getLatestResult,
  getLatestTick,
  getPreviousResultForViewed,
  getResultByTick,
  getUniqueTicksCount,
  getViewedIndex,
  getViewedResult,
  getViewedTick,
  isViewingLatest,
  resetSimulationHistory,
  selectHistoryIndex,
  selectHistoryTick,
  stepHistoryNext,
  stepHistoryPrevious,
} from './simulationHistory';
import { loadDemoSnapshots } from './snapshotPlayback';

function makeBackendResult(
  tick: number,
  status: SimulationStatus = 'running',
  simulationId = 'sim-001',
): ResultatBackend {
  return {
    ...minimalResultatBackend,
    Snapshot: {
      ...minimalResultatBackend.Snapshot,
      simulation: {
        ...minimalResultatBackend.Snapshot.simulation,
        id: simulationId,
        tick,
        status,
      },
    },
    StatistiquesCumulees: {
      ...minimalResultatBackend.StatistiquesCumulees,
      NombreTicksExecutes: tick,
      DureeSimulee: tick,
    },
  };
}

class MockEventSource implements EventSourceLike {
  readonly url: string;
  readonly init?: EventSourceInit;
  readyState = 0;
  closed = false;
  private listeners = new Map<string, Set<(event: Event) => void>>();

  constructor(url: string, init?: EventSourceInit) {
    this.url = url;
    this.init = init;
  }

  addEventListener(type: string, listener: (event: Event) => void): void {
    let set = this.listeners.get(type);
    if (!set) {
      set = new Set();
      this.listeners.set(type, set);
    }
    set.add(listener);
  }

  removeEventListener(type: string, listener: (event: Event) => void): void {
    this.listeners.get(type)?.delete(listener);
  }

  close(): void {
    this.closed = true;
    this.readyState = 2;
  }

  listenerCount(type: string): number {
    return this.listeners.get(type)?.size ?? 0;
  }

  emitOpen(): void {
    this.readyState = 1;
    const event = new Event('open');
    for (const fn of this.listeners.get('open') ?? []) {
      fn(event);
    }
  }

  emitMessage(data: string, type = 'message'): void {
    const event = { data } as unknown as Event;
    for (const fn of this.listeners.get(type) ?? []) {
      fn(event);
    }
  }

  emitError(): void {
    const event = new Event('error');
    for (const fn of this.listeners.get('error') ?? []) {
      fn(event);
    }
  }
}

describe('Historique des résultats et navigation temporelle', () => {
  it('stocke les résultats par ordre croissant de tick sans cloner les objets et donne accès aux statistiques de chaque tick', () => {
    let state = createEmptyHistoryState('run-1', 'backend');
    const r3 = makeBackendResult(3);
    const r1 = makeBackendResult(1);
    const r2 = makeBackendResult(2);

    state = appendSimulationResult(state, entryFromBackendResult(r3), {
      runId: 'run-1',
    });
    state = appendSimulationResult(state, entryFromBackendResult(r1), {
      runId: 'run-1',
    });
    state = appendSimulationResult(state, entryFromBackendResult(r2), {
      runId: 'run-1',
    });

    expect(state.entries.map((e) => e.snapshot.simulation.tick)).toEqual([
      1, 2, 3,
    ]);
    expect(getUniqueTicksCount(state)).toBe(3);
    expect(getExecutedTicksCount(state)).toBe(3);
    expect(state.messagesReceived).toBe(3);
    expect(getLatestTick(state)).toBe(3);

    // Vérifie l'absence de clonage inutile des objets reçus
    const stored2 = getResultByTick(state, 2);
    expect(stored2?.snapshot).toBe(r2.Snapshot);
    expect(stored2?.statistiques).toBe(r2.Statistiques);
    expect(stored2?.statistiquesCumulees).toBe(r2.StatistiquesCumulees);
    expect(stored2?.statistiquesVoitures).toBe(r2.StatistiquesVoitures);
    expect(stored2?.statistiquesStations).toBe(r2.StatistiquesStations);
  });

  it('gère un tick répété avec statut completed sans le dupliquer et distingue messages reçus et ticks exécutés', () => {
    let state = createEmptyHistoryState('run-1', 'backend');
    state = appendSimulationResult(
      state,
      entryFromBackendResult(makeBackendResult(1, 'running')),
    );
    state = appendSimulationResult(
      state,
      entryFromBackendResult(makeBackendResult(2, 'running')),
    );
    // Tick 2 répété avec statut completed (comportement réel du moteur Go)
    state = appendSimulationResult(
      state,
      entryFromBackendResult(makeBackendResult(2, 'completed')),
    );

    expect(getUniqueTicksCount(state)).toBe(2);
    expect(getExecutedTicksCount(state)).toBe(2);
    expect(state.messagesReceived).toBe(3);
    expect(state.repeatedTickMessages).toBe(1);
    expect(state.isCompleted).toBe(true);
    expect(getLatestResult(state)?.snapshot.simulation.status).toBe(
      'completed',
    );

    // Un message tardif running sur le même tick ne fait jamais régresser completed
    state = appendSimulationResult(
      state,
      entryFromBackendResult(makeBackendResult(2, 'running')),
    );
    expect(getUniqueTicksCount(state)).toBe(2);
    expect(state.messagesReceived).toBe(4);
    expect(getLatestResult(state)?.snapshot.simulation.status).toBe(
      'completed',
    );
  });

  it('permet de naviguer dans les ticks précédents, de revenir au dernier et de recevoir de nouveaux ticks sans déplacer la vue', () => {
    let state = createEmptyHistoryState('run-1', 'backend');
    for (let t = 1; t <= 4; t++) {
      state = appendSimulationResult(
        state,
        entryFromBackendResult(makeBackendResult(t, 'running')),
      );
    }

    expect(isViewingLatest(state)).toBe(true);
    expect(getViewedTick(state)).toBe(4);

    // Reculer de 2 ticks
    state = stepHistoryPrevious(state);
    state = stepHistoryPrevious(state);
    expect(isViewingLatest(state)).toBe(false);
    expect(getViewedTick(state)).toBe(2);
    expect(getViewedIndex(state)).toBe(1);
    expect(getPreviousResultForViewed(state)?.snapshot.simulation.tick).toBe(1);

    // Pendant la consultation du tick 2, le backend envoie les ticks 5 et 6
    state = appendSimulationResult(
      state,
      entryFromBackendResult(makeBackendResult(5, 'running')),
    );
    state = appendSimulationResult(
      state,
      entryFromBackendResult(makeBackendResult(6, 'completed')),
    );

    // La vue reste figée sur le tick 2 tandis que l'historique continue de grandir
    expect(getViewedTick(state)).toBe(2);
    expect(getLatestTick(state)).toBe(6);
    expect(getUniqueTicksCount(state)).toBe(6);
    expect(state.isCompleted).toBe(true);
    expect(isViewingLatest(state)).toBe(false);

    // Avancer d'un tick puis revenir directement au dernier résultat
    state = stepHistoryNext(state);
    expect(getViewedTick(state)).toBe(3);

    state = selectHistoryIndex(state, 0);
    expect(getViewedTick(state)).toBe(1);
    expect(getPreviousResultForViewed(state)).toBeNull();

    state = followLatestHistory(state);
    expect(isViewingLatest(state)).toBe(true);
    expect(getViewedTick(state)).toBe(6);
    expect(getViewedResult(state)?.snapshot.simulation.status).toBe(
      'completed',
    );

    // Sélectionner explicitement le dernier tick réactive aussi le suivi automatique
    state = selectHistoryTick(state, 4);
    expect(isViewingLatest(state)).toBe(false);
    state = selectHistoryTick(state, 6);
    expect(isViewingLatest(state)).toBe(true);
  });

  it('réinitialise proprement l’historique et garantit l’isolation entre simulations', () => {
    let state = createEmptyHistoryState('run-A', 'backend', 'sim-A');
    state = appendSimulationResult(
      state,
      entryFromBackendResult(makeBackendResult(1, 'running', 'sim-A')),
      { runId: 'run-A' },
    );

    // Message d'un autre runId ignoré
    state = appendSimulationResult(
      state,
      entryFromBackendResult(makeBackendResult(2, 'running', 'sim-A')),
      { runId: 'run-B' },
    );
    // Message d'un autre simulationId ignoré
    state = appendSimulationResult(
      state,
      entryFromBackendResult(makeBackendResult(2, 'running', 'sim-AUTRE')),
      { runId: 'run-A' },
    );

    expect(getUniqueTicksCount(state)).toBe(1);
    expect(state.messagesReceived).toBe(1);

    // Réinitialisation pour une nouvelle exécution
    state = resetSimulationHistory('run-B', 'backend', 'sim-B');
    expect(getUniqueTicksCount(state)).toBe(0);
    expect(state.messagesReceived).toBe(0);
    expect(state.isCompleted).toBe(false);
    expect(state.followLatest).toBe(true);
    expect(getViewedResult(state)).toBeNull();
  });

  it('préserve les démonstrations locales sans inventer de statistiques backend', async () => {
    const snapshots = await loadDemoSnapshots('minimal');
    let state = createEmptyHistoryState('demo-minimal-0', 'demo');

    for (const snapshot of snapshots) {
      state = appendSimulationResult(state, entryFromDemoSnapshot(snapshot), {
        runId: 'demo-minimal-0',
      });
    }

    // minimal.snapshots.json contient 51 messages (ticks 1..50 running + tick 50 completed)
    expect(state.messagesReceived).toBe(51);
    expect(state.repeatedTickMessages).toBe(1);
    expect(getUniqueTicksCount(state)).toBe(50);
    expect(getExecutedTicksCount(state)).toBe(50);
    expect(state.isCompleted).toBe(true);

    const latest = getLatestResult(state);
    expect(latest?.snapshot.simulation.tick).toBe(50);
    expect(latest?.snapshot.simulation.status).toBe('completed');
    expect(latest?.statistiques).toBeNull();
    expect(latest?.statistiquesCumulees).toBeNull();
    expect(latest?.statistiquesVoitures).toBeNull();
    expect(latest?.statistiquesStations).toBeNull();
  });
});

describe('Couche de réception SSE et validation des messages ResultatBackend', () => {
  it('valide un ResultatBackend JSON conforme et rejette les messages invalides', () => {
    const valid = parseResultatBackendMessage(
      JSON.stringify(minimalResultatBackend),
    );
    expect(valid.ok).toBe(true);
    if (valid.ok) {
      expect(valid.value.Snapshot.simulation.tick).toBe(12);
      expect(valid.value.StatistiquesVoitures).toHaveLength(3);
      expect(valid.value.StatistiquesStations).toHaveLength(2);
    }

    // JSON malformé
    expect(parseResultatBackendMessage('{invalide').ok).toBe(false);
    // Message vide
    expect(parseResultatBackendMessage('   ').ok).toBe(false);
    // StatistiquesCumulees manquantes
    const { StatistiquesCumulees: _omitted, ...sansCumulees } =
      minimalResultatBackend;
    expect(_omitted).toBeDefined();
    const missingCumul = parseResultatBackendMessage(
      JSON.stringify(sansCumulees),
    );
    expect(missingCumul.ok).toBe(false);

    // Statut de simulation invalide
    const invalidStatus = makeBackendResult(1);
    const corrupted = {
      ...invalidStatus,
      Snapshot: {
        ...invalidStatus.Snapshot,
        simulation: { ...invalidStatus.Snapshot.simulation, status: 'unknown' },
      },
    };
    expect(parseResultatBackendMessage(JSON.stringify(corrupted)).ok).toBe(
      false,
    );
  });

  it('gère l’ouverture, la réception, les erreurs, la fermeture sur completed et le nettoyage SSE', () => {
    const createdSources: MockEventSource[] = [];
    const statuses: StreamConnectionStatus[] = [];
    const received: ResultatBackend[] = [];
    const invalidMessages: string[] = [];
    const errors: string[] = [];

    const manager = createSimulationStreamManager();

    manager.connect({
      url: 'http://localhost:8080/test-stream',
      runId: 'run-1',
      eventSourceFactory: (url, init) => {
        const src = new MockEventSource(url, init);
        createdSources.push(src);
        return src;
      },
      onStatusChange: (status) => statuses.push(status),
      onResult: (result) => received.push(result),
      onInvalidMessage: (err) => invalidMessages.push(err),
      onError: (err) => errors.push(err),
    });

    expect(createdSources).toHaveLength(1);
    const source1 = createdSources[0];
    expect(manager.getStatus()).toBe('connecting');
    expect(manager.getActiveRunId()).toBe('run-1');

    source1.emitOpen();
    expect(manager.getStatus()).toBe('open');

    // Message valide
    source1.emitMessage(JSON.stringify(makeBackendResult(1, 'running')));
    expect(received).toHaveLength(1);

    // Message invalide : signalé sans casser la connexion
    source1.emitMessage('not-json');
    expect(invalidMessages).toHaveLength(1);
    expect(source1.closed).toBe(false);

    // Erreur de connexion
    source1.emitError();
    expect(errors).toHaveLength(1);
    expect(manager.getStatus()).toBe('error');

    // Réception du snapshot final completed -> fermeture automatique et nettoyage des écouteurs
    source1.emitMessage(JSON.stringify(makeBackendResult(1, 'completed')));
    expect(received).toHaveLength(2);
    expect(source1.closed).toBe(true);
    expect(source1.listenerCount('message')).toBe(0);
    expect(source1.listenerCount('open')).toBe(0);
    expect(source1.listenerCount('error')).toBe(0);
    expect(manager.getStatus()).toBe('closed');
    expect(statuses).toContain('connecting');
    expect(statuses).toContain('open');
    expect(statuses).toContain('closed');
  });

  it('empêche les connexions dupliquées, isole les exécutions et refuse une URL vide', () => {
    const createdSources: MockEventSource[] = [];
    const receivedByRun: Array<{ runId: string; tick: number }> = [];
    const onError = vi.fn();

    const manager = createSimulationStreamManager();

    // URL vide refusée proprement
    manager.connect({
      url: '   ',
      runId: 'run-empty',
      onResult: () => undefined,
      onError,
    });
    expect(onError).toHaveBeenCalledTimes(1);
    expect(manager.getStatus()).toBe('error');

    // Connexion 1 avec nom d'événement personnalisé
    manager.connect({
      url: 'http://localhost:8080/run-1',
      runId: 'run-1',
      eventName: 'resultat',
      eventSourceFactory: (url, init) => {
        const src = new MockEventSource(url, init);
        createdSources.push(src);
        return src;
      },
      onResult: (result, runId) =>
        receivedByRun.push({ runId, tick: result.Snapshot.simulation.tick }),
    });

    const source1 = createdSources[0];
    source1.emitMessage(
      JSON.stringify(makeBackendResult(1, 'running')),
      'resultat',
    );
    expect(receivedByRun).toEqual([{ runId: 'run-1', tick: 1 }]);

    // Nouvelle connexion -> ferme et nettoie immédiatement la précédente
    manager.connect({
      url: 'http://localhost:8080/run-2',
      runId: 'run-2',
      eventSourceFactory: (url, init) => {
        const src = new MockEventSource(url, init);
        createdSources.push(src);
        return src;
      },
      onResult: (result, runId) =>
        receivedByRun.push({ runId, tick: result.Snapshot.simulation.tick }),
    });

    const source2 = createdSources[1];
    expect(source1.closed).toBe(true);
    expect(source1.listenerCount('resultat')).toBe(0);

    // Un événement tardif de source1 ne doit jamais atteindre run-2
    source1.emitMessage(
      JSON.stringify(makeBackendResult(99, 'running')),
      'resultat',
    );
    source2.emitMessage(JSON.stringify(makeBackendResult(1, 'running')));

    expect(receivedByRun).toEqual([
      { runId: 'run-1', tick: 1 },
      { runId: 'run-2', tick: 1 },
    ]);

    manager.disconnect();
    expect(source2.closed).toBe(true);
    expect(manager.getActiveRunId()).toBeNull();
  });

  it('rend les contrôles de navigation temporelle sans badges ni compteurs superflus', () => {
    const pastHtml = renderToStaticMarkup(
      <HistoryNavigationBar
        available={true}
        viewedTick={5}
        latestTick={12}
        viewedIndex={4}
        uniqueTicksCount={12}
        isViewingLatest={false}
        onSelectIndex={() => undefined}
        onStepPrevious={() => undefined}
        onStepNext={() => undefined}
        onFollowLatest={() => undefined}
      />,
    );
    expect(pastHtml).toContain('◀ Précédent');
    expect(pastHtml).toContain('Suivant ▶');
    expect(pastHtml).toContain('Dernier tick');
    expect(pastHtml).toContain('aria-valuetext="Tick 5 sur 12"');
    expect(pastHtml).not.toContain('Consultation historique');
    expect(pastHtml).not.toContain('messages');

    const latestHtml = renderToStaticMarkup(
      <HistoryNavigationBar
        available={true}
        viewedTick={50}
        latestTick={50}
        viewedIndex={49}
        uniqueTicksCount={50}
        isViewingLatest={true}
        onSelectIndex={() => undefined}
        onStepPrevious={() => undefined}
        onStepNext={() => undefined}
        onFollowLatest={() => undefined}
      />,
    );
    expect(latestHtml).toContain('aria-valuetext="Tick 50 sur 50"');
    expect(latestHtml).not.toContain('Dernier tick :');
    expect(latestHtml).not.toContain('51 messages');
  });
});

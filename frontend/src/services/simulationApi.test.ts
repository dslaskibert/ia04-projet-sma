import { describe, expect, it, vi } from 'vitest';
import {
  minimalConfig,
  minimalMapDefinition,
  minimalResultatBackend,
} from '../mocks/contracts.fixture';
import {
  BackendApiError,
  DEFAULT_BACKEND_URL,
  fetchSimulationMap,
  getBackendBaseUrl,
  getSimulationEventsUrl,
  removeSimulationCar,
  setSimulationPaused,
  setStationBreakdown,
  spawnSimulationCar,
  startSimulation,
  toggleSimulationEdge,
  updateInfoBoardMode,
  updateSimulationSpeed,
} from './simulationApi';
import { parseResultatBackendMessage } from './simulationStream';

describe('Client HTTP du backend Go (simulationApi)', () => {
  it('construit les URLs centralisées à partir de localhost:8080 par défaut ou d’une surcharge', () => {
    expect(getBackendBaseUrl()).toBe(DEFAULT_BACKEND_URL);
    expect(getBackendBaseUrl('http://localhost:8081///')).toBe(
      'http://localhost:8081',
    );
    expect(getSimulationEventsUrl()).toBe('http://localhost:8080/api/events');
    expect(getSimulationEventsUrl('http://127.0.0.1:9000/')).toBe(
      'http://127.0.0.1:9000/api/events',
    );
  });

  it('envoie la configuration JSON PascalCase sur POST /api/simulation et retourne le statut started', async () => {
    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify({ status: 'started' }), {
        status: 202,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    const res = await startSimulation(minimalConfig, {
      baseUrl: 'http://localhost:8080',
      fetchImpl: fetchMock as unknown as typeof fetch,
    });

    expect(res).toEqual({ status: 'started' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    expect(url).toBe('http://localhost:8080/api/simulation');
    expect(init.method).toBe('POST');
    expect(init.headers).toEqual({ 'Content-Type': 'application/json' });

    const sentBody = JSON.parse(String(init.body)) as Record<string, unknown>;
    expect(sentBody.Seed).toBe(42);
    expect(sentBody.MaxTicks).toBe(50);
    expect(sentBody.StartHour).toBe(7);
    expect(sentBody).not.toHaveProperty('max_ticks');
  });

  it('propage le message d’erreur exact du backend pour 400, 409, 422 et gère le backend indisponible', async () => {
    const fetch409 = vi.fn(async () =>
      new Response(
        JSON.stringify({ error: 'une simulation est déjà en cours' }),
        {
          status: 409,
          headers: { 'Content-Type': 'application/json' },
        },
      ),
    );

    await expect(
      startSimulation(minimalConfig, {
        fetchImpl: fetch409 as unknown as typeof fetch,
      }),
    ).rejects.toMatchObject({
      name: 'BackendApiError',
      status: 409,
      message: 'une simulation est déjà en cours',
    });

    const fetch400 = vi.fn(async () =>
      new Response(
        JSON.stringify({ error: 'configuration invalide: max_ticks doit être > 0' }),
        {
          status: 400,
          headers: { 'Content-Type': 'application/json' },
        },
      ),
    );
    await expect(
      startSimulation(minimalConfig, {
        fetchImpl: fetch400 as unknown as typeof fetch,
      }),
    ).rejects.toMatchObject({
      status: 400,
      message: 'configuration invalide: max_ticks doit être > 0',
    });

    const fetchNetworkDown = vi.fn(async () => {
      throw new TypeError('Failed to fetch');
    });
    await expect(
      startSimulation(minimalConfig, {
        fetchImpl: fetchNetworkDown as unknown as typeof fetch,
      }),
    ).rejects.toBeInstanceOf(BackendApiError);
    await expect(
      startSimulation(minimalConfig, {
        fetchImpl: fetchNetworkDown as unknown as typeof fetch,
      }),
    ).rejects.toThrow('Backend indisponible');
  });

  it('charge la MapDefinition sur GET /api/map et rejette 404 ou un format invalide', async () => {
    const fetchMapOk = vi.fn(async () =>
      new Response(JSON.stringify(minimalMapDefinition), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    const map = await fetchSimulationMap({
      fetchImpl: fetchMapOk as unknown as typeof fetch,
    });
    expect(map.version).toBe('v1');
    expect(map.nodes).toHaveLength(4);
    expect(map.edges).toHaveLength(3);

    const fetch404 = vi.fn(async () =>
      new Response(JSON.stringify({ error: 'aucune simulation' }), {
        status: 404,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    await expect(
      fetchSimulationMap({
        fetchImpl: fetch404 as unknown as typeof fetch,
      }),
    ).rejects.toMatchObject({
      status: 404,
      message: 'aucune simulation',
    });

    const fetchInvalid = vi.fn(async () =>
      new Response(JSON.stringify({ version: 123 }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    await expect(
      fetchSimulationMap({
        fetchImpl: fetchInvalid as unknown as typeof fetch,
      }),
    ).rejects.toThrow('Format de carte invalide');
  });

  it('transmet tickIntervalMs en paramètre de requête sur POST /api/simulation et rejette les valeurs hors [0, 1000]', async () => {
    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify({ status: 'started' }), {
        status: 202,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    await startSimulation(minimalConfig, {
      baseUrl: 'http://localhost:8080',
      tickIntervalMs: 0,
      fetchImpl: fetchMock as unknown as typeof fetch,
    });
    await startSimulation(minimalConfig, {
      baseUrl: 'http://localhost:8080',
      tickIntervalMs: 1000,
      fetchImpl: fetchMock as unknown as typeof fetch,
    });

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect((fetchMock.mock.calls[0] as unknown as [string])[0]).toBe(
      'http://localhost:8080/api/simulation?tickIntervalMs=0',
    );
    expect((fetchMock.mock.calls[1] as unknown as [string])[0]).toBe(
      'http://localhost:8080/api/simulation?tickIntervalMs=1000',
    );

    for (const invalid of [-1, 1001, 12.5]) {
      await expect(
        startSimulation(minimalConfig, {
          tickIntervalMs: invalid,
          fetchImpl: fetchMock as unknown as typeof fetch,
        }),
      ).rejects.toBeInstanceOf(BackendApiError);
    }
  });

  it('envoie POST /api/simulation/pause pour pauser et reprendre, et valide la réponse HTTP 200', async () => {
    const fetchPause = vi.fn(async () =>
      new Response(JSON.stringify({ paused: true }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    const pausedRes = await setSimulationPaused(true, {
      baseUrl: 'http://localhost:8080',
      fetchImpl: fetchPause as unknown as typeof fetch,
    });
    expect(pausedRes).toEqual({ paused: true });
    const [pauseUrl, pauseInit] = fetchPause.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    expect(pauseUrl).toBe('http://localhost:8080/api/simulation/pause');
    expect(pauseInit.method).toBe('POST');
    expect(pauseInit.headers).toEqual({ 'Content-Type': 'application/json' });
    expect(JSON.parse(String(pauseInit.body))).toEqual({ paused: true });

    const fetchResume = vi.fn(async () =>
      new Response(JSON.stringify({ paused: false }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    const resumedRes = await setSimulationPaused(false, {
      baseUrl: 'http://localhost:8080',
      fetchImpl: fetchResume as unknown as typeof fetch,
    });
    expect(resumedRes).toEqual({ paused: false });
    expect(
      JSON.parse(
        String(
          (fetchResume.mock.calls[0] as unknown as [string, RequestInit])[1]
            .body,
        ),
      ),
    ).toEqual({ paused: false });

    const fetch409 = vi.fn(async () =>
      new Response(JSON.stringify({ error: 'aucune simulation en cours' }), {
        status: 409,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    await expect(
      setSimulationPaused(true, {
        fetchImpl: fetch409 as unknown as typeof fetch,
      }),
    ).rejects.toMatchObject({
      status: 409,
      message: 'aucune simulation en cours',
    });

    const fetch202 = vi.fn(async () =>
      new Response(JSON.stringify({ paused: true }), {
        status: 202,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    await expect(
      setSimulationPaused(true, {
        fetchImpl: fetch202 as unknown as typeof fetch,
      }),
    ).rejects.toBeInstanceOf(BackendApiError);

    const fetchBadBody = vi.fn(async () =>
      new Response(JSON.stringify({ paused: 'oui' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    await expect(
      setSimulationPaused(true, {
        fetchImpl: fetchBadBody as unknown as typeof fetch,
      }),
    ).rejects.toBeInstanceOf(BackendApiError);

    const fetchBadJson = vi.fn(async () => new Response('{', { status: 200 }));
    await expect(
      setSimulationPaused(true, {
        fetchImpl: fetchBadJson as unknown as typeof fetch,
      }),
    ).rejects.toBeInstanceOf(BackendApiError);
  });

  it('envoie POST /api/simulation/speed et propage les erreurs HTTP', async () => {
    const fetchOk = vi.fn(async () =>
      new Response(JSON.stringify({ tickIntervalMs: 0 }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    const res = await updateSimulationSpeed(0, {
      baseUrl: 'http://localhost:8080',
      fetchImpl: fetchOk as unknown as typeof fetch,
    });
    expect(res).toEqual({ tickIntervalMs: 0 });
    const [url, init] = fetchOk.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    expect(url).toBe('http://localhost:8080/api/simulation/speed');
    expect(init.method).toBe('POST');
    expect(init.headers).toEqual({ 'Content-Type': 'application/json' });
    expect(JSON.parse(String(init.body))).toEqual({ tickIntervalMs: 0 });

    await expect(
      updateSimulationSpeed(1001, {
        fetchImpl: fetchOk as unknown as typeof fetch,
      }),
    ).rejects.toBeInstanceOf(BackendApiError);

    const fetch409 = vi.fn(async () =>
      new Response(JSON.stringify({ error: 'la simulation est terminée' }), {
        status: 409,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    await expect(
      updateSimulationSpeed(250, {
        fetchImpl: fetch409 as unknown as typeof fetch,
      }),
    ).rejects.toMatchObject({
      status: 409,
      message: 'la simulation est terminée',
    });
  });

  it('envoie POST /api/simulation/infoboard pour les 4 modes valides', async () => {
    for (const mode of ['perfect', 'delayed', 'noisy', 'relayed'] as const) {
      const fetchOk = vi.fn(async () =>
        new Response(JSON.stringify({ mode }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      );
      const res = await updateInfoBoardMode(mode, {
        baseUrl: 'http://localhost:8080',
        fetchImpl: fetchOk as unknown as typeof fetch,
      });
      expect(res).toEqual({ mode });
      const [url, init] = fetchOk.mock.calls[0] as unknown as [
        string,
        RequestInit,
      ];
      expect(url).toBe('http://localhost:8080/api/simulation/infoboard');
      expect(init.method).toBe('POST');
      expect(JSON.parse(String(init.body))).toEqual({ mode });
    }
  });

  it('envoie POST /api/simulation/cars et DELETE /api/simulation/cars/{id} (202 queued)', async () => {
    const fetchQueued = vi.fn(async () =>
      new Response(JSON.stringify({ status: 'queued' }), {
        status: 202,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    const spawnRes = await spawnSimulationCar({
      baseUrl: 'http://localhost:8080',
      fetchImpl: fetchQueued as unknown as typeof fetch,
    });
    expect(spawnRes).toEqual({ status: 'queued' });
    const [spawnUrl, spawnInit] = fetchQueued.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    expect(spawnUrl).toBe('http://localhost:8080/api/simulation/cars');
    expect(spawnInit.method).toBe('POST');
    expect(spawnInit.body).toBeUndefined();

    const removeRes = await removeSimulationCar('car-2', {
      baseUrl: 'http://localhost:8080',
      fetchImpl: fetchQueued as unknown as typeof fetch,
    });
    expect(removeRes).toEqual({ status: 'queued' });
    const [removeUrl, removeInit] = fetchQueued.mock.calls[1] as unknown as [
      string,
      RequestInit,
    ];
    expect(removeUrl).toBe('http://localhost:8080/api/simulation/cars/car-2');
    expect(removeInit.method).toBe('DELETE');

    const fetch409 = vi.fn(async () =>
      new Response(
        JSON.stringify({
          error: 'impossible de supprimer une voiture en attente ou en charge',
        }),
        {
          status: 409,
          headers: { 'Content-Type': 'application/json' },
        },
      ),
    );
    await expect(
      removeSimulationCar('car-2', {
        fetchImpl: fetch409 as unknown as typeof fetch,
      }),
    ).rejects.toMatchObject({
      status: 409,
      message: 'impossible de supprimer une voiture en attente ou en charge',
    });
  });

  it('envoie POST /api/simulation/stations/{id}/breakdown et POST /api/simulation/edges (202 queued)', async () => {
    const fetchQueued = vi.fn(async () =>
      new Response(JSON.stringify({ status: 'queued' }), {
        status: 202,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    const breakRes = await setStationBreakdown('station-1', true, {
      baseUrl: 'http://localhost:8080',
      fetchImpl: fetchQueued as unknown as typeof fetch,
    });
    expect(breakRes).toEqual({ status: 'queued' });
    const [stUrl, stInit] = fetchQueued.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    expect(stUrl).toBe(
      'http://localhost:8080/api/simulation/stations/station-1/breakdown',
    );
    expect(stInit.method).toBe('POST');
    expect(JSON.parse(String(stInit.body))).toEqual({ broken: true });

    await setStationBreakdown('station-1', false, {
      baseUrl: 'http://localhost:8080',
      fetchImpl: fetchQueued as unknown as typeof fetch,
    });
    expect(
      JSON.parse(
        String((fetchQueued.mock.calls[1] as unknown as [string, RequestInit])[1].body),
      ),
    ).toEqual({ broken: false });

    const edgeRes = await toggleSimulationEdge('node-0', 'node-1', true, {
      baseUrl: 'http://localhost:8080',
      fetchImpl: fetchQueued as unknown as typeof fetch,
    });
    expect(edgeRes).toEqual({ status: 'queued' });
    const [edgeUrl, edgeInit] = fetchQueued.mock.calls[2] as unknown as [
      string,
      RequestInit,
    ];
    expect(edgeUrl).toBe('http://localhost:8080/api/simulation/edges');
    expect(edgeInit.method).toBe('POST');
    expect(JSON.parse(String(edgeInit.body))).toEqual({
      fromNodeId: 'node-0',
      toNodeId: 'node-1',
      disabled: true,
    });

    const fetch404 = vi.fn(async () =>
      new Response(JSON.stringify({ error: 'arête introuvable' }), {
        status: 404,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    await expect(
      toggleSimulationEdge('node-0', 'node-99', false, {
        fetchImpl: fetch404 as unknown as typeof fetch,
      }),
    ).rejects.toMatchObject({
      status: 404,
      message: 'arête introuvable',
    });
  });

  it('préserve disabledEdges dans le flux SSE quand présent et tolère son absence', () => {
    const withoutDisabled = parseResultatBackendMessage(
      JSON.stringify(minimalResultatBackend),
    );
    expect(withoutDisabled.ok).toBe(true);
    if (withoutDisabled.ok) {
      expect(withoutDisabled.value.Snapshot.disabledEdges).toBeUndefined();
    }

    const withDisabled = parseResultatBackendMessage(
      JSON.stringify({
        ...minimalResultatBackend,
        Snapshot: {
          ...minimalResultatBackend.Snapshot,
          disabledEdges: [{ fromNodeId: 'node-0', toNodeId: 'node-1' }],
        },
      }),
    );
    expect(withDisabled.ok).toBe(true);
    if (withDisabled.ok) {
      expect(withDisabled.value.Snapshot.disabledEdges).toEqual([
        { fromNodeId: 'node-0', toNodeId: 'node-1' },
      ]);
    }

    const invalidDisabled = parseResultatBackendMessage(
      JSON.stringify({
        ...minimalResultatBackend,
        Snapshot: {
          ...minimalResultatBackend.Snapshot,
          disabledEdges: [{ fromNodeId: 123 }],
        },
      }),
    );
    expect(invalidDisabled.ok).toBe(false);
  });

  it('rejette les réponses HTTP ou JSON invalides sans fabriquer de valeur de repli', async () => {
    const fetch200Queued = vi.fn(async () =>
      new Response(JSON.stringify({ status: 'queued' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    await expect(
      spawnSimulationCar({ fetchImpl: fetch200Queued as unknown as typeof fetch }),
    ).rejects.toBeInstanceOf(BackendApiError);

    const fetchBadQueuedJson = vi.fn(async () =>
      new Response('non-json', { status: 202 }),
    );
    await expect(
      spawnSimulationCar({
        fetchImpl: fetchBadQueuedJson as unknown as typeof fetch,
      }),
    ).rejects.toBeInstanceOf(BackendApiError);

    const fetchWrongQueuedStatus = vi.fn(async () =>
      new Response(JSON.stringify({ status: 'started' }), {
        status: 202,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    await expect(
      spawnSimulationCar({
        fetchImpl: fetchWrongQueuedStatus as unknown as typeof fetch,
      }),
    ).rejects.toBeInstanceOf(BackendApiError);

    const fetchBadSpeed = vi.fn(async () =>
      new Response(JSON.stringify({}), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    await expect(
      updateSimulationSpeed(250, {
        fetchImpl: fetchBadSpeed as unknown as typeof fetch,
      }),
    ).rejects.toBeInstanceOf(BackendApiError);

    const fetchSpeed202 = vi.fn(async () =>
      new Response(JSON.stringify({ tickIntervalMs: 250 }), {
        status: 202,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    await expect(
      updateSimulationSpeed(250, {
        fetchImpl: fetchSpeed202 as unknown as typeof fetch,
      }),
    ).rejects.toBeInstanceOf(BackendApiError);

    const fetchBadMode = vi.fn(async () =>
      new Response(JSON.stringify({ mode: 'inconnu' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    await expect(
      updateInfoBoardMode('delayed', {
        fetchImpl: fetchBadMode as unknown as typeof fetch,
      }),
    ).rejects.toBeInstanceOf(BackendApiError);

    const fetchModeBadJson = vi.fn(async () =>
      new Response('{', { status: 200 }),
    );
    await expect(
      updateInfoBoardMode('delayed', {
        fetchImpl: fetchModeBadJson as unknown as typeof fetch,
      }),
    ).rejects.toBeInstanceOf(BackendApiError);
  });
});

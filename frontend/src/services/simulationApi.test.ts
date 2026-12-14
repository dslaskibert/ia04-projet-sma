import { describe, expect, it, vi } from 'vitest';
import {
  minimalConfig,
  minimalMapDefinition,
} from '../mocks/contracts.fixture';
import {
  BackendApiError,
  DEFAULT_BACKEND_URL,
  fetchSimulationMap,
  getBackendBaseUrl,
  getSimulationEventsUrl,
  startSimulation,
} from './simulationApi';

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
});

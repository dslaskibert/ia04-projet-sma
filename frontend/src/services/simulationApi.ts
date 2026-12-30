/**
 * Client HTTP minimal pour les endpoints du backend Go :
 * - POST   /api/simulation                        : démarre une simulation (config.Config + tickIntervalMs optionnel)
 * - POST   /api/simulation/pause                  : met en pause ou reprend la simulation
 * - POST   /api/simulation/speed                  : modifie l'intervalle entre ticks
 * - POST   /api/simulation/infoboard              : modifie le mode de l'InfoBoard
 * - POST   /api/simulation/cars                   : ajoute un véhicule
 * - DELETE /api/simulation/cars/{id}              : supprime un véhicule
 * - POST   /api/simulation/stations/{id}/breakdown: met en panne ou répare une station
 * - POST   /api/simulation/edges                  : coupe ou rétablit une arête
 * - GET    /api/map                               : récupère la MapDefinition
 * - GET    /api/events                            : URL du flux SSE de ResultatBackend
 *
 * Source de vérité : backend/serveur.go.
 */

import type { Config, InfoBoardMode, MapDefinition } from '../types';

export const DEFAULT_BACKEND_URL = 'http://localhost:8080';
export const DEFAULT_TICK_INTERVAL_MS = 250;
export const MAX_TICK_INTERVAL_MS = 1000;

export type EngineTickIntervalMs = 1000 | 500 | 250 | 100 | 50 | 0;

export const ENGINE_SPEED_OPTIONS: readonly {
  value: EngineTickIntervalMs;
  label: string;
}[] = [
  { value: 1000, label: '1000 ms (très lent)' },
  { value: 500, label: '500 ms (lent)' },
  { value: 250, label: '250 ms (normal)' },
  { value: 100, label: '100 ms (rapide)' },
  { value: 50, label: '50 ms (très rapide)' },
  { value: 0, label: '0 ms (vitesse maximale)' },
] as const;

export type ActiveInfoBoardMode = Exclude<InfoBoardMode, ''>;

export interface BackendApiOptions {
  baseUrl?: string;
  fetchImpl?: typeof fetch;
}

export interface StartSimulationOptions extends BackendApiOptions {
  tickIntervalMs?: number;
}

export class BackendApiError extends Error {
  readonly status: number | null;

  constructor(message: string, status: number | null = null) {
    super(message);
    this.name = 'BackendApiError';
    this.status = status;
  }
}

/**
 * Retourne l'adresse de base centralisée du backend (sans barre oblique finale).
 * Par défaut : http://localhost:8080 (surchargeable via VITE_BACKEND_URL).
 */
export function getBackendBaseUrl(override?: string): string {
  if (override && override.trim() !== '') {
    return override.trim().replace(/\/+$/, '');
  }
  const envUrl = import.meta.env?.VITE_BACKEND_URL;
  if (typeof envUrl === 'string' && envUrl.trim() !== '') {
    return envUrl.trim().replace(/\/+$/, '');
  }
  return DEFAULT_BACKEND_URL;
}

export function getSimulationEventsUrl(baseUrl?: string): string {
  return `${getBackendBaseUrl(baseUrl)}/api/events`;
}

async function extractBackendErrorMessage(
  response: Response,
  fallback: string,
): Promise<string> {
  try {
    const contentType = response.headers.get('content-type') ?? '';
    if (contentType.includes('application/json')) {
      const body = (await response.json()) as { error?: unknown };
      if (typeof body?.error === 'string' && body.error.trim() !== '') {
        return body.error.trim();
      }
    } else {
      const text = (await response.text()).trim();
      if (text !== '') {
        return text;
      }
    }
  } catch {
    // Repli sur le message par défaut si le corps n'est pas lisible
  }
  return fallback;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isValidMapDefinition(value: unknown): value is MapDefinition {
  if (!isRecord(value)) {
    return false;
  }
  return (
    typeof value.version === 'string' &&
    Array.isArray(value.nodes) &&
    Array.isArray(value.edges)
  );
}

function assertValidTickIntervalMs(tickIntervalMs: number): void {
  if (
    !Number.isInteger(tickIntervalMs) ||
    tickIntervalMs < 0 ||
    tickIntervalMs > MAX_TICK_INTERVAL_MS
  ) {
    throw new BackendApiError(
      `L’intervalle entre ticks doit être un entier compris entre 0 et ${MAX_TICK_INTERVAL_MS} ms.`,
      null,
    );
  }
}

async function sendBackendRequest(
  path: string,
  init: RequestInit,
  fallbackError: string,
  options?: BackendApiOptions,
): Promise<Response> {
  const baseUrl = getBackendBaseUrl(options?.baseUrl);
  const fetchFn = options?.fetchImpl ?? globalThis.fetch;

  let response: Response;
  try {
    response = await fetchFn(`${baseUrl}${path}`, init);
  } catch {
    throw new BackendApiError(
      `Backend indisponible (${baseUrl}). Vérifiez que le serveur Go est démarré (go run ./cmd/serveur).`,
      null,
    );
  }

  if (!response.ok) {
    const message = await extractBackendErrorMessage(
      response,
      `${fallbackError} (HTTP ${response.status}).`,
    );
    throw new BackendApiError(message, response.status);
  }

  return response;
}

async function readQueuedStatus(response: Response): Promise<{ status: string }> {
  if (response.status !== 202) {
    throw new BackendApiError(
      `Réponse inattendue du backend (HTTP ${response.status}, attendu 202).`,
      response.status,
    );
  }
  let body: unknown;
  try {
    body = await response.json();
  } catch {
    throw new BackendApiError(
      'Réponse invalide du backend (JSON illisible).',
      response.status,
    );
  }
  if (!isRecord(body) || body.status !== 'queued') {
    throw new BackendApiError(
      'Format de réponse invalide retourné par le backend.',
      response.status,
    );
  }
  return { status: body.status };
}

/**
 * Envoie la configuration complète au backend (POST /api/simulation).
 */
export async function startSimulation(
  config: Config,
  options?: StartSimulationOptions,
): Promise<{ status: string }> {
  const baseUrl = getBackendBaseUrl(options?.baseUrl);
  const fetchFn = options?.fetchImpl ?? globalThis.fetch;

  let url = `${baseUrl}/api/simulation`;
  if (options?.tickIntervalMs !== undefined) {
    assertValidTickIntervalMs(options.tickIntervalMs);
    url = `${url}?tickIntervalMs=${options.tickIntervalMs}`;
  }

  let response: Response;
  try {
    response = await fetchFn(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(config),
    });
  } catch {
    throw new BackendApiError(
      `Backend indisponible (${baseUrl}). Vérifiez que le serveur Go est démarré (go run ./cmd/serveur).`,
      null,
    );
  }

  if (!response.ok) {
    const fallback =
      response.status === 409
        ? 'Une simulation est déjà en cours sur le backend.'
        : `Échec du démarrage de la simulation (HTTP ${response.status}).`;
    const message = await extractBackendErrorMessage(response, fallback);
    throw new BackendApiError(message, response.status);
  }

  try {
    const body = (await response.json()) as { status?: unknown };
    return {
      status: typeof body?.status === 'string' ? body.status : 'started',
    };
  } catch {
    return { status: 'started' };
  }
}

/**
 * Met en pause ou reprend la simulation en cours (POST /api/simulation/pause).
 */
export async function setSimulationPaused(
  paused: boolean,
  options?: BackendApiOptions,
): Promise<{ paused: boolean }> {
  const response = await sendBackendRequest(
    '/api/simulation/pause',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ paused }),
    },
    'Impossible de modifier l’état de pause de la simulation',
    options,
  );

  if (response.status !== 200) {
    throw new BackendApiError(
      `Réponse inattendue du backend (HTTP ${response.status}, attendu 200).`,
      response.status,
    );
  }
  let body: unknown;
  try {
    body = await response.json();
  } catch {
    throw new BackendApiError(
      'Réponse invalide lors de la modification de la pause (JSON illisible).',
      response.status,
    );
  }
  if (!isRecord(body) || typeof body.paused !== 'boolean') {
    throw new BackendApiError(
      'Format de réponse invalide lors de la modification de la pause.',
      response.status,
    );
  }
  return { paused: body.paused };
}

/**
 * Modifie l'intervalle réel entre ticks pendant la simulation (POST /api/simulation/speed).
 */
export async function updateSimulationSpeed(
  tickIntervalMs: number,
  options?: BackendApiOptions,
): Promise<{ tickIntervalMs: number }> {
  assertValidTickIntervalMs(tickIntervalMs);
  const response = await sendBackendRequest(
    '/api/simulation/speed',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tickIntervalMs }),
    },
    'Impossible de modifier la vitesse de la simulation',
    options,
  );

  if (response.status !== 200) {
    throw new BackendApiError(
      `Réponse inattendue du backend (HTTP ${response.status}, attendu 200).`,
      response.status,
    );
  }
  let body: unknown;
  try {
    body = await response.json();
  } catch {
    throw new BackendApiError(
      'Réponse invalide lors de la modification de la vitesse (JSON illisible).',
      response.status,
    );
  }
  if (
    !isRecord(body) ||
    typeof body.tickIntervalMs !== 'number' ||
    !Number.isInteger(body.tickIntervalMs) ||
    body.tickIntervalMs < 0 ||
    body.tickIntervalMs > MAX_TICK_INTERVAL_MS
  ) {
    throw new BackendApiError(
      'Format de réponse invalide lors de la modification de la vitesse.',
      response.status,
    );
  }
  return { tickIntervalMs: body.tickIntervalMs };
}

/**
 * Modifie le mode du tableau d'information pendant la simulation (POST /api/simulation/infoboard).
 */
export async function updateInfoBoardMode(
  mode: ActiveInfoBoardMode,
  options?: BackendApiOptions,
): Promise<{ mode: ActiveInfoBoardMode }> {
  const response = await sendBackendRequest(
    '/api/simulation/infoboard',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode }),
    },
    'Impossible de modifier le mode du tableau d’information',
    options,
  );

  if (response.status !== 200) {
    throw new BackendApiError(
      `Réponse inattendue du backend (HTTP ${response.status}, attendu 200).`,
      response.status,
    );
  }
  let body: unknown;
  try {
    body = await response.json();
  } catch {
    throw new BackendApiError(
      'Réponse invalide lors de la modification du tableau d’information (JSON illisible).',
      response.status,
    );
  }
  if (
    !isRecord(body) ||
    (body.mode !== 'perfect' &&
      body.mode !== 'delayed' &&
      body.mode !== 'noisy' &&
      body.mode !== 'relayed')
  ) {
    throw new BackendApiError(
      'Format de réponse invalide lors de la modification du tableau d’information.',
      response.status,
    );
  }
  return { mode: body.mode };
}

/**
 * Demande l'ajout d'un véhicule pendant la simulation (POST /api/simulation/cars).
 * Commande asynchrone : le backend retourne 202 Accepted ({ status: "queued" }).
 */
export async function spawnSimulationCar(
  options?: BackendApiOptions,
): Promise<{ status: string }> {
  const response = await sendBackendRequest(
    '/api/simulation/cars',
    { method: 'POST' },
    'Impossible d’ajouter un véhicule',
    options,
  );
  return readQueuedStatus(response);
}

/**
 * Demande la suppression d'un véhicule pendant la simulation (DELETE /api/simulation/cars/{id}).
 * Commande asynchrone : le backend retourne 202 Accepted ({ status: "queued" }).
 */
export async function removeSimulationCar(
  carId: string,
  options?: BackendApiOptions,
): Promise<{ status: string }> {
  const response = await sendBackendRequest(
    `/api/simulation/cars/${encodeURIComponent(carId)}`,
    { method: 'DELETE' },
    'Impossible de supprimer le véhicule',
    options,
  );
  return readQueuedStatus(response);
}

/**
 * Met une station en panne ou la répare pendant la simulation (POST /api/simulation/stations/{id}/breakdown).
 * Commande asynchrone : le backend retourne 202 Accepted ({ status: "queued" }).
 */
export async function setStationBreakdown(
  stationId: string,
  broken: boolean,
  options?: BackendApiOptions,
): Promise<{ status: string }> {
  const response = await sendBackendRequest(
    `/api/simulation/stations/${encodeURIComponent(stationId)}/breakdown`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ broken }),
    },
    'Impossible de modifier l’état de panne de la station',
    options,
  );
  return readQueuedStatus(response);
}

/**
 * Coupe ou rétablit une arête pendant la simulation (POST /api/simulation/edges).
 * Commande asynchrone : le backend retourne 202 Accepted ({ status: "queued" }).
 */
export async function toggleSimulationEdge(
  fromNodeId: string,
  toNodeId: string,
  disabled: boolean,
  options?: BackendApiOptions,
): Promise<{ status: string }> {
  const response = await sendBackendRequest(
    '/api/simulation/edges',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fromNodeId, toNodeId, disabled }),
    },
    'Impossible de modifier l’état de la voie',
    options,
  );
  return readQueuedStatus(response);
}

/**
 * Charge la MapDefinition réelle produite par le moteur (GET /api/map).
 */
export async function fetchSimulationMap(
  options?: BackendApiOptions,
): Promise<MapDefinition> {
  const baseUrl = getBackendBaseUrl(options?.baseUrl);
  const fetchFn = options?.fetchImpl ?? globalThis.fetch;

  let response: Response;
  try {
    response = await fetchFn(`${baseUrl}/api/map`);
  } catch {
    throw new BackendApiError(
      `Impossible de charger la carte : backend indisponible (${baseUrl}).`,
      null,
    );
  }

  if (!response.ok) {
    const fallback = `Impossible de charger la carte depuis le backend (HTTP ${response.status}).`;
    const message = await extractBackendErrorMessage(response, fallback);
    throw new BackendApiError(message, response.status);
  }

  let data: unknown;
  try {
    data = await response.json();
  } catch {
    throw new BackendApiError(
      'Réponse invalide lors du chargement de la carte (JSON illisible).',
      response.status,
    );
  }

  if (!isValidMapDefinition(data)) {
    throw new BackendApiError(
      'Format de carte invalide retourné par le backend.',
      response.status,
    );
  }

  return data;
}

/**
 * Client HTTP minimal pour les trois endpoints du backend Go :
 * - POST /api/simulation : démarre une simulation avec config.Config (JSON PascalCase)
 * - GET  /api/map        : récupère la MapDefinition produite par le moteur (JSON camelCase)
 * - GET  /api/events     : URL du flux SSE de ResultatBackend
 *
 * Source de vérité : backend/serveur.go et docs/integration_frontend.md.
 */

import type { Config, MapDefinition } from '../types';

export const DEFAULT_BACKEND_URL = 'http://localhost:8080';

export interface BackendApiOptions {
  baseUrl?: string;
  fetchImpl?: typeof fetch;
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

/**
 * Envoie la configuration complète au backend (POST /api/simulation).
 */
export async function startSimulation(
  config: Config,
  options?: BackendApiOptions,
): Promise<{ status: string }> {
  const baseUrl = getBackendBaseUrl(options?.baseUrl);
  const fetchFn = options?.fetchImpl ?? globalThis.fetch;

  let response: Response;
  try {
    response = await fetchFn(`${baseUrl}/api/simulation`, {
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

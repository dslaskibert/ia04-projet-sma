/**
 * Service de réception SSE (Server-Sent Events) préparé pour l'intégration future
 * avec le backend Go.
 *
 * Point d'attention intégration :
 * La branche feat/backend n'expose pas encore d'endpoints HTTP/SSE définitifs.
 * Ce service ne fige donc aucune URL, aucun nom d'événement personnalisé ni aucun
 * identifiant de session côté serveur : ces paramètres restent injectables et
 * testables jusqu'à la finalisation du contrat réseau (étape 10).
 */

import type {
  BatterieExtreme,
  CarPosition,
  CarState,
  CarStatus,
  DisabledEdge,
  ElectricityState,
  PumpState,
  PumpStatus,
  ResultatBackend,
  SimulationEvent,
  SimulationMetrics,
  SimulationSnapshot,
  SimulationState,
  SimulationStatus,
  StationState,
  StationStatus,
  Statistiques,
  StatistiquesCumulees,
  StatistiquesStation,
  StatistiquesVoiture,
} from '../types';

export type StreamConnectionStatus =
  | 'idle'
  | 'connecting'
  | 'open'
  | 'closed'
  | 'error';

export type StreamParseResult<T> =
  | { ok: true; value: T }
  | { ok: false; error: string };

/**
 * Interface minimale compatible avec l'API native EventSource et injectable en test.
 */
export interface EventSourceLike {
  readonly readyState: number;
  addEventListener(type: string, listener: (event: Event) => void): void;
  removeEventListener(type: string, listener: (event: Event) => void): void;
  close(): void;
}

export type EventSourceFactory = (
  url: string,
  init?: EventSourceInit,
) => EventSourceLike;

export interface SimulationStreamCallbacks {
  onStatusChange?: (status: StreamConnectionStatus, runId: string) => void;
  onResult: (result: ResultatBackend, runId: string) => void;
  onInvalidMessage?: (error: string, rawData: string, runId: string) => void;
  onError?: (error: string, runId: string, closed?: boolean) => void;
}

export interface SimulationStreamOptions extends SimulationStreamCallbacks {
  /** URL complète ou relative du flux SSE (fournie par l'appelant, jamais codée en dur). */
  url: string;
  /** Jeton local d'exécution pour isoler les messages de différentes simulations. */
  runId: string;
  /** Nom d'événement SSE écouté (par défaut "message", événement SSE standard). */
  eventName?: string;
  /** Option CORS transmise à EventSource. */
  withCredentials?: boolean;
  /** Ferme proprement le flux après réception d'un snapshot au statut completed (défaut : true). */
  closeOnCompleted?: boolean;
  /** Fabrique EventSource injectable pour les tests contrôlés. */
  eventSourceFactory?: EventSourceFactory;
}

export interface SimulationStreamManager {
  connect(options: SimulationStreamOptions): void;
  disconnect(): void;
  getStatus(): StreamConnectionStatus;
  getActiveRunId(): string | null;
}

const VALID_SIMULATION_STATUSES = new Set<string>([
  'running',
  'completed',
  'idle',
  'paused',
  'stopped',
]);

const VALID_CAR_STATUSES = new Set<string>([
  'moving',
  'to_station',
  'queued',
  'charging',
  'stranded',
  'arrived',
]);

const VALID_STATION_STATUSES = new Set<string>([
  'operational',
  'out_of_service',
]);

const VALID_PUMP_STATUSES = new Set<string>([
  'available',
  'occupied',
  'broken',
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function isNonNegativeInteger(value: unknown): value is number {
  return isFiniteNumber(value) && Number.isInteger(value) && value >= 0;
}

function isString(value: unknown): value is string {
  return typeof value === 'string';
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every(isString);
}

function isValidCarPosition(value: unknown): value is CarPosition {
  if (!isRecord(value)) {
    return false;
  }
  return (
    isString(value.nodeId) &&
    isString(value.edgeId) &&
    isFiniteNumber(value.edgeProgress)
  );
}

function isValidCarState(value: unknown): value is CarState {
  if (!isRecord(value)) {
    return false;
  }
  return (
    isString(value.id) &&
    isValidCarPosition(value.position) &&
    isString(value.originNodeId) &&
    isString(value.destinationNodeId) &&
    (value.route === null || isStringArray(value.route)) &&
    isFiniteNumber(value.batteryKWh) &&
    isFiniteNumber(value.batteryCapacityKWh) &&
    isString(value.status) &&
    VALID_CAR_STATUSES.has(value.status) &&
    isString(value.targetStationId) &&
    isString(value.currentStationId) &&
    isString(value.strategy) &&
    isFiniteNumber(value.travelTimeMin) &&
    isFiniteNumber(value.waitingTimeMin) &&
    isFiniteNumber(value.chargingTimeMin) &&
    isFiniteNumber(value.distanceKm) &&
    isFiniteNumber(value.stationChanges)
  );
}

function isValidPumpState(value: unknown): value is PumpState {
  if (!isRecord(value)) {
    return false;
  }
  return (
    isString(value.id) &&
    isString(value.status) &&
    VALID_PUMP_STATUSES.has(value.status) &&
    isString(value.carId) &&
    isFiniteNumber(value.powerKW)
  );
}

function isValidStationState(value: unknown): value is StationState {
  if (!isRecord(value)) {
    return false;
  }
  return (
    isString(value.id) &&
    isString(value.nodeId) &&
    isString(value.status) &&
    VALID_STATION_STATUSES.has(value.status) &&
    isFiniteNumber(value.pricePerKWh) &&
    (value.queueCarIds === null || isStringArray(value.queueCarIds)) &&
    (value.pumps === null ||
      (Array.isArray(value.pumps) && value.pumps.every(isValidPumpState))) &&
    isFiniteNumber(value.servedCars) &&
    isFiniteNumber(value.revenue) &&
    isFiniteNumber(value.energySoldKWh) &&
    isFiniteNumber(value.totalWaitingMin) &&
    isFiniteNumber(value.completedWaits)
  );
}

function isValidElectricityState(value: unknown): value is ElectricityState {
  if (!isRecord(value)) {
    return false;
  }
  return (
    isFiniteNumber(value.availablePowerKW) &&
    isFiniteNumber(value.requestedPowerKW) &&
    isFiniteNumber(value.usedPowerKW) &&
    isFiniteNumber(value.wholesalePricePerKWh) &&
    isFiniteNumber(value.totalEnergyKWh)
  );
}

function isValidSimulationMetrics(value: unknown): value is SimulationMetrics {
  if (!isRecord(value)) {
    return false;
  }
  return (
    isFiniteNumber(value.totalCarsCreated) &&
    isFiniteNumber(value.activeCars) &&
    isFiniteNumber(value.arrivedCars) &&
    isFiniteNumber(value.strandedCars) &&
    isFiniteNumber(value.movingCars) &&
    isFiniteNumber(value.queuedCars) &&
    isFiniteNumber(value.chargingCars) &&
    isFiniteNumber(value.averageTravelTimeMin) &&
    isFiniteNumber(value.averageWaitingTimeMin) &&
    isFiniteNumber(value.occupationRate) &&
    isFiniteNumber(value.totalEnergyConsumedKWh) &&
    isFiniteNumber(value.totalRevenue) &&
    isFiniteNumber(value.totalStationChanges)
  );
}

function isValidSimulationEvent(value: unknown): value is SimulationEvent {
  if (!isRecord(value)) {
    return false;
  }
  return (
    isString(value.type) &&
    (value.carId === undefined || isString(value.carId)) &&
    (value.stationId === undefined || isString(value.stationId)) &&
    (value.pumpId === undefined || isString(value.pumpId)) &&
    (value.message === undefined || isString(value.message))
  );
}

function isValidDisabledEdge(value: unknown): value is DisabledEdge {
  if (!isRecord(value)) {
    return false;
  }
  return isString(value.fromNodeId) && isString(value.toNodeId);
}

function isValidSimulationState(value: unknown): value is SimulationState {
  if (!isRecord(value)) {
    return false;
  }
  return (
    isString(value.id) &&
    isNonNegativeInteger(value.tick) &&
    isString(value.status) &&
    VALID_SIMULATION_STATUSES.has(value.status) &&
    isString(value.mapVersion)
  );
}

function isValidBatterieExtreme(value: unknown): value is BatterieExtreme {
  if (!isRecord(value)) {
    return false;
  }
  return isFiniteNumber(value.Batterie) && isString(value.ID);
}

function isValidStatistiques(value: unknown): value is Statistiques {
  if (!isRecord(value)) {
    return false;
  }
  return (
    isFiniteNumber(value.NombreVoitures) &&
    isFiniteNumber(value.NombreStations) &&
    isFiniteNumber(value.VoituresEnCirculation) &&
    isFiniteNumber(value.VoituresVersStation) &&
    isFiniteNumber(value.VoituresEnAttente) &&
    isFiniteNumber(value.VoituresEnCharge) &&
    isFiniteNumber(value.VoituresImmobilisees) &&
    isFiniteNumber(value.VoituresArrivees) &&
    isFiniteNumber(value.BatterieMoyenne) &&
    isValidBatterieExtreme(value.BatterieMinimum) &&
    isValidBatterieExtreme(value.BatterieMaximum) &&
    isFiniteNumber(value.StationsDisponibles) &&
    isFiniteNumber(value.StationsSaturees) &&
    isFiniteNumber(value.BornesOccupees) &&
    isFiniteNumber(value.BornesDisponibles) &&
    isFiniteNumber(value.TauxOccupation) &&
    isFiniteNumber(value.TailleTotaleFiles) &&
    isFiniteNumber(value.TailleMoyenneFiles) &&
    isFiniteNumber(value.TailleMaximaleFile)
  );
}

function isValidStatistiquesCumulees(
  value: unknown,
): value is StatistiquesCumulees {
  if (!isRecord(value)) {
    return false;
  }
  return (
    isFiniteNumber(value.NombreTicksExecutes) &&
    isFiniteNumber(value.DureeSimulee) &&
    isFiniteNumber(value.TempsTotalAttente) &&
    isFiniteNumber(value.TempsMoyenAttente) &&
    isFiniteNumber(value.TempsMaximalAttente) &&
    isFiniteNumber(value.TempsTotalCharge) &&
    isFiniteNumber(value.TauxOccupationMoyen) &&
    isFiniteNumber(value.TauxOccupationMaximal) &&
    isFiniteNumber(value.NombreTotalVoituresImmobilisees) &&
    isFiniteNumber(value.DistanceTotaleParcourue) &&
    isFiniteNumber(value.DistanceMoyenneParcourue)
  );
}

function isValidStatistiquesVoiture(
  value: unknown,
): value is StatistiquesVoiture {
  if (!isRecord(value)) {
    return false;
  }
  return (
    isString(value.ID) &&
    isFiniteNumber(value.DistanceParcourue) &&
    isFiniteNumber(value.TempsAttente) &&
    isFiniteNumber(value.TempsCharge) &&
    isFiniteNumber(value.BatterieActuelle) &&
    isFiniteNumber(value.BatterieMinimum) &&
    isFiniteNumber(value.BatterieMoyenne) &&
    isFiniteNumber(value.NombrePannesBatterie)
  );
}

function isValidStatistiquesStation(
  value: unknown,
): value is StatistiquesStation {
  if (!isRecord(value)) {
    return false;
  }
  return (
    isString(value.ID) &&
    isFiniteNumber(value.NombreBornes) &&
    isFiniteNumber(value.BornesOccupees) &&
    isFiniteNumber(value.BornesDisponibles) &&
    isFiniteNumber(value.TauxOccupation) &&
    isFiniteNumber(value.TauxOccupationMoyen) &&
    isFiniteNumber(value.TauxOccupationMaximal) &&
    isFiniteNumber(value.TailleFile) &&
    isFiniteNumber(value.TailleMoyenneFile) &&
    isFiniteNumber(value.TailleMaximaleFile) &&
    isFiniteNumber(value.NombreVoituresServies) &&
    isFiniteNumber(value.TempsMoyenAttente) &&
    isFiniteNumber(value.TempsTotalSaturation) &&
    isFiniteNumber(value.NombreEpisodesSaturation) &&
    isFiniteNumber(value.EnergieFournie)
  );
}

/**
 * Valide un SimulationSnapshot issu de JSON et normalise les slices Go éventuellement
 * sérialisés à null (cars, stations, route, queueCarIds, pumps, events) en tableaux vides.
 */
export function validateSimulationSnapshot(
  value: unknown,
): StreamParseResult<SimulationSnapshot> {
  if (!isRecord(value)) {
    return { ok: false, error: 'Le snapshot reçu n’est pas un objet JSON valide.' };
  }
  if (!isValidSimulationState(value.simulation)) {
    return {
      ok: false,
      error: 'Champ « simulation » manquant ou invalide dans le snapshot.',
    };
  }
  if (
    value.cars !== null &&
    (!Array.isArray(value.cars) || !value.cars.every(isValidCarState))
  ) {
    return {
      ok: false,
      error: 'Champ « cars » manquant ou invalide dans le snapshot.',
    };
  }
  if (
    value.stations !== null &&
    (!Array.isArray(value.stations) ||
      !value.stations.every(isValidStationState))
  ) {
    return {
      ok: false,
      error: 'Champ « stations » manquant ou invalide dans le snapshot.',
    };
  }
  if (
    value.electricity !== undefined &&
    value.electricity !== null &&
    !isValidElectricityState(value.electricity)
  ) {
    return {
      ok: false,
      error: 'Champ « electricity » invalide dans le snapshot.',
    };
  }
  if (!isValidSimulationMetrics(value.metrics)) {
    return {
      ok: false,
      error: 'Champ « metrics » manquant ou invalide dans le snapshot.',
    };
  }
  if (
    value.events !== null &&
    (!Array.isArray(value.events) ||
      !value.events.every(isValidSimulationEvent))
  ) {
    return {
      ok: false,
      error: 'Champ « events » manquant ou invalide dans le snapshot.',
    };
  }
  if (
    value.disabledEdges !== undefined &&
    value.disabledEdges !== null &&
    (!Array.isArray(value.disabledEdges) ||
      !value.disabledEdges.every(isValidDisabledEdge))
  ) {
    return {
      ok: false,
      error: 'Champ « disabledEdges » invalide dans le snapshot.',
    };
  }

  const rawCars = (value.cars ?? []) as CarState[];
  const needsCarNorm = rawCars.some((c) => c.route === null);
  const cars = needsCarNorm
    ? rawCars.map((c) => ({
        ...c,
        status: c.status as CarStatus,
        route: c.route ?? [],
      }))
    : rawCars;

  const rawStations = (value.stations ?? []) as StationState[];
  const needsStationNorm = rawStations.some(
    (s) => s.queueCarIds === null || s.pumps === null,
  );
  const stations = needsStationNorm
    ? rawStations.map((s) => ({
        ...s,
        status: s.status as StationStatus,
        queueCarIds: s.queueCarIds ?? [],
        pumps: (s.pumps ?? []).map((p) => ({
          ...p,
          status: p.status as PumpStatus,
        })),
      }))
    : rawStations;

  const snapshot: SimulationSnapshot = {
    simulation: {
      ...value.simulation,
      status: value.simulation.status as SimulationStatus,
    },
    cars,
    stations,
    ...(value.electricity ? { electricity: value.electricity } : {}),
    metrics: value.metrics,
    events: (value.events ?? []) as SimulationEvent[],
    ...(Array.isArray(value.disabledEdges)
      ? { disabledEdges: value.disabledEdges }
      : {}),
  };

  return { ok: true, value: snapshot };
}

/**
 * Valide un objet inconnu contre le contrat Go backend.ResultatBackend
 * (champs PascalCase conformes à la sérialisation encoding/json actuelle).
 */
export function validateResultatBackend(
  value: unknown,
): StreamParseResult<ResultatBackend> {
  if (!isRecord(value)) {
    return {
      ok: false,
      error: 'Le message reçu n’est pas un objet ResultatBackend valide.',
    };
  }

  const snapshotCheck = validateSimulationSnapshot(value.Snapshot);
  if (!snapshotCheck.ok) {
    return snapshotCheck;
  }

  if (!isValidStatistiques(value.Statistiques)) {
    return {
      ok: false,
      error: 'Champ « Statistiques » manquant ou invalide dans ResultatBackend.',
    };
  }

  if (!isValidStatistiquesCumulees(value.StatistiquesCumulees)) {
    return {
      ok: false,
      error:
        'Champ « StatistiquesCumulees » manquant ou invalide dans ResultatBackend.',
    };
  }

  if (
    value.StatistiquesVoitures !== null &&
    (!Array.isArray(value.StatistiquesVoitures) ||
      !value.StatistiquesVoitures.every(isValidStatistiquesVoiture))
  ) {
    return {
      ok: false,
      error:
        'Champ « StatistiquesVoitures » manquant ou invalide dans ResultatBackend.',
    };
  }

  if (
    value.StatistiquesStations !== null &&
    (!Array.isArray(value.StatistiquesStations) ||
      !value.StatistiquesStations.every(isValidStatistiquesStation))
  ) {
    return {
      ok: false,
      error:
        'Champ « StatistiquesStations » manquant ou invalide dans ResultatBackend.',
    };
  }

  return {
    ok: true,
    value: {
      Snapshot: snapshotCheck.value,
      Statistiques: value.Statistiques,
      StatistiquesCumulees: value.StatistiquesCumulees,
      StatistiquesVoitures: (value.StatistiquesVoitures ??
        []) as StatistiquesVoiture[],
      StatistiquesStations: (value.StatistiquesStations ??
        []) as StatistiquesStation[],
    },
  };
}

/**
 * Désérialise et valide une charge utile JSON reçue par SSE en ResultatBackend.
 */
export function parseResultatBackendMessage(
  rawData: string,
): StreamParseResult<ResultatBackend> {
  if (rawData.trim() === '') {
    return { ok: false, error: 'Message SSE vide reçu du serveur.' };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawData);
  } catch {
    return { ok: false, error: 'JSON invalide dans le message SSE reçu.' };
  }

  return validateResultatBackend(parsed);
}

function defaultEventSourceFactory(
  url: string,
  init?: EventSourceInit,
): EventSourceLike {
  if (typeof globalThis.EventSource === 'undefined') {
    throw new Error(
      'L’API EventSource n’est pas disponible dans cet environnement.',
    );
  }
  return new globalThis.EventSource(url, init);
}

interface ActiveConnection {
  token: number;
  runId: string;
  eventName: string;
  source: EventSourceLike;
  handleOpen: () => void;
  handleMessage: (event: Event) => void;
  handleError: () => void;
}

/**
 * Crée un gestionnaire de connexion SSE unique :
 * - Empêche toute connexion dupliquée (ferme et nettoie l'ancienne avant ouverture).
 * - Isole chaque exécution de simulation via un jeton de connexion + runId.
 * - Nettoie systématiquement les écouteurs et ferme EventSource à la déconnexion.
 */
export function createSimulationStreamManager(): SimulationStreamManager {
  let status: StreamConnectionStatus = 'idle';
  let active: ActiveConnection | null = null;
  let nextToken = 0;

  const teardownActive = (
    nextStatus: StreamConnectionStatus,
    notifyCallback?: (s: StreamConnectionStatus, runId: string) => void,
  ) => {
    const current = active;
    active = null;
    status = nextStatus;

    if (current) {
      current.source.removeEventListener('open', current.handleOpen);
      current.source.removeEventListener(
        current.eventName,
        current.handleMessage,
      );
      current.source.removeEventListener('error', current.handleError);
      current.source.close();
      notifyCallback?.(nextStatus, current.runId);
    }
  };

  return {
    connect(options: SimulationStreamOptions) {
      // Fermer toute connexion antérieure pour empêcher les flux dupliqués
      teardownActive('closed');

      const trimmedUrl = options.url.trim();
      if (trimmedUrl === '') {
        status = 'error';
        options.onStatusChange?.('error', options.runId);
        options.onError?.(
          'Aucune URL de flux SSE n’a été fournie.',
          options.runId,
        );
        return;
      }

      const token = ++nextToken;
      const eventName = options.eventName ?? 'message';
      const closeOnCompleted = options.closeOnCompleted ?? true;
      const factory = options.eventSourceFactory ?? defaultEventSourceFactory;

      status = 'connecting';
      options.onStatusChange?.('connecting', options.runId);

      let source: EventSourceLike;
      try {
        source = factory(
          trimmedUrl,
          options.withCredentials !== undefined
            ? { withCredentials: options.withCredentials }
            : undefined,
        );
      } catch (err) {
        status = 'error';
        options.onStatusChange?.('error', options.runId);
        options.onError?.(
          err instanceof Error
            ? err.message
            : 'Impossible d’ouvrir la connexion SSE.',
          options.runId,
        );
        return;
      }

      const handleOpen = () => {
        if (active?.token !== token) {
          return;
        }
        status = 'open';
        options.onStatusChange?.('open', options.runId);
      };

      const handleMessage = (event: Event) => {
        if (active?.token !== token) {
          return;
        }
        const messageEvent = event as MessageEvent<unknown>;
        const rawData =
          typeof messageEvent.data === 'string'
            ? messageEvent.data
            : String(messageEvent.data ?? '');

        const parsed = parseResultatBackendMessage(rawData);
        if (!parsed.ok) {
          options.onInvalidMessage?.(parsed.error, rawData, options.runId);
          return;
        }

        options.onResult(parsed.value, options.runId);

        if (
          closeOnCompleted &&
          parsed.value.Snapshot.simulation.status === 'completed' &&
          active?.token === token
        ) {
          teardownActive('closed', options.onStatusChange);
        }
      };

      const handleError = () => {
        if (active?.token !== token) {
          return;
        }
        const isClosed = source.readyState === 2;
        status = 'error';
        options.onStatusChange?.('error', options.runId);
        options.onError?.(
          isClosed
            ? 'Connexion SSE interrompue ou refusée par le backend.'
            : 'Connexion SSE interrompue, tentative de reconnexion en cours…',
          options.runId,
          isClosed,
        );
      };

      active = {
        token,
        runId: options.runId,
        eventName,
        source,
        handleOpen,
        handleMessage,
        handleError,
      };

      source.addEventListener('open', handleOpen);
      source.addEventListener(eventName, handleMessage);
      source.addEventListener('error', handleError);
    },

    disconnect() {
      teardownActive('closed');
    },

    getStatus() {
      return status;
    },

    getActiveRunId() {
      return active?.runId ?? null;
    },
  };
}

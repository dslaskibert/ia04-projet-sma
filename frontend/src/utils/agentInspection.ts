/**
 * Logique pure de sélection, résolution d'agent dans un snapshot et formatage
 * sécurisé pour les panneaux d'inspection (véhicules et stations).
 * Aucun calcul statistique appartenant au backend n'est reproduit ici.
 */

import type {
  CarState,
  CarStatus,
  CarStrategy,
  MapEdge,
  PumpStatus,
  SimulationSnapshot,
  StationState,
  StationStatus,
  StatistiquesStation,
  StatistiquesVoiture,
} from '../types';
import { isEdgeDisabled, isSameEdge } from './mapGeometry';

export type AgentKind = 'car' | 'station' | 'edge';

export type AgentSelection =
  | { kind: 'car'; id: string }
  | { kind: 'station'; id: string }
  | { kind: 'edge'; id: string; fromNodeId: string; toNodeId: string };

export type ResolvedSelection =
  | { status: 'none' }
  | { status: 'car'; car: CarState; stats: StatistiquesVoiture | null }
  | {
      status: 'station';
      station: StationState;
      stats: StatistiquesStation | null;
    }
  | {
      status: 'edge';
      edge: MapEdge;
      disabled: boolean;
    }
  | { status: 'missing'; selection: AgentSelection };

export const CLICK_DRAG_THRESHOLD_PX = 6;

export const CAR_STATUS_LABELS: Record<CarStatus, string> = {
  moving: 'En circulation',
  to_station: 'Vers une station',
  queued: 'En attente',
  charging: 'En charge',
  stranded: 'Immobilisé',
  arrived: 'Arrivé',
};

export const CAR_STRATEGY_LABELS: Record<CarStrategy | '', string> = {
  '': 'Non définie',
  nearest: 'Plus proche (nearest)',
  cheapest: 'Moins chère (cheapest)',
  shortest_queue: 'File la plus courte (shortest_queue)',
  combined: 'Combinée (combined)',
};

export const STATION_STATUS_LABELS: Record<StationStatus, string> = {
  operational: 'Opérationnelle',
  out_of_service: 'Hors service',
};

export const PUMP_STATUS_LABELS: Record<PumpStatus, string> = {
  available: 'Disponible',
  occupied: 'Occupée',
  broken: 'Avariée',
};

export function areAgentSelectionsEqual(
  a: AgentSelection | null,
  b: AgentSelection | null,
): boolean {
  if (a === b) {
    return true;
  }
  if (!a || !b || a.kind !== b.kind) {
    return false;
  }
  if (a.kind === 'edge' && b.kind === 'edge') {
    return isSameEdge(a.fromNodeId, a.toNodeId, b.fromNodeId, b.toNodeId);
  }
  return a.id === b.id;
}

/**
 * Distingue un clic / appui tactile d'un glisser-déposer de la carte.
 */
export function isClickGesture(
  startX: number,
  startY: number,
  endX: number,
  endY: number,
  thresholdPx: number = CLICK_DRAG_THRESHOLD_PX,
): boolean {
  return Math.hypot(endX - startX, endY - startY) <= thresholdPx;
}

/**
 * Calcule un pourcentage visuel borné dans [0, 100] pour la jauge de batterie.
 * Retourne null si la capacité est invalide ou nulle (évite toute division par 0
 * et ne confond pas 0 % réel avec une valeur indisponible).
 */
export function computeBatteryPercent(
  batteryKWh: number,
  batteryCapacityKWh: number,
): number | null {
  if (
    !Number.isFinite(batteryKWh) ||
    !Number.isFinite(batteryCapacityKWh) ||
    batteryCapacityKWh <= 0
  ) {
    return null;
  }
  const raw = (batteryKWh / batteryCapacityKWh) * 100;
  return Math.min(100, Math.max(0, raw));
}

/**
 * Résout la sélection courante (stockée par type + ID) dans le snapshot actif
 * ainsi que les éventuelles statistiques individuelles transmises par le backend.
 * Ne renvoie jamais de données périmées si l'agent a disparu du snapshot.
 */
export function resolveSelectedAgent(
  selection: AgentSelection | null,
  snapshot: SimulationSnapshot | null,
  carStatsList?: readonly StatistiquesVoiture[] | null,
  stationStatsList?: readonly StatistiquesStation[] | null,
  mapEdges?: readonly MapEdge[] | null,
): ResolvedSelection {
  if (!selection) {
    return { status: 'none' };
  }
  if (selection.kind === 'edge') {
    const edge = mapEdges?.find((item) =>
      isSameEdge(
        item.fromNodeId,
        item.toNodeId,
        selection.fromNodeId,
        selection.toNodeId,
      ),
    );
    if (!edge) {
      return { status: 'missing', selection };
    }
    return {
      status: 'edge',
      edge,
      disabled: isEdgeDisabled(
        edge.fromNodeId,
        edge.toNodeId,
        snapshot?.disabledEdges,
      ),
    };
  }
  if (!snapshot) {
    return { status: 'missing', selection };
  }

  if (selection.kind === 'car') {
    const car = snapshot.cars.find((item) => item.id === selection.id);
    if (!car) {
      return { status: 'missing', selection };
    }
    const stats =
      carStatsList?.find((item) => item.ID === car.id) ?? null;
    return { status: 'car', car, stats };
  }

  const station = snapshot.stations.find((item) => item.id === selection.id);
  if (!station) {
    return { status: 'missing', selection };
  }
  const stats =
    stationStatsList?.find((item) => item.ID === station.id) ?? null;
  return { status: 'station', station, stats };
}

export function formatOptionalId(value: string): string {
  return value.trim() === '' ? 'Aucune' : value;
}

export { formatDecimalFr } from './statsFormatting';

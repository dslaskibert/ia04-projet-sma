/**
 * Calcul pur du positionnement visuel des agents (véhicules et stations),
 * association officielle via PumpState.carId et StationState.queueCarIds,
 * orientation déduite de la trajectoire/position précédente et génération
 * des zones d'interaction (hit targets) pour l'étape 06.
 *
 * Remarque : les légers décalages appliqués aux véhicules en charge, en file
 * ou colocalisés sur un même nœud sont purement graphiques afin d'éviter la
 * superposition ; ils ne modifient jamais les coordonnées simulées du moteur.
 */

import type {
  CarState,
  SimulationSnapshot,
  StationState,
} from '../types';
import { computeBaseScale, worldToCanvas } from './mapGeometry';
import type {
  CameraState,
  IndexedMap,
  ScreenPoint,
  ViewportSize,
  WorldPoint,
} from './mapGeometry';

export interface StationAssociation {
  stationId: string;
  role: 'pump' | 'queue';
  slotIndex: number;
  totalSlots: number;
}

export interface ResolvedStation {
  station: StationState;
  worldPos: WorldPoint;
  screenPos: ScreenPoint;
  isOutOfService: boolean;
  queueLength: number;
}

export interface ResolvedCar {
  car: CarState;
  worldPos: WorldPoint;
  /** Position de rendu en coordonnées CSS Canvas (inclut le décalage graphique éventuel). */
  screenPos: ScreenPoint;
  /** Orientation visuelle en radians (0 = vers le haut, sens horaire). */
  angleRad: number;
  association: StationAssociation | null;
}

export interface AgentHitTarget {
  kind: 'car' | 'station';
  id: string;
  screenX: number;
  screenY: number;
  radiusPx: number;
  zIndex: number;
}

export interface AgentScene {
  stations: ResolvedStation[];
  cars: ResolvedCar[];
  hitTargets: AgentHitTarget[];
  /** Facteur d'échelle visuel des véhicules adapté à la densité et au zoom. */
  carScale: number;
  /** Indique si les étiquettes individuelles des véhicules doivent être affichées à ce zoom. */
  showCarLabels: boolean;
  unresolvedCarNodes: number;
  unresolvedStationNodes: number;
}

export function buildCarStationAssociations(
  stations: readonly StationState[],
): Map<string, StationAssociation> {
  const associations = new Map<string, StationAssociation>();

  for (const station of stations) {
    const pumpCount = station.pumps.length;
    for (let i = 0; i < pumpCount; i++) {
      const carId = station.pumps[i].carId;
      if (carId !== '') {
        associations.set(carId, {
          stationId: station.id,
          role: 'pump',
          slotIndex: i,
          totalSlots: pumpCount,
        });
      }
    }

    const queueLen = station.queueCarIds.length;
    for (let i = 0; i < queueLen; i++) {
      const carId = station.queueCarIds[i];
      if (carId !== '' && !associations.has(carId)) {
        associations.set(carId, {
          stationId: station.id,
          role: 'queue',
          slotIndex: i,
          totalSlots: queueLen,
        });
      }
    }
  }

  return associations;
}

/**
 * Calcule l'échelle graphique des voitures selon la densité de flotte et le zoom,
 * afin qu'elles restent lisibles aussi bien sur une grille 10×5 que sur la grande
 * carte de Compiègne (150 véhicules).
 */
export function computeVisualCarScale(
  carCount: number,
  zoom: number,
): number {
  const densityBase = carCount <= 20 ? 0.92 : carCount <= 90 ? 0.72 : 0.48;
  const zoomBoost = Math.min(0.48, Math.max(0, (zoom - 1) * 0.14));
  return Math.min(1.05, Math.max(0.46, densityBase + zoomBoost));
}

export function shouldShowCarLabels(carCount: number, zoom: number): boolean {
  if (carCount <= 25) {
    return true;
  }
  if (carCount <= 90) {
    return zoom >= 2.0;
  }
  return zoom >= 3.0;
}

/**
 * Détermine l'orientation visuelle (en radians, 0 = nord / haut) à partir de
 * l'itinéraire courant ou du déplacement entre deux snapshots consécutifs.
 * Retourne 0 (orientation neutre) si la direction ne peut être déduite.
 */
export function computeCarHeadingRad(
  car: CarState,
  currentWorld: WorldPoint,
  previousNodeByCarId: Map<string, WorldPoint>,
  indexedMap: IndexedMap,
): number {
  if (
    car.status === 'charging' ||
    car.status === 'queued' ||
    car.status === 'arrived' ||
    car.status === 'stranded'
  ) {
    return 0;
  }

  // 1. Priorité au prochain nœud réel de la route s'il diffère du nœud courant
  if (car.route.length >= 2) {
    const nextNodeId =
      car.route[0] === car.position.nodeId ? car.route[1] : car.route[0];
    const nextNode = indexedMap.nodeById.get(nextNodeId);
    if (nextNode) {
      const dx = nextNode.x - currentWorld.x;
      const dy = nextNode.y - currentWorld.y;
      if (Math.abs(dx) > 1e-6 || Math.abs(dy) > 1e-6) {
        return Math.atan2(dx, dy);
      }
    }
  }

  // 2. Sinon, vecteur depuis la position au snapshot précédent
  const prevWorld = previousNodeByCarId.get(car.id);
  if (prevWorld) {
    const dx = currentWorld.x - prevWorld.x;
    const dy = currentWorld.y - prevWorld.y;
    if (Math.abs(dx) > 1e-6 || Math.abs(dy) > 1e-6) {
      return Math.atan2(dx, dy);
    }
  }

  return 0;
}

export function computeAgentScene(
  snapshot: SimulationSnapshot,
  previousSnapshot: SimulationSnapshot | null,
  indexedMap: IndexedMap,
  camera: CameraState,
  viewport: ViewportSize,
): AgentScene {
  if (!indexedMap.bounds || viewport.width <= 0 || viewport.height <= 0) {
    return {
      stations: [],
      cars: [],
      hitTargets: [],
      carScale: 1,
      showCarLabels: true,
      unresolvedCarNodes: 0,
      unresolvedStationNodes: 0,
    };
  }

  const baseScale = computeBaseScale(indexedMap.bounds, viewport);
  const carScale = computeVisualCarScale(snapshot.cars.length, camera.zoom);
  const showCarLabels = shouldShowCarLabels(snapshot.cars.length, camera.zoom);

  const previousNodeByCarId = new Map<string, WorldPoint>();
  if (previousSnapshot) {
    for (const prevCar of previousSnapshot.cars) {
      const node = indexedMap.nodeById.get(prevCar.position.nodeId);
      if (node) {
        previousNodeByCarId.set(prevCar.id, { x: node.x, y: node.y });
      }
    }
  }

  const stations: ResolvedStation[] = [];
  const stationScreenById = new Map<string, ScreenPoint>();
  let unresolvedStationNodes = 0;

  for (const station of snapshot.stations) {
    const node = indexedMap.nodeById.get(station.nodeId);
    if (!node) {
      unresolvedStationNodes++;
      continue;
    }
    const worldPos: WorldPoint = { x: node.x, y: node.y };
    const screenPos = worldToCanvas(worldPos, camera, baseScale, viewport);
    stationScreenById.set(station.id, screenPos);
    stations.push({
      station,
      worldPos,
      screenPos,
      isOutOfService: station.status === 'out_of_service',
      queueLength: station.queueCarIds.length,
    });
  }

  const associations = buildCarStationAssociations(snapshot.stations);
  const freeNodeOccupancy = new Map<string, number>();
  const cars: ResolvedCar[] = [];
  let unresolvedCarNodes = 0;

  const slotStepX = Math.round(24 * carScale);
  const slotStepY = Math.round(34 * carScale);

  for (const car of snapshot.cars) {
    const node = indexedMap.nodeById.get(car.position.nodeId);
    if (!node) {
      unresolvedCarNodes++;
      continue;
    }

    const worldPos: WorldPoint = { x: node.x, y: node.y };
    const baseScreen = worldToCanvas(worldPos, camera, baseScale, viewport);
    const association = associations.get(car.id) ?? null;

    let screenPos: ScreenPoint = baseScreen;
    if (association) {
      const stationCenter =
        stationScreenById.get(association.stationId) ?? baseScreen;
      if (association.role === 'pump') {
        // Rangée de véhicules en charge sous les bornes de la station (sans masquer la barre de bornes)
        const offsetX =
          (association.slotIndex - (association.totalSlots - 1) / 2) * slotStepX;
        screenPos = {
          x: stationCenter.x + offsetX,
          y: stationCenter.y + Math.round(46 * Math.max(0.82, carScale)),
        };
      } else {
        // File d'attente visuelle alignée à droite de la station dans l'ordre de QueueCarIDs
        const col = association.slotIndex % 4;
        const row = Math.floor(association.slotIndex / 4);
        screenPos = {
          x:
            stationCenter.x +
            Math.round(38 * Math.max(0.85, carScale)) +
            col * slotStepX,
          y:
            stationCenter.y +
            Math.round(12 * Math.max(0.8, carScale)) +
            row * slotStepY,
        };
      }
    } else {
      const countAtNode = freeNodeOccupancy.get(car.position.nodeId) ?? 0;
      freeNodeOccupancy.set(car.position.nodeId, countAtNode + 1);

      if (countAtNode > 0) {
        // Petit décalage circulaire déterministe pour rendre visibles les véhicules colocalisés
        const angle = (countAtNode * Math.PI * 2) / 6;
        const ring = Math.floor((countAtNode - 1) / 6) + 1;
        const radius = ring * Math.round(16 * carScale);
        screenPos = {
          x: baseScreen.x + Math.cos(angle) * radius,
          y: baseScreen.y + Math.sin(angle) * radius,
        };
      }
    }

    const angleRad = association
      ? 0
      : computeCarHeadingRad(car, worldPos, previousNodeByCarId, indexedMap);

    cars.push({
      car,
      worldPos,
      screenPos,
      angleRad,
      association,
    });
  }

  // Construction des hit targets dans l'ordre de rendu (stations puis véhicules)
  const hitTargets: AgentHitTarget[] = [];
  let zIndex = 0;

  for (const st of stations) {
    hitTargets.push({
      kind: 'station',
      id: st.station.id,
      screenX: st.screenPos.x,
      screenY: st.screenPos.y,
      radiusPx: 18,
      zIndex: zIndex++,
    });
  }

  const carHitRadius = Math.max(11, Math.round(17 * carScale));
  for (const item of cars) {
    hitTargets.push({
      kind: 'car',
      id: item.car.id,
      screenX: item.screenPos.x,
      screenY: item.screenPos.y,
      radiusPx: carHitRadius,
      zIndex: zIndex++,
    });
  }

  return {
    stations,
    cars,
    hitTargets,
    carScale,
    showCarLabels,
    unresolvedCarNodes,
    unresolvedStationNodes,
  };
}

/**
 * Recherche l'agent sous un point écran en privilégiant la proximité,
 * puis le z-order (élément dessiné au-dessus) lorsque deux agents se chevauchent.
 */
export function findAgentHitAtPoint(
  hitTargets: readonly AgentHitTarget[],
  point: ScreenPoint,
): AgentHitTarget | null {
  let best: AgentHitTarget | null = null;
  let bestDist = Infinity;

  for (let i = hitTargets.length - 1; i >= 0; i--) {
    const target = hitTargets[i];
    const dist = Math.hypot(
      target.screenX - point.x,
      target.screenY - point.y,
    );
    if (dist > target.radiusPx) {
      continue;
    }
    if (
      best === null ||
      dist < bestDist - 2 ||
      (Math.abs(dist - bestDist) <= 2 && target.zIndex > best.zIndex)
    ) {
      best = target;
      bestDist = dist;
    }
  }

  return best;
}

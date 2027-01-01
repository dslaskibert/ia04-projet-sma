/**
 * Déplacement fluide des véhicules entre deux snapshots consécutifs.
 *
 * Le moteur publie une position par tick, soit environ 500 m parcourus d'un coup
 * à 30 km/h. Ce module retrouve la route suivie pendant le tick et calcule la
 * position intermédiaire à afficher. Il ne modifie ni les snapshots, ni les
 * statistiques : c'est uniquement de l'affichage.
 */

import type {
  CarState,
  CarStatus,
  DisabledEdge,
  SimulationSnapshot,
} from '../types';
import type { AgentScene, ResolvedCar } from './agentLayout';
import { computeBaseScale, worldToCanvas } from './mapGeometry';
import type {
  CameraState,
  IndexedMap,
  ScreenPoint,
  ViewportSize,
  WorldPoint,
} from './mapGeometry';

/** Route suivie par un véhicule pendant un tick, en coordonnées monde (mètres). */
export interface CarPath {
  points: WorldPoint[];
  /** Distance depuis le départ pour chaque point, en mètres. */
  cumulativeM: number[];
  lengthM: number;
}

interface Neighbor {
  nodeId: string;
  lengthM: number;
}

/** Part du trajet pendant laquelle un véhicule quitte ou rejoint sa place en station. */
const SLOT_BLEND = 0.15;
/** Longueur sur laquelle l'orientation est lissée, pour ne pas trembler sur les petites arêtes. */
const HEADING_SPAN_M = 16;

const adjacencyCache = new WeakMap<IndexedMap, Map<string, Neighbor[]>>();

function getAdjacency(indexedMap: IndexedMap): Map<string, Neighbor[]> {
  const cached = adjacencyCache.get(indexedMap);
  if (cached) {
    return cached;
  }
  const adjacency = new Map<string, Neighbor[]>();
  const link = (from: string, to: string, lengthM: number) => {
    const neighbors = adjacency.get(from);
    if (neighbors) {
      neighbors.push({ nodeId: to, lengthM });
    } else {
      adjacency.set(from, [{ nodeId: to, lengthM }]);
    }
  };
  for (const { edge, from, to } of indexedMap.edges) {
    const lengthM = Math.hypot(to.x - from.x, to.y - from.y);
    link(from.id, to.id, lengthM);
    if (!edge.directed) {
      link(to.id, from.id, lengthM);
    }
  }
  adjacencyCache.set(indexedMap, adjacency);
  return adjacency;
}

/**
 * Plus court chemin entre deux nœuds (Dijkstra avec tas binaire), limité aux
 * déplacements plausibles en un tick. Retourne null si aucun chemin n'est trouvé.
 */
export function findShortestNodePath(
  indexedMap: IndexedMap,
  startId: string,
  goalId: string,
  disabledEdges: readonly DisabledEdge[] = [],
): string[] | null {
  const start = indexedMap.nodeById.get(startId);
  const goal = indexedMap.nodeById.get(goalId);
  if (!start || !goal) {
    return null;
  }

  const adjacency = getAdjacency(indexedMap);
  const maxDistanceM = 1000 + 4 * Math.hypot(goal.x - start.x, goal.y - start.y);
  const disabled = new Set<string>();
  for (const edge of disabledEdges) {
    disabled.add(`${edge.fromNodeId}|${edge.toNodeId}`);
    disabled.add(`${edge.toNodeId}|${edge.fromNodeId}`);
  }

  const distanceById = new Map<string, number>([[startId, 0]]);
  const parentById = new Map<string, string>();
  const heap: { nodeId: string; distanceM: number }[] = [
    { nodeId: startId, distanceM: 0 },
  ];

  const push = (nodeId: string, distanceM: number) => {
    let i = heap.length;
    heap.push({ nodeId, distanceM });
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (heap[parent].distanceM <= heap[i].distanceM) break;
      [heap[parent], heap[i]] = [heap[i], heap[parent]];
      i = parent;
    }
  };
  const pop = () => {
    const top = heap[0];
    const last = heap.pop()!;
    if (heap.length > 0) {
      heap[0] = last;
      let i = 0;
      for (;;) {
        const left = 2 * i + 1;
        const right = left + 1;
        let smallest = i;
        if (left < heap.length && heap[left].distanceM < heap[smallest].distanceM) {
          smallest = left;
        }
        if (right < heap.length && heap[right].distanceM < heap[smallest].distanceM) {
          smallest = right;
        }
        if (smallest === i) break;
        [heap[smallest], heap[i]] = [heap[i], heap[smallest]];
        i = smallest;
      }
    }
    return top;
  };

  while (heap.length > 0) {
    const { nodeId, distanceM } = pop();
    if (nodeId === goalId) {
      const path = [goalId];
      let current = goalId;
      while (current !== startId) {
        current = parentById.get(current)!;
        path.push(current);
      }
      return path.reverse();
    }
    if (distanceM > maxDistanceM) {
      return null;
    }
    if (distanceM > (distanceById.get(nodeId) ?? Infinity)) {
      continue;
    }
    for (const neighbor of adjacency.get(nodeId) ?? []) {
      if (disabled.has(`${nodeId}|${neighbor.nodeId}`)) {
        continue;
      }
      const nextDistance = distanceM + neighbor.lengthM;
      if (nextDistance < (distanceById.get(neighbor.nodeId) ?? Infinity)) {
        distanceById.set(neighbor.nodeId, nextDistance);
        parentById.set(neighbor.nodeId, nodeId);
        push(neighbor.nodeId, nextDistance);
      }
    }
  }
  return null;
}

/**
 * Nœuds traversés par un véhicule pendant le tick :
 * 1) portion de l'itinéraire du snapshot précédent (vraie route, sens uniques compris) ;
 * 2) à défaut (nouveau trajet, changement de station), plus court chemin sur la carte.
 */
export function findNodesTravelled(
  previous: CarState,
  current: CarState,
  indexedMap: IndexedMap,
  disabledEdges?: readonly DisabledEdge[],
): string[] | null {
  const startId = previous.position.nodeId;
  const goalId = current.position.nodeId;
  if (startId === goalId) {
    return null;
  }

  const startIndex = previous.route.indexOf(startId);
  if (startIndex >= 0) {
    const goalIndex = previous.route.indexOf(goalId, startIndex + 1);
    if (goalIndex > startIndex) {
      return previous.route.slice(startIndex, goalIndex + 1);
    }
  }
  return findShortestNodePath(indexedMap, startId, goalId, disabledEdges);
}

export function createCarPath(
  nodeIds: readonly string[],
  indexedMap: IndexedMap,
): CarPath | null {
  const points: WorldPoint[] = [];
  const cumulativeM: number[] = [];
  let lengthM = 0;
  for (const nodeId of nodeIds) {
    const node = indexedMap.nodeById.get(nodeId);
    if (!node) {
      return null;
    }
    const last = points[points.length - 1];
    if (last) {
      lengthM += Math.hypot(node.x - last.x, node.y - last.y);
    }
    points.push({ x: node.x, y: node.y });
    cumulativeM.push(lengthM);
  }
  return points.length >= 2 && lengthM > 0
    ? { points, cumulativeM, lengthM }
    : null;
}

/** Routes de tous les véhicules qui ont changé de nœud entre deux snapshots. */
export function computeCarPaths(
  previousSnapshot: SimulationSnapshot,
  snapshot: SimulationSnapshot,
  indexedMap: IndexedMap,
): Map<string, CarPath> {
  const previousById = new Map(previousSnapshot.cars.map((car) => [car.id, car]));
  const paths = new Map<string, CarPath>();
  for (const car of snapshot.cars) {
    const previous = previousById.get(car.id);
    if (!previous) {
      continue;
    }
    const nodeIds = findNodesTravelled(
      previous,
      car,
      indexedMap,
      snapshot.disabledEdges,
    );
    const path = nodeIds && createCarPath(nodeIds, indexedMap);
    if (path) {
      paths.set(car.id, path);
    }
  }
  return paths;
}

/** Indice du premier point situé strictement après la distance donnée. */
function nextPointIndex(path: CarPath, distanceM: number): number {
  let low = 1;
  let high = path.points.length - 1;
  while (low < high) {
    const mid = (low + high) >> 1;
    if (path.cumulativeM[mid] > distanceM) {
      high = mid;
    } else {
      low = mid + 1;
    }
  }
  return low;
}

export function pointAtDistance(path: CarPath, distanceM: number): WorldPoint {
  const d = Math.min(path.lengthM, Math.max(0, distanceM));
  const i = nextPointIndex(path, d);
  const a = path.points[i - 1];
  const b = path.points[i];
  const segmentM = path.cumulativeM[i] - path.cumulativeM[i - 1];
  const t = segmentM > 0 ? (d - path.cumulativeM[i - 1]) / segmentM : 1;
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
}

/** Orientation le long de la route (0 = nord, sens horaire), ou null si indéterminée. */
export function headingAtDistance(
  path: CarPath,
  distanceM: number,
): number | null {
  const from = pointAtDistance(path, distanceM - HEADING_SPAN_M / 2);
  const to = pointAtDistance(path, distanceM + HEADING_SPAN_M / 2);
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  return Math.hypot(dx, dy) > 1e-6 ? Math.atan2(dx, dy) : null;
}

/** Un véhicule encore en route ne doit pas déjà prendre la couleur de son état d'arrivée. */
function statusWhileTravelling(
  previousStatus: CarStatus,
  currentStatus: CarStatus,
): CarStatus {
  if (currentStatus === 'moving' || currentStatus === 'to_station') {
    return currentStatus;
  }
  return previousStatus === 'to_station' ? 'to_station' : 'moving';
}

/**
 * Scène intermédiaire entre deux snapshots, pour progress dans [0, 1].
 * Les stations et la liste des véhicules sont celles du snapshot courant ;
 * un véhicule ajouté pendant le tick apparaît directement à sa place.
 */
export function interpolateAgentScene(
  previousScene: AgentScene,
  scene: AgentScene,
  paths: ReadonlyMap<string, CarPath>,
  progress: number,
  indexedMap: IndexedMap,
  camera: CameraState,
  viewport: ViewportSize,
): AgentScene {
  if (progress >= 1) {
    return scene;
  }
  const p = Math.max(0, progress);
  const baseScale = computeBaseScale(indexedMap.bounds, viewport);
  const project = (point: WorldPoint): ScreenPoint =>
    worldToCanvas(point, camera, baseScale, viewport);
  const previousById = new Map(previousScene.cars.map((c) => [c.car.id, c]));
  const screenById = new Map<string, ScreenPoint>();

  const cars = scene.cars.map((item): ResolvedCar => {
    const previous = previousById.get(item.car.id);
    if (!previous) {
      return item;
    }

    const path = paths.get(item.car.id);
    if (!path) {
      if (previous.car.position.nodeId !== item.car.position.nodeId) {
        return item;
      }
      // Même nœud : le véhicule avance dans la file ou passe de la file à une borne
      const screenPos = {
        x: previous.screenPos.x + (item.screenPos.x - previous.screenPos.x) * p,
        y: previous.screenPos.y + (item.screenPos.y - previous.screenPos.y) * p,
      };
      screenById.set(item.car.id, screenPos);
      return { ...item, screenPos };
    }

    const distanceM = path.lengthM * p;
    const worldPos = pointAtDistance(path, distanceM);
    const onRoad = project(worldPos);
    // Décalages graphiques (borne, file, véhicules superposés) repris au départ et à l'arrivée
    const leaving = Math.max(0, 1 - p / SLOT_BLEND);
    const joining = Math.max(0, 1 - (1 - p) / SLOT_BLEND);
    const start = project(previous.worldPos);
    const end = project(item.worldPos);
    const screenPos = {
      x:
        onRoad.x +
        (previous.screenPos.x - start.x) * leaving +
        (item.screenPos.x - end.x) * joining,
      y:
        onRoad.y +
        (previous.screenPos.y - start.y) * leaving +
        (item.screenPos.y - end.y) * joining,
    };
    screenById.set(item.car.id, screenPos);
    return {
      ...item,
      car: {
        ...item.car,
        status: statusWhileTravelling(previous.car.status, item.car.status),
      },
      worldPos,
      screenPos,
      angleRad: headingAtDistance(path, distanceM) ?? item.angleRad,
    };
  });

  return {
    ...scene,
    cars,
    hitTargets: scene.hitTargets.map((target) => {
      const moved = target.kind === 'car' ? screenById.get(target.id) : undefined;
      return moved ? { ...target, screenX: moved.x, screenY: moved.y } : target;
    }),
  };
}

/**
 * Trajet restant d'un véhicule, de sa position affichée jusqu'à sa destination
 * (ou sa station). Vide si le véhicule est à l'arrêt : il n'a plus d'itinéraire.
 */
export function computeRemainingRoute(
  car: CarState,
  path: CarPath | undefined,
  progress: number,
  indexedMap: IndexedMap,
): WorldPoint[] {
  const points: WorldPoint[] = [];
  if (path && progress < 1) {
    const distanceM = path.lengthM * Math.max(0, progress);
    points.push(
      pointAtDistance(path, distanceM),
      ...path.points.slice(nextPointIndex(path, distanceM)),
    );
  }
  // Le premier nœud de route est la position courante, déjà atteinte par path
  for (const nodeId of points.length > 0 ? car.route.slice(1) : car.route) {
    const node = indexedMap.nodeById.get(nodeId);
    if (node) {
      points.push({ x: node.x, y: node.y });
    }
  }
  return points.length >= 2 ? points : [];
}

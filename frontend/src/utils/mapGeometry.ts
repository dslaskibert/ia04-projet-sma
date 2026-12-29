/**
 * Géométrie cartographique, indexation des nœuds/arêtes et transformations
 * entre coordonnées du monde (en mètres, axe Y vers le nord) et coordonnées Canvas.
 */

import type { DisabledEdge, MapDefinition, MapEdge, MapNode } from '../types';

export interface WorldPoint {
  x: number;
  y: number;
}

export interface ScreenPoint {
  x: number;
  y: number;
}

export interface ViewportSize {
  width: number;
  height: number;
}

export interface MapBounds {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  width: number;
  height: number;
  centerX: number;
  centerY: number;
}

export interface CameraState {
  /** Coordonnée X du centre de la vue dans le repère du monde (mètres). */
  centerX: number;
  /** Coordonnée Y du centre de la vue dans le repère du monde (mètres). */
  centerY: number;
  /** Facteur de zoom relatif à l'ajustement initial (1 = ajusté à la zone). */
  zoom: number;
}

export interface IndexedEdge {
  edge: MapEdge;
  from: MapNode;
  to: MapNode;
}

export interface IndexedMap {
  definition: MapDefinition;
  nodeById: Map<string, MapNode>;
  edges: IndexedEdge[];
  bounds: MapBounds | null;
  unresolvedEdges: number;
  /** Longueur médiane des arêtes en mètres (sert au dimensionnement visuel des rues). */
  typicalEdgeLengthM: number;
}

export const MIN_ZOOM = 0.5;
export const MAX_ZOOM = 20;
export const DEFAULT_MAP_PADDING_PX = 44;

export function clampZoom(zoom: number): number {
  if (!Number.isFinite(zoom)) {
    return 1;
  }
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom));
}

export function computeMapBounds(nodes: readonly MapNode[]): MapBounds | null {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let count = 0;

  for (const node of nodes) {
    if (!Number.isFinite(node.x) || !Number.isFinite(node.y)) {
      continue;
    }
    if (node.x < minX) minX = node.x;
    if (node.x > maxX) maxX = node.x;
    if (node.y < minY) minY = node.y;
    if (node.y > maxY) maxY = node.y;
    count++;
  }

  if (count === 0) {
    return null;
  }

  const width = maxX - minX;
  const height = maxY - minY;

  return {
    minX,
    maxX,
    minY,
    maxY,
    width,
    height,
    centerX: minX + width / 2,
    centerY: minY + height / 2,
  };
}

export function indexMapDefinition(definition: MapDefinition): IndexedMap {
  const nodeById = new Map<string, MapNode>();
  for (const node of definition.nodes) {
    nodeById.set(node.id, node);
  }

  const edges: IndexedEdge[] = [];
  const lengths: number[] = [];
  let unresolvedEdges = 0;

  for (const edge of definition.edges) {
    const from = nodeById.get(edge.fromNodeId);
    const to = nodeById.get(edge.toNodeId);
    if (!from || !to) {
      unresolvedEdges++;
      continue;
    }
    edges.push({ edge, from, to });
    const dist = Math.hypot(to.x - from.x, to.y - from.y);
    if (Number.isFinite(dist) && dist > 0) {
      lengths.push(dist);
    }
  }

  let typicalEdgeLengthM = 50;
  if (lengths.length > 0) {
    lengths.sort((a, b) => a - b);
    typicalEdgeLengthM = lengths[Math.floor(lengths.length / 2)];
  }

  return {
    definition,
    nodeById,
    edges,
    bounds: computeMapBounds(definition.nodes),
    unresolvedEdges,
    typicalEdgeLengthM,
  };
}

/**
 * Calcule l'échelle de base (pixels par mètre) qui fait tenir la carte entière
 * dans le viewport tout en préservant le rapport d'aspect 1:1.
 */
export function computeBaseScale(
  bounds: MapBounds | null,
  viewport: ViewportSize,
  paddingPx: number = DEFAULT_MAP_PADDING_PX,
): number {
  if (!bounds || viewport.width <= 0 || viewport.height <= 0) {
    return 1;
  }

  const usableWidth = Math.max(1, viewport.width - paddingPx * 2);
  const usableHeight = Math.max(1, viewport.height - paddingPx * 2);

  // Carte dégénérée à un seul point
  if (bounds.width === 0 && bounds.height === 0) {
    return 1;
  }
  if (bounds.width === 0) {
    return usableHeight / bounds.height;
  }
  if (bounds.height === 0) {
    return usableWidth / bounds.width;
  }

  return Math.min(usableWidth / bounds.width, usableHeight / bounds.height);
}

export function createFittedCamera(bounds: MapBounds | null): CameraState {
  if (!bounds) {
    return { centerX: 0, centerY: 0, zoom: 1 };
  }
  return {
    centerX: bounds.centerX,
    centerY: bounds.centerY,
    zoom: 1,
  };
}

/**
 * Convertit un point du monde (mètres, axe Y orienté vers le nord)
 * vers les coordonnées CSS du Canvas (pixels, axe Y orienté vers le bas).
 */
export function worldToCanvas(
  point: WorldPoint,
  camera: CameraState,
  baseScale: number,
  viewport: ViewportSize,
): ScreenPoint {
  const scale = baseScale * camera.zoom;
  return {
    x: viewport.width / 2 + (point.x - camera.centerX) * scale,
    y: viewport.height / 2 - (point.y - camera.centerY) * scale,
  };
}

/**
 * Conversion inverse : coordonnées CSS du Canvas vers coordonnées du monde (mètres).
 * Prépare la détection de clic / survol des agents dans les étapes 05 et 06.
 */
export function canvasToWorld(
  point: ScreenPoint,
  camera: CameraState,
  baseScale: number,
  viewport: ViewportSize,
): WorldPoint {
  const scale = baseScale * camera.zoom;
  if (scale === 0 || !Number.isFinite(scale)) {
    return { x: camera.centerX, y: camera.centerY };
  }
  return {
    x: camera.centerX + (point.x - viewport.width / 2) / scale,
    y: camera.centerY - (point.y - viewport.height / 2) / scale,
  };
}

/**
 * Applique un nouveau niveau de zoom en maintenant fixe le point du monde
 * situé sous `anchor` (ex. position du curseur).
 */
export function zoomCameraAtPoint(
  camera: CameraState,
  nextZoomRaw: number,
  anchor: ScreenPoint,
  baseScale: number,
  viewport: ViewportSize,
): CameraState {
  const nextZoom = clampZoom(nextZoomRaw);
  if (nextZoom === camera.zoom) {
    return camera;
  }

  const worldUnderAnchor = canvasToWorld(anchor, camera, baseScale, viewport);
  const nextScale = baseScale * nextZoom;

  return {
    centerX: worldUnderAnchor.x - (anchor.x - viewport.width / 2) / nextScale,
    centerY: worldUnderAnchor.y + (anchor.y - viewport.height / 2) / nextScale,
    zoom: nextZoom,
  };
}

export function panCameraByScreenDelta(
  camera: CameraState,
  deltaX: number,
  deltaY: number,
  baseScale: number,
): CameraState {
  const scale = baseScale * camera.zoom;
  if (scale === 0 || !Number.isFinite(scale)) {
    return camera;
  }
  return {
    centerX: camera.centerX - deltaX / scale,
    centerY: camera.centerY + deltaY / scale,
    zoom: camera.zoom,
  };
}

/**
 * Compare deux arêtes de manière bidirectionnelle (indépendamment de l'ordre des nœuds).
 */
export function isSameEdge(
  fromA: string,
  toA: string,
  fromB: string,
  toB: string,
): boolean {
  return (
    (fromA === fromB && toA === toB) || (fromA === toB && toA === fromB)
  );
}

/**
 * Indique si une arête figure dans la liste disabledEdges du snapshot courant.
 */
export function isEdgeDisabled(
  fromNodeId: string,
  toNodeId: string,
  disabledEdges?: readonly DisabledEdge[] | null,
): boolean {
  if (!disabledEdges || disabledEdges.length === 0) {
    return false;
  }
  return disabledEdges.some((edge) =>
    isSameEdge(edge.fromNodeId, edge.toNodeId, fromNodeId, toNodeId),
  );
}

function pointToSegmentDistanceSq(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
): number {
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) {
    const ox = px - ax;
    const oy = py - ay;
    return ox * ox + oy * oy;
  }
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq));
  const projX = ax + t * dx;
  const projY = ay + t * dy;
  const ox = px - projX;
  const oy = py - projY;
  return ox * ox + oy * oy;
}

/**
 * Recherche l'arête routière la plus proche d'un point écran dans un rayon maximal.
 * Filtre par boîte englobante en coordonnées monde pour rester rapide sur les grandes cartes.
 */
export function findEdgeHitAtPoint(
  indexedMap: IndexedMap,
  camera: CameraState,
  viewport: ViewportSize,
  screenPoint: ScreenPoint,
  maxDistancePx: number = 8,
): IndexedEdge | null {
  if (
    !indexedMap.bounds ||
    indexedMap.edges.length === 0 ||
    viewport.width <= 0 ||
    viewport.height <= 0
  ) {
    return null;
  }

  const baseScale = computeBaseScale(indexedMap.bounds, viewport);
  const scale = baseScale * camera.zoom;
  if (scale <= 0 || !Number.isFinite(scale)) {
    return null;
  }

  const worldPoint = canvasToWorld(screenPoint, camera, baseScale, viewport);
  const maxDistWorld = maxDistancePx / scale;
  const maxDistWorldSq = maxDistWorld * maxDistWorld;

  let bestEdge: IndexedEdge | null = null;
  let bestDistSq = maxDistWorldSq;

  for (const indexedEdge of indexedMap.edges) {
    const { from, to } = indexedEdge;
    const minX = (from.x < to.x ? from.x : to.x) - maxDistWorld;
    const maxX = (from.x > to.x ? from.x : to.x) + maxDistWorld;
    if (worldPoint.x < minX || worldPoint.x > maxX) {
      continue;
    }
    const minY = (from.y < to.y ? from.y : to.y) - maxDistWorld;
    const maxY = (from.y > to.y ? from.y : to.y) + maxDistWorld;
    if (worldPoint.y < minY || worldPoint.y > maxY) {
      continue;
    }

    const distSq = pointToSegmentDistanceSq(
      worldPoint.x,
      worldPoint.y,
      from.x,
      from.y,
      to.x,
      to.y,
    );
    if (distSq <= bestDistSq) {
      bestDistSq = distSq;
      bestEdge = indexedEdge;
    }
  }

  return bestEdge;
}

/**
 * Rendu cartographique Canvas 2D pur, inspiré de la référence visuelle V4.
 * Utilise un Path2D mis en cache en coordonnées monde pour dessiner efficacement
 * jusqu'aux réseaux denses (Compiègne grande carte : >11 500 arêtes) en 2 passes.
 */

import type { DisabledEdge } from '../types';
import { computeBaseScale, worldToCanvas } from './mapGeometry';
import type { CameraState, IndexedMap, ViewportSize } from './mapGeometry';

export const MAP_COLORS = {
  background: '#e1e7d8',
  roadCasing: '#aeb5a8',
  roadFill: '#faf9f2',
  disabledRoad: '#b74b43',
  hoveredRoad: '#37674e',
  selectedRoad: '#263d34',
  singleNodeDot: '#7c887d',
} as const;

export interface MapRenderOverlays {
  disabledEdges?: readonly DisabledEdge[];
  hoveredEdge?: { fromNodeId: string; toNodeId: string } | null;
  selectedEdge?: { fromNodeId: string; toNodeId: string } | null;
}

export interface RoadStrokeMetrics {
  /** Largeur de la chaussée intérieure en pixels écran. */
  innerWidthPx: number;
  /** Largeur du contour extérieur en pixels écran. */
  casingWidthPx: number;
}

const roadPathCache = new WeakMap<IndexedMap, Path2D>();

function getOrCreateRoadPath(indexedMap: IndexedMap): Path2D | null {
  if (typeof Path2D === 'undefined') {
    return null;
  }
  let cached = roadPathCache.get(indexedMap);
  if (!cached) {
    cached = new Path2D();
    for (const { from, to } of indexedMap.edges) {
      cached.moveTo(from.x, from.y);
      cached.lineTo(to.x, to.y);
    }
    roadPathCache.set(indexedMap, cached);
  }
  return cached;
}

/**
 * Calcule une largeur de rue équilibrée selon la densité du réseau et le zoom :
 * fine et lisible à l'échelle d'une grande ville, plus généreuse à l'échelle
 * d'un quartier ou d'une grille simple (proche du style urbain de la V4).
 */
export function computeRoadStrokeMetrics(
  indexedMap: IndexedMap,
  scalePxPerMeter: number,
): RoadStrokeMetrics {
  // Largeur de référence dans le monde (en mètres), bornée pour rester réaliste
  const worldRoadWidthM = Math.min(
    18,
    Math.max(9, indexedMap.typicalEdgeLengthM * 0.14),
  );
  const rawInnerPx = worldRoadWidthM * scalePxPerMeter;
  const innerWidthPx = Math.min(14, Math.max(1.8, rawInnerPx));
  const borderExtraPx = Math.min(4.2, Math.max(1.4, innerWidthPx * 0.36));

  return {
    innerWidthPx,
    casingWidthPx: innerWidthPx + borderExtraPx,
  };
}

export function renderMapCanvas(
  ctx: CanvasRenderingContext2D,
  indexedMap: IndexedMap,
  camera: CameraState,
  viewport: ViewportSize,
  dpr: number = 1,
  overlays?: MapRenderOverlays,
): void {
  const safeDpr = Number.isFinite(dpr) && dpr > 0 ? dpr : 1;

  // Réinitialisation complète en coordonnées CSS (mises à l'échelle par devicePixelRatio)
  ctx.setTransform(safeDpr, 0, 0, safeDpr, 0, 0);
  ctx.fillStyle = MAP_COLORS.background;
  ctx.fillRect(0, 0, viewport.width, viewport.height);

  if (!indexedMap.bounds) {
    return;
  }

  const baseScale = computeBaseScale(indexedMap.bounds, viewport);
  const scale = baseScale * camera.zoom;

  // Carte dégénérée à un ou plusieurs nœuds sans arêtes
  if (indexedMap.edges.length === 0) {
    ctx.fillStyle = MAP_COLORS.roadCasing;
    for (const node of indexedMap.definition.nodes) {
      const pos = worldToCanvas(node, camera, baseScale, viewport);
      ctx.beginPath();
      ctx.arc(pos.x, pos.y, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = MAP_COLORS.roadFill;
      ctx.beginPath();
      ctx.arc(pos.x, pos.y, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = MAP_COLORS.roadCasing;
    }
    return;
  }

  const { innerWidthPx, casingWidthPx } = computeRoadStrokeMetrics(
    indexedMap,
    scale,
  );
  const roadPath = getOrCreateRoadPath(indexedMap);

  ctx.save();
  // Transformation monde -> écran (Y inversé pour orienter le nord vers le haut)
  ctx.translate(viewport.width / 2, viewport.height / 2);
  ctx.scale(scale, -scale);
  ctx.translate(-camera.centerX, -camera.centerY);

  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  if (roadPath) {
    ctx.strokeStyle = MAP_COLORS.roadCasing;
    ctx.lineWidth = casingWidthPx / scale;
    ctx.stroke(roadPath);

    ctx.strokeStyle = MAP_COLORS.roadFill;
    ctx.lineWidth = innerWidthPx / scale;
    ctx.stroke(roadPath);
  } else {
    // Repli si Path2D est indisponible dans un environnement minimal
    for (const [color, widthPx] of [
      [MAP_COLORS.roadCasing, casingWidthPx],
      [MAP_COLORS.roadFill, innerWidthPx],
    ] as const) {
      ctx.beginPath();
      for (const { from, to } of indexedMap.edges) {
        ctx.moveTo(from.x, from.y);
        ctx.lineTo(to.x, to.y);
      }
      ctx.strokeStyle = color;
      ctx.lineWidth = widthPx / scale;
      ctx.stroke();
    }
  }

  // Surcouches dynamiques des voies (arêtes coupées issues du snapshot, survol et sélection)
  const drawEdgeSegment = (
    fromNodeId: string,
    toNodeId: string,
    color: string,
    widthPx: number,
    dashPx?: [number, number],
  ) => {
    const from = indexedMap.nodeById.get(fromNodeId);
    const to = indexedMap.nodeById.get(toNodeId);
    if (!from || !to) {
      return;
    }
    ctx.beginPath();
    ctx.moveTo(from.x, from.y);
    ctx.lineTo(to.x, to.y);
    ctx.strokeStyle = color;
    ctx.lineWidth = widthPx / scale;
    ctx.setLineDash(dashPx ? [dashPx[0] / scale, dashPx[1] / scale] : []);
    ctx.stroke();
    ctx.setLineDash([]);
  };

  if (overlays?.hoveredEdge) {
    drawEdgeSegment(
      overlays.hoveredEdge.fromNodeId,
      overlays.hoveredEdge.toNodeId,
      MAP_COLORS.hoveredRoad,
      casingWidthPx + 2,
    );
  }

  if (overlays?.selectedEdge) {
    drawEdgeSegment(
      overlays.selectedEdge.fromNodeId,
      overlays.selectedEdge.toNodeId,
      MAP_COLORS.selectedRoad,
      casingWidthPx + 3,
    );
  }

  if (overlays?.disabledEdges && overlays.disabledEdges.length > 0) {
    const disabledWidthPx = Math.max(innerWidthPx, 3.5);
    for (const edge of overlays.disabledEdges) {
      drawEdgeSegment(
        edge.fromNodeId,
        edge.toNodeId,
        MAP_COLORS.disabledRoad,
        disabledWidthPx,
        [8, 5],
      );
    }
  }

  ctx.restore();
}

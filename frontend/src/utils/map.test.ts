import { describe, expect, it } from 'vitest';
import type { MapDefinition } from '../types';
import {
  canvasToWorld,
  clampZoom,
  computeBaseScale,
  computeMapBounds,
  createFittedCamera,
  findEdgeHitAtPoint,
  indexMapDefinition,
  isEdgeDisabled,
  isSameEdge,
  MAX_ZOOM,
  MIN_ZOOM,
  panCameraByScreenDelta,
  worldToCanvas,
  zoomCameraAtPoint,
} from './mapGeometry';
import {
  buildGridMapDefinition,
  loadDemoMapDefinition,
  resolveMapDescriptor,
} from './mapLoader';
import {
  computeRoadStrokeMetrics,
  MAP_COLORS,
  renderMapCanvas,
} from './mapRenderer';

describe('Géométrie cartographique et transformations de coordonnées', () => {
  it('calcule correctement les limites spatiales avec coordonnées négatives', () => {
    const bounds = computeMapBounds([
      { id: 'node-0', x: -1200, y: -500 },
      { id: 'node-1', x: 800, y: 300 },
      { id: 'node-2', x: 0, y: 1100 },
    ]);

    expect(bounds).toEqual({
      minX: -1200,
      maxX: 800,
      minY: -500,
      maxY: 1100,
      width: 2000,
      height: 1600,
      centerX: -200,
      centerY: 300,
    });
  });

  it('gère les cartes vides ou dégénérées sans produire NaN ni Infinity', () => {
    expect(computeMapBounds([])).toBeNull();
    expect(computeBaseScale(null, { width: 800, height: 600 })).toBe(1);

    const singleNodeBounds = computeMapBounds([{ id: 'node-0', x: -42, y: 17 }]);
    expect(singleNodeBounds).toEqual({
      minX: -42,
      maxX: -42,
      minY: 17,
      maxY: 17,
      width: 0,
      height: 0,
      centerX: -42,
      centerY: 17,
    });
    const singleScale = computeBaseScale(singleNodeBounds, {
      width: 800,
      height: 600,
    });
    expect(Number.isFinite(singleScale)).toBe(true);
    expect(singleScale).toBeGreaterThan(0);

    // Ligne horizontale (hauteur nulle)
    const lineBounds = computeMapBounds([
      { id: 'node-0', x: 0, y: 10 },
      { id: 'node-1', x: 400, y: 10 },
    ]);
    const lineScale = computeBaseScale(lineBounds, { width: 488, height: 300 }, 44);
    expect(lineScale).toBeCloseTo(1, 5);
  });

  it('préserve le rapport d’aspect et effectue une conversion monde <-> Canvas réversible', () => {
    const bounds = computeMapBounds([
      { id: 'n0', x: -500, y: -250 },
      { id: 'n1', x: 500, y: 250 },
    ]);
    const viewport = { width: 1000, height: 600 };
    const baseScale = computeBaseScale(bounds, viewport, 50);
    const camera = createFittedCamera(bounds);

    // Le centre du monde se projette exactement au centre du Canvas
    const centerScreen = worldToCanvas({ x: 0, y: 0 }, camera, baseScale, viewport);
    expect(centerScreen.x).toBeCloseTo(500, 6);
    expect(centerScreen.y).toBeCloseTo(300, 6);

    // Un déplacement égal en X et Y dans le monde produit la même distance en pixels (proportion 1:1)
    const pA = worldToCanvas({ x: 0, y: 0 }, camera, baseScale, viewport);
    const pX = worldToCanvas({ x: 100, y: 0 }, camera, baseScale, viewport);
    const pY = worldToCanvas({ x: 0, y: 100 }, camera, baseScale, viewport);
    expect(Math.abs(pX.x - pA.x)).toBeCloseTo(Math.abs(pY.y - pA.y), 6);
    // Axe Y inversé : nord (Y+) vers le haut du Canvas (y écran plus petit)
    expect(pY.y).toBeLessThan(pA.y);

    // Round-trip monde -> Canvas -> monde
    const original = { x: -312.75, y: 184.5 };
    const screen = worldToCanvas(original, camera, baseScale, viewport);
    const restored = canvasToWorld(screen, camera, baseScale, viewport);
    expect(restored.x).toBeCloseTo(original.x, 6);
    expect(restored.y).toBeCloseTo(original.y, 6);
  });

  it('respecte les limites de zoom et conserve le point sous le curseur lors du zoom', () => {
    expect(clampZoom(0.01)).toBe(MIN_ZOOM);
    expect(clampZoom(999)).toBe(MAX_ZOOM);
    expect(clampZoom(Number.NaN)).toBe(1);

    const viewport = { width: 800, height: 600 };
    const baseScale = 0.5;
    const camera = { centerX: 100, centerY: -50, zoom: 1 };
    const cursor = { x: 250, y: 180 };

    const worldBefore = canvasToWorld(cursor, camera, baseScale, viewport);
    const zoomed = zoomCameraAtPoint(camera, 2.5, cursor, baseScale, viewport);
    const worldAfter = canvasToWorld(cursor, zoomed, baseScale, viewport);

    expect(zoomed.zoom).toBe(2.5);
    expect(worldAfter.x).toBeCloseTo(worldBefore.x, 6);
    expect(worldAfter.y).toBeCloseTo(worldBefore.y, 6);

    const panned = panCameraByScreenDelta(zoomed, 50, -25, baseScale);
    expect(panned.centerX).toBeLessThan(zoomed.centerX);
    expect(panned.centerY).toBeLessThan(zoomed.centerY);
  });

  it('indexe les nœuds et détecte les arêtes dont un identifiant est absent', () => {
    const map: MapDefinition = {
      version: 'v1',
      nodes: [
        { id: 'node-0', x: 0, y: 0 },
        { id: 'node-1', x: 100, y: 0 },
      ],
      edges: [
        {
          id: 'edge-0',
          fromNodeId: 'node-0',
          toNodeId: 'node-1',
          lengthKm: 0.1,
          directed: false,
        },
        {
          id: 'edge-invalid',
          fromNodeId: 'node-0',
          toNodeId: 'node-999',
          lengthKm: 0.1,
          directed: false,
        },
      ],
    };

    const indexed = indexMapDefinition(map);
    expect(indexed.nodeById.size).toBe(2);
    expect(indexed.edges).toHaveLength(1);
    expect(indexed.unresolvedEdges).toBe(1);
    expect(indexed.edges[0].from.id).toBe('node-0');
    expect(indexed.edges[0].to.id).toBe('node-1');

    const metrics = computeRoadStrokeMetrics(indexed, 0.5);
    expect(metrics.casingWidthPx).toBeGreaterThan(metrics.innerWidthPx);
  });
});

describe('Fixtures cartographiques réelles et génération de grille', () => {
  it('reproduit exactement minimal.map.json exporté par le moteur Go', async () => {
    const fixture = await loadDemoMapDefinition({
      Type: 'grid',
      Width: 10,
      Height: 5,
      NodeSpacingM: 100,
    });
    const generated = buildGridMapDefinition(10, 5, 100);

    expect(fixture.nodes).toHaveLength(50);
    expect(fixture.edges).toHaveLength(85);
    expect(generated).toEqual(fixture);
  });

  it('génère une grille personnalisée valide et traite les dimensions invalides', () => {
    const custom = buildGridMapDefinition(4, 3, 50);
    expect(custom.nodes).toHaveLength(12);
    expect(custom.edges).toHaveLength(17);
    expect(custom.nodes[0]).toEqual({ id: 'node-0', x: 0, y: 0 });
    expect(custom.nodes[11]).toEqual({ id: 'node-11', x: 150, y: 100 });
    expect(custom.edges[0].lengthKm).toBe(0.05);

    const invalid = buildGridMapDefinition(0, 5, 100);
    expect(invalid.nodes).toEqual([]);
    expect(invalid.edges).toEqual([]);
  });

  it('valide structurellement les fixtures réelles de Compiègne (centre et grande carte)', async () => {
    const center = await loadDemoMapDefinition({
      Type: 'compiegne',
      DataPath: 'data/compiegne.json',
    });
    const indexedCenter = indexMapDefinition(center);
    expect(center.version).toBe('v1');
    expect(center.nodes.length).toBe(2111);
    expect(center.edges.length).toBe(2270);
    expect(indexedCenter.unresolvedEdges).toBe(0);
    expect(indexedCenter.bounds).not.toBeNull();
    expect(indexedCenter.bounds!.minX).toBeLessThan(0);
    expect(indexedCenter.bounds!.maxX).toBeGreaterThan(0);

    const large = await loadDemoMapDefinition({
      Type: 'compiegne',
      DataPath: 'data/compiegne_large.json',
    });
    const indexedLarge = indexMapDefinition(large);
    expect(large.version).toBe('v1');
    expect(large.nodes.length).toBe(10692);
    expect(large.edges.length).toBe(11543);
    expect(indexedLarge.unresolvedEdges).toBe(0);
    expect(indexedLarge.bounds).not.toBeNull();
    expect(indexedLarge.bounds!.width).toBeGreaterThan(10000);
  });

  it('distingue les cartes indépendamment de mapVersion', () => {
    const gridDesc = resolveMapDescriptor({
      Type: 'grid',
      Width: 10,
      Height: 5,
      NodeSpacingM: 100,
    });
    const customGridDesc = resolveMapDescriptor({
      Type: 'grid',
      Width: 6,
      Height: 4,
      NodeSpacingM: 200,
    });
    const centerDesc = resolveMapDescriptor({
      Type: 'compiegne',
      DataPath: 'data/compiegne.json',
    });
    const largeDesc = resolveMapDescriptor({
      Type: 'compiegne',
      DataPath: 'data/compiegne_large.json',
    });

    const keys = new Set([
      gridDesc.key,
      customGridDesc.key,
      centerDesc.key,
      largeDesc.key,
    ]);
    expect(keys.size).toBe(4);
    expect(gridDesc.attribution).toBeUndefined();
    expect(customGridDesc.attribution).toBeUndefined();
    expect(centerDesc.attribution?.url).toBe(
      'https://www.openstreetmap.org/copyright',
    );
    expect(largeDesc.attribution?.url).toBe(
      'https://www.openstreetmap.org/copyright',
    );
  });
});

describe('Sélection et rendu des routes coupées (Grille et Compiègne)', () => {
  function createMockCanvasContext() {
    const strokes: { strokeStyle: string; dash: number[] }[] = [];
    let currentDash: number[] = [];
    const ctx = {
      fillStyle: '',
      strokeStyle: '',
      lineWidth: 1,
      lineCap: 'butt',
      lineJoin: 'miter',
      setTransform: () => undefined,
      fillRect: () => undefined,
      save: () => undefined,
      restore: () => undefined,
      translate: () => undefined,
      scale: () => undefined,
      beginPath: () => undefined,
      moveTo: () => undefined,
      lineTo: () => undefined,
      arc: () => undefined,
      fill: () => undefined,
      setLineDash: (dash: number[]) => {
        currentDash = [...dash];
      },
      stroke: () => {
        strokes.push({
          strokeStyle: String(ctx.strokeStyle),
          dash: [...currentDash],
        });
      },
    };
    return {
      ctx: ctx as unknown as CanvasRenderingContext2D,
      strokes,
    };
  }

  it('reconnaît les arêtes coupées de façon bidirectionnelle et traite leur absence', () => {
    expect(isSameEdge('node-0', 'node-1', 'node-1', 'node-0')).toBe(true);
    expect(isSameEdge('node-0', 'node-1', 'node-0', 'node-2')).toBe(false);
    expect(isEdgeDisabled('node-0', 'node-1', undefined)).toBe(false);
    expect(isEdgeDisabled('node-0', 'node-1', [])).toBe(false);
    expect(
      isEdgeDisabled('node-1', 'node-0', [
        { fromNodeId: 'node-0', toNodeId: 'node-1' },
      ]),
    ).toBe(true);
  });

  it('détecte et dessine les routes coupées sur Grille et Compiègne, y compris en relecture historique, sans muter MapDefinition', async () => {
    const gridMap = buildGridMapDefinition(4, 3, 100);
    const gridSnapshotBefore = JSON.stringify(gridMap);
    const indexedGrid = indexMapDefinition(gridMap);
    const viewport = { width: 800, height: 600 };
    const camera = createFittedCamera(indexedGrid.bounds);
    const baseScale = computeBaseScale(indexedGrid.bounds, viewport);

    // Clic au milieu d'une arête de la grille
    const firstEdge = indexedGrid.edges[0];
    const midScreen = worldToCanvas(
      {
        x: (firstEdge.from.x + firstEdge.to.x) / 2,
        y: (firstEdge.from.y + firstEdge.to.y) / 2,
      },
      camera,
      baseScale,
      viewport,
    );
    const hitGrid = findEdgeHitAtPoint(indexedGrid, camera, viewport, midScreen);
    expect(hitGrid?.edge.id).toBe(firstEdge.edge.id);

    // Rendu d'un snapshot historique avec route coupée : ligne rouge pointillée tracée
    const mockDisabled = createMockCanvasContext();
    renderMapCanvas(mockDisabled.ctx, indexedGrid, camera, viewport, 1, {
      disabledEdges: [
        {
          fromNodeId: firstEdge.edge.toNodeId,
          toNodeId: firstEdge.edge.fromNodeId,
        },
      ],
    });
    const disabledStrokes = mockDisabled.strokes.filter(
      (s) => s.strokeStyle === MAP_COLORS.disabledRoad,
    );
    expect(disabledStrokes).toHaveLength(1);
    expect(disabledStrokes[0].dash).toHaveLength(2);
    expect(disabledStrokes[0].dash[0]).toBeGreaterThan(0);

    // Rendu d'un autre snapshot historique sans route coupée : aucune ligne rouge pointillée
    const mockOpen = createMockCanvasContext();
    renderMapCanvas(mockOpen.ctx, indexedGrid, camera, viewport, 1, {
      disabledEdges: undefined,
    });
    expect(
      mockOpen.strokes.filter((s) => s.strokeStyle === MAP_COLORS.disabledRoad),
    ).toHaveLength(0);

    // MapDefinition n'est jamais mutée
    expect(JSON.stringify(gridMap)).toBe(gridSnapshotBefore);

    // Même vérification sur la carte réelle de Compiègne
    const compiegneMap = await loadDemoMapDefinition({
      Type: 'compiegne',
      DataPath: 'data/compiegne.json',
    });
    const indexedCompiegne = indexMapDefinition(compiegneMap);
    const compiegneEdge = indexedCompiegne.edges[10];
    const compiegneCam = {
      centerX: (compiegneEdge.from.x + compiegneEdge.to.x) / 2,
      centerY: (compiegneEdge.from.y + compiegneEdge.to.y) / 2,
      zoom: 6,
    };
    const compiegneBaseScale = computeBaseScale(indexedCompiegne.bounds, viewport);
    const compiegneMid = worldToCanvas(
      {
        x: (compiegneEdge.from.x + compiegneEdge.to.x) / 2,
        y: (compiegneEdge.from.y + compiegneEdge.to.y) / 2,
      },
      compiegneCam,
      compiegneBaseScale,
      viewport,
    );
    const hitCompiegne = findEdgeHitAtPoint(
      indexedCompiegne,
      compiegneCam,
      viewport,
      compiegneMid,
    );
    expect(hitCompiegne).not.toBeNull();

    const mockCompiegne = createMockCanvasContext();
    renderMapCanvas(
      mockCompiegne.ctx,
      indexedCompiegne,
      compiegneCam,
      viewport,
      1,
      {
        disabledEdges: [
          {
            fromNodeId: compiegneEdge.edge.fromNodeId,
            toNodeId: compiegneEdge.edge.toNodeId,
          },
        ],
      },
    );
    expect(
      mockCompiegne.strokes.filter(
        (s) => s.strokeStyle === MAP_COLORS.disabledRoad,
      ),
    ).toHaveLength(1);
  });
});

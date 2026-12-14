/**
 * Chargement à la demande et mise en cache des fixtures cartographiques réelles
 * exportées depuis le moteur Go (cmd/simulation -snapshots=true).
 *
 * Remarque temporaire (étape 04) :
 * Pour une carte de type "grid" dont les dimensions diffèrent de configs/minimal.yaml
 * (10×5, 100 m), une MapDefinition de démonstration est générée localement selon
 * les conventions exactes de environment/gridmap/gridmap.go et simulation/simulator.go.
 * Ce générateur local sera remplacé par la MapDefinition fournie par le backend
 * lors de l'intégration HTTP/SSE.
 */

import type { MapConfig, MapDefinition, MapEdge, MapNode } from '../types';

export interface MapAttribution {
  label: string;
  url: string;
}

export interface MapDescriptor {
  /** Clé stable identifiant la géométrie (indépendante de mapVersion qui vaut toujours "v1"). */
  key: string;
  title: string;
  subtitle: string;
  source: 'minimal-fixture' | 'grid-generated' | 'compiegne-center' | 'compiegne-large';
  attribution?: MapAttribution;
}

const OSM_ATTRIBUTION: MapAttribution = {
  label: '© Contributeurs OpenStreetMap (ODbL)',
  url: 'https://www.openstreetmap.org/copyright',
};

const mapCache = new Map<string, MapDefinition>();

/**
 * Reproduit exactement environment/gridmap/gridmap.go + simulation/simulator.go
 * (buildMapDefinition) pour la prévisualisation locale d'une grille personnalisée.
 */
export function buildGridMapDefinition(
  width: number,
  height: number,
  nodeSpacingM: number,
): MapDefinition {
  if (
    !Number.isSafeInteger(width) ||
    !Number.isSafeInteger(height) ||
    width <= 0 ||
    height <= 0 ||
    !Number.isFinite(nodeSpacingM) ||
    nodeSpacingM <= 0
  ) {
    return { version: 'v1', nodes: [], edges: [] };
  }

  const nodes: MapNode[] = [];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const id = y * width + x;
      nodes.push({
        id: `node-${id}`,
        x: x * nodeSpacingM,
        y: y * nodeSpacingM,
      });
    }
  }

  const edges: MapEdge[] = [];
  const lengthKm = nodeSpacingM / 1000;
  let edgeIndex = 0;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const fromId = y * width + x;
      // Même ordre de parcours que GridMap.AllEdges (directions {1,0}, {-1,0}, {0,1}, {0,-1} avec from < to)
      if (x + 1 < width) {
        edges.push({
          id: `edge-${edgeIndex++}`,
          fromNodeId: `node-${fromId}`,
          toNodeId: `node-${fromId + 1}`,
          lengthKm,
          directed: false,
        });
      }
      if (y + 1 < height) {
        edges.push({
          id: `edge-${edgeIndex++}`,
          fromNodeId: `node-${fromId}`,
          toNodeId: `node-${fromId + width}`,
          lengthKm,
          directed: false,
        });
      }
    }
  }

  return {
    version: 'v1',
    nodes,
    edges,
  };
}

export function resolveMapDescriptor(mapConfig: MapConfig): MapDescriptor {
  if (mapConfig.Type === 'grid') {
    const w = mapConfig.Width ?? 0;
    const h = mapConfig.Height ?? 0;
    const spacing = mapConfig.NodeSpacingM ?? 0;
    const isMinimalFixture = w === 10 && h === 5 && spacing === 100;

    return {
      key: isMinimalFixture
        ? 'fixture:minimal'
        : `grid:${w}x${h}@${spacing}`,
      title:
        Number.isFinite(w) && Number.isFinite(h) && w > 0 && h > 0
          ? `Grille régulière — ${w}×${h}`
          : 'Grille régulière',
      subtitle: 'Mode démonstration · moteur non connecté',
      source: isMinimalFixture ? 'minimal-fixture' : 'grid-generated',
    };
  }

  if (mapConfig.DataPath === 'data/compiegne_large.json') {
    return {
      key: 'fixture:compiegne-large',
      title: 'Compiègne — Grande carte',
      subtitle: 'Carte réelle exportée · mode démonstration (moteur non connecté)',
      source: 'compiegne-large',
      attribution: OSM_ATTRIBUTION,
    };
  }

  return {
    key: 'fixture:compiegne-center',
    title: 'Compiègne — Centre-ville',
    subtitle: 'Carte réelle exportée · mode démonstration (moteur non connecté)',
    source: 'compiegne-center',
    attribution: OSM_ATTRIBUTION,
  };
}

export async function loadDemoMapDefinition(
  mapConfig: MapConfig,
): Promise<MapDefinition> {
  const descriptor = resolveMapDescriptor(mapConfig);
  const cached = mapCache.get(descriptor.key);
  if (cached) {
    return cached;
  }

  let loaded: MapDefinition;

  if (descriptor.source === 'minimal-fixture') {
    const mod = await import('../mocks/maps/minimal.map.json');
    loaded = mod.default as MapDefinition;
  } else if (descriptor.source === 'grid-generated') {
    loaded = buildGridMapDefinition(
      mapConfig.Width ?? 0,
      mapConfig.Height ?? 0,
      mapConfig.NodeSpacingM ?? 0,
    );
  } else if (descriptor.source === 'compiegne-large') {
    const mod = await import('../mocks/maps/compiegne-large.map.json');
    loaded = mod.default as MapDefinition;
  } else {
    const mod = await import('../mocks/maps/compiegne-center.map.json');
    loaded = mod.default as MapDefinition;
  }

  mapCache.set(descriptor.key, loaded);
  return loaded;
}

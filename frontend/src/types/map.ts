/**
 * Contrat de définition de la carte routière (indépendant des snapshots).
 * Source de vérité Go : api/types.go (et simulation/simulator.go).
 */

/**
 * Nœud du graphe routier (api.MapNode).
 * Les coordonnées x et y sont exprimées en mètres dans le référentiel local de la carte.
 */
export interface MapNode {
  /** Identifiant stable du nœud (ex. "node-0"). */
  id: string;
  /** Coordonnée horizontale, en mètres. */
  x: number;
  /** Coordonnée verticale, en mètres. */
  y: number;
}

/**
 * Arête du graphe routier (api.MapEdge).
 */
export interface MapEdge {
  /** Identifiant stable de l'arête (ex. "edge-0"). */
  id: string;
  fromNodeId: string;
  toNodeId: string;
  /** Longueur de la voie, en kilomètres. */
  lengthKm: number;
  /** Indique si la circulation est autorisée uniquement de fromNodeId vers toNodeId. */
  directed: boolean;
}

/**
 * Géométrie complète de la carte chargée au démarrage ou lors d'un changement de carte
 * (api.MapDefinition).
 */
export interface MapDefinition {
  /** Version référencée par SimulationState.mapVersion. */
  version: string;
  nodes: MapNode[];
  edges: MapEdge[];
}

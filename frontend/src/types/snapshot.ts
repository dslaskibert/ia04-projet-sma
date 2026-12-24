/**
 * Contrats de données des snapshots de simulation.
 * Source de vérité Go : api/types.go (et simulation/snapshot.go).
 */

/**
 * Statuts effectivement publiés par le moteur Go au jalon actuel (api/types.go).
 */
export type ActiveSimulationStatus = 'running' | 'completed';

/**
 * Ensemble des valeurs du contrat SimulationStatus (Struct_GO_IA04.pdf).
 * Remarque : 'idle', 'paused' et 'stopped' sont commentés dans api/types.go
 * et réservés à une extension ultérieure.
 */
export type SimulationStatus =
  | ActiveSimulationStatus
  | 'idle'
  | 'paused'
  | 'stopped';

/**
 * État simulé d'un véhicule (constantes api.CarStatus dans api/types.go).
 */
export type CarStatus =
  | 'moving'
  | 'to_station'
  | 'queued'
  | 'charging'
  | 'stranded'
  | 'arrived';

/**
 * Stratégies individuelles attribuées aux véhicules (agent/car/strategy.go).
 */
export type CarStrategy =
  | 'nearest'
  | 'cheapest'
  | 'shortest_queue'
  | 'combined';

/**
 * État opérationnel d'une station (agent/station/station.go).
 */
export type StationStatus = 'operational' | 'out_of_service';

/**
 * État individuel d'une borne de recharge (agent/station/station.go).
 */
export type PumpStatus = 'available' | 'occupied' | 'broken';

/**
 * État général de l'exécution (api.SimulationState).
 */
export interface SimulationState {
  id: string;
  /** Dernier tick terminé (1 tick = 1 minute simulée). */
  tick: number;
  status: SimulationStatus;
  /** Version de la carte référencée par MapDefinition.version. */
  mapVersion: string;
}

/**
 * Localisation d'un véhicule dans le graphe (api.CarPosition).
 */
export interface CarPosition {
  /** Identifiant du nœud actuel (ex. "node-0"). */
  nodeId: string;
  /** Réservé : toujours vide au J3. */
  edgeId: string;
  /** Progression dans [0, 1] le long de l'arête ; toujours 0 au J3. */
  edgeProgress: number;
}

/**
 * État d'un véhicule au tick courant (api.CarState).
 */
export interface CarState {
  /** Identifiant stable du véhicule (ex. "car-1"). */
  id: string;
  position: CarPosition;
  originNodeId: string;
  destinationNodeId: string;
  /** Séquence ordonnée des identifiants de nœuds de l'itinéraire. */
  route: string[];
  /** Énergie restante dans la batterie, en kWh. */
  batteryKWh: number;
  /** Capacité maximale de la batterie, en kWh. */
  batteryCapacityKWh: number;
  status: CarStatus;
  /** Station visée, ou chaîne vide en l'absence de cible. */
  targetStationId: string;
  /** Station où se trouve physiquement le véhicule, ou chaîne vide. */
  currentStationId: string;
  /** Stratégie de choix de station (chaîne vide possible si non initialisée). */
  strategy: CarStrategy | '';
  /** Minutes simulées cumulées en déplacement. */
  travelTimeMin: number;
  /** Minutes simulées cumulées en file d'attente. */
  waitingTimeMin: number;
  /** Minutes simulées cumulées en recharge. */
  chargingTimeMin: number;
  /** Distance totale parcourue, en kilomètres. */
  distanceKm: number;
  /** Nombre cumulé de changements de station cible. */
  stationChanges: number;
}

/**
 * État individuel d'une borne de recharge (api.PumpState).
 */
export interface PumpState {
  /** Identifiant de la borne au sein de la station (ex. "p1"). */
  id: string;
  status: PumpStatus;
  /** Identifiant du véhicule connecté, ou chaîne vide si libre. */
  carId: string;
  /** Puissance nominale de la borne, en kW. */
  powerKW: number;
}

/**
 * État d'une station de recharge (api.StationState).
 */
export interface StationState {
  /** Identifiant stable de la station (ex. "station-1"). */
  id: string;
  nodeId: string;
  status: StationStatus;
  /** Prix facturé en euros par kWh. */
  pricePerKWh: number;
  /** Identifiants des véhicules en file d'attente, dans l'ordre de prise en charge. */
  queueCarIds: string[];
  pumps: PumpState[];
  /** Nombre cumulé de recharges terminées. */
  servedCars: number;
  /** Recettes cumulées de la station, en euros. */
  revenue: number;
  /** Énergie totale vendue, en kWh. */
  energySoldKWh: number;
  /** Somme des durées d'attente terminées, en minutes simulées. */
  totalWaitingMin: number;
  /** Nombre d'attentes terminées. */
  completedWaits: number;
}

/**
 * État du réseau électrique (api.ElectricityState).
 * Absent du JSON (omitempty) lorsque la section grid n'est pas activée.
 */
export interface ElectricityState {
  /** Puissance disponible pour les stations, en kW. */
  availablePowerKW: number;
  /** Puissance totale demandée par les stations, en kW. */
  requestedPowerKW: number;
  /** Puissance effectivement utilisée, en kW. */
  usedPowerKW: number;
  /** Prix de gros de l'énergie, en euros par kWh. */
  wholesalePricePerKWh: number;
  /** Énergie cumulée fournie par le réseau, en kWh. */
  totalEnergyKWh: number;
}

/**
 * Indicateurs globaux instantanés et cumulés calculés par le moteur (api.SimulationMetrics).
 */
export interface SimulationMetrics {
  totalCarsCreated: number;
  activeCars: number;
  arrivedCars: number;
  strandedCars: number;
  movingCars: number;
  queuedCars: number;
  chargingCars: number;
  /** Durée moyenne de déplacement, en minutes simulées. */
  averageTravelTimeMin: number;
  /** Durée moyenne des attentes terminées, en minutes simulées. */
  averageWaitingTimeMin: number;
  /** Proportion de bornes fonctionnelles occupées, dans [0, 1]. */
  occupationRate: number;
  /** Énergie consommée cumulée, en kWh. */
  totalEnergyConsumedKWh: number;
  /** Recettes cumulées de toutes les stations, en euros. */
  totalRevenue: number;
  totalStationChanges: number;
}

/**
 * Événement ponctuel enregistré pendant un tick (api.SimulationEvent).
 * Extension optionnelle après J3 : events est toujours [] au J3.
 */
export interface SimulationEvent {
  type: string;
  carId?: string;
  stationId?: string;
  pumpId?: string;
  message?: string;
}

/**
 * Contrat principal publié par le moteur après chaque tick (api.SimulationSnapshot).
 * La géométrie de la carte (MapDefinition) est volontairement transmise séparément.
 */
/**
 * Arête coupée en direct (api.DisabledEdge), donnée par ses deux noeuds.
 * Coupée dans les deux sens : l'ordre de fromNodeId et toNodeId ne compte pas.
 */
export interface DisabledEdge {
  fromNodeId: string;
  toNodeId: string;
}

export interface SimulationSnapshot {
  simulation: SimulationState;
  cars: CarState[];
  stations: StationState[];
  electricity?: ElectricityState;
  metrics: SimulationMetrics;
  events: SimulationEvent[];
  /** Absent quand aucune arête n'est coupée. */
  disabledEdges?: DisabledEdge[];
}

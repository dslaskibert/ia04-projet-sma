/**
 * Contrats de sortie du backend Go (branche feat/backend).
 * Sources de vérité Go :
 * - backend/snapshots.go
 * - backend/statistiques.go
 * - backend/statistiques_cumulees.go
 * - backend/statistiques_voitures.go
 * - backend/statistiques_stations.go
 *
 * Point d'attention sérialisation JSON :
 * Les structs Go du package backend ne possèdent pas encore de tags `json:"..."`.
 * Par défaut, encoding/json sérialise leurs champs exportés en PascalCase.
 * Ce contrat reflète la sérialisation Go actuelle et devra être aligné si des
 * tags JSON explicites sont ajoutés au backend lors de l'intégration.
 */

import type { SimulationSnapshot } from './snapshot';

/**
 * Valeur extrême de batterie associée à un véhicule (backend.BatterieExtreme).
 */
export interface BatterieExtreme {
  /** Niveau de batterie, en kWh. */
  Batterie: number;
  /** Identifiant du véhicule concerné (ex. "car-1"). */
  ID: string;
}

/**
 * Statistiques instantanées calculées par le backend à partir d'un snapshot
 * (backend.Statistiques).
 */
export interface Statistiques {
  NombreVoitures: number;
  NombreStations: number;
  VoituresEnCirculation: number;
  VoituresVersStation: number;
  VoituresEnAttente: number;
  VoituresEnCharge: number;
  VoituresImmobilisees: number;
  VoituresArrivees: number;
  /** Batterie moyenne de la flotte, en kWh. */
  BatterieMoyenne: number;
  BatterieMinimum: BatterieExtreme;
  BatterieMaximum: BatterieExtreme;
  StationsDisponibles: number;
  /** Stations opérationnelles ne disposant d'aucune borne libre. */
  StationsSaturees: number;
  BornesOccupees: number;
  BornesDisponibles: number;
  /** Proportion de bornes fonctionnelles occupées, dans [0, 1]. */
  TauxOccupation: number;
  TailleTotaleFiles: number;
  TailleMoyenneFiles: number;
  TailleMaximaleFile: number;
}

/**
 * Statistiques cumulées depuis le début de la simulation
 * (backend.StatistiquesCumulees).
 */
export interface StatistiquesCumulees {
  NombreTicksExecutes: number;
  /** Durée écoulée en minutes simulées. */
  DureeSimulee: number;
  /** Somme des temps d'attente cumulés de tous les véhicules, en minutes. */
  TempsTotalAttente: number;
  /** Temps moyen des attentes terminées aux stations, en minutes. */
  TempsMoyenAttente: number;
  /** Plus longue session continue d'attente observée, en minutes. */
  TempsMaximalAttente: number;
  /** Somme des temps de recharge cumulés de tous les véhicules, en minutes. */
  TempsTotalCharge: number;
  /** Moyenne temporelle du taux d'occupation global, dans [0, 1]. */
  TauxOccupationMoyen: number;
  /** Pic du taux d'occupation global observé, dans [0, 1]. */
  TauxOccupationMaximal: number;
  /** Nombre de véhicules immobilisés (panne de batterie). */
  NombreTotalVoituresImmobilisees: number;
  /** Distance totale parcourue par la flotte, en km. */
  DistanceTotaleParcourue: number;
  /** Distance moyenne parcourue par véhicule, en km. */
  DistanceMoyenneParcourue: number;
}

/**
 * Statistiques individuelles d'un véhicule calculées par le backend
 * (backend.StatistiquesVoiture).
 */
export interface StatistiquesVoiture {
  ID: string;
  /** Distance parcourue cumulée, en km. */
  DistanceParcourue: number;
  /** Temps d'attente cumulé, en minutes simulées. */
  TempsAttente: number;
  /** Temps de recharge cumulé, en minutes simulées. */
  TempsCharge: number;
  /** Niveau de batterie courant, en kWh. */
  BatterieActuelle: number;
  /** Niveau de batterie minimal observé, en kWh. */
  BatterieMinimum: number;
  /** Moyenne temporelle du niveau de batterie, en kWh. */
  BatterieMoyenne: number;
  /** Nombre de pannes de batterie enregistrées pour ce véhicule. */
  NombrePannesBatterie: number;
}

/**
 * Statistiques individuelles d'une station calculées par le backend
 * (backend.StatistiquesStation).
 */
export interface StatistiquesStation {
  ID: string;
  NombreBornes: number;
  BornesOccupees: number;
  BornesDisponibles: number;
  /** Taux d'occupation instantané des bornes fonctionnelles, dans [0, 1]. */
  TauxOccupation: number;
  /** Taux d'occupation moyen sur les ticks > 0, dans [0, 1]. */
  TauxOccupationMoyen: number;
  /** Taux d'occupation maximal observé, dans [0, 1]. */
  TauxOccupationMaximal: number;
  TailleFile: number;
  TailleMoyenneFile: number;
  TailleMaximaleFile: number;
  NombreVoituresServies: number;
  /** Durée moyenne des attentes terminées à cette station, en minutes. */
  TempsMoyenAttente: number;
  /** Nombre de ticks en état de saturation (opérationnelle et 0 borne disponible). */
  TempsTotalSaturation: number;
  /** Nombre d'épisodes continus de saturation. */
  NombreEpisodesSaturation: number;
  /** Énergie totale fournie par la station, en kWh. */
  EnergieFournie: number;
}

/**
 * Enveloppe transmise par le backend pour chaque snapshot traité
 * (backend.ResultatBackend dans backend/snapshots.go).
 *
 * Tous les champs sont présents dans la struct Go (sans pointeur ni omitempty).
 */
export interface ResultatBackend {
  Snapshot: SimulationSnapshot;
  Statistiques: Statistiques;
  StatistiquesCumulees: StatistiquesCumulees;
  StatistiquesVoitures: StatistiquesVoiture[];
  StatistiquesStations: StatistiquesStation[];
}

/**
 * Origine des résultats actuellement exploités par le frontend.
 * - "demo" : séquences locales réelles produites par le moteur Go (sans backend).
 * - "backend" : flux temps réel de ResultatBackend reçu depuis le serveur Go.
 */
export type SimulationDataSource = 'demo' | 'backend';

/**
 * Entrée normalisée stockée dans l'historique partagé du frontend.
 * En mode démonstration locale, les blocs statistiques issus du backend restent
 * explicitement à null (aucune donnée n'est inventée ni recalculée côté client).
 */
export interface SimulationResultEntry {
  snapshot: SimulationSnapshot;
  statistiques: Statistiques | null;
  statistiquesCumulees: StatistiquesCumulees | null;
  statistiquesVoitures: StatistiquesVoiture[] | null;
  statistiquesStations: StatistiquesStation[] | null;
}

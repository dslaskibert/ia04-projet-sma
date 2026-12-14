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
  TempsTotalAttente: number;
  TempsMoyenAttente: number;
  TempsMaximalAttente: number;
  TempsTotalCharge: number;
  TauxOccupationMoyen: number;
  TauxOccupationMaximal: number;
  NombreTotalVoituresImmobilisees: number;
  DistanceTotaleParcourue: number;
  DistanceMoyenneParcourue: number;
}

/**
 * Statistiques individuelles d'un véhicule calculées par le backend
 * (backend.StatistiquesVoiture).
 */
export interface StatistiquesVoiture {
  ID: string;
  DistanceParcourue: number;
  TempsAttente: number;
  TempsCharge: number;
  BatterieActuelle: number;
  BatterieMinimum: number;
  BatterieMoyenne: number;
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
  TauxOccupation: number;
  TauxOccupationMoyen: number;
  TauxOccupationMaximal: number;
  TailleFile: number;
  TailleMoyenneFile: number;
  TailleMaximaleFile: number;
  NombreVoituresServies: number;
  TempsMoyenAttente: number;
  TempsTotalSaturation: number;
  NombreEpisodesSaturation: number;
  EnergieFournie: number;
}

/**
 * Enveloppe transmise par le backend pour chaque snapshot traité
 * (backend.ResultatBackend).
 */
export interface ResultatBackend {
  Snapshot: SimulationSnapshot;
  Statistiques: Statistiques;
  StatistiquesCumulees?: StatistiquesCumulees;
  StatistiquesVoitures?: StatistiquesVoiture[];
  StatistiquesStations?: StatistiquesStation[];
}

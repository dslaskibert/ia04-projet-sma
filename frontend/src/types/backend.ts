/**
 * Contrats de sortie du backend Go (branche feat/backend).
 * Sources de vérité Go : backend/snapshots.go et backend/statistiques.go.
 *
 * Point d'attention sérialisation JSON :
 * Les structs Go BatterieExtreme, Statistiques et ResultatBackend ne possèdent pas
 * encore de tags `json:"..."`. Par défaut, encoding/json sérialise leurs champs
 * exportés en PascalCase. Ce contrat reflète la sérialisation Go actuelle et devra
 * être aligné si des tags JSON explicites sont ajoutés au backend lors de l'intégration.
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
 * Enveloppe transmise par le backend pour chaque snapshot traité
 * (backend.ResultatBackend).
 */
export interface ResultatBackend {
  Snapshot: SimulationSnapshot;
  Statistiques: Statistiques;
}

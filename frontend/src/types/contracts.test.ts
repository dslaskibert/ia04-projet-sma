import { describe, expect, it } from 'vitest';
import {
  minimalConfig,
  minimalMapDefinition,
  minimalResultatBackend,
  minimalSnapshot,
} from '../mocks/contracts.fixture';
import type { SimulationSnapshot } from './index';

describe('Contrats TypeScript IA04', () => {
  it('maintient la séparation entre MapDefinition et SimulationSnapshot', () => {
    expect('nodes' in minimalSnapshot).toBe(false);
    expect('edges' in minimalSnapshot).toBe(false);
    expect(minimalSnapshot.simulation.mapVersion).toBe(
      minimalMapDefinition.version,
    );
  });

  it('préserve la cohérence des identifiants entre la carte, les véhicules et les stations', () => {
    const nodeIds = new Set(minimalMapDefinition.nodes.map((node) => node.id));
    const stationIds = new Set(
      minimalSnapshot.stations.map((station) => station.id),
    );
    const carIds = new Set(minimalSnapshot.cars.map((car) => car.id));

    for (const car of minimalSnapshot.cars) {
      expect(nodeIds.has(car.position.nodeId)).toBe(true);
      expect(nodeIds.has(car.originNodeId)).toBe(true);
      expect(nodeIds.has(car.destinationNodeId)).toBe(true);
      expect(car.batteryKWh).toBeGreaterThanOrEqual(0);
      expect(car.batteryKWh).toBeLessThanOrEqual(car.batteryCapacityKWh);
      if (car.targetStationId !== '') {
        expect(stationIds.has(car.targetStationId)).toBe(true);
      }
      if (car.currentStationId !== '') {
        expect(stationIds.has(car.currentStationId)).toBe(true);
      }
    }

    for (const station of minimalSnapshot.stations) {
      expect(nodeIds.has(station.nodeId)).toBe(true);
      for (const queuedCarId of station.queueCarIds) {
        expect(carIds.has(queuedCarId)).toBe(true);
      }
      for (const pump of station.pumps) {
        if (pump.carId !== '') {
          expect(carIds.has(pump.carId)).toBe(true);
        }
      }
    }
  });

  it('aligne ResultatBackend et les 51 indicateurs sur les règles du backend Go', () => {
    const {
      Snapshot,
      Statistiques,
      StatistiquesCumulees,
      StatistiquesVoitures,
      StatistiquesStations,
    } = minimalResultatBackend;
    const totalParStatut =
      Statistiques.VoituresEnCirculation +
      Statistiques.VoituresVersStation +
      Statistiques.VoituresEnAttente +
      Statistiques.VoituresEnCharge +
      Statistiques.VoituresImmobilisees +
      Statistiques.VoituresArrivees;

    expect(Statistiques.NombreVoitures).toBe(Snapshot.cars.length);
    expect(Statistiques.NombreStations).toBe(Snapshot.stations.length);
    expect(totalParStatut).toBe(Statistiques.NombreVoitures);
    expect(Statistiques.BatterieMinimum.ID).toBe('car-3');
    expect(Statistiques.BatterieMaximum.ID).toBe('car-1');
    // Une station "out_of_service" n'est ni disponible ni comptée comme saturée dans backend/statistiques.go
    expect(Statistiques.StationsDisponibles).toBe(1);
    expect(Statistiques.StationsSaturees).toBe(0);
    expect(Statistiques.TauxOccupation).toBe(0.5);

    expect(StatistiquesCumulees.NombreTicksExecutes).toBe(
      Snapshot.simulation.tick,
    );
    expect(StatistiquesCumulees.DureeSimulee).toBe(Snapshot.simulation.tick);
    expect(StatistiquesVoitures).toHaveLength(Snapshot.cars.length);
    expect(StatistiquesStations).toHaveLength(Snapshot.stations.length);
  });

  it('autorise un snapshot sans bloc electricity (champ omitempty en Go)', () => {
    const { electricity: _ignored, ...sansReseau } = minimalSnapshot;
    const snapshotSansReseau: SimulationSnapshot = sansReseau;

    expect(_ignored).toBeDefined();
    expect(snapshotSansReseau.electricity).toBeUndefined();
    expect(snapshotSansReseau.events).toEqual([]);
  });

  it('respecte les clés Go de Config (sans présumer de sérialisation YAML)', () => {
    const serialized = JSON.parse(JSON.stringify(minimalConfig)) as Record<
      string,
      unknown
    >;

    expect(serialized).toHaveProperty('Seed', 42);
    expect(serialized).toHaveProperty('MaxTicks', 50);
    expect(serialized).toHaveProperty('StartHour', 7);
    expect(serialized).not.toHaveProperty('max_ticks');
    expect(serialized).not.toHaveProperty('start_hour');
  });
});

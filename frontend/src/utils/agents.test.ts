import { describe, expect, it } from 'vitest';
import { minimalMapDefinition, minimalSnapshot } from '../mocks/contracts.fixture';
import {
  buildCarStationAssociations,
  computeAgentScene,
  computeCarHeadingRad,
  findAgentHitAtPoint,
  shouldShowCarLabels,
} from './agentLayout';
import { CAR_STATUS_COLORS, PUMP_STATUS_COLORS } from './agentRenderer';
import { createConfigFromPreset } from './configPresets';
import { createFittedCamera, indexMapDefinition } from './mapGeometry';
import { loadDemoMapDefinition } from './mapLoader';
import {
  checkDemoCompatibility,
  createInitialPlaybackState,
  loadDemoSnapshots,
  pausePlayback,
  playPlayback,
  resetPlayback,
  setPlaybackSpeed,
  stepPlayback,
  validateSnapshotMapCompatibility,
} from './snapshotPlayback';

describe('Positionnement des agents, couleurs et associations', () => {
  it('mappe exactement les six CarStatus et les trois PumpStatus aux couleurs attendues', () => {
    expect(CAR_STATUS_COLORS).toEqual({
      moving: '#3979a5',
      to_station: '#775b9b',
      queued: '#d69b31',
      charging: '#38845b',
      stranded: '#b74b43',
      arrived: '#8b948a',
    });
    expect(PUMP_STATUS_COLORS.available).toBeDefined();
    expect(PUMP_STATUS_COLORS.occupied).toBeDefined();
    expect(PUMP_STATUS_COLORS.broken).toBeDefined();
  });

  it('associe les véhicules aux bornes (PumpState.carId) et files (QueueCarIDs)', () => {
    const associations = buildCarStationAssociations(minimalSnapshot.stations);

    expect(associations.get('car-2')).toEqual({
      stationId: 'station-1',
      role: 'pump',
      slotIndex: 0,
      totalSlots: 3,
    });
    expect(associations.get('car-3')).toEqual({
      stationId: 'station-1',
      role: 'queue',
      slotIndex: 0,
      totalSlots: 1,
    });
    expect(associations.get('car-1')).toBeUndefined();
  });

  it('résout les positions des véhicules, stations, orientations et hit targets', () => {
    const indexedMap = indexMapDefinition(minimalMapDefinition);
    const camera = createFittedCamera(indexedMap.bounds);
    const viewport = { width: 800, height: 600 };

    const scene = computeAgentScene(
      minimalSnapshot,
      null,
      indexedMap,
      camera,
      viewport,
    );

    expect(scene.unresolvedCarNodes).toBe(0);
    expect(scene.unresolvedStationNodes).toBe(0);
    expect(scene.stations).toHaveLength(2);
    expect(scene.cars).toHaveLength(3);
    expect(scene.stations[0].isOutOfService).toBe(false);
    expect(scene.stations[1].isOutOfService).toBe(true);
    expect(scene.stations[0].queueLength).toBe(1);

    // car-1 se déplace de node-0 (0,0) vers node-1 (100,0) => direction Est (+PI/2)
    const car1 = scene.cars.find((c) => c.car.id === 'car-1');
    expect(car1?.angleRad).toBeCloseTo(Math.PI / 2, 5);

    // car-2 en charge et car-3 en file sont décalés graphiquement sans chevaucher exactement la station
    const station1 = scene.stations.find((s) => s.station.id === 'station-1')!;
    const car2 = scene.cars.find((c) => c.car.id === 'car-2')!;
    const car3 = scene.cars.find((c) => c.car.id === 'car-3')!;
    expect(car2.screenPos.y).toBeGreaterThan(station1.screenPos.y);
    expect(car3.screenPos.x).toBeGreaterThan(station1.screenPos.x);

    // Hit testing (préparation étape 06)
    const hitCar1 = findAgentHitAtPoint(scene.hitTargets, car1!.screenPos);
    expect(hitCar1?.kind).toBe('car');
    expect(hitCar1?.id).toBe('car-1');

    const hitStation2 = findAgentHitAtPoint(
      scene.hitTargets,
      scene.stations[1].screenPos,
    );
    expect(hitStation2?.kind).toBe('station');
    expect(hitStation2?.id).toBe('station-2');
  });

  it('déduit l’orientation depuis la position précédente ou garde 0 (neutre) sinon', () => {
    const indexedMap = indexMapDefinition(minimalMapDefinition);
    const carWithoutRoute = {
      ...minimalSnapshot.cars[0],
      position: { nodeId: 'node-3', edgeId: '', edgeProgress: 0 },
      route: [],
    };
    const prevMap = new Map([['car-1', { x: 100, y: 0 }]]);

    // node-1 (100, 0) -> node-3 (100, 100) => Nord (0 rad)
    expect(
      computeCarHeadingRad(
        carWithoutRoute,
        { x: 100, y: 100 },
        prevMap,
        indexedMap,
      ),
    ).toBeCloseTo(0, 5);

    // Sans précédent ni route => orientation neutre 0
    expect(
      computeCarHeadingRad(
        carWithoutRoute,
        { x: 100, y: 100 },
        new Map(),
        indexedMap,
      ),
    ).toBe(0);

    // Stratégie d'affichage des étiquettes selon la densité et le zoom
    expect(shouldShowCarLabels(3, 1)).toBe(true);
    expect(shouldShowCarLabels(150, 1)).toBe(false);
    expect(shouldShowCarLabels(150, 3.2)).toBe(true);
  });
});

describe('Lecture locale des snapshots et compatibilité', () => {
  it('gère lecture, pause, reprise, pas à pas, vitesse, réinitialisation et snapshot terminal completed', () => {
    let state = createInitialPlaybackState(3, 1000);
    expect(state).toEqual({
      currentIndex: 0,
      totalSnapshots: 3,
      status: 'ready',
      speedMs: 1000,
    });

    state = playPlayback(state);
    expect(state.status).toBe('playing');

    state = setPlaybackSpeed(state, 200);
    expect(state.speedMs).toBe(200);

    state = pausePlayback(state);
    expect(state.status).toBe('paused');

    state = stepPlayback(state);
    expect(state.currentIndex).toBe(1);
    expect(state.status).toBe('paused');

    // Dernier snapshot (ex. completed ayant le même tick que le précédent)
    state = stepPlayback(state);
    expect(state.currentIndex).toBe(2);
    expect(state.status).toBe('finished');

    // Relancer depuis l'état terminé repart au début
    state = playPlayback(state);
    expect(state.currentIndex).toBe(0);
    expect(state.status).toBe('playing');

    state = resetPlayback(state);
    expect(state.currentIndex).toBe(0);
    expect(state.status).toBe('ready');
  });

  it('charge les trois séquences réelles de démonstration et valide leur compatibilité avec leurs cartes', async () => {
    const scenarios = ['minimal', 'experience', 'compiegne_large'] as const;

    for (const presetId of scenarios) {
      const cfg = createConfigFromPreset(presetId);
      const [map, snapshots] = await Promise.all([
        loadDemoMapDefinition(cfg.Map),
        loadDemoSnapshots(presetId),
      ]);
      const indexedMap = indexMapDefinition(map);

      expect(snapshots.length).toBeGreaterThanOrEqual(2);
      const penultimate = snapshots[snapshots.length - 2];
      const terminal = snapshots[snapshots.length - 1];

      // Le moteur émet le snapshot terminal completed sur le même tick que le dernier running
      expect(penultimate.simulation.status).toBe('running');
      expect(terminal.simulation.status).toBe('completed');
      expect(terminal.simulation.tick).toBe(penultimate.simulation.tick);

      expect(validateSnapshotMapCompatibility(snapshots[0], indexedMap)).toEqual(
        {
          compatible: true,
          missingCarNodes: 0,
          missingStationNodes: 0,
        },
      );
      expect(validateSnapshotMapCompatibility(terminal, indexedMap).compatible).toBe(
        true,
      );
    }
  });

  it('détecte les incompatibilités snapshot <-> carte et configuration personnalisée', async () => {
    const minimalMap = indexMapDefinition(
      await loadDemoMapDefinition(createConfigFromPreset('minimal').Map),
    );
    const experienceSnapshots = await loadDemoSnapshots('experience');

    // Même mapVersion ("v1"), mais nœuds incompatibles !
    expect(experienceSnapshots[0].simulation.mapVersion).toBe(
      minimalMap.definition.version,
    );
    const mapCheck = validateSnapshotMapCompatibility(
      experienceSnapshots[0],
      minimalMap,
    );
    expect(mapCheck.compatible).toBe(false);
    expect(mapCheck.missingCarNodes + mapCheck.missingStationNodes).toBeGreaterThan(
      0,
    );

    // Configuration de référence => compatible
    const validCfg = createConfigFromPreset('experience');
    expect(checkDemoCompatibility('experience', validCfg).compatible).toBe(true);

    // Configuration modifiée => incompatible avec raison en français
    const customCfg = createConfigFromPreset('experience');
    customCfg.Cars.Count = 42;
    const compat = checkDemoCompatibility('experience', customCfg);
    expect(compat.compatible).toBe(false);
    expect(compat.reason).toContain('modifiée');
  });
});

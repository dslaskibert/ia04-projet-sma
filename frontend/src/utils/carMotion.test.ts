import { describe, expect, it } from 'vitest';
import { minimalSnapshot } from '../mocks/contracts.fixture';
import type { CarState, SimulationSnapshot } from '../types';
import { computeAgentScene } from './agentLayout';
import {
  computeCarPaths,
  computeRemainingRoute,
  createCarPath,
  findNodesTravelled,
  findShortestNodePath,
  headingAtDistance,
  interpolateAgentScene,
  pointAtDistance,
} from './carMotion';
import { createFittedCamera, indexMapDefinition } from './mapGeometry';
import { buildGridMapDefinition, loadDemoMapDefinition } from './mapLoader';
import { loadDemoSnapshots } from './snapshotPlayback';

// Grille 3x3, arêtes de 100 m, identifiant = y * 3 + x
const grid = indexMapDefinition(buildGridMapDefinition(3, 3, 100));
const viewport = { width: 800, height: 600 };
const camera = createFittedCamera(grid.bounds);

function makeCar(nodeId: string, overrides: Partial<CarState> = {}): CarState {
  return {
    ...minimalSnapshot.cars[0],
    id: 'car-1',
    position: { nodeId, edgeId: '', edgeProgress: 0 },
    route: [],
    status: 'moving',
    ...overrides,
  };
}

function makeSnapshot(
  cars: CarState[],
  overrides: Partial<SimulationSnapshot> = {},
): SimulationSnapshot {
  return { ...minimalSnapshot, cars, stations: [], ...overrides };
}

describe('Route suivie pendant un tick', () => {
  it('reprend la vraie route du véhicule, même si elle est plus longue', () => {
    const previous = makeCar('node-0', {
      route: ['node-0', 'node-3', 'node-4', 'node-1', 'node-2'],
    });
    expect(findNodesTravelled(previous, makeCar('node-1'), grid)).toEqual([
      'node-0',
      'node-3',
      'node-4',
      'node-1',
    ]);
  });

  it('recalcule le plus court chemin quand la route ne mène pas à la nouvelle position', () => {
    const path = findNodesTravelled(makeCar('node-0'), makeCar('node-2'), grid);
    expect(path).toEqual(['node-0', 'node-1', 'node-2']);
    expect(findNodesTravelled(makeCar('node-0'), makeCar('node-0'), grid)).toBeNull();
    expect(findShortestNodePath(grid, 'node-0', 'node-999')).toBeNull();
  });

  it('contourne une route coupée', () => {
    expect(
      findShortestNodePath(grid, 'node-0', 'node-1', [
        { fromNodeId: 'node-1', toNodeId: 'node-0' },
      ]),
    ).toEqual(['node-0', 'node-3', 'node-4', 'node-1']);
  });

  it('avance à vitesse constante le long de la route et s’oriente avec elle', () => {
    const path = createCarPath(['node-0', 'node-1', 'node-4'], grid)!;
    expect(path.lengthM).toBe(200);
    expect(pointAtDistance(path, 0)).toEqual({ x: 0, y: 0 });
    expect(pointAtDistance(path, 50)).toEqual({ x: 50, y: 0 });
    expect(pointAtDistance(path, 150)).toEqual({ x: 100, y: 50 });
    expect(pointAtDistance(path, 999)).toEqual({ x: 100, y: 100 });
    expect(headingAtDistance(path, 50)).toBeCloseTo(Math.PI / 2, 5);
    expect(headingAtDistance(path, 150)).toBeCloseTo(0, 5);
  });
});

describe('Scène intermédiaire et trajet restant', () => {
  const previousSnapshot = makeSnapshot([
    makeCar('node-0', { route: ['node-0', 'node-1', 'node-2'] }),
  ]);
  const snapshot = makeSnapshot([
    makeCar('node-2', { status: 'arrived' }),
    makeCar('node-8', { id: 'car-2' }),
  ]);
  const previousScene = computeAgentScene(
    previousSnapshot,
    null,
    grid,
    camera,
    viewport,
  );
  const scene = computeAgentScene(snapshot, previousSnapshot, grid, camera, viewport);
  const paths = computeCarPaths(previousSnapshot, snapshot, grid);
  const at = (progress: number) =>
    interpolateAgentScene(
      previousScene,
      scene,
      paths,
      progress,
      grid,
      camera,
      viewport,
    );

  it('part de l’ancienne position, passe par la route et finit sur la scène réelle', () => {
    expect(at(0).cars[0].screenPos.x).toBeCloseTo(
      previousScene.cars[0].screenPos.x,
      6,
    );
    expect(at(0.5).cars[0].worldPos).toEqual({ x: 100, y: 0 });
    expect(at(1)).toBe(scene);
  });

  it('garde la couleur de circulation jusqu’à l’arrivée et rend le véhicule cliquable en route', () => {
    const middle = at(0.5);
    expect(middle.cars[0].car.status).toBe('moving');
    expect(scene.cars[0].car.status).toBe('arrived');
    const target = middle.hitTargets.find((hit) => hit.id === 'car-1')!;
    expect(target.screenX).toBe(middle.cars[0].screenPos.x);
  });

  it('affiche directement à sa place un véhicule ajouté pendant le tick', () => {
    expect(at(0.3).cars[1]).toBe(scene.cars[1]);
  });

  it('donne le trajet restant du véhicule sélectionné, vide à l’arrêt', () => {
    const car = makeCar('node-1', { route: ['node-1', 'node-2', 'node-5'] });
    expect(computeRemainingRoute(car, undefined, 1, grid)).toEqual([
      { x: 100, y: 0 },
      { x: 200, y: 0 },
      { x: 200, y: 100 },
    ]);

    const path = createCarPath(['node-0', 'node-1'], grid)!;
    expect(computeRemainingRoute(car, path, 0.5, grid)).toEqual([
      { x: 50, y: 0 },
      { x: 100, y: 0 },
      { x: 200, y: 0 },
      { x: 200, y: 100 },
    ]);
    expect(computeRemainingRoute(makeCar('node-1'), undefined, 1, grid)).toEqual([]);
  });
});

describe('Snapshots réels de Compiègne', () => {
  it('trouve une route continue pour chaque déplacement', async () => {
    const snapshots = await loadDemoSnapshots('experience');
    const map = indexMapDefinition(
      await loadDemoMapDefinition({
        Type: 'compiegne',
        DataPath: 'data/compiegne.json',
      }),
    );

    let moved = 0;
    for (let i = 1; i < snapshots.length; i++) {
      const paths = computeCarPaths(snapshots[i - 1], snapshots[i], map);
      const previousById = new Map(snapshots[i - 1].cars.map((c) => [c.id, c]));
      for (const car of snapshots[i].cars) {
        const previous = previousById.get(car.id);
        if (!previous || previous.position.nodeId === car.position.nodeId) {
          continue;
        }
        moved++;
        const path = paths.get(car.id);
        const start = map.nodeById.get(previous.position.nodeId)!;
        const end = map.nodeById.get(car.position.nodeId)!;
        expect(path?.points[0]).toEqual({ x: start.x, y: start.y });
        expect(path?.points.at(-1)).toEqual({ x: end.x, y: end.y });
      }
    }
    expect(moved).toBeGreaterThan(1000);
  });
});

import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { InspectorPanel } from '../components/InspectorPanel';
import { minimalSnapshot } from '../mocks/contracts.fixture';
import type {
  SimulationSnapshot,
  StatistiquesStation,
  StatistiquesVoiture,
} from '../types';
import {
  areAgentSelectionsEqual,
  computeBatteryPercent,
  isClickGesture,
  resolveSelectedAgent,
} from './agentInspection';
import { findAgentHitAtPoint } from './agentLayout';
import type { AgentHitTarget } from './agentLayout';

describe('Détection, clic vs glisser et pourcentage de batterie', () => {
  it('distingue un clic / appui tactile d’un déplacement de la carte', () => {
    expect(isClickGesture(100, 100, 100, 100)).toBe(true);
    expect(isClickGesture(100, 100, 104, 103)).toBe(true);
    expect(isClickGesture(100, 100, 108, 100)).toBe(false);
    expect(isClickGesture(100, 100, 100, 112)).toBe(false);
  });

  it('privilégie la proximité puis le z-order pour les agents superposés', () => {
    const targets: AgentHitTarget[] = [
      { kind: 'station', id: 'station-1', screenX: 200, screenY: 200, radiusPx: 18, zIndex: 0 },
      { kind: 'car', id: 'car-1', screenX: 201, screenY: 200, radiusPx: 16, zIndex: 5 },
      { kind: 'car', id: 'car-2', screenX: 215, screenY: 200, radiusPx: 16, zIndex: 6 },
    ];

    // Au point exact (200, 200), station-1 et car-1 sont à <= 2 px l'un de l'autre : car-1 (zIndex 5) l'emporte
    const overlappingHit = findAgentHitAtPoint(targets, { x: 200, y: 200 });
    expect(overlappingHit?.kind).toBe('car');
    expect(overlappingHit?.id).toBe('car-1');

    // Près de car-2 uniquement
    const distinctHit = findAgentHitAtPoint(targets, { x: 218, y: 200 });
    expect(distinctHit?.id).toBe('car-2');

    // Hors de toute zone
    expect(findAgentHitAtPoint(targets, { x: 400, y: 400 })).toBeNull();
  });

  it('calcule un pourcentage de batterie sûr sans confondre 0 % avec indisponible', () => {
    expect(computeBatteryPercent(30, 60)).toBe(50);
    expect(computeBatteryPercent(0, 60)).toBe(0);
    expect(computeBatteryPercent(75, 60)).toBe(100);
    expect(computeBatteryPercent(-5, 60)).toBe(0);
    expect(computeBatteryPercent(30, 0)).toBeNull();
    expect(computeBatteryPercent(30, -10)).toBeNull();
    expect(computeBatteryPercent(Number.NaN, 60)).toBeNull();
  });
});

describe('Résolution de la sélection entre snapshots et panneaux d’inspection', () => {
  it('sélectionne un véhicule ou une station, met à jour entre snapshots et gère la disparition', () => {
    expect(resolveSelectedAgent(null, minimalSnapshot)).toEqual({ status: 'none' });
    expect(
      areAgentSelectionsEqual(
        { kind: 'car', id: 'car-1' },
        { kind: 'car', id: 'car-1' },
      ),
    ).toBe(true);
    expect(
      areAgentSelectionsEqual(
        { kind: 'car', id: 'car-1' },
        { kind: 'station', id: 'car-1' },
      ),
    ).toBe(false);

    const selection = { kind: 'car' as const, id: 'car-1' };
    const atTick12 = resolveSelectedAgent(selection, minimalSnapshot);
    expect(atTick12.status).toBe('car');
    if (atTick12.status === 'car') {
      expect(atTick12.car.batteryKWh).toBe(48);
      expect(atTick12.car.travelTimeMin).toBe(12);
    }

    // Snapshot suivant : mêmes identifiants, nouvelles données
    const nextSnapshot: SimulationSnapshot = {
      ...minimalSnapshot,
      simulation: { ...minimalSnapshot.simulation, tick: 13 },
      cars: minimalSnapshot.cars.map((c) =>
        c.id === 'car-1'
          ? { ...c, batteryKWh: 46.5, travelTimeMin: 13, distanceKm: 6.5 }
          : c,
      ),
    };
    const atTick13 = resolveSelectedAgent(selection, nextSnapshot);
    expect(atTick13.status).toBe('car');
    if (atTick13.status === 'car') {
      expect(atTick13.car.batteryKWh).toBe(46.5);
      expect(atTick13.car.travelTimeMin).toBe(13);
      expect(atTick13.car.distanceKm).toBe(6.5);
    }

    // Disparition de l'agent dans un snapshot ultérieur => ne conserve pas les anciennes données
    const snapshotWithoutCar1: SimulationSnapshot = {
      ...minimalSnapshot,
      cars: minimalSnapshot.cars.filter((c) => c.id !== 'car-1'),
    };
    expect(resolveSelectedAgent(selection, snapshotWithoutCar1)).toEqual({
      status: 'missing',
      selection,
    });
    expect(resolveSelectedAgent(selection, null)).toEqual({
      status: 'missing',
      selection,
    });
  });

  it('rend le panneau véhicule en distinguant valeurs 0 réelles et statistiques backend indisponibles', () => {
    const resolved = resolveSelectedAgent(
      { kind: 'car', id: 'car-1' },
      minimalSnapshot,
    );
    const html = renderToStaticMarkup(<InspectorPanel resolved={resolved} />);

    expect(html).toContain('car-1');
    expect(html).toContain('En circulation');
    expect(html).toContain('80 %');
    expect(html).toContain('48,0 kWh');
    expect(html).toContain('60,0 kWh');
    expect(html).toContain('6,00 km');
    expect(html).toContain('Temps en circulation');
    expect(html).toContain('12 min');
    expect(html).toContain('0 min');
    expect(html).toContain('Plus proche (nearest)');
    expect(html).toContain('Aucune');
    expect(html).toContain('Indisponible');
  });

  it('rend le panneau station avec bornes (disponible, occupée, avariée), file ordonnée et attente', () => {
    const resolved = resolveSelectedAgent(
      { kind: 'station', id: 'station-1' },
      minimalSnapshot,
    );
    const html = renderToStaticMarkup(<InspectorPanel resolved={resolved} />);

    expect(html).toContain('station-1');
    expect(html).toContain('Opérationnelle');
    expect(html).toContain('0,38 €/kWh');
    expect(html).toContain('Disponible');
    expect(html).toContain('Occupée');
    expect(html).toContain('Avariée');
    expect(html).toContain('50 kW');
    expect(html).toContain('car-2');
    expect(html).toContain('car-3');
    expect(html).toContain('15,00 kWh');
    expect(html).toContain('5,70 €');
    expect(html).toContain('2 min');
    expect(html).toContain('Indisponible');
  });

  it('affiche les statistiques individuelles lorsqu’elles sont fournies par le backend', () => {
    const carStats: StatistiquesVoiture[] = [
      {
        ID: 'car-1',
        DistanceParcourue: 6,
        TempsAttente: 0,
        TempsCharge: 0,
        BatterieActuelle: 48,
        BatterieMinimum: 41.2,
        BatterieMoyenne: 51.5,
        NombrePannesBatterie: 0,
      },
    ];
    const stationStats: StatistiquesStation[] = [
      {
        ID: 'station-1',
        NombreBornes: 3,
        BornesOccupees: 1,
        BornesDisponibles: 1,
        TauxOccupation: 0.5,
        TauxOccupationMoyen: 0.42,
        TauxOccupationMaximal: 0.75,
        TailleFile: 1,
        TailleMoyenneFile: 0.8,
        TailleMaximaleFile: 3,
        NombreVoituresServies: 1,
        TempsMoyenAttente: 2.0,
        TempsTotalSaturation: 4,
        NombreEpisodesSaturation: 1,
        EnergieFournie: 15,
      },
    ];

    const carHtml = renderToStaticMarkup(
      <InspectorPanel
        resolved={resolveSelectedAgent(
          { kind: 'car', id: 'car-1' },
          minimalSnapshot,
          carStats,
          stationStats,
        )}
      />,
    );
    expect(carHtml).toContain('41,2 kWh');
    expect(carHtml).toContain('51,5 kWh');
    expect(carHtml).not.toContain('Indisponible');

    const stationHtml = renderToStaticMarkup(
      <InspectorPanel
        resolved={resolveSelectedAgent(
          { kind: 'station', id: 'station-1' },
          minimalSnapshot,
          carStats,
          stationStats,
        )}
      />,
    );
    expect(stationHtml).toContain('50,0 %');
    expect(stationHtml).toContain('42,0 % / 75,0 %');
    expect(stationHtml).toContain('0,8 / 3');
    expect(stationHtml).toContain('4 min (1)');
    expect(stationHtml).not.toContain('Indisponible');
  });

  it('affiche un message dédié sans données périmées lorsque l’agent sélectionné est absent', () => {
    const html = renderToStaticMarkup(
      <InspectorPanel
        resolved={{
          status: 'missing',
          selection: { kind: 'car', id: 'car-99' },
        }}
      />,
    );
    expect(html).toContain('car-99');
    expect(html).toContain('n’est plus présent dans le snapshot courant');
  });
});

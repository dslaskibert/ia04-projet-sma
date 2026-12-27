/**
 * Extraction pure des séries temporelles, comparaisons par station/véhicule,
 * tris et évolutions individuelles à partir de l'historique unifié ResultatBackend.
 *
 * Aucune statistique appartenant au backend n'est recalculée ici :
 * les valeurs indisponibles restent explicitement à null (jamais converties en 0).
 */

import type {
  SimulationResultEntry,
  StatistiquesStation,
  StatistiquesVoiture,
} from '../types';

export interface TimeSeriesPoint {
  tick: number;
  value: number | null;
}

export interface ChartSeries {
  id: string;
  label: string;
  color: string;
  points: TimeSeriesPoint[];
}

export interface BarDatum {
  id: string;
  label: string;
  value: number | null;
}

export type SortDirection = 'asc' | 'desc';

export type StationSortKey =
  | 'ID'
  | 'NombreBornes'
  | 'BornesOccupees'
  | 'BornesDisponibles'
  | 'TauxOccupation'
  | 'TauxOccupationMoyen'
  | 'TauxOccupationMaximal'
  | 'TailleFile'
  | 'TailleMoyenneFile'
  | 'TailleMaximaleFile'
  | 'NombreVoituresServies'
  | 'TempsMoyenAttente'
  | 'TempsTotalSaturation'
  | 'NombreEpisodesSaturation'
  | 'EnergieFournie';

export type CarSortKey =
  | 'ID'
  | 'DistanceParcourue'
  | 'TempsAttente'
  | 'TempsCharge'
  | 'BatterieActuelle'
  | 'BatterieMinimum'
  | 'BatterieMoyenne'
  | 'NombrePannesBatterie';

export interface SimulationTimeSeriesBundle {
  ticks: number[];
  carStatuses: ChartSeries[];
  batteries: ChartSeries[];
  stationOccupation: ChartSeries[];
  queues: ChartSeries[];
  cumulativeTimes: ChartSeries[];
  averageWaitTime: ChartSeries[];
  totalDistance: ChartSeries[];
  averageDistance: ChartSeries[];
}

export interface StationComparisonCharts {
  averageOccupancy: BarDatum[];
  averageWaitTime: BarDatum[];
  servedCars: BarDatum[];
  energyDelivered: BarDatum[];
  totalSaturation: BarDatum[];
}

export interface CarEvolutionBundle {
  id: string;
  ticks: number[];
  batteries: ChartSeries[];
  distance: ChartSeries[];
  times: ChartSeries[];
  latest: StatistiquesVoiture | null;
}

export interface StationEvolutionBundle {
  id: string;
  ticks: number[];
  occupancy: ChartSeries[];
  queues: ChartSeries[];
  energy: ChartSeries[];
  latest: StatistiquesStation | null;
}

/**
 * Trie défensivement les entrées par tick croissant et déduplique les éventuels
 * ticks répétés en conservant la dernière occurrence (ex. snapshot final completed).
 */
export function normalizeOrderedHistory(
  entries: readonly SimulationResultEntry[],
): SimulationResultEntry[] {
  if (entries.length === 0) {
    return [];
  }

  let alreadyStrictlyOrdered = true;
  for (let i = 1; i < entries.length; i++) {
    if (
      entries[i].snapshot.simulation.tick <=
      entries[i - 1].snapshot.simulation.tick
    ) {
      alreadyStrictlyOrdered = false;
      break;
    }
  }
  if (alreadyStrictlyOrdered) {
    return entries.slice();
  }

  const byTick = new Map<number, SimulationResultEntry>();
  for (const entry of entries) {
    const tick = entry.snapshot.simulation.tick;
    const existing = byTick.get(tick);
    if (
      existing &&
      existing.snapshot.simulation.status === 'completed' &&
      entry.snapshot.simulation.status !== 'completed'
    ) {
      continue;
    }
    byTick.set(tick, entry);
  }

  return Array.from(byTick.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([, entry]) => entry);
}

/**
 * Comparateur naturel d'identifiants ("car-2" avant "car-10", "station-1" avant "station-2").
 */
export function compareNaturalId(a: string, b: string): number {
  const regex = /(\d+)|(\D+)/g;
  const partsA = a.match(regex) ?? [a];
  const partsB = b.match(regex) ?? [b];
  const maxLen = Math.max(partsA.length, partsB.length);

  for (let i = 0; i < maxLen; i++) {
    const partA = partsA[i] ?? '';
    const partB = partsB[i] ?? '';
    if (partA === partB) {
      continue;
    }
    const numA = Number(partA);
    const numB = Number(partB);
    if (!Number.isNaN(numA) && !Number.isNaN(numB)) {
      if (numA !== numB) {
        return numA - numB;
      }
    }
    return partA.localeCompare(partB, 'fr');
  }
  return 0;
}

function buildSeries(
  entries: readonly SimulationResultEntry[],
  id: string,
  label: string,
  color: string,
  selector: (entry: SimulationResultEntry) => number | null,
): ChartSeries {
  return {
    id,
    label,
    color,
    points: entries.map((entry) => ({
      tick: entry.snapshot.simulation.tick,
      value: selector(entry),
    })),
  };
}

function ratioToPercent(ratio: number | null | undefined): number | null {
  if (ratio === null || ratio === undefined || !Number.isFinite(ratio)) {
    return null;
  }
  return ratio * 100;
}

/**
 * Construit toutes les séries temporelles globales à partir de l'historique complet.
 */
export function buildSimulationTimeSeries(
  entries: readonly SimulationResultEntry[],
): SimulationTimeSeriesBundle {
  const ordered = normalizeOrderedHistory(entries);
  const ticks = ordered.map((e) => e.snapshot.simulation.tick);

  return {
    ticks,
    carStatuses: [
      buildSeries(ordered, 'moving', 'En circulation', '#3979a5', (e) =>
        e.statistiques ? e.statistiques.VoituresEnCirculation : null,
      ),
      buildSeries(ordered, 'to_station', 'Vers une station', '#775b9b', (e) =>
        e.statistiques ? e.statistiques.VoituresVersStation : null,
      ),
      buildSeries(ordered, 'queued', 'En attente', '#d69b31', (e) =>
        e.statistiques ? e.statistiques.VoituresEnAttente : null,
      ),
      buildSeries(ordered, 'charging', 'En charge', '#38845b', (e) =>
        e.statistiques ? e.statistiques.VoituresEnCharge : null,
      ),
      buildSeries(ordered, 'stranded', 'Immobilisés', '#b74b43', (e) =>
        e.statistiques ? e.statistiques.VoituresImmobilisees : null,
      ),
      buildSeries(ordered, 'arrived', 'Arrivés', '#8b948a', (e) =>
        e.statistiques ? e.statistiques.VoituresArrivees : null,
      ),
    ],
    batteries: [
      buildSeries(ordered, 'avg', 'Batterie moyenne', '#32684b', (e) =>
        e.statistiques && e.statistiques.NombreVoitures > 0
          ? e.statistiques.BatterieMoyenne
          : null,
      ),
      buildSeries(ordered, 'min', 'Batterie minimale', '#b74b43', (e) =>
        e.statistiques && e.statistiques.NombreVoitures > 0
          ? e.statistiques.BatterieMinimum.Batterie
          : null,
      ),
      buildSeries(ordered, 'max', 'Batterie maximale', '#3979a5', (e) =>
        e.statistiques && e.statistiques.NombreVoitures > 0
          ? e.statistiques.BatterieMaximum.Batterie
          : null,
      ),
    ],
    stationOccupation: [
      buildSeries(
        ordered,
        'instant',
        'Taux d’occupation instantané',
        '#38845b',
        (e) => ratioToPercent(e.statistiques?.TauxOccupation),
      ),
      buildSeries(
        ordered,
        'cumulativeAvg',
        'Taux d’occupation moyen cumulé',
        '#24382c',
        (e) => ratioToPercent(e.statistiquesCumulees?.TauxOccupationMoyen),
      ),
    ],
    queues: [
      buildSeries(ordered, 'total', 'Taille totale des files', '#d69b31', (e) =>
        e.statistiques ? e.statistiques.TailleTotaleFiles : null,
      ),
      buildSeries(
        ordered,
        'avg',
        'Taille moyenne des files',
        '#775b9b',
        (e) => (e.statistiques ? e.statistiques.TailleMoyenneFiles : null),
      ),
      buildSeries(
        ordered,
        'max',
        'Taille maximale d’une file',
        '#b74b43',
        (e) => (e.statistiques ? e.statistiques.TailleMaximaleFile : null),
      ),
    ],
    cumulativeTimes: [
      buildSeries(
        ordered,
        'waitTotal',
        'Temps total d’attente',
        '#d69b31',
        (e) =>
          e.statistiquesCumulees
            ? e.statistiquesCumulees.TempsTotalAttente
            : null,
      ),
      buildSeries(
        ordered,
        'chargeTotal',
        'Temps total de charge',
        '#38845b',
        (e) =>
          e.statistiquesCumulees
            ? e.statistiquesCumulees.TempsTotalCharge
            : null,
      ),
    ],
    averageWaitTime: [
      buildSeries(
        ordered,
        'waitAvg',
        'Temps moyen d’attente',
        '#775b9b',
        (e) =>
          e.statistiquesCumulees
            ? e.statistiquesCumulees.TempsMoyenAttente
            : null,
      ),
    ],
    totalDistance: [
      buildSeries(
        ordered,
        'distanceTotal',
        'Distance totale parcourue',
        '#3979a5',
        (e) =>
          e.statistiquesCumulees
            ? e.statistiquesCumulees.DistanceTotaleParcourue
            : null,
      ),
    ],
    averageDistance: [
      buildSeries(
        ordered,
        'distanceAvg',
        'Distance moyenne parcourue',
        '#32684b',
        (e) =>
          e.statistiquesCumulees
            ? e.statistiquesCumulees.DistanceMoyenneParcourue
            : null,
      ),
    ],
  };
}

/**
 * Construit les 5 graphiques en barres de comparaison entre stations
 * à partir des statistiques individuelles les plus récentes.
 */
export function buildStationComparisonCharts(
  stations: readonly StatistiquesStation[] | null,
): StationComparisonCharts {
  const sorted = stations
    ? [...stations].sort((a, b) => compareNaturalId(a.ID, b.ID))
    : [];

  return {
    averageOccupancy: sorted.map((s) => ({
      id: s.ID,
      label: s.ID,
      value: ratioToPercent(s.TauxOccupationMoyen),
    })),
    averageWaitTime: sorted.map((s) => ({
      id: s.ID,
      label: s.ID,
      value: Number.isFinite(s.TempsMoyenAttente) ? s.TempsMoyenAttente : null,
    })),
    servedCars: sorted.map((s) => ({
      id: s.ID,
      label: s.ID,
      value: Number.isFinite(s.NombreVoituresServies)
        ? s.NombreVoituresServies
        : null,
    })),
    energyDelivered: sorted.map((s) => ({
      id: s.ID,
      label: s.ID,
      value: Number.isFinite(s.EnergieFournie) ? s.EnergieFournie : null,
    })),
    totalSaturation: sorted.map((s) => ({
      id: s.ID,
      label: s.ID,
      value: Number.isFinite(s.TempsTotalSaturation)
        ? s.TempsTotalSaturation
        : null,
    })),
  };
}

export function sortStationStats(
  stations: readonly StatistiquesStation[],
  key: StationSortKey,
  direction: SortDirection,
): StatistiquesStation[] {
  const factor = direction === 'asc' ? 1 : -1;
  return [...stations].sort((a, b) => {
    if (key === 'ID') {
      return compareNaturalId(a.ID, b.ID) * factor;
    }
    const diff = a[key] - b[key];
    if (diff !== 0) {
      return diff * factor;
    }
    return compareNaturalId(a.ID, b.ID);
  });
}

export function filterAndSortCarStats(
  cars: readonly StatistiquesVoiture[],
  searchQuery: string,
  key: CarSortKey,
  direction: SortDirection,
): StatistiquesVoiture[] {
  const normalizedQuery = searchQuery.trim().toLowerCase();
  const filtered =
    normalizedQuery === ''
      ? cars
      : cars.filter((car) => car.ID.toLowerCase().includes(normalizedQuery));

  const factor = direction === 'asc' ? 1 : -1;
  return [...filtered].sort((a, b) => {
    if (key === 'ID') {
      return compareNaturalId(a.ID, b.ID) * factor;
    }
    const diff = a[key] - b[key];
    if (diff !== 0) {
      return diff * factor;
    }
    return compareNaturalId(a.ID, b.ID);
  });
}

/**
 * Rassemble les dernières statistiques connues de tous les véhicules distincts
 * ayant participé à la simulation (y compris ceux retirés avant le dernier tick).
 */
export function collectHistoricalCarStats(
  entries: readonly SimulationResultEntry[],
): { cars: StatistiquesVoiture[]; removedCarIds: Set<string> } {
  const ordered = normalizeOrderedHistory(entries);
  const lastById = new Map<string, StatistiquesVoiture>();

  for (const entry of ordered) {
    if (!entry.statistiquesVoitures) {
      continue;
    }
    for (const car of entry.statistiquesVoitures) {
      lastById.set(car.ID, car);
    }
  }

  const latestCars =
    ordered.length > 0 ? ordered[ordered.length - 1].statistiquesVoitures : null;
  const presentInLatest = new Set(latestCars?.map((c) => c.ID) ?? []);
  const removedCarIds = new Set<string>();

  for (const id of lastById.keys()) {
    if (!presentInLatest.has(id)) {
      removedCarIds.add(id);
    }
  }

  const cars = Array.from(lastById.values()).sort((a, b) =>
    compareNaturalId(a.ID, b.ID),
  );
  return { cars, removedCarIds };
}

/**
 * Extrait l'évolution temporelle d'un seul véhicule sélectionné.
 */
export function buildCarEvolution(
  entries: readonly SimulationResultEntry[],
  carId: string,
): CarEvolutionBundle {
  const ordered = normalizeOrderedHistory(entries);
  const ticks = ordered.map((e) => e.snapshot.simulation.tick);

  const findCar = (entry: SimulationResultEntry): StatistiquesVoiture | null =>
    entry.statistiquesVoitures?.find((item) => item.ID === carId) ?? null;

  let latest: StatistiquesVoiture | null = null;
  for (let i = ordered.length - 1; i >= 0; i--) {
    const found = findCar(ordered[i]);
    if (found) {
      latest = found;
      break;
    }
  }

  return {
    id: carId,
    ticks,
    batteries: [
      buildSeries(ordered, 'actual', 'Batterie actuelle', '#3979a5', (e) => {
        const c = findCar(e);
        return c ? c.BatterieActuelle : null;
      }),
      buildSeries(ordered, 'avg', 'Batterie moyenne', '#32684b', (e) => {
        const c = findCar(e);
        return c ? c.BatterieMoyenne : null;
      }),
      buildSeries(ordered, 'min', 'Batterie minimale', '#b74b43', (e) => {
        const c = findCar(e);
        return c ? c.BatterieMinimum : null;
      }),
    ],
    distance: [
      buildSeries(ordered, 'dist', 'Distance parcourue', '#3979a5', (e) => {
        const c = findCar(e);
        return c ? c.DistanceParcourue : null;
      }),
    ],
    times: [
      buildSeries(ordered, 'wait', 'Temps d’attente', '#d69b31', (e) => {
        const c = findCar(e);
        return c ? c.TempsAttente : null;
      }),
      buildSeries(ordered, 'charge', 'Temps de charge', '#38845b', (e) => {
        const c = findCar(e);
        return c ? c.TempsCharge : null;
      }),
    ],
    latest,
  };
}

/**
 * Extrait l'évolution temporelle d'une seule station sélectionnée.
 */
export function buildStationEvolution(
  entries: readonly SimulationResultEntry[],
  stationId: string,
): StationEvolutionBundle {
  const ordered = normalizeOrderedHistory(entries);
  const ticks = ordered.map((e) => e.snapshot.simulation.tick);

  const findStation = (
    entry: SimulationResultEntry,
  ): StatistiquesStation | null =>
    entry.statistiquesStations?.find((item) => item.ID === stationId) ?? null;

  let latest: StatistiquesStation | null = null;
  for (let i = ordered.length - 1; i >= 0; i--) {
    const found = findStation(ordered[i]);
    if (found) {
      latest = found;
      break;
    }
  }

  return {
    id: stationId,
    ticks,
    occupancy: [
      buildSeries(
        ordered,
        'occ',
        'Taux d’occupation instantané',
        '#38845b',
        (e) => ratioToPercent(findStation(e)?.TauxOccupation),
      ),
      buildSeries(
        ordered,
        'occAvg',
        'Taux d’occupation moyen',
        '#24382c',
        (e) => ratioToPercent(findStation(e)?.TauxOccupationMoyen),
      ),
    ],
    queues: [
      buildSeries(ordered, 'queue', 'Taille de file', '#d69b31', (e) => {
        const s = findStation(e);
        return s ? s.TailleFile : null;
      }),
      buildSeries(ordered, 'queueAvg', 'Taille moyenne de file', '#775b9b', (e) => {
        const s = findStation(e);
        return s ? s.TailleMoyenneFile : null;
      }),
      buildSeries(ordered, 'queueMax', 'Taille maximale de file', '#b74b43', (e) => {
        const s = findStation(e);
        return s ? s.TailleMaximaleFile : null;
      }),
    ],
    energy: [
      buildSeries(ordered, 'energy', 'Énergie fournie', '#3979a5', (e) => {
        const s = findStation(e);
        return s ? s.EnergieFournie : null;
      }),
    ],
    latest,
  };
}

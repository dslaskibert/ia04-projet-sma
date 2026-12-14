/**
 * Validation locale de Config alignée sur config/config.go (méthodes validate()).
 * Retourne un dictionnaire d'erreurs en français indexé par clé de champ.
 */

import type { Config, GridConfig, HourRange } from '../types';

export type ConfigErrors = Record<string, string>;

const VALID_STRATEGIES = new Set([
  '',
  'mixte',
  'nearest',
  'cheapest',
  'shortest_queue',
  'combined',
]);

const VALID_POLICIES = new Set(['', 'fixed', 'congestion', 'tatonnement']);

const VALID_INFO_BOARD_MODES = new Set([
  '',
  'perfect',
  'delayed',
  'noisy',
  'relayed',
]);

const VALID_COMPIEGNE_PATHS = new Set([
  'data/compiegne.json',
  'data/compiegne_large.json',
]);

function isFiniteNumber(value: number | undefined): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function isSafeInt(value: number | undefined): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value);
}

function validateGrid(grid: GridConfig, errors: ConfigErrors): void {
  if (!isFiniteNumber(grid.CapacityKW) || grid.CapacityKW < 0) {
    errors['Grid.CapacityKW'] =
      'La capacité doit être supérieure ou égale à 0 kW (0 = sans limite).';
  }
  if (
    !isFiniteNumber(grid.StationMarginEurosPerKWh) ||
    grid.StationMarginEurosPerKWh < 0
  ) {
    errors['Grid.StationMarginEurosPerKWh'] =
      'La marge station doit être supérieure ou égale à 0 €/kWh.';
  }
  if (!isFiniteNumber(grid.OffPeakEurosPerKWh) || grid.OffPeakEurosPerKWh < 0) {
    errors['Grid.OffPeakEurosPerKWh'] =
      'Le prix en heures creuses doit être supérieur ou égal à 0 €/kWh.';
  }
  if (!isFiniteNumber(grid.NormalEurosPerKWh) || grid.NormalEurosPerKWh < 0) {
    errors['Grid.NormalEurosPerKWh'] =
      'Le prix en heures normales doit être supérieur ou égal à 0 €/kWh.';
  }
  if (!isFiniteNumber(grid.PeakEurosPerKWh) || grid.PeakEurosPerKWh < 0) {
    errors['Grid.PeakEurosPerKWh'] =
      'Le prix en heures de pointe doit être supérieur ou égal à 0 €/kWh.';
  }

  // Reproduit exactement le contrôle d'occupation horaire de config.go (tranche [24]string)
  const slots: Array<'off_peak' | 'peak' | undefined> = Array(24).fill(
    undefined,
  );

  const validateRanges = (
    ranges: HourRange[] | null,
    kind: 'off_peak' | 'peak',
    keyPrefix: 'Grid.OffPeakHours' | 'Grid.PeakHours',
  ) => {
    if (!ranges) {
      return;
    }
    for (let i = 0; i < ranges.length; i++) {
      const [start, end] = ranges[i];
      if (
        !isSafeInt(start) ||
        !isSafeInt(end) ||
        start < 0 ||
        start > 23 ||
        end < 0 ||
        end > 24 ||
        start === end
      ) {
        errors[`${keyPrefix}.${i}`] =
          'Tranche invalide : début entier entre 0 et 23, fin entière entre 0 et 24, et début ≠ fin.';
        continue;
      }

      let hour = start;
      let conflictHour: number | null = null;
      for (let guard = 0; guard < 24; guard++) {
        if (slots[hour] !== undefined && slots[hour] !== kind) {
          conflictHour = hour;
          break;
        }
        slots[hour] = kind;
        hour = (hour + 1) % 24;
        if (hour === end % 24) {
          break;
        }
      }

      if (conflictHour !== null) {
        errors[`${keyPrefix}.${i}`] =
          `Chevauchement à ${conflictHour}h : une heure ne peut pas être à la fois creuse et de pointe.`;
      }
    }
  };

  validateRanges(grid.OffPeakHours, 'off_peak', 'Grid.OffPeakHours');
  validateRanges(grid.PeakHours, 'peak', 'Grid.PeakHours');
}

export function validateConfig(config: Config): ConfigErrors {
  const errors: ConfigErrors = {};

  // Paramètres généraux
  if (!isSafeInt(config.Seed)) {
    errors['Seed'] = 'La graine aléatoire doit être un entier valide.';
  }
  if (!isSafeInt(config.MaxTicks) || config.MaxTicks <= 0) {
    errors['MaxTicks'] = 'La durée doit être un entier strictement supérieur à 0.';
  }
  if (
    !isSafeInt(config.StartHour) ||
    config.StartHour < 0 ||
    config.StartHour > 23
  ) {
    errors['StartHour'] =
      'L’heure de départ doit être un entier compris entre 0 et 23.';
  }

  // Carte
  if (config.Map.Type === 'grid') {
    const validWidth = isSafeInt(config.Map.Width) && config.Map.Width > 0;
    const validHeight = isSafeInt(config.Map.Height) && config.Map.Height > 0;

    if (!validWidth) {
      errors['Map.Width'] =
        'La largeur doit être un entier strictement supérieur à 0.';
    }
    if (!validHeight) {
      errors['Map.Height'] =
        'La hauteur doit être un entier strictement supérieur à 0.';
    }
    if (
      !isFiniteNumber(config.Map.NodeSpacingM) ||
      config.Map.NodeSpacingM <= 0
    ) {
      errors['Map.NodeSpacingM'] =
        'La distance entre nœuds doit être strictement supérieure à 0 m.';
    }

    const positions = config.Map.StationPositions ?? [];
    for (let i = 0; i < positions.length; i++) {
      const [x, y] = positions[i];
      if (!isSafeInt(x) || !isSafeInt(y)) {
        errors[`Map.StationPositions.${i}`] =
          'Les coordonnées x et y doivent être des entiers.';
      } else if (
        validWidth &&
        validHeight &&
        (x < 0 ||
          x >= (config.Map.Width as number) ||
          y < 0 ||
          y >= (config.Map.Height as number))
      ) {
        errors[`Map.StationPositions.${i}`] =
          `Position hors de la grille (${config.Map.Width}×${config.Map.Height}) : x dans [0, ${(config.Map.Width as number) - 1}], y dans [0, ${(config.Map.Height as number) - 1}].`;
      }
    }
  } else if (config.Map.Type === 'compiegne') {
    if (!config.Map.DataPath || !VALID_COMPIEGNE_PATHS.has(config.Map.DataPath)) {
      errors['Map.DataPath'] =
        'Veuillez sélectionner une carte de Compiègne valide.';
    }

    const latLons = config.Map.StationLatLons ?? [];
    if (latLons.length === 0) {
      errors['Map.StationLatLons'] =
        'Au moins une station est requise pour la carte Compiègne.';
    } else {
      for (let i = 0; i < latLons.length; i++) {
        const [lat, lon] = latLons[i];
        if (!isFiniteNumber(lat) || !isFiniteNumber(lon)) {
          errors[`Map.StationLatLons.${i}`] =
            'Latitude et longitude doivent être des nombres valides.';
        } else if (lat < -90 || lat > 90 || lon < -180 || lon > 180) {
          errors[`Map.StationLatLons.${i}`] =
            'Coordonnées GPS hors plage (latitude dans [-90, 90], longitude dans [-180, 180]).';
        }
      }
    }
  } else {
    errors['Map.Type'] =
      "Le type de carte doit être 'grid' ou 'compiegne'.";
  }

  // Véhicules
  const cars = config.Cars;
  if (!isSafeInt(cars.Count) || cars.Count < 0) {
    errors['Cars.Count'] =
      'Le nombre de véhicules doit être un entier supérieur ou égal à 0.';
  }
  const validInitialBattery =
    isFiniteNumber(cars.InitialBattery) &&
    cars.InitialBattery >= 0 &&
    cars.InitialBattery <= 1;
  if (!validInitialBattery) {
    errors['Cars.InitialBattery'] =
      'La batterie initiale doit être comprise entre 0 % et 100 %.';
  }
  const initMax = cars.InitialBatteryMax ?? 0;
  if (!isFiniteNumber(initMax)) {
    errors['Cars.InitialBatteryMax'] =
      'La batterie initiale maximale doit être un nombre valide.';
  } else if (
    initMax !== 0 &&
    (initMax > 1 ||
      initMax < 0 ||
      (validInitialBattery && initMax < cars.InitialBattery))
  ) {
    errors['Cars.InitialBatteryMax'] =
      'Doit valoir 0 % (pas d’aléa) ou être comprise entre la batterie initiale et 100 %.';
  }
  if (!isFiniteNumber(cars.MaxBatteryKWh) || cars.MaxBatteryKWh <= 0) {
    errors['Cars.MaxBatteryKWh'] =
      'La capacité maximale doit être strictement supérieure à 0 kWh.';
  }
  if (
    !isFiniteNumber(cars.ConsumptionKWhPerKm) ||
    cars.ConsumptionKWhPerKm <= 0
  ) {
    errors['Cars.ConsumptionKWhPerKm'] =
      'La consommation doit être strictement supérieure à 0 kWh/km.';
  }
  if (
    !isFiniteNumber(cars.BatteryThreshold) ||
    cars.BatteryThreshold < 0 ||
    cars.BatteryThreshold > 1
  ) {
    errors['Cars.BatteryThreshold'] =
      'Le seuil de batterie doit être compris entre 0 % et 100 %.';
  }
  const speed = cars.SpeedKmH ?? 0;
  if (!isFiniteNumber(speed) || speed < 0) {
    errors['Cars.SpeedKmH'] =
      'La vitesse doit être supérieure ou égale à 0 km/h (0 = 1 nœud par tick).';
  }
  if (!VALID_STRATEGIES.has(cars.Strategy ?? '')) {
    errors['Cars.Strategy'] =
      'Stratégie non reconnue par le moteur.';
  }

  // Stations
  const stations = config.Stations;
  if (!isSafeInt(stations.PumpsPerStation) || stations.PumpsPerStation <= 0) {
    errors['Stations.PumpsPerStation'] =
      'Le nombre de bornes par station doit être un entier strictement supérieur à 0.';
  }
  if (!isFiniteNumber(stations.PumpPowerKW) || stations.PumpPowerKW <= 0) {
    errors['Stations.PumpPowerKW'] =
      'La puissance des bornes doit être strictement supérieure à 0 kW.';
  }
  const validPrice =
    isFiniteNumber(stations.PriceEurosPerKWh) && stations.PriceEurosPerKWh > 0;
  if (!validPrice) {
    errors['Stations.PriceEurosPerKWh'] =
      'Le prix de recharge doit être strictement supérieur à 0 €/kWh.';
  }

  const pricing = stations.Pricing;
  if (!VALID_POLICIES.has(pricing.Policy)) {
    errors['Stations.Pricing.Policy'] =
      'La politique tarifaire doit être fixed, congestion ou tatonnement.';
  }
  if (pricing.Policy === 'tatonnement') {
    if (
      !isFiniteNumber(pricing.AdjustSpeed) ||
      pricing.AdjustSpeed <= 0 ||
      pricing.AdjustSpeed > 1
    ) {
      errors['Stations.Pricing.AdjustSpeed'] =
        'La vitesse d’ajustement doit être dans ]0, 1] pour le tâtonnement.';
    }
    if (
      !isFiniteNumber(pricing.TargetOccupancy) ||
      pricing.TargetOccupancy <= 0 ||
      pricing.TargetOccupancy > 1
    ) {
      errors['Stations.Pricing.TargetOccupancy'] =
        'L’occupation cible doit être dans ]0 %, 100 %] pour le tâtonnement.';
    }
  }
  if (
    !isFiniteNumber(pricing.ValueOfTimeEurosPerHour) ||
    pricing.ValueOfTimeEurosPerHour < 0
  ) {
    errors['Stations.Pricing.ValueOfTimeEurosPerHour'] =
      'La valeur du temps doit être supérieure ou égale à 0 €/h.';
  }
  if (
    !isFiniteNumber(pricing.MinEurosPerKWh) ||
    pricing.MinEurosPerKWh < 0 ||
    (validPrice && pricing.MinEurosPerKWh > stations.PriceEurosPerKWh)
  ) {
    errors['Stations.Pricing.MinEurosPerKWh'] =
      'Le prix minimum doit être compris entre 0 et le prix de base (€/kWh).';
  }
  if (
    !isFiniteNumber(pricing.MaxEurosPerKWh) ||
    pricing.MaxEurosPerKWh < 0 ||
    (validPrice &&
      pricing.MaxEurosPerKWh > 0 &&
      pricing.MaxEurosPerKWh < stations.PriceEurosPerKWh)
  ) {
    errors['Stations.Pricing.MaxEurosPerKWh'] =
      'Le prix maximum doit valoir 0 (sans maximum) ou être supérieur ou égal au prix de base.';
  }

  const failures = stations.Failures;
  const validRate =
    isFiniteNumber(failures.RatePerHour) &&
    failures.RatePerHour >= 0 &&
    failures.RatePerHour <= 60;
  if (!validRate) {
    errors['Stations.Failures.RatePerHour'] =
      'La fréquence des pannes doit être comprise entre 0 et 60 par heure.';
  }
  if (!isSafeInt(failures.RepairMinutes) || failures.RepairMinutes < 0) {
    errors['Stations.Failures.RepairMinutes'] =
      'La durée de réparation doit être un entier positif ou nul (en minutes).';
  } else if (validRate && failures.RatePerHour > 0 && failures.RepairMinutes <= 0) {
    errors['Stations.Failures.RepairMinutes'] =
      'La durée de réparation doit être strictement supérieure à 0 min lorsque des pannes sont actives.';
  }

  // Réseau électrique (optionnel)
  if (config.Grid !== null && config.Grid !== undefined) {
    validateGrid(config.Grid, errors);
  }

  // Tableau d'information
  const ib = config.InfoBoard;
  if (!VALID_INFO_BOARD_MODES.has(ib.Mode ?? '')) {
    errors['InfoBoard.Mode'] =
      'Le mode du tableau d’information doit être perfect, delayed, noisy ou relayed.';
  }
  const delay = ib.DelayTicks ?? 0;
  if (!isSafeInt(delay) || delay < 0) {
    errors['InfoBoard.DelayTicks'] =
      'Le retard doit être un entier supérieur ou égal à 0 tick.';
  }
  const noiseQueue = ib.NoiseQueueStd ?? 0;
  if (!isFiniteNumber(noiseQueue) || noiseQueue < 0) {
    errors['InfoBoard.NoiseQueueStd'] =
      'L’écart-type du bruit sur la file doit être supérieur ou égal à 0.';
  }
  const noisePrice = ib.NoisePriceStd ?? 0;
  if (!isFiniteNumber(noisePrice) || noisePrice < 0) {
    errors['InfoBoard.NoisePriceStd'] =
      'L’écart-type du bruit sur le prix doit être supérieur ou égal à 0 €/kWh.';
  }
  const relayRefresh = ib.RelayRefreshTicks ?? 0;
  if (!isSafeInt(relayRefresh) || relayRefresh < 0) {
    errors['InfoBoard.RelayRefreshTicks'] =
      'La période de rafraîchissement doit être un entier supérieur ou égal à 0 tick.';
  }

  return errors;
}

export function hasErrorsWithPrefix(
  errors: ConfigErrors,
  prefixes: readonly string[],
): boolean {
  const keys = Object.keys(errors);
  return keys.some((key) =>
    prefixes.some((prefix) => key === prefix || key.startsWith(`${prefix}.`)),
  );
}

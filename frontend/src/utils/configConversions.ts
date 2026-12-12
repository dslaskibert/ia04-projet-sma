/**
 * Conversions pures entre fractions [0, 1] attendues par le contrat Go
 * et pourcentages [0, 100] affichés dans l'interface.
 * Aucun bornage silencieux n'est appliqué : les valeurs hors plage sont
 * conservées afin d'être signalées par la validation.
 */

export function fractionToPercent(fraction: number): number {
  if (!Number.isFinite(fraction)) {
    return Number.NaN;
  }
  return Math.round(fraction * 10000) / 100;
}

export function percentToFraction(percent: number): number {
  if (!Number.isFinite(percent)) {
    return Number.NaN;
  }
  return Math.round(percent * 10000) / 1000000;
}

export function parseNumberInput(rawValue: string): number {
  const trimmed = rawValue.trim();
  if (trimmed === '') {
    return Number.NaN;
  }
  return Number(trimmed);
}

export function formatNumberInput(value: number | undefined): string {
  if (value === undefined || !Number.isFinite(value)) {
    return '';
  }
  return String(value);
}

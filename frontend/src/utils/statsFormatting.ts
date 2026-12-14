/**
 * Formatage numérique français et unités officielles des indicateurs IA04.
 *
 * Conventions confirmées dans le code Go (backend/*.go et api/types.go) :
 * - Énergie / batterie : kWh
 * - Distance : km
 * - Temps / durée : min (1 tick = 1 minute simulée)
 * - Taux d'occupation : proportion dans [0, 1] convertie en % à l'affichage
 * - Prix unitaire : €/kWh ; recettes : €
 *
 * Distingue systématiquement la valeur numérique 0 d'une donnée indisponible (null/undefined/NaN).
 */

export const UNAVAILABLE_LABEL = 'Indisponible';
export const EMPTY_DASH = '—';

export function formatDecimalFr(
  value: number | null | undefined,
  decimals: number,
  fallback: string = EMPTY_DASH,
): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return fallback;
  }
  // Évite d'afficher "-0,0" après arrondi d'un zéro négatif flottant
  const normalized = Object.is(value, -0) || Math.abs(value) < 1e-12 ? 0 : value;
  return normalized.toFixed(decimals).replace('.', ',');
}

export function formatIntegerFr(
  value: number | null | undefined,
  fallback: string = EMPTY_DASH,
): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return fallback;
  }
  return String(Math.round(value));
}

export function formatKWh(
  value: number | null | undefined,
  decimals = 1,
  fallback: string = EMPTY_DASH,
): string {
  const formatted = formatDecimalFr(value, decimals, '');
  return formatted === '' ? fallback : `${formatted} kWh`;
}

export function formatKm(
  value: number | null | undefined,
  decimals = 2,
  fallback: string = EMPTY_DASH,
): string {
  const formatted = formatDecimalFr(value, decimals, '');
  return formatted === '' ? fallback : `${formatted} km`;
}

export function formatMinutes(
  value: number | null | undefined,
  decimals = 0,
  fallback: string = EMPTY_DASH,
): string {
  const formatted =
    decimals === 0
      ? formatIntegerFr(value, '')
      : formatDecimalFr(value, decimals, '');
  return formatted === '' ? fallback : `${formatted} min`;
}

/**
 * Convertit un taux d'occupation exprimé en proportion [0, 1] par le backend Go
 * en pourcentage lisible au format français (ex. 0.5 -> "50,0 %").
 */
export function formatPercentFromRatio(
  ratio: number | null | undefined,
  decimals = 1,
  fallback: string = EMPTY_DASH,
): string {
  if (ratio === null || ratio === undefined || !Number.isFinite(ratio)) {
    return fallback;
  }
  return `${formatDecimalFr(ratio * 100, decimals, fallback)} %`;
}

export function formatEuros(
  value: number | null | undefined,
  decimals = 2,
  fallback: string = EMPTY_DASH,
): string {
  const formatted = formatDecimalFr(value, decimals, '');
  return formatted === '' ? fallback : `${formatted} €`;
}

export function formatPricePerKWh(
  value: number | null | undefined,
  decimals = 2,
  fallback: string = EMPTY_DASH,
): string {
  const formatted = formatDecimalFr(value, decimals, '');
  return formatted === '' ? fallback : `${formatted} €/kWh`;
}

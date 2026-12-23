export const MINUTE = 60_000;
export const HEURE = 3_600_000;
export const JOUR = 86_400_000;

/** Jour local (entier) d'un instant, d'après le décalage horaire noté dans l'événement. */
export function jourLocal(ts: number, decalage_min: number): number {
  return Math.floor((ts + decalage_min * MINUTE) / JOUR);
}

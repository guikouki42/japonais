/** Ordre canonique du journal (§3.6) et génération d'identifiants ULID (aléa et heure injectés). */
import type { Evenement } from "@japonais/schemas";

export interface EvenementOrdonne {
  evt: Evenement;
  /** Horodatage effectif : ts, ramené au dernier ts effectif du même appareil si l'horloge a reculé. */
  ts_effectif: number;
}

export const comparerChaines = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/** Clé de tri totale et déterministe : (ts_effectif, appareil, seq). */
export function comparerOrdonnes(a: EvenementOrdonne, b: EvenementOrdonne): number {
  return a.ts_effectif - b.ts_effectif || comparerChaines(a.evt.appareil, b.evt.appareil) || a.evt.seq - b.evt.seq || comparerChaines(a.evt.id, b.evt.id);
}

/**
 * Ordre canonique : par appareil dans l'ordre de `seq`, ts_effectif(n) = max(ts(n), ts_effectif(n-1)),
 * puis tri global par (ts_effectif, appareil, seq). Les doublons d'identifiant sont ignorés (union idempotente).
 */
export function ordonner(evenements: readonly Evenement[]): EvenementOrdonne[] {
  const uniques = new Map<string, Evenement>();
  for (const e of evenements) if (!uniques.has(e.id)) uniques.set(e.id, e);
  const parAppareil = new Map<string, Evenement[]>();
  for (const e of uniques.values()) {
    const liste = parAppareil.get(e.appareil) ?? [];
    liste.push(e);
    parAppareil.set(e.appareil, liste);
  }
  const sortie: EvenementOrdonne[] = [];
  for (const liste of parAppareil.values()) {
    liste.sort((a, b) => a.seq - b.seq || comparerChaines(a.id, b.id));
    let precedent = -Infinity;
    for (const evt of liste) {
      const ts_effectif = Math.max(evt.ts, precedent);
      precedent = ts_effectif;
      sortie.push({ evt, ts_effectif });
    }
  }
  return sortie.sort(comparerOrdonnes);
}

// ---- ULID ---------------------------------------------------------------------------------

const CROCKFORD = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

/** ULID : 10 caractères d'heure (ms) + 16 caractères d'aléa (10 octets fournis par l'appelant). */
export function genererUlid(ts: number, octets: Uint8Array): string {
  if (octets.length < 10) throw new Error("10 octets d'aléa sont nécessaires");
  let temps = "";
  let t = Math.floor(ts);
  for (let i = 0; i < 10; i++) { temps = CROCKFORD[t % 32]! + temps; t = Math.floor(t / 32); }
  let aleas = "";
  let bits = 0;
  let valeur = 0;
  for (let i = 0; i < 10; i++) {
    valeur = (valeur << 8) | octets[i]!;
    bits += 8;
    while (bits >= 5) { aleas += CROCKFORD[(valeur >>> (bits - 5)) & 31]!; bits -= 5; }
    valeur &= (1 << bits) - 1;
  }
  return temps + aleas;
}

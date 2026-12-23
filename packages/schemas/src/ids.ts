/**
 * Identifiants (§2.1) : préfixe de type + « _ » + 10 caractères base32.
 * Jamais saisis à la main : générés par l'outil `nouvel-id` (ou dérivés d'une clé stable par le convertisseur).
 */
export const ALPHABET_BASE32 = "0123456789abcdefghjkmnpqrstvwxyz"; // base32 de Crockford, minuscules
export const PREFIXES_NOTION = { mot: "w", expression: "x", grammaire: "g", phrase: "s" } as const;
export type TypeNotion = keyof typeof PREFIXES_NOTION;

export const LONGUEUR_ID = 10;
const classe = ALPHABET_BASE32;

export const RE_ID_NOTION = new RegExp(`^[wxgs]_[${classe}]{${LONGUEUR_ID}}$`);
export const RE_ID_LOCAL = /^[a-z][0-9]{1,3}$/; // g1, r1, s1, e1…
export const RE_ID_STRUCTURE = new RegExp(`^(pc|u|o)_[${classe}]{${LONGUEUR_ID}}$`); // parcours, unité, objectif
export const RE_ID_PAQUET = /^[a-z0-9][a-z0-9-]{1,40}$/;

/** Encode des octets en base32 (5 bits par caractère) ; ne conserve que les `n` premiers caractères. */
export function encoderBase32(octets: Uint8Array, n: number = LONGUEUR_ID): string {
  let bits = 0;
  let valeur = 0;
  let sortie = "";
  for (const o of octets) {
    valeur = (valeur << 8) | o;
    bits += 8;
    while (bits >= 5 && sortie.length < n) {
      sortie += ALPHABET_BASE32[(valeur >>> (bits - 5)) & 31];
      bits -= 5;
    }
    valeur &= (1 << bits) - 1;
    if (sortie.length >= n) break;
  }
  if (sortie.length < n) throw new Error(`Pas assez d'octets pour ${n} caractères`);
  return sortie;
}

export function prefixeDe(type: TypeNotion): string {
  return PREFIXES_NOTION[type];
}

export function typeDepuisId(id: string): TypeNotion | null {
  const p = id.slice(0, 2);
  for (const [type, pre] of Object.entries(PREFIXES_NOTION)) if (p === `${pre}_`) return type as TypeNotion;
  return null;
}

/** idCarte = idNotion ~ idEtude ~ facette (ex. w_7k3m9q2xa4~e1~comprendre) */
export function composerIdCarte(notion: string, etude: string, facette: string): string {
  return `${notion}~${etude}~${facette}`;
}
export function decomposerIdCarte(idCarte: string): { notion: string; etude: string; facette: string } | null {
  const p = idCarte.split("~");
  return p.length === 3 && p[0] && p[1] && p[2] ? { notion: p[0], etude: p[1], facette: p[2] } : null;
}

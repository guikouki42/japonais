/**
 * Contrôle des fichiers importés AVANT toute validation de schéma : clés dangereuses (pollution de prototype) et structure
 * démesurée. Parcours sans récursion : un fichier très imbriqué est refusé proprement au lieu de saturer la pile.
 */
const CLES_INTERDITES = new Set(["__proto__", "constructor", "prototype"]);
export const PROFONDEUR_MAX = 30;
export const VALEURS_MAX = 5_000_000;
export const TEXTE_MAX = 100_000;

/** Raison du refus, ou null si le contenu est acceptable. */
export function contenuDangereux(racine: unknown): string | null {
  const pile: { v: unknown; p: number }[] = [{ v: racine, p: 0 }];
  let vues = 0;
  while (pile.length > 0) {
    const { v, p } = pile.pop()!;
    if (++vues > VALEURS_MAX) return "trop de données";
    if (typeof v === "string") { if (v.length > TEXTE_MAX) return "un texte est anormalement long"; continue; }
    if (typeof v !== "object" || v === null) continue;
    if (p >= PROFONDEUR_MAX) return "structure trop imbriquée";
    if (Array.isArray(v)) { for (const x of v) pile.push({ v: x, p: p + 1 }); continue; }
    for (const cle of Object.keys(v)) {
      if (CLES_INTERDITES.has(cle)) return `clé interdite « ${cle} »`;
      pile.push({ v: (v as Record<string, unknown>)[cle], p: p + 1 });
    }
  }
  return null;
}

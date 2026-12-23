/**
 * Chaîne de déblocage des facettes (§13.5) et règle d'espacement entre facettes sœurs (§6.3).
 *  - `decoder` (mots en kanji) : 24 h après la première réussite de `comprendre` (toute évaluation, objective ou auto).
 *  - `evoquer` : 24 h après la première réussite de `decoder`, ou de `comprendre` si le mot n'a pas de carte `decoder`.
 *    Ordre choisi par l'utilisateur le 2026-12-23 : lire avant de dire, car il vit au Japon.
 *  - Au plus une facette par notion et par jour (hors étapes d'apprentissage).
 */
import { decomposerIdCarte, type Facette } from "@japonais/schemas";
import type { EtatCarte } from "./etat-carte";
import { HEURE, jourLocal } from "./temps";

export const DELAI_DEBLOCAGE_MS = 24 * HEURE;

const prerequis = (f: Facette, decoder_actif: boolean): Facette | undefined =>
  f === "decoder" ? "comprendre" : f === "evoquer" ? (decoder_actif ? "decoder" : "comprendre") : undefined;

export type VerdictDeblocage = { ouverte: true } | { ouverte: false; raison: string; a_partir_de?: number };

/** `etats` : états des cartes de la même notion et de la même étude, indexés par facette. */
export function facetteOuverte(facette: Facette, etats: ReadonlyMap<Facette, EtatCarte>, maintenant: number, decoder_actif: boolean): VerdictDeblocage {
  const requise = prerequis(facette, decoder_actif);
  if (!requise) return { ouverte: true };
  const e = etats.get(requise);
  if (!e || e.premiere_reussite === null) return { ouverte: false, raison: `Aucune réussite sur « ${requise} » pour l'instant` };
  const quand = e.premiere_reussite + DELAI_DEBLOCAGE_MS;
  return maintenant >= quand ? { ouverte: true } : { ouverte: false, raison: "Délai de 24 h non écoulé", a_partir_de: quand };
}

export interface CandidatSeance { carte: string; etat: EtatCarte | undefined }

/**
 * Règle d'espacement : une carte en apprentissage (étapes courtes) passe toujours ; sinon, une carte est écartée si une facette
 * sœur (même notion, autre facette) a déjà été travaillée le même jour local.
 */
export function ecarterSoeurs(
  candidats: readonly CandidatSeance[], etats: ReadonlyMap<string, EtatCarte>, maintenant: number, decalage_min: number,
): { retenues: string[]; ecartees: string[] } {
  const aujourdhui = jourLocal(maintenant, decalage_min);
  const travaille = new Set<string>(); // notion~étude travaillées aujourd'hui
  const notionDe = (c: string) => { const d = decomposerIdCarte(c); return d ? `${d.notion}~${d.etude}` : c; };
  for (const e of etats.values()) if (e.derniere !== null && jourLocal(e.derniere, decalage_min) === aujourdhui) travaille.add(`${notionDe(e.carte)}#${e.carte}`);
  const retenues: string[] = [];
  const ecartees: string[] = [];
  const prises = new Set<string>();
  for (const c of candidats) {
    const cle = notionDe(c.carte);
    const enApprentissage = c.etat?.statut === "apprentissage" || c.etat?.statut === "reapprentissage";
    const soeurDejaVue = [...travaille].some((t) => t.startsWith(`${cle}#`) && t !== `${cle}#${c.carte}`);
    if (enApprentissage || (!soeurDejaVue && !prises.has(cle))) { retenues.push(c.carte); prises.add(cle); }
    else ecartees.push(c.carte);
  }
  return { retenues, ecartees };
}

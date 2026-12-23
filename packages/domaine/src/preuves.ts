/** Niveaux de preuve et état de consolidation (v1 §8.2, §13). Seuils [Provisoire]. */
import type { EtatCarte } from "./etat-carte";
import { MINIMUM_PREUVES_OBJECTIVES, SEUILS_CONSOLIDATION } from "./seuils";

export type EtiquetteCarte = "nouveau" | "declare_connu" | "en_apprentissage" | "en_consolidation" | "consolide_estimation";

export function etiquetteCarte(e: EtatCarte | undefined): EtiquetteCarte {
  if (!e) return "nouveau";
  if (e.repetitions === 0) return e.declaree ? "declare_connu" : "nouveau";
  if (e.statut === "apprentissage" || e.statut === "reapprentissage" || e.statut === "nouveau") return "en_apprentissage";
  const s = SEUILS_CONSOLIDATION;
  const assez =
    e.reussites.objectif + e.reussites.auto >= s.reussites &&
    e.jours_reussite.length >= s.jours_distincts &&
    e.intervalle_j >= s.intervalle_j &&
    e.preuves.objectif >= MINIMUM_PREUVES_OBJECTIVES &&
    e.preuves.objectif > e.preuves_trou; // l'auto-évaluation seule ne donne jamais « consolidé »
  return assez ? "consolide_estimation" : "en_consolidation";
}

export function compositionPreuves(e: EtatCarte | undefined): string {
  if (!e) return "aucune preuve";
  return `${e.preuves.objectif} objective(s), ${e.preuves.auto} auto-évaluée(s)`;
}

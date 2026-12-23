/**
 * Planificateur simple et transparent (§7 de la version précédente, [Provisoire] partout).
 * Interface remplaçable : toute implémentation passe la même suite de tests (T-SCH-04).
 */
import type { Note } from "@japonais/schemas";
import { JOUR, MINUTE } from "./temps";

export type StatutCarte = "nouveau" | "apprentissage" | "revision" | "reapprentissage";

/** Part de l'état qui appartient au planificateur. `param` porte les valeurs propres à chaque algorithme. */
export interface EtatPlanification {
  algo: string;
  statut: StatutCarte;
  /** Échéance (ms UTC). */
  echeance: number;
  intervalle_j: number;
  repetitions: number;
  oublis: number;
  derniere: number | null;
  param: Record<string, number>;
}

export interface Planificateur {
  readonly nom: string;
  readonly version: string;
  etatInitial(): EtatPlanification;
  /** Fonction pure : ne lit jamais l'heure courante, seulement `ts` (l'horodatage effectif de l'événement). */
  planifier(etat: EtatPlanification, note: Note, ts: number): EtatPlanification;
  /** Place la carte en révision avec un court intervalle (déclaration « je connais déjà »). */
  declarerConnu(etat: EtatPlanification, ts: number): EtatPlanification;
  /** Probabilité de rappel estimée à l'instant `ts`, ou null si le modèle n'en donne pas. */
  retrievabilite(etat: EtatPlanification, ts: number): number | null;
}

export interface ParametresSimple {
  etapes_min: number[];
  sortie_j: number;
  sortie_facile_j: number;
  declare_connu_j: number;
  facilite_init: number;
  facilite_min: number;
  mult_difficile: number;
  bonus_facile: number;
  malus_oubli: number;
  etape_reapprentissage_min: number;
  plafond_j: number;
  retention_visee: number;
}

/** Valeurs du document (§7), sauf `sortie_facile_j`, `declare_connu_j` et `retention_visee` ajoutés au jalon 2. Tout est [Provisoire]. */
export const PARAMETRES_SIMPLE: ParametresSimple = {
  etapes_min: [1, 10],
  sortie_j: 1,
  sortie_facile_j: 4,
  declare_connu_j: 3,
  facilite_init: 2.5,
  facilite_min: 1.3,
  mult_difficile: 1.2,
  bonus_facile: 1.3,
  malus_oubli: 0.2,
  etape_reapprentissage_min: 10,
  plafond_j: 180,
  retention_visee: 0.9,
};

export function planificateurSimple(p: ParametresSimple = PARAMETRES_SIMPLE): Planificateur {
  const plafonner = (j: number) => Math.min(p.plafond_j, j);
  const facilite = (e: EtatPlanification) => e.param["facilite"] ?? p.facilite_init;
  const etape = (e: EtatPlanification) => e.param["etape"] ?? 0;

  const diplome = (e: EtatPlanification, ts: number, jours: number): EtatPlanification => ({
    ...e, statut: "revision", intervalle_j: plafonner(jours), echeance: ts + plafonner(jours) * JOUR,
    param: { ...e.param, etape: 0, facilite: facilite(e) },
  });

  return {
    nom: "simple",
    version: "1",
    etatInitial: () => ({
      algo: "simple@1", statut: "nouveau", echeance: 0, intervalle_j: 0, repetitions: 0, oublis: 0, derniere: null,
      param: { etape: 0, facilite: p.facilite_init },
    }),
    planifier(etat, note, ts) {
      const base: EtatPlanification = { ...etat, repetitions: etat.repetitions + 1, derniere: ts };
      switch (etat.statut) {
        case "nouveau":
        case "apprentissage": {
          if (note === "facile") return diplome(base, ts, p.sortie_facile_j);
          const courante = etat.statut === "nouveau" ? 0 : etape(etat);
          const suivante = note === "bien" ? courante + 1 : note === "a_revoir" ? 0 : courante;
          if (suivante >= p.etapes_min.length) return diplome(base, ts, p.sortie_j);
          return { ...base, statut: "apprentissage", echeance: ts + p.etapes_min[suivante]! * MINUTE, param: { ...base.param, etape: suivante } };
        }
        case "reapprentissage": {
          if (note === "bien" || note === "facile") return diplome(base, ts, p.sortie_j);
          return { ...base, echeance: ts + p.etape_reapprentissage_min * MINUTE };
        }
        case "revision": {
          if (note === "a_revoir") {
            return {
              ...base, statut: "reapprentissage", oublis: etat.oublis + 1, intervalle_j: p.sortie_j,
              echeance: ts + p.etape_reapprentissage_min * MINUTE,
              param: { ...base.param, facilite: Math.max(p.facilite_min, facilite(etat) - p.malus_oubli) },
            };
          }
          const f = facilite(etat);
          const mult = note === "difficile" ? p.mult_difficile : note === "bien" ? f : f * p.bonus_facile;
          const jours = plafonner(Math.max(etat.intervalle_j + 1, Math.round(etat.intervalle_j * mult)));
          return { ...base, intervalle_j: jours, echeance: ts + jours * JOUR };
        }
      }
    },
    declarerConnu(etat, ts) {
      return { ...etat, statut: "revision", intervalle_j: plafonner(p.declare_connu_j), echeance: ts + plafonner(p.declare_connu_j) * JOUR, derniere: ts, param: { ...etat.param, etape: 0, facilite: facilite(etat) } };
    },
    retrievabilite(etat, ts) {
      if ((etat.statut !== "revision" && etat.statut !== "reapprentissage") || etat.derniere === null) return null;
      const intervalle = Math.max(etat.intervalle_j, 1) * JOUR;
      // Rappel de `retention_visee` à l'échéance, décroissance exponentielle : hypothèse [Provisoire], à calibrer.
      return Math.pow(p.retention_visee, Math.max(0, ts - etat.derniere) / intervalle);
    },
  };
}

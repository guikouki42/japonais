/**
 * État d'une carte = pli des événements de cette carte, dans l'ordre canonique (§3.6).
 * Fonctions pures : aucune lecture de l'heure courante.
 */
import type { EvenementContestation, EvenementDeclarationConnu, EvenementTentative, Note } from "@japonais/schemas";
import { jourLocal } from "./temps";
import type { EtatPlanification, Planificateur } from "./planificateur";

export interface Compteurs { objectif: number; auto: number }

export interface EtatCarte extends EtatPlanification {
  carte: string;
  /** Tentatives évaluées (réussies ou non), par niveau de preuve. Les tentatives neutres ne comptent pas. */
  preuves: Compteurs;
  /** Réussites, par niveau de preuve (c'est ce qui fonde « consolidé »). */
  reussites: Compteurs;
  reussites_objectives_consecutives: number;
  /** Jours locaux distincts avec au moins une réussite (triés). */
  jours_reussite: number[];
  /** Horodatage effectif de la première réussite (sert au déblocage des facettes, §13.5). */
  premiere_reussite: number | null;
  /** Première présentation (quota de nouveautés du jour). */
  premiere_vue: number | null;
  /** Dernières latences de réponses réussies (au plus 20), pour la politique de note. */
  latences_ms: number[];
  /** Preuves objectives venant d'un trou de vocabulaire : jamais suffisantes à elles seules (§13.4). */
  preuves_trou: number;
  /** Tentatives neutres (synonyme valide, contestées) : exposition sans effet sur la planification. */
  neutres: number;
  declaree: boolean;
  dernier_evenement: string | null;
}

/** À augmenter dès que la forme ou le calcul de `EtatCarte` change : la base reconstruit alors tous les états à l'ouverture. */
export const VERSION_ETATS = 2;

export const NB_LATENCES_CONSERVEES = 20;
export const MIN_ECHANTILLON_LATENCE = 5;
/** Une réponse est « très lente » au-delà de ce multiple de la médiane de la carte [Provisoire]. */
export const FACTEUR_LENTEUR = 2.5;

export function etatInitialCarte(carte: string, plan: Planificateur): EtatCarte {
  return {
    ...plan.etatInitial(), carte, preuves: { objectif: 0, auto: 0 }, reussites: { objectif: 0, auto: 0 },
    reussites_objectives_consecutives: 0, jours_reussite: [], premiere_reussite: null, premiere_vue: null, latences_ms: [],
    preuves_trou: 0, neutres: 0, declaree: false, dernier_evenement: null,
  };
}

const mediane = (valeurs: number[]): number => {
  const t = [...valeurs].sort((a, b) => a - b);
  const m = Math.floor(t.length / 2);
  return t.length % 2 ? t[m]! : (t[m - 1]! + t[m]!) / 2;
};

/** Politique de note (fonction versionnée des données brutes) : null si la tentative est neutre. */
export function noteDepuisTentative(t: EvenementTentative["charge"], etat: Pick<EtatCarte, "latences_ms">): Note | null {
  if (t.correct === null) return null;
  if (t.evaluation === "auto") {
    const note = t.note_auto ?? (t.correct ? "bien" : "a_revoir");
    return t.indice && note !== "a_revoir" ? "difficile" : note; // un indice plafonne la note, même auto-évaluée
  }
  if (!t.correct) return "a_revoir";
  if (t.indice) return "difficile";
  if (etat.latences_ms.length >= MIN_ECHANTILLON_LATENCE && t.latence_ms > FACTEUR_LENTEUR * mediane(etat.latences_ms)) return "difficile";
  return "bien"; // « facile » seulement par auto-évaluation explicite
}

export function appliquerTentative(
  etat: EtatCarte, evt: EvenementTentative, ts_effectif: number, plan: Planificateur, contestee: boolean,
): EtatCarte {
  const suivi = { dernier_evenement: evt.id, premiere_vue: etat.premiere_vue ?? ts_effectif };
  const t = contestee ? { ...evt.charge, correct: null } : evt.charge;
  const note = noteDepuisTentative(t, etat);
  if (note === null) return { ...etat, ...suivi, neutres: etat.neutres + 1 };

  const plani = plan.planifier(etat, note, ts_effectif);
  const reussi = t.correct === true && note !== "a_revoir";
  const niveau = t.evaluation;
  const jour = jourLocal(evt.ts, evt.decalage_min);
  return {
    ...etat, ...plani, ...suivi,
    preuves: { ...etat.preuves, [niveau]: etat.preuves[niveau] + 1 },
    preuves_trou: etat.preuves_trou + (t.exercice === "qcm_trou" ? 1 : 0),
    reussites: { ...etat.reussites, [niveau]: etat.reussites[niveau] + (reussi ? 1 : 0) },
    reussites_objectives_consecutives: niveau === "objectif" ? (reussi ? etat.reussites_objectives_consecutives + 1 : 0) : (reussi ? etat.reussites_objectives_consecutives : 0),
    jours_reussite: reussi && !etat.jours_reussite.includes(jour) ? [...etat.jours_reussite, jour].sort((a, b) => a - b) : etat.jours_reussite,
    premiere_reussite: reussi && etat.premiere_reussite === null ? ts_effectif : etat.premiere_reussite,
    latences_ms: reussi ? [...etat.latences_ms, t.latence_ms].slice(-NB_LATENCES_CONSERVEES) : etat.latences_ms,
  };
}

/** `declaration_connu` : entre en révision avec un court intervalle, SANS compter comme preuve (T-EVI-03). */
export function appliquerDeclarationConnu(etat: EtatCarte, evt: EvenementDeclarationConnu, ts_effectif: number, plan: Planificateur): EtatCarte {
  return { ...etat, ...plan.declarerConnu(etat, ts_effectif), declaree: true, premiere_vue: etat.premiere_vue ?? ts_effectif, dernier_evenement: evt.id };
}

export type EvenementDeCarte = EvenementTentative | EvenementDeclarationConnu | EvenementContestation;

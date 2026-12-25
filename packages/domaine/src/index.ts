/**
 * Règles pédagogiques pures (aucune API de navigateur, aucun accès direct à l'horloge).
 * Rempli au fil des jalons (J1 : texte et paquets ; J2 : cartes, planificateur, rejeu).
 */
export * from "./texte";
export * from "./paquets";

/** Horloge injectable : tout code du domaine reçoit l'heure par ce type. */
export type Horloge = () => number;
export * from "./temps";
export * from "./evenements";
export * from "./cartes";
export * from "./planificateur";
export * from "./etat-carte";
export * from "./rejeu";
export * from "./deblocage";
export * from "./seuils";
export * from "./preuves";
export * from "./synonymes";
export * from "./indicateurs";
export * from "./seance";
export * from "./kana";
export * from "./correction";
export * from "./exercices";
export * from "./suivi";
export * from "./mots-perso";
export * from "./kanji";

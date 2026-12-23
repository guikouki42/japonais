/**
 * Règles pédagogiques pures (aucune API de navigateur, aucun accès direct à l'horloge).
 * Rempli au fil des jalons (J1 : texte et paquets ; J2 : cartes, planificateur, rejeu).
 */
export * from "./texte";
export * from "./paquets";

/** Horloge injectable : tout code du domaine reçoit l'heure par ce type. */
export type Horloge = () => number;

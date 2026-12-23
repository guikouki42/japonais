/**
 * Journal d'événements (§3.4, avec les errata : `contestation`, `surcharge_notion`, sans `purge` en V1).
 * Un événement est immuable : on n'en modifie jamais un après son enregistrement.
 */
import "./config-zod";
import { z } from "zod";

export const VERSION_EVENEMENT = 1 as const;

export const Note = z.enum(["a_revoir", "difficile", "bien", "facile"]);
export type Note = z.infer<typeof Note>;

export const Evaluation = z.enum(["objectif", "auto"]);
export type Evaluation = z.infer<typeof Evaluation>;

export const Exercice = z.enum(["carte_auto", "qcm_sens", "saisie_lecture", "qcm_grammaire", "qcm_trou"]);
export type Exercice = z.infer<typeof Exercice>;

export const TypeErreur = z.enum(["synonyme_valide", "confusion", "orthographe", "forme", "autre"]);
export type TypeErreur = z.infer<typeof TypeErreur>;

const IdCarte = z.string().min(5);
const Json: z.ZodType<unknown> = z.unknown();

const commun = {
  id: z.string().regex(/^[0-9A-HJKMNP-TV-Z]{26}$/, "identifiant d'événement (ULID) invalide"),
  appareil: z.string().min(1),
  seq: z.number().int().min(1),
  ts: z.number().int().min(0),
  decalage_min: z.number().int(),
  v: z.literal(VERSION_EVENEMENT),
};

const evt = <T extends string, C extends z.ZodType>(type: T, charge: C) =>
  z.strictObject({ ...commun, type: z.literal(type), charge });

export const Tentative = evt("tentative", z.strictObject({
  carte: IdCarte,
  exercice: Exercice,
  evaluation: Evaluation,
  reponse: z.string(),
  normalisee: z.string(),
  /** `null` : tentative neutre (synonyme valide, contestée) : aucun effet sur la planification. */
  correct: z.boolean().nullable(),
  note_auto: Note.optional(),
  type_erreur: TypeErreur.optional(),
  confondu_avec: z.string().optional(),
  latence_ms: z.number().int().min(0),
  indice: z.boolean(),
  recall_predit: z.number().min(0).max(1).optional(),
  seance: z.string(),
  mode: z.string(),
}));

export const Exposition = evt("exposition", z.strictObject({
  notion: z.string(),
  contexte: z.string(), // introduction | phrase:<id> | lecture
  seance: z.string(),
}));

export const DeclarationConnu = evt("declaration_connu", z.strictObject({ carte: IdCarte, evaluation: z.literal("auto") }));

export const Production = evt("production", z.strictObject({
  id: z.string(), unite: z.string().optional(), objectif: z.string().optional(), consigne: z.string().optional(),
  texte: z.string(), evaluation: z.literal("non_evaluee"),
}));

export const EvaluationProduction = evt("evaluation_production", z.strictObject({
  production: z.string(), criteres: z.array(z.strictObject({ id: z.string(), ok: z.boolean() })), evaluation: z.literal("auto"),
}));

export const Signalement = evt("signalement", z.strictObject({
  notion: z.string(), champ: z.string().optional(), nature: z.enum(["erreur", "doute"]), note: z.string(),
}));

export const Reglage = evt("reglage", z.strictObject({ cle: z.string(), valeur: Json }));

export const SeanceDebut = evt("seance_debut", z.strictObject({ id: z.string(), mode: z.string(), plan: Json.optional() }));
export const SeanceFin = evt("seance_fin", z.strictObject({ id: z.string(), mode: z.string(), plan: Json.optional() }));

/** §13.2 : neutralise une tentative (traitée comme `correct: null` au rejeu). */
export const Contestation = evt("contestation", z.strictObject({
  tentative_id: z.string(), carte: IdCarte, motif: z.enum(["synonyme", "autre"]),
}));

/** §12.8 : remplace la surcharge de cette notion (la dernière dans l'ordre canonique l'emporte). */
export const SurchargeNotion = evt("surcharge_notion", z.strictObject({
  notion: z.string(),
  notes: z.string().optional(),
  acceptees_extra: z.record(z.string(), z.strictObject({ lectures: z.array(z.string()).optional() })).optional(),
  cartes_suspendues: z.array(IdCarte).optional(),
}));

export const Evenement = z.discriminatedUnion("type", [
  Tentative, Exposition, DeclarationConnu, Production, EvaluationProduction, Signalement,
  Reglage, SeanceDebut, SeanceFin, Contestation, SurchargeNotion,
]);
export type Evenement = z.infer<typeof Evenement>;
export type EvenementTentative = z.infer<typeof Tentative>;
export type EvenementContestation = z.infer<typeof Contestation>;
export type EvenementSurcharge = z.infer<typeof SurchargeNotion>;
export type EvenementDeclarationConnu = z.infer<typeof DeclarationConnu>;
export type EvenementExposition = z.infer<typeof Exposition>;

export function validerEvenement(donnees: unknown): { ok: true; evenement: Evenement } | { ok: false; erreurs: string[] } {
  const r = Evenement.safeParse(donnees);
  return r.success ? { ok: true, evenement: r.data } : { ok: false, erreurs: r.error.issues.map((i) => `${i.path.join(".")} : ${i.message}`) };
}

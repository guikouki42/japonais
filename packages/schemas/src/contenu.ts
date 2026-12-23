/**
 * Contrat de contenu (§2.2, avec les errata des §12 et §13).
 * Les types sont déduits des schémas : une seule source de vérité.
 * Schémas stricts : un champ inconnu (faute de frappe) est refusé à la validation.
 */
import "./config-zod";
import { z } from "zod";
import { RE_ID_LOCAL, RE_ID_NOTION, RE_ID_PAQUET, RE_ID_STRUCTURE } from "./ids";

export const VERSION_SCHEMA = 1 as const;

export const Langue = z.enum(["fr", "en"]);
export type Langue = z.infer<typeof Langue>;

export const Statut = z.enum(["brouillon", "a_verifier", "verifie"]);
export type Statut = z.infer<typeof Statut>;

export const Origine = z.enum(["cours_utilisateur", "dictionnaire", "liste_publique", "humain", "ia"]);
export type Origine = z.infer<typeof Origine>;

/** Facettes V1 ; les facettes réservées existent dans le schéma mais ne sont pas lues par l'application V1. */
export const Facette = z.enum([
  "comprendre", "evoquer", "decoder", "reconnaitre_forme",
  "employer", "ecouter", "produire_forme", "construire", "reconnaitre", "restituer",
]);
export type Facette = z.infer<typeof Facette>;
export const FACETTES_V1: readonly Facette[] = ["comprendre", "evoquer", "decoder", "reconnaitre_forme"];

export const IdNotion = z.string().regex(RE_ID_NOTION, "identifiant de notion invalide");
export const IdLocal = z.string().regex(RE_ID_LOCAL, "identifiant local invalide (attendu : g1, r1, s1, e1…)");
export type IdNotion = z.infer<typeof IdNotion>;

const Texte = z.string().min(1);
const Glose = z.partialRecord(Langue, z.array(z.string()));
const Textes = z.partialRecord(Langue, z.string());

export const Provenance = z.strictObject({
  origine: Origine,
  source: z.string().optional(),
  licence: z.string().optional(),
  statut: Statut,
  champs: z.record(z.string(), z.strictObject({ statut: Statut, origine: Origine.optional() })).optional(),
  verification: z.strictObject({
    methode: z.enum(["source", "relecture", "recoupement"]),
    reference: Texte,
    date: Texte,
  }).optional(),
});
export type Provenance = z.infer<typeof Provenance>;

const Base = {
  id: IdNotion,
  rev: z.number().int().min(1),
  tags: z.array(z.string()),
  niveau: z.strictObject({
    jlpt: z.string().optional(),
    frequence: z.number().optional(),
    situations: z.array(z.string()).optional(),
  }).optional(),
  /** Appartenance à une liste libre ordonnée (index « liste+rang » du §2.4). */
  liste: z.strictObject({ id: Texte, rang: z.number().int().min(0) }).optional(),
  provenance: Provenance,
};

export const UsageGraphie = z.enum(["courant", "kana_usuel", "rare", "ancien"]);

export const Etude = z.strictObject({
  id: IdLocal,
  cible: z.strictObject({
    graphie: IdLocal.optional(),
    lecture: IdLocal.optional(),
    sens: z.array(IdLocal).optional(),
  }).optional(),
  facettes: z.array(Facette),
  desambiguisation: Textes.optional(),
});
export type Etude = z.infer<typeof Etude>;

export const Lexeme = z.strictObject({
  ...Base,
  type: z.enum(["mot", "expression"]),
  graphies: z.array(z.strictObject({ id: IdLocal, texte: Texte, kanji: z.boolean(), usage: UsageGraphie.optional() })).min(1),
  lectures: z.array(z.strictObject({ id: IdLocal, kana: Texte, restreint_a: z.array(IdLocal).optional() })).min(1),
  sens: z.array(z.strictObject({
    id: IdLocal,
    gloses: Glose,
    categories: z.array(z.string()),
    registre: z.string().optional(),
    restreint_a: z.strictObject({ graphies: z.array(IdLocal).optional(), lectures: z.array(IdLocal).optional() }).optional(),
    note: Textes.optional(),
  })).min(1),
  morphologie: z.strictObject({ classe: z.string() }).optional(),
  acceptees: z.strictObject({ graphies: z.array(IdLocal).optional(), lectures: z.array(IdLocal).optional() }).optional(),
  etudes: z.array(Etude),
  /** Extrait du dictionnaire, montré à titre de référence : sens anglais numérotés, français non aligné sur ces sens. */
  dictionnaire: z.strictObject({ source: Texte, id: Texte, en: z.array(z.array(Texte)), fr: z.array(Texte).optional() }).optional(),
});
export type Lexeme = z.infer<typeof Lexeme>;

export const Grammaire = z.strictObject({
  ...Base,
  type: z.literal("grammaire"),
  titre: Textes,
  motif: Texte,
  s_attache_a: z.string().optional(),
  explication: Textes,
  erreurs_frequentes: z.array(z.strictObject({ faux: Texte, pourquoi: Textes })).optional(),
  etudes: z.array(Etude),
  exemples: z.array(IdNotion),
});
export type Grammaire = z.infer<typeof Grammaire>;

export const Trou = z.strictObject({
  id: IdLocal,
  cible: IdNotion,
  segment: Texte,
  occurrence: z.number().int().min(1).optional(),
  type: z.enum(["particule", "forme", "mot"]),
  lecture_segment: z.string().optional(),
  distracteurs: z.array(Texte),
  indice: Textes.optional(),
});
export type Trou = z.infer<typeof Trou>;

export const Phrase = z.strictObject({
  ...Base,
  type: z.literal("phrase"),
  ja: Texte,
  lecture_kana: Texte,
  traductions: Textes,
  utilise: z.array(z.strictObject({ ref: IdNotion, role: z.enum(["mot", "grammaire"]) })),
  cible: IdNotion.optional(),
  focus: z.array(IdNotion).optional(),
  trous: z.array(Trou).optional(),
  jetons: z.array(z.unknown()).optional(), // [Réservé]
  audio: z.string().optional(),            // [Réservé]
});
export type Phrase = z.infer<typeof Phrase>;

export const Notion = z.discriminatedUnion("type", [
  Lexeme.extend({ type: z.literal("mot") }),
  Lexeme.extend({ type: z.literal("expression") }),
  Grammaire,
  Phrase,
]);
export type Notion = z.infer<typeof Notion>;

export const Relation = z.strictObject({
  de: IdNotion,
  vers: IdNotion,
  type: z.enum(["prerequis_de", "a_ne_pas_confondre_avec", "composant_de", "traduction"]),
  note: z.string().optional(),
});
export type Relation = z.infer<typeof Relation>;

const IdStructure = z.string().regex(RE_ID_STRUCTURE, "identifiant de structure invalide");

export const Unite = z.strictObject({
  id: IdStructure,
  titre: Texte,
  situation: Texte,
  notions: z.array(IdNotion),
  objectifs: z.array(z.strictObject({
    id: IdStructure,
    enonce: Textes,
    indicateurs: z.strictObject({
      notions: z.array(IdNotion),
      facettes: z.array(Facette),
      reussite_recente: z.number().min(0).max(1),
      preuves_objectives: z.number().int().min(0),
    }),
  })),
});
export type Unite = z.infer<typeof Unite>;

export const Parcours = z.strictObject({ id: IdStructure, titre: Texte, unites: z.array(Unite) });
export type Parcours = z.infer<typeof Parcours>;

export const Redirection = z.strictObject({
  ancien: Texte,
  nouveau: z.string().nullable(),
  raison: Texte,
  version: Texte,
});
export type Redirection = z.infer<typeof Redirection>;

const RE_SEMVER = /^\d+\.\d+\.\d+$/;

export const Paquet = z.strictObject({
  id: z.string().regex(RE_ID_PAQUET, "identifiant de paquet invalide"),
  schema: z.literal(VERSION_SCHEMA),
  version: z.string().regex(RE_SEMVER, "version attendue : 1.2.3"),
  portee: Texte,
  licence: z.string().optional(),
  /** Un paquet privé ne doit jamais figurer dans le site publié (D11, T-CNT-13). */
  prive: z.boolean(),
  dependances: z.array(z.strictObject({ paquet: z.string().regex(RE_ID_PAQUET), version_min: z.string().regex(RE_SEMVER) })),
  notions: z.array(Notion),
  relations: z.array(Relation),
  parcours: z.array(Parcours),
  redirections: z.array(Redirection),
});
export type Paquet = z.infer<typeof Paquet>;

export type ResultatStructure =
  | { ok: true; paquet: Paquet }
  | { ok: false; erreurs: { chemin: string; message: string }[] };

/** Validation de structure (types, champs obligatoires, formats). Les règles de contenu sont dans outils-contenu. */
export function validerStructure(donnees: unknown): ResultatStructure {
  const r = Paquet.safeParse(donnees);
  if (r.success) return { ok: true, paquet: r.data };
  return {
    ok: false,
    erreurs: r.error.issues.map((i) => ({ chemin: i.path.map(String).join("."), message: i.message })),
  };
}

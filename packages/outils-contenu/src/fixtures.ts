/** Fabrique de contenu de test (jamais utilisée par l'application). */
import { validerStructure, type Lexeme, type Paquet, type Phrase, type Grammaire } from "@japonais/schemas";

export const id = (prefixe: string, n: number) => `${prefixe}_${String(n).padStart(10, "0")}`;

export const provenanceOk = { origine: "humain", statut: "a_verifier" } as const;

export function mot(n: number, graphie: string, kana: string, fr: string, extra: Partial<Lexeme> = {}): Lexeme {
  return {
    id: id("w", n), type: "mot", rev: 1, tags: [], provenance: provenanceOk,
    graphies: [{ id: "g1", texte: graphie, kanji: /[\u4E00-\u9FFF]/.test(graphie) }],
    lectures: [{ id: "r1", kana }],
    sens: [{ id: "s1", gloses: { fr: [fr] }, categories: [] }],
    etudes: [{ id: "e1", cible: { graphie: "g1", lecture: "r1", sens: ["s1"] }, facettes: ["comprendre", "evoquer"] }],
    ...extra,
  } as Lexeme;
}

export function grammaire(n: number, titre: string, exemples: string[] = []): Grammaire {
  return {
    id: id("g", n), type: "grammaire", rev: 1, tags: [], provenance: provenanceOk,
    titre: { fr: titre }, motif: titre, explication: { fr: "Explication." },
    etudes: [{ id: "e1", facettes: ["reconnaitre_forme"] }], exemples,
  };
}

export function phrase(n: number, ja: string, kana: string, utilise: Phrase["utilise"], extra: Partial<Phrase> = {}): Phrase {
  return { id: id("s", n), type: "phrase", rev: 1, tags: [], provenance: provenanceOk, ja, lecture_kana: kana, traductions: { fr: "Phrase." }, utilise, ...extra } as Phrase;
}

export function paquet(notions: Paquet["notions"], extra: Partial<Paquet> = {}): Paquet {
  const brut = { id: "test", schema: 1, version: "1.0.0", portee: "test", prive: false, dependances: [], notions, relations: [], parcours: [], redirections: [], ...extra };
  const r = validerStructure(brut);
  if (!r.ok) throw new Error("Fixture invalide : " + JSON.stringify(r.erreurs));
  return r.paquet;
}

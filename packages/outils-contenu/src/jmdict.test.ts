import { describe, expect, it } from "vitest";
import type { Lexeme, Paquet } from "@japonais/schemas";
import { validerStructure } from "@japonais/schemas";
import { cleGlose, construireJlpt, enrichirPaquet, entreesPour, indexerJmdict, type EntreeJmdict, type Jmdict } from "./jmdict";
import { validerContenu } from "./valider";

const e = (id: string, kanji: string[], kana: string[], en: string[], fr: string[], pos = ["n"], misc: string[] = []): EntreeJmdict => ({
  id, kanji: kanji.map((text) => ({ text, common: true, tags: [] })), kana: kana.map((text) => ({ text, common: true, tags: [], appliesToKanji: ["*"] })),
  sense: [{ partOfSpeech: pos, misc, gloss: [...en.map((text) => ({ lang: "eng", text })), ...fr.map((text) => ({ lang: "fre", text }))] }],
});
const D: Jmdict = { version: "x", dictDate: "2026-12-21", words: [
  e("1", ["食べる"], ["たべる"], ["to eat"], ["manger"], ["v1"]), e("2", ["野菜"], ["やさい"], ["vegetable"], ["légume"]),
  e("3", ["箸"], ["はし"], ["chopsticks"], ["baguettes"]), e("4", ["橋"], ["はし"], ["bridge"], ["pont"]),
  e("5", ["今日"], ["きょう", "こんにち"], ["today"], []), e("6", ["分かる"], ["わかる"], ["to understand"], ["comprendre"], ["v5r"], ["uk"]),
] };
const mot = (i: number, g: string, k: string, fr: string[], statut = "a_verifier"): Lexeme => ({
  id: `w_${String(i).padStart(10, "0")}`, rev: 1, tags: [], type: "mot", provenance: { origine: "liste_publique", statut, champs: { "gloses.fr": { statut: "brouillon", origine: "ia" } } },
  graphies: [{ id: "g1", texte: g, kanji: true }], lectures: [{ id: "r1", kana: k }], sens: [{ id: "s1", gloses: { fr }, categories: [] }], etudes: [{ id: "e1", facettes: ["comprendre", "evoquer"] }],
} as Lexeme);
const paquet = (notions: Lexeme[]): Paquet => ({ id: "essai", schema: 1, version: "1.0.0", portee: "x", prive: true, dependances: [], notions, relations: [], parcours: [], redirections: [] });

describe("JMdict", () => {
  it("compare les gloses sans se laisser tromper par l'accord, mais distingue deux sens", () => {
    expect(cleGlose("les légumes")).toBe(cleGlose("légume"));
    expect(cleGlose("s'arrêter")).toBe(cleGlose("arrêter"));
    expect(cleGlose("pont")).not.toBe(cleGlose("point"));
  });
  it("vérifie la forme ; le français seulement si toutes ses gloses sont confirmées ; ne touche pas aux identifiants", () => {
    const p = paquet([mot(1, "食べる", "たべる", ["manger"]), mot(2, "野菜", "やさい", ["légumes", "verdure"]), mot(3, "食べる", "のべる", ["manger"]), mot(4, "今日", "きょう", ["aujourd'hui"])]);
    const { paquet: q, rapport } = enrichirPaquet(p, D, "1.1.0");
    expect(rapport).toEqual({ mots: 4, forme_confirmee: 3, francais_confirme: 1, absents: ["食べる"] });
    expect(q.notions.map((n) => n.id)).toEqual(p.notions.map((n) => n.id));
    expect(q.notions[0]!.provenance).toMatchObject({ statut: "verifie", verification: { methode: "recoupement" } });
    expect(q.notions[0]!.provenance.champs).toBeUndefined();
    expect(q.notions[1]!.provenance.champs).toEqual({ "gloses.fr": { statut: "brouillon", origine: "ia" } });
    expect(q.notions[2]).toEqual(p.notions[2]); // lecture fausse : rien n'est vérifié
    expect(validerStructure(q).ok).toBe(true);
    expect(validerContenu(q, { precedente: p }).erreurs).toEqual([]);
  });
  it("homophones écrits en kana : l'entrée dont le sens correspond passe devant", () => {
    const m = { ...mot(1, "はし", "はし", ["pont"]), graphies: [{ id: "g1", texte: "はし", kanji: false }] } as Lexeme;
    expect(entreesPour(m, indexerJmdict(D))[0]!.id).toBe("4");
  });
  it("paquet JLPT : sans doublon avec l'existant, identifiants stables, anglais seul si le français manque, rien d'inventé", () => {
    const l = (word: string, reading: string, id: number | null, pos = ["n"]) => ({ word, reading, meanings: ["x"], level: "N5", pos, jmdict_id: id });
    const listes = [l("食べる", "たべる", 1, ["v1"]), l("野菜", "やさい", 2), l("今日", "きょう", 5), l("分かる", "わかる", 6, ["v5r"]), l("謎", "なぞ", null), l("橋", "ばし", 4)];
    const { paquet: q, rapport } = construireJlpt(listes, D, new Set(["野菜|やさい"]), "1.0.0");
    expect(rapport).toEqual({ mots: 3, deja_presents: 1, sans_entree: 2, sans_francais: 1 });
    const n = q.notions as Lexeme[];
    expect(n.map((x) => x.liste!.rang)).toEqual([0, 1, 2]);
    expect(n[0]).toMatchObject({ morphologie: { classe: "verbe_2" }, sens: [{ gloses: { fr: ["manger"] } }] });
    expect(n[1]!.sens[0]!.gloses.fr).toBeUndefined();
    expect(n[2]!.graphies[0]!.usage).toBe("kana_usuel");
    expect(construireJlpt(listes, D, new Set(), "2.0.0").paquet.notions[0]!.id).toBe(n[0]!.id);
    expect(q.prive).toBe(true);
    expect(validerContenu(q).erreurs).toEqual([]);
  });
});

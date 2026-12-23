/**
 * Import de JMdict (jmdict-simplified, version « all ») et des listes JLPT d'OpenJLPT.
 *  - `enrichirPaquet` : vérifie l'écriture, la lecture et le français d'un paquet existant, sans changer aucun identifiant.
 *  - `construireJlpt` : paquet de vocabulaire N5 à N1, dans l'ordre des niveaux.
 * Le français de JMdict a ses propres ayants droit : ces paquets sont toujours privés.
 */
import { cleLecture, cleMot, normaliserTexte, sansParentheses } from "@japonais/domaine";
import { VERSION_SCHEMA, type Lexeme, type Paquet } from "@japonais/schemas";
import { idStable } from "./ids";

export interface EntreeJmdict {
  id: string;
  kanji: { common: boolean; text: string; tags: string[] }[];
  kana: { common: boolean; text: string; tags: string[]; appliesToKanji: string[] }[];
  sense: { partOfSpeech: string[]; misc: string[]; gloss: { lang: string; text: string }[] }[];
}
export interface Jmdict { version: string; dictDate: string; words: EntreeJmdict[] }
export interface MotJlpt { word: string; reading: string; meanings: string[]; level: string; pos: string[]; jmdict_id: number | null }

const RE_HAN = /\p{Script=Han}/u;
const gloses = (e: EntreeJmdict, lang: string) => e.sense.flatMap((s) => s.gloss.filter((g) => g.lang === lang).map((g) => g.text.trim()));

/** « les légumes » = « légume » ; « s'arrêter » = « arrêter » : assez souple pour l'accord, trop strict pour un autre sens. */
export function cleGlose(s: string): string {
  return normaliserTexte(sansParentheses(s).replace(/[’']/g, " ")).split(" ")
    .filter((m) => !["le", "la", "les", "l", "un", "une", "des", "du", "de", "d", "se", "s", "être", "a", "à"].includes(m))
    .map((m) => (m.length > 3 ? m.replace(/[sx]$/, "") : m)).join(" ");
}

export function indexerJmdict(d: Jmdict): Map<string, EntreeJmdict[]> {
  const index = new Map<string, EntreeJmdict[]>();
  const poser = (cle: string, e: EntreeJmdict) => { const l = index.get(cle); if (!l) index.set(cle, [e]); else if (!l.includes(e)) l.push(e); };
  for (const e of d.words) { for (const k of e.kanji) poser(k.text, e); for (const k of e.kana) poser(cleLecture(k.text), e); }
  return index;
}

/** Entrées dont l'écriture ET la lecture correspondent, la plus probable d'abord. */
export function entreesPour(mot: Lexeme, index: ReadonlyMap<string, EntreeJmdict[]>): EntreeJmdict[] {
  const graphie = sansParentheses(mot.graphies[0]!.texte).replace(/[～~]/g, "");
  const lectures = mot.lectures.map((l) => cleLecture(l.kana.replace(/\([^)]*\)/g, "")));
  const kanji = RE_HAN.test(graphie);
  const candidates = [...new Set([...(index.get(graphie) ?? []), ...(kanji ? [] : (index.get(cleLecture(graphie)) ?? []))])]
    .filter((e) => e.kana.some((k) => lectures.includes(cleLecture(k.text)) && (!kanji || k.appliesToKanji.includes("*") || k.appliesToKanji.includes(graphie))));
  const fr = new Set(mot.sens.flatMap((s) => (s.gloses.fr ?? []).map(cleGlose)));
  const en = new Set(mot.sens.flatMap((s) => (s.gloses.en ?? []).map(cleGlose)));
  const note = (e: EntreeJmdict) =>
    4 * Number(gloses(e, "fre").some((g) => fr.has(cleGlose(g)))) + 4 * Number(gloses(e, "eng").some((g) => en.has(cleGlose(g.replace(/^to /, ""))) || en.has(cleGlose(g)))) +
    Number([...e.kanji, ...e.kana].some((k) => k.common)) + (kanji ? 0 : Number(e.kanji.length === 0 || e.sense[0]?.misc.includes("uk")));
  return candidates.map((e) => ({ e, n: note(e) })).sort((a, b) => b.n - a.n || Number(a.e.id) - Number(b.e.id)).map((x) => x.e);
}

export function blocDictionnaire(e: EntreeJmdict): NonNullable<Lexeme["dictionnaire"]> {
  const en = e.sense.map((s) => s.gloss.filter((g) => g.lang === "eng").map((g) => g.text).slice(0, 5)).filter((l) => l.length > 0).slice(0, 5);
  const fr = [...new Set(gloses(e, "fre"))].slice(0, 12);
  return { source: "JMdict", id: e.id, en, ...(fr.length ? { fr } : {}) };
}

const verification = (d: Jmdict, id: string) => ({ methode: "recoupement" as const, reference: `JMdict (${d.dictDate}), entrée ${id}`, date: d.dictDate });

export interface RapportJmdict { mots: number; forme_confirmee: number; francais_confirme: number; absents: string[] }

/** Une traduction n'est « vérifiée » que si CHACUNE de ses gloses existe en français dans l'entrée retenue. */
export function enrichirPaquet(paquet: Paquet, d: Jmdict, version: string): { paquet: Paquet; rapport: RapportJmdict } {
  const index = indexerJmdict(d);
  const rapport: RapportJmdict = { mots: 0, forme_confirmee: 0, francais_confirme: 0, absents: [] };
  const notions = paquet.notions.map((n) => {
    if (n.type !== "mot" && n.type !== "expression") return n;
    rapport.mots++;
    const [e] = entreesPour(n, index);
    if (!e) { rapport.absents.push(n.graphies[0]!.texte); return n; }
    rapport.forme_confirmee++;
    const dico = new Set(gloses(e, "fre").map(cleGlose));
    const fr = n.sens.flatMap((s) => s.gloses.fr ?? []);
    const confirme = fr.length > 0 && fr.every((g) => dico.has(cleGlose(g)));
    if (confirme) rapport.francais_confirme++;
    const { champs, ...reste } = n.provenance;
    const avant = champs?.["gloses.fr"] ?? { statut: n.provenance.statut === "brouillon" ? "brouillon" as const : "a_verifier" as const, origine: n.provenance.origine };
    return {
      ...n, rev: n.rev + 1, dictionnaire: blocDictionnaire(e),
      provenance: { ...reste, statut: "verifie" as const, verification: verification(d, e.id), ...(confirme ? {} : { champs: { "gloses.fr": avant } }) },
    };
  });
  return { paquet: { ...paquet, version, notions }, rapport };
}

const CLASSES: [RegExp, string][] = [[/^v5/, "verbe_1"], [/^v1/, "verbe_2"], [/^(vk|vs-i)$/, "verbe_irr"], [/^adj-i/, "adj_i"], [/^adj-na$/, "adj_na"]];

/** Les gloses françaises de JMdict sont souvent par ordre alphabétique : on préfère les plus courtes, sans dépasser 4. */
function glosesDeCarte(e: EntreeJmdict): string[] {
  const vues = new Set<string>();
  const uniques = gloses(e, "fre").filter((g) => { const c = cleGlose(g); if (!c || vues.has(c)) return false; vues.add(c); return true; });
  const mots = (g: string) => g.split(/\s+/).length;
  const courtes = uniques.filter((g) => mots(g) <= 4);
  return (courtes.length ? courtes : uniques).slice(0, 4);
}

export function construireJlpt(listes: readonly MotJlpt[], d: Jmdict, exclus: ReadonlySet<string>, version: string): { paquet: Paquet; rapport: { mots: number; deja_presents: number; sans_entree: number; sans_francais: number } } {
  const parId = new Map(d.words.map((e) => [e.id, e]));
  const rapport = { mots: 0, deja_presents: 0, sans_entree: 0, sans_francais: 0 };
  const vus = new Set(exclus);
  const rangs = new Map<string, number>();
  const notions: Lexeme[] = [];
  for (const m of listes) {
    const e = m.jmdict_id === null ? undefined : parId.get(String(m.jmdict_id));
    // Sans entrée, ou entrée qui ne porte pas cette lecture : on n'invente rien.
    if (!e || !e.kana.some((k) => cleLecture(k.text) === cleLecture(m.reading))) { rapport.sans_entree++; continue; }
    const kanji = RE_HAN.test(m.word);
    const fr = glosesDeCarte(e);
    const en = (blocDictionnaire(e).en[0] ?? []).slice(0, 4); // le sens anglais de la liste JLPT est parfois celui d'un homographe
    const classe = m.pos.flatMap((p) => CLASSES.find(([re]) => re.test(p))?.[1] ?? [])[0];
    const usage = kanji && e.sense[0]?.misc.includes("uk") ? "kana_usuel" as const : undefined;
    const mot: Lexeme = {
      id: idStable("w", `jlpt:${m.word}|${m.reading}`), rev: 1, tags: [`jlpt:${m.level.toLowerCase()}`], niveau: { jlpt: m.level },
      provenance: { origine: "dictionnaire", source: "JMdict (EDRDG) ; niveau : listes de J. Waller via OpenJLPT", licence: "CC BY-SA 4.0 (français : droits des compilateurs, usage personnel)", statut: "verifie", verification: { ...verification(d, e.id), methode: "source" } },
      type: "mot",
      graphies: [{ id: "g1", texte: m.word, kanji, ...(usage ? { usage } : {}) }], lectures: [{ id: "r1", kana: m.reading }],
      sens: [{ id: "s1", gloses: { ...(fr.length ? { fr } : {}), en: en.length ? en : m.meanings.slice(0, 4) }, categories: classe?.startsWith("verbe") ? ["verbe"] : [] }],
      ...(classe ? { morphologie: { classe } } : {}),
      etudes: [{ id: "e1", cible: { graphie: "g1", lecture: "r1", sens: ["s1"] }, facettes: ["comprendre", "evoquer"] }],
      dictionnaire: blocDictionnaire(e),
    };
    const cle = cleMot(mot);
    if (vus.has(cle)) { rapport.deja_presents++; continue; }
    vus.add(cle);
    if (!fr.length) rapport.sans_francais++;
    const liste = `jlpt-${m.level.toLowerCase()}`;
    const rang = rangs.get(liste) ?? 0;
    rangs.set(liste, rang + 1);
    notions.push({ ...mot, liste: { id: liste, rang } });
    rapport.mots++;
  }
  return {
    rapport,
    paquet: {
      id: "vocabulaire-jlpt", schema: VERSION_SCHEMA, version, portee: `Vocabulaire JLPT N5 à N1 (JMdict du ${d.dictDate})`,
      licence: "JMdict © EDRDG, CC BY-SA 4.0 ; niveaux : Jonathan Waller, CC BY ; OpenJLPT, CC BY-SA 4.0 ; français : usage personnel, ne pas redistribuer",
      prive: true, dependances: [], notions, relations: [], parcours: [], redirections: [],
    },
  };
}

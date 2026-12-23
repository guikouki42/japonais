/** Correction des saisies, types d'erreur et mots proches (T-EXO-01, T-EXO-03). */
import type { Lexeme, Relation, TypeErreur } from "@japonais/schemas";
import { cleLecture, cleMot, jugerReponse, type SurchargeEffective, type Verdict } from "./synonymes";

/** Lectures acceptées d'un mot. « き(いろ) » accepte la forme courte et la forme complète. */
export function lecturesAcceptees(mot: Lexeme, extra: readonly string[] = []): string[] {
  const brutes = mot.lectures.map((l) => l.kana);
  return [...new Set([...brutes.flatMap((k) => (/[(（]/.test(k) ? [k.replace(/[(（][^)）]*[)）]/g, ""), k.replace(/[()（）]/g, "")] : [k])), ...extra])];
}

/** Distance d'édition, bornée par usage à des mots courts. */
export function distance(a: string, b: string): number {
  const x = [...a], y = [...b];
  let ligne = y.map((_, j) => j + 1);
  ligne.unshift(0);
  for (let i = 1; i <= x.length; i++) {
    const suivante = [i];
    for (let j = 1; j <= y.length; j++) suivante.push(Math.min(ligne[j]! + 1, suivante[j - 1]! + 1, ligne[j - 1]! + (x[i - 1] === y[j - 1] ? 0 : 1)));
    ligne = suivante;
  }
  return ligne[y.length]!;
}

export interface Correction {
  verdict: Verdict;
  type_erreur?: TypeErreur;
  /** Mot installé dont la lecture est exactement la réponse donnée. */
  confondu_avec?: string;
}

export function corrigerSaisie(d: {
  reponse: string; mot: Lexeme; extra?: readonly string[];
  /** Mots de même glose (evoquer seulement). */
  synonymes: readonly Lexeme[];
  tous: Iterable<Lexeme>;
}): Correction {
  const attendues = lecturesAcceptees(d.mot, d.extra);
  const verdict = jugerReponse(d.reponse, attendues, d.synonymes.flatMap((m) => lecturesAcceptees(m)));
  if (verdict === "correct") return { verdict };
  const r = cleLecture(d.reponse);
  const porte = (m: Lexeme) => m.id !== d.mot.id && lecturesAcceptees(m).some((k) => cleLecture(k) === r);
  if (verdict === "synonyme_valide") {
    const s = d.synonymes.find(porte);
    return { verdict, type_erreur: "synonyme_valide", ...(s ? { confondu_avec: s.id } : {}) };
  }
  if (r) for (const m of d.tous) if (porte(m)) return { verdict, type_erreur: "confusion", confondu_avec: m.id };
  // Une seule erreur de kana (longueur, っ, が/か…) sur un mot d'au moins 3 kana : problème d'écriture plutôt que de mémoire.
  const proche = attendues.some((a) => { const k = cleLecture(a); return r.length > 0 && [...k].length >= 3 && distance(k, r) === 1; });
  return { verdict, type_erreur: proche ? "orthographe" : "autre" };
}

const kanjiDe = (m: Lexeme): Set<string> => new Set(m.graphies.flatMap((g) => g.texte.match(/\p{Script=Han}/gu) ?? []));

/** Au plus 3 mots à comparer : confusion constatée, relation déclarée, même glose, lecture voisine, kanji commun. */
export function motsProches(mot: Lexeme, tous: Iterable<Lexeme>, relations: readonly Relation[], memeGlose: readonly string[], confondu?: string): Lexeme[] {
  const lies = new Set(relations.filter((r) => r.type === "a_ne_pas_confondre_avec").flatMap((r) => (r.de === mot.id ? [r.vers] : r.vers === mot.id ? [r.de] : [])));
  const lecture = cleLecture(mot.lectures[0]!.kana);
  const kanji = kanjiDe(mot);
  const notes: { m: Lexeme; score: number }[] = [];
  for (const m of tous) {
    if (m.id === mot.id || cleMot(m) === cleMot(mot)) continue;
    const l = cleLecture(m.lectures[0]!.kana);
    const score = m.id === confondu ? 5 : lies.has(m.id) ? 4 : memeGlose.includes(m.id) ? 3
      : [...lecture].length >= 3 && Math.abs(l.length - lecture.length) <= 1 && distance(l, lecture) === 1 ? 2
      : [...kanjiDe(m)].some((k) => kanji.has(k)) ? 1 : 0;
    if (score > 0) notes.push({ m, score });
  }
  return notes.sort((a, b) => b.score - a.score || (a.m.id < b.m.id ? -1 : 1)).slice(0, 3).map((n) => n.m);
}

/** « Ce mot est aussi valide » : la nouvelle surcharge remplace l'ancienne, elle doit donc en reprendre tout le contenu. */
export function ajouterLecture(notion: string, ancienne: Partial<{ notes: string; acceptees_extra: SurchargeEffective["acceptees_extra"]; cartes_suspendues: Iterable<string> }> | undefined, etude: string, lecture: string) {
  const extra = ancienne?.acceptees_extra ?? {};
  return {
    notion,
    ...(ancienne?.notes !== undefined ? { notes: ancienne.notes } : {}),
    ...(ancienne?.cartes_suspendues ? { cartes_suspendues: [...ancienne.cartes_suspendues] } : {}),
    acceptees_extra: { ...extra, [etude]: { lectures: [...new Set([...(extra[etude]?.lectures ?? []), lecture])] } },
  };
}

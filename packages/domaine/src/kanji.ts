/** Kanji des mots déjà étudiés, pour l'entraînement au tracé. Le tracé ne note rien et ne prouve rien. */
import type { Lexeme } from "@japonais/schemas";
import type { EtatCarte } from "./etat-carte";
import { jourLocal } from "./temps";

const estKanji = (c: string) => /\p{Script=Han}/u.test(c) && c !== "々";
export const kanjiDe = (texte: string): string[] => [...new Set([...texte].filter(estKanji))];

export interface KanjiEtudie { kanji: string; mots: Lexeme[]; derniere: number; aujourdhui: boolean }

/** Un kanji par entrée, du plus récemment travaillé au plus ancien. */
export function kanjiEtudies(lexemes: ReadonlyMap<string, Lexeme>, etats: ReadonlyMap<string, EtatCarte>, maintenant: number, decalage_min: number): KanjiEtudie[] {
  const vus = new Map<string, number>();
  for (const e of etats.values()) {
    const t = e.derniere ?? e.premiere_vue;
    if (t === null || t === undefined) continue;
    const id = e.carte.split("~")[0]!;
    vus.set(id, Math.max(vus.get(id) ?? 0, t));
  }
  const jour = jourLocal(maintenant, decalage_min);
  const parKanji = new Map<string, KanjiEtudie>();
  for (const [id, t] of [...vus].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))) {
    const m = lexemes.get(id);
    if (!m) continue;
    for (const k of kanjiDe(m.graphies[0]!.texte)) {
      const x = parKanji.get(k);
      if (x) x.mots.push(m); else parKanji.set(k, { kanji: k, mots: [m], derniere: t, aujourdhui: jourLocal(t, decalage_min) === jour });
    }
  }
  return [...parKanji.values()];
}

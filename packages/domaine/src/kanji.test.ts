import { describe, expect, it } from "vitest";
import type { Lexeme } from "@japonais/schemas";
import type { EtatCarte } from "./etat-carte";
import { kanjiDe, kanjiEtudies } from "./kanji";

const H = 3_600_000;
describe("kanji à tracer", () => {
  it("un seul exemplaire de chaque kanji, sans kana ni 々", () => { expect(kanjiDe("時々食べ時")).toEqual(["時", "食"]); });
  it("T-TRA-01 : mots étudiés seulement, du plus récent au plus ancien, jour local", () => {
    const m = (id: string, t: string) => [id, { id, graphies: [{ texte: t }] } as unknown as Lexeme] as const;
    const e = (id: string, derniere: number | null) => [`${id}~e1~comprendre`, { carte: `${id}~e1~comprendre`, derniere, premiere_vue: derniere } as unknown as EtatCarte] as const;
    const t = Date.UTC(2026, 11, 25, 1); // 10 h au Japon
    const r = kanjiEtudies(new Map([m("a", "注文"), m("b", "注意"), m("c", "江"), m("d", "かな")]), new Map([e("a", t - 30 * H), e("b", t - H), e("d", t), e("x", t), e("c", null)]), t, 540);
    expect(r.map((x) => [x.kanji, x.mots.length, x.aujourdhui])).toEqual([["注", 2, true], ["意", 1, true], ["文", 1, false]]);
  });
});

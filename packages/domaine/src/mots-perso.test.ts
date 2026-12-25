import { describe, expect, it } from "vitest";
import { Lexeme } from "@japonais/schemas";
import { chercherDoublons, CLE_MOT_PERSO, completerAmbiguite, idMotPerso, lireMotsPerso, preparerMotPerso } from "./mots-perso";

const mot = (id: string, g: string, k: string, fr: string[] = ["x"]) => ({ id, type: "mot", tags: [], graphies: [{ id: "g1", texte: g, kanji: true }], lectures: [{ id: "r1", kana: k }], sens: [{ id: "s1", gloses: { fr }, categories: [] }] }) as unknown as Lexeme;
const saisie = (ecriture: string, lecture: string, sens = "sens") => preparerMotPerso({ ecriture, lecture, sens });

describe("mots ajoutés par l'utilisateur", () => {
  it("T-PER-01 : saisie normalisée, lecture en rōmaji ou déduite des kana", () => {
    expect(saisie(" 江戸橋 ", "edobashi", " gare  d'Edobashi ")).toEqual({ ok: true, mot: { ecriture: "江戸橋", lecture: "えどばし", sens: "gare d'Edobashi" } });
    expect(saisie("コーヒー", "")).toMatchObject({ ok: true, mot: { lecture: "こーひー" } });
    expect(saisie("江戸橋", "").ok).toBe(false);
    expect(saisie("江戸橋", "江戸").ok).toBe(false);
    expect(saisie("江戸橋", "edobash").ok).toBe(false);
    expect(saisie("bonjour", "bonjour").ok).toBe(false);
    expect(saisie("江戸橋", "えどばし", " , ").ok).toBe(false);
  });
  it("T-PER-02 : même mot = même identifiant sur deux appareils ; valide pour le schéma", () => {
    const id = idMotPerso("江戸橋", "えどばし");
    expect(idMotPerso("江戸橋", "エドバシ")).toBe(id);
    expect(idMotPerso("江戸橋", "えどばし", (x) => x === id)).not.toBe(id);
    const l = lireMotsPerso(new Map<string, unknown>([[CLE_MOT_PERSO + id, { ecriture: "江戸橋", lecture: "えどばし", sens: "gare, quartier (Tsu, Mie)", ts: 5 }]]));
    expect(Lexeme.safeParse(l[0]!.mot).success).toBe(true);
    expect(l[0]!.mot.sens[0]!.gloses.fr).toEqual(["gare", "quartier (Tsu, Mie)"]);
    const ids = new Set(Array.from({ length: 20000 }, (_, i) => idMotPerso(`語${i}`, "ご")));
    expect(ids.size).toBe(20000);
  });
  it("T-PER-03 : valeur supprimée, illisible ou identifiant étranger ignorés", () => {
    const id = idMotPerso("駅", "えき");
    expect(lireMotsPerso(new Map<string, unknown>([[CLE_MOT_PERSO + id, null]]))).toEqual([]);
    expect(lireMotsPerso(new Map<string, unknown>([[CLE_MOT_PERSO + id, { ecriture: "駅", lecture: "<b>", sens: "x", ts: 1 }], [CLE_MOT_PERSO + "x~e1", { ecriture: "駅", lecture: "えき", sens: "x", ts: 1 }]]))).toEqual([]);
  });
  it("T-PER-04 : doublon exact, mot ressemblant, mot sans rapport", () => {
    const l = [mot("a", "注意", "ちゅうい"), mot("b", "中位", "ちゅうい"), mot("c", "注文", "ちゅうもん"), mot("d", "食べる", "たべる")];
    const r = chercherDoublons(l, { ecriture: "注意", lecture: "ちゅうい" });
    expect([r.identiques.map((m) => m.id), r.proches.map((m) => m.id)]).toEqual([["a"], ["b"]]);
    expect(chercherDoublons(l, { ecriture: "たべる", lecture: "たべる" }).proches.map((m) => m.id)).toEqual(["d"]);
    expect(chercherDoublons(l, { ecriture: "注意", lecture: "" }).proches.map((m) => m.id)).toEqual(["a"]);
    expect(chercherDoublons(l, { ecriture: "江戸橋", lecture: "えどばし" })).toEqual({ identiques: [], proches: [] });
  });
  it("T-PER-05 : une traduction partagée avec un mot installé devient ambiguë, pas celle du même mot", () => {
    const p = mot("p", "停車場", "ていしゃば", ["gare"]);
    expect(completerAmbiguite(new Map(), [mot("a", "駅", "えき", ["gare"]), p], [p]).get("gare")).toEqual(new Set(["a", "p"]));
    expect(completerAmbiguite(new Map(), [mot("a", "停車場", "ていしゃば", ["gare"]), p], [p]).has("gare")).toBe(false);
  });
});

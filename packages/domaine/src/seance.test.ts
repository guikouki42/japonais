import { describe, expect, it } from "vitest";
import type { Lexeme } from "@japonais/schemas";
import { apercuDelais, appliquerTentative, composerFile, etatInitialCarte, HEURE, JOUR, MINUTE, planificateurSimple, revientDansLaSeance, sourcesDeNouveautes, type EtatCarte } from "./index";

const plan = planificateurSimple();
const T0 = Date.UTC(2026, 0, 5, 3);
const id = (i: number) => `w_${String(i).padStart(10, "0")}`;
const mot = (i: number): Lexeme => ({
  id: id(i), rev: 1, tags: [], type: "mot", liste: { id: "proto-n5", rang: 100 - i }, provenance: { statut: "brouillon", origine: "ia" },
  graphies: [{ id: "g1", texte: "x", kanji: true }], lectures: [{ id: "r1", kana: "x" }], sens: [{ id: "s1", gloses: { fr: ["a"] }, categories: [] }],
  etudes: [{ id: "e1", facettes: ["comprendre", "evoquer", "decoder"] }],
} as unknown as Lexeme);
const mots = Array.from({ length: 40 }, (_, i) => mot(i));
const c = (i: number, f = "comprendre") => `${id(i)}~e1~${f}`;
const repondre = (e: EtatCarte | undefined, carte: string, ts: number, note = "bien", indice = false) =>
  appliquerTentative(e ?? etatInitialCarte(carte, plan), { id: "x", ts, decalage_min: 540, type: "tentative", charge: { carte, evaluation: "auto", correct: note !== "a_revoir", note_auto: note, latence_ms: 1, indice } } as never, ts, plan, false);
const demande = (etats: Map<string, EtatCarte>, maintenant: number, plus = {}) => ({ notions: mots, source: mots.map((m) => m.id), etats, maintenant, decalage_min: 540, ...plus });

describe("file de séance", () => {
  it("premier jour : 10 mots nouveaux, facette comprendre seulement, dans l'ordre de la source", () => {
    const f = composerFile(demande(new Map(), T0));
    expect(f.cartes.map((x) => x.carte)).toEqual(Array.from({ length: 10 }, (_, i) => c(i)));
  });
  it("le quota du jour tient compte de ce qui est déjà introduit, et repart le lendemain (heure locale)", () => {
    const etats = new Map(Array.from({ length: 7 }, (_, i) => { let e = repondre(undefined, c(i), T0); e = repondre(e, c(i), T0 + MINUTE); return [c(i), e] as const; }));
    expect(composerFile(demande(etats, T0 + HEURE)).nouvelles).toBe(3);
    // T0 = 12 h au Japon ; minuit local = T0 + 12 h
    expect(composerFile(demande(etats, T0 + 12 * HEURE)).quota_restant).toBe(10);
  });
  it("le lendemain : révisions dues d'abord ; la facette sœur débloquée attend un autre jour", () => {
    let e = repondre(undefined, c(0), T0); e = repondre(e, c(0), T0 + MINUTE);
    const f = composerFile(demande(new Map([[c(0), e]]), T0 + JOUR + HEURE));
    expect(f.cartes[0]!.carte).toBe(c(0));
    expect(f.cartes.map((x) => x.carte)).not.toContain(c(0, "evoquer"));
  });
  it("une facette débloquée passe avant les mots nouveaux quand la carte sœur n'est pas due", () => {
    let e = repondre(undefined, c(0), T0, "facile"); // 4 jours
    const f = composerFile(demande(new Map([[c(0), e]]), T0 + 2 * JOUR));
    expect(f.cartes[0]!.carte).toBe(c(0, "evoquer"));
    e = repondre(undefined, c(0), T0, "a_revoir"); // jamais réussie : rien n'est débloqué
    expect(composerFile(demande(new Map([[c(0), e]]), T0 + 2 * JOUR)).cartes.map((x) => x.carte)).not.toContain(c(0, "evoquer"));
  });
  it("taille maximale respectée ; carte suspendue absente ; carte en apprentissage à remontrer", () => {
    expect(composerFile(demande(new Map(), T0, { nouvelles_par_jour: 100 })).cartes).toHaveLength(20);
    expect(composerFile(demande(new Map(), T0, { suspendues: new Set([c(0)]) })).cartes[0]!.carte).toBe(c(1));
    expect(revientDansLaSeance(repondre(undefined, c(0), T0))).toBe(true);
  });
  it("les délais annoncés sont ceux réellement appliqués, y compris après un indice", () => {
    for (const indice of [false, true]) {
      const a = apercuDelais(c(0), undefined, plan, T0, indice);
      for (const n of ["a_revoir", "difficile", "bien", "facile"] as const) expect(repondre(undefined, c(0), T0, n, indice).echeance - T0).toBe(a[n]);
    }
  });
  it("sources : liste triée par rang, titre lisible", () => {
    const [s] = sourcesDeNouveautes(mots, []);
    expect(s!.titre).toBe("N5");
    expect(s!.notions[0]).toBe(id(39));
  });
});

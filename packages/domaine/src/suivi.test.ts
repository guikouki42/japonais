import { describe, expect, it } from "vitest";
import type { Evenement, Lexeme, Notion, Unite } from "@japonais/schemas";
import {
  chercherMots, lireCarnet, reussiteRecente, compterIntroduites, confusionsFrequentes, construireEtats, empreinteEtats, etiquetteCarte, indicateurs, JOUR, modifierSurcharge, notionsRatees,
  performanceRecente, planificateurSimple, productionsLibres, sauvegardeConseillee, signalementsOuverts, regleNonRelue, texteSource, suivreObjectifs,
} from "./index";

const T0 = Date.UTC(2026, 0, 5);
const W = "w_aaaaaaaaaa", W2 = "w_bbbbbbbbbb", G = "g_aaaaaaaaaa", G2 = "g_bbbbbbbbbb";
let seq = 0;
const ev = (type: string, charge: object, ts = T0 + seq * 1000) => { seq++; return { id: String(seq).padStart(26, "0"), appareil: "A", seq, ts, decalage_min: 0, v: 1, type, charge } as Evenement; };
const rep = (notion: string, facette: string, correct: boolean | null, plus: object = {}) =>
  ev("tentative", { carte: `${notion}~e1~${facette}`, exercice: "qcm_sens", evaluation: "objectif", reponse: "", normalisee: "", correct, latence_ms: 2000, indice: false, seance: "s", mode: "etude", ...plus });
const etats = (j: Evenement[]) => construireEtats(j, { planificateur: planificateurSimple(), redirections: new Map() });
const unite = { id: "u", titre: "U", situation: "s", notions: [G, G2, W], objectifs: [{ id: "o", enonce: { fr: "Je sais" }, indicateurs: { notions: [G, G2], facettes: ["reconnaitre_forme"], reussite_recente: 0.8, preuves_objectives: 5 } }] } as unknown as Unite;

describe("indicateurs : seules les réponses corrigées fondent la performance", () => {
  it("les auto-évaluations sont comptées à part et ne changent pas le taux", () => {
    const j = [...Array.from({ length: 20 }, (_, i) => rep(W, "comprendre", i < 15)), ...Array.from({ length: 30 }, () => rep(W, "comprendre", true, { evaluation: "auto", exercice: "carte_auto" }))];
    const p = performanceRecente(j, "comprendre", T0 + JOUR);
    expect([p.taux, p.n, p.n_auto, p.latence_mediane_ms]).toEqual([0.75, 20, 30, 2000]);
  });
  it("« déclaré connu » a son propre libellé", () => {
    expect(etiquetteCarte(etats([ev("declaration_connu", { carte: `${W}~e1~comprendre`, evaluation: "auto" })]).get(`${W}~e1~comprendre`))).toBe("declare_connu");
  });
});

describe("objectifs « je sais faire »", () => {
  it("atteint seulement avec toutes les notions vues, assez de preuves corrigées et un bon taux récent", () => {
    const j: Evenement[] = [];
    const etat = () => suivreObjectifs(unite, j, etats(j))[0]!;
    expect(etat().etat).toBe("non_commence");
    for (let i = 0; i < 5; i++) j.push(rep(G, "reconnaitre_forme", true));
    expect(etat()).toMatchObject({ etat: "en_cours", preuves: 5, introduites: 1 }); // la 2e notion manque
    j.push(rep(G2, "reconnaitre_forme", true));
    expect(etat().etat).toBe("atteint_estimation");
    for (let i = 0; i < 3; i++) j.push(rep(G2, "reconnaitre_forme", false));
    expect(etat()).toMatchObject({ etat: "en_cours", preuves: 9 });
  });
  it("les auto-évaluations ne valident jamais un objectif", () => {
    const j = Array.from({ length: 20 }, (_, i) => rep(i % 2 ? G : G2, "reconnaitre_forme", true, { evaluation: "auto" }));
    expect(suivreObjectifs(unite, j, etats(j))[0]).toMatchObject({ etat: "en_cours", preuves: 0, taux: null });
  });
  it("progression : notions introduites sur prévues", () => {
    const j = [rep(G, "reconnaitre_forme", false), rep(W, "comprendre", null)];
    expect(compterIntroduites(unite.notions, etats(j))).toBe(1); // une tentative neutre n'introduit rien
  });
});

describe("T-PROD : production libre", () => {
  it("T-PROD-01 : enregistrée non évaluée, visible dans l'historique ; T-PROD-02 : aucun indicateur ne change", () => {
    const base = [rep(W, "comprendre", true), rep(G, "reconnaitre_forme", false)];
    const plus = [...base, ev("production", { id: "p1", unite: "u", texte: "映画を見た。", evaluation: "non_evaluee" }), ev("evaluation_production", { production: "p1", criteres: [{ id: "o", ok: true }], evaluation: "auto" })];
    expect(productionsLibres(plus)).toMatchObject([{ id: "p1", texte: "映画を見た。", criteres: [{ id: "o", ok: true }] }]);
    expect(empreinteEtats(etats(plus))).toBe(empreinteEtats(etats(base)));
    expect(indicateurs(plus, etats(plus), T0 + JOUR)).toEqual(indicateurs(base, etats(base), T0 + JOUR));
    expect(suivreObjectifs(unite, plus, etats(plus))).toEqual(suivreObjectifs(unite, base, etats(base)));
  });
});

describe("erreurs, signalements, statuts, recherche, sauvegarde", () => {
  it("mots ratés : erreurs corrigées d'abord, contestées exclues, un seul raté ne suffit pas", () => {
    const x = rep(W2, "evoquer", false), y = rep(W2, "evoquer", false);
    const j = [rep(W, "comprendre", false, { confondu_avec: W2 }), rep(W, "evoquer", false, { confondu_avec: W2 }), rep(W, "evoquer", true), x, y, ev("contestation", { tentative_id: x.id, carte: `${W2}~e1~evoquer`, motif: "autre" })];
    expect(notionsRatees(j, T0 + JOUR)).toEqual([{ notion: W, erreurs: 2, reponses: 3, a_revoir_auto: 0 }]);
    expect(confusionsFrequentes(j)).toEqual([{ notion: W, avec: W2, fois: 2 }]);
  });
  it("signalements : visibles jusqu'à leur clôture", () => {
    const s = ev("signalement", { notion: W, nature: "erreur", note: "faux" });
    expect(signalementsOuverts([s], new Map())).toHaveLength(1);
    expect(signalementsOuverts([s], new Map([[`signalement_clos:${s.id}`, true]]))).toHaveLength(0);
  });
  it("T-STAT-01 : seule une règle écrite par une IA porte une mention ; la source décrit la traduction à part", () => {
    const n = (type: string, provenance: object) => ({ type, provenance }) as unknown as Notion;
    expect(regleNonRelue(n("grammaire", { origine: "ia", statut: "brouillon" }))).toBe(true);
    expect(regleNonRelue(n("grammaire", { origine: "ia", statut: "verifie" }))).toBe(false);
    expect(regleNonRelue(n("mot", { origine: "ia", statut: "brouillon" }))).toBe(false);
    expect(texteSource(n("mot", { origine: "liste_publique", statut: "verifie", source: "Liste", champs: { "gloses.fr": { statut: "brouillon", origine: "ia" } } }))).toBe("Liste · traduction écrite par une IA, non relue");
    expect(texteSource(n("mot", { origine: "dictionnaire", statut: "verifie", source: "JMdict" }))).toBe("JMdict");
  });
  it("recherche en kanji, kana, rōmaji et français sans accents", () => {
    const m = (id: string, g: string, k: string, fr: string[]) => ({ id, type: "mot", graphies: [{ texte: g }], lectures: [{ kana: k }], sens: [{ gloses: { fr } }] }) as unknown as Lexeme;
    const l = [m("1", "食べる", "たべる", ["manger"]), m("2", "食べ物", "たべもの", ["nourriture"]), m("3", "学生", "がくせい", ["étudiant"]), m("4", "行く", "いく", ["aller"])];
    const ids = (q: string) => chercherMots(l, q).map((x) => x.id);
    expect(ids("食べ")).toEqual(["1", "2"]);
    expect(ids("taberu")).toEqual(["1"]);
    expect(ids("タベ")).toEqual(["1", "2"]);
    expect(ids("etudiant")).toEqual(["3"]);
    expect(ids("Manger")).toEqual(["1"]);
    expect(ids(" ")).toEqual([]);
    const double = [...l, m("9", "食べる", "たべる", ["manger"])];
    expect(chercherMots(double, "taberu").map((x) => x.id)).toEqual(["1"]);
    expect(chercherMots(double, "taberu", 30, (x) => x === "9").map((x) => x.id)).toEqual(["9"]);
  });
  it("carnet : le plus récent d'abord, entrées supprimées ou abîmées ignorées", () => {
    const r = new Map<string, unknown>([["carnet:1", { texte: "定休日", contexte: "porte d'un café", ts: 1 }], ["carnet:2", { texte: "食堂", ts: 2, notion: W }], ["carnet:3", null], ["carnet:4", { x: 1 }], ["autre", { texte: "x", ts: 3 }]]);
    expect(lireCarnet(r)).toEqual([{ id: "2", texte: "食堂", contexte: "", ts: 2, notion: W }, { id: "1", texte: "定休日", contexte: "porte d'un café", ts: 1 }]);
  });
  it("frein : réussite récente calculée sur les seules réponses corrigées, null sous 20", () => {
    const j = Array.from({ length: 20 }, (_, i) => rep(W, "comprendre", i < 14));
    expect(reussiteRecente(j, T0 + JOUR)).toBeCloseTo(0.7);
    expect(reussiteRecente(j.slice(1), T0 + JOUR)).toBeNull();
    expect(reussiteRecente([...j, ...Array.from({ length: 50 }, () => rep(W, "comprendre", true, { evaluation: "auto" }))], T0 + JOUR)).toBeCloseTo(0.7);
  });
  it("rappel de sauvegarde : 7 jours ou 100 réponses, jamais sans nouveauté", () => {
    const f = (reponses_depuis: number, j: number | null) => sauvegardeConseillee({ reponses_depuis, premiere_depuis: j === null ? null : T0 - j * JOUR, maintenant: T0 });
    expect([f(0, null), f(99, 6), f(100, 0), f(1, 7)]).toEqual([false, false, true, true]);
  });
  it("note et suspension : le reste de la surcharge est conservé", () => {
    const a = modifierSurcharge(W, { acceptees_extra: { e1: { lectures: ["x"] } }, cartes_suspendues: ["c1"] }, { notes: " n ", suspendre: "c2" });
    expect(a).toEqual({ notion: W, notes: "n", cartes_suspendues: ["c1", "c2"], acceptees_extra: { e1: { lectures: ["x"] } } });
    expect(modifierSurcharge(W, a, { notes: "", reprendre: "c1" })).toEqual({ notion: W, cartes_suspendues: ["c2"], acceptees_extra: { e1: { lectures: ["x"] } } });
  });
});

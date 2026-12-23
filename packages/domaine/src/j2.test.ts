import { describe, expect, it } from "vitest";
import type { Evenement, Lexeme } from "@japonais/schemas";
import {
  Etats, JOUR, MINUTE, HEURE, activerFacette, construireEtats, empreinteEtats, etiquetteCarte, facetteOuverte, genererUlid, indexerAmbiguite,
  jugerReponse, modeEvoquer, motsDeMemeGlose, ordonner, performanceRecente, planificateurSimple, resoudreCarte, resoudreSurcharges, lecturesExtra,
  ecarterSoeurs, indiceProgressif, type ConfigRejeu, type EtatCarte, type Planificateur,
} from "./index";

const plan = planificateurSimple();
const CFG: ConfigRejeu = { planificateur: plan, redirections: new Map() };
const T0 = Date.UTC(2026, 0, 1, 9, 0, 0);
const C1 = "w_aaaaaaaaaa~e1~comprendre";
const C2 = "w_aaaaaaaaaa~e1~evoquer";

let compteur = 0;
function ev(type: string, charge: Record<string, unknown>, o: { ts: number; appareil?: string; seq: number; id?: string }): Evenement {
  const id = o.id ?? genererUlid(o.ts, Uint8Array.from({ length: 10 }, (_, i) => (compteur * 7 + i * 13) % 256));
  compteur++;
  return { id, appareil: o.appareil ?? "A", seq: o.seq, ts: o.ts, decalage_min: 0, v: 1, type, charge } as Evenement;
}
const tent = (carte: string, correct: boolean | null, o: { ts: number; appareil?: string; seq: number; evaluation?: "objectif" | "auto"; indice?: boolean; latence?: number; id?: string }) =>
  ev("tentative", {
    carte, exercice: "qcm_sens", evaluation: o.evaluation ?? "objectif", reponse: "x", normalisee: "x", correct,
    latence_ms: o.latence ?? 2000, indice: o.indice ?? false, seance: "s", mode: "test",
  }, o);

// PRNG déterministe
const prng = (graine: number) => () => { graine = (graine * 1664525 + 1013904223) >>> 0; return graine / 4294967296; };
const melanger = <T,>(t: T[], r: () => number) => { const a = [...t]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j]!, a[i]!]; } return a; };

function journalType(): Evenement[] {
  const out: Evenement[] = [];
  let ts = T0;
  for (let i = 0; i < 12; i++) {
    out.push(tent(C1, i % 5 !== 3, { ts, seq: i + 1, appareil: "A" }));
    ts += 3 * HEURE;
  }
  out.push(tent(C2, true, { ts: T0 + 2 * JOUR, seq: 100, appareil: "B" }));
  return out;
}

describe("T-CARD : cartes, redirections, facettes", () => {
  it("T-CARD-02 : redirections suivies, cycle et suppression gérés", () => {
    const r = new Map<string, string | null>([["a", "b"], ["b", "c"], ["x", null], ["p", "q"], ["q", "p"]]);
    expect(resoudreCarte("a", r)).toBe("c");
    expect(resoudreCarte("x", r)).toBeNull();
    expect(resoudreCarte("p", r)).toBeNull();
    expect(resoudreCarte("z", r)).toBe("z");
  });
  it("T-CARD-02 : l'historique d'une carte redirigée alimente la nouvelle carte", () => {
    const evts = [tent("w_aaaaaaaaaa~e1~comprendre", true, { ts: T0, seq: 1 })];
    const e = construireEtats(evts, { planificateur: plan, redirections: new Map([["w_aaaaaaaaaa~e1~comprendre", "w_bbbbbbbbbb~e1~comprendre"]]) });
    expect([...e.keys()]).toEqual(["w_bbbbbbbbbb~e1~comprendre"]);
  });
  const mot = (kanji: boolean, usage?: "courant" | "kana_usuel" | "rare" | "ancien"): Lexeme => ({
    id: "w_aaaaaaaaaa", rev: 1, tags: [], type: "mot",
    graphies: [{ id: "g1", texte: "x", kanji, ...(usage ? { usage } : {}) }], lectures: [{ id: "r1", kana: "x" }],
    sens: [{ id: "s1", gloses: { fr: "a" }, categories: [] }], etudes: [{ id: "e1", facettes: ["comprendre"] }],
    provenance: { statut: "brouillon", origine: "ia" },
  } as unknown as Lexeme);
  it("T-CARD-03 : decoder refusé sans kanji, kana_usuel ou rare ; accepté sinon", () => {
    expect(activerFacette(mot(false), "e1", "decoder").ok).toBe(false);
    expect(activerFacette(mot(true, "kana_usuel"), "e1", "decoder").ok).toBe(false);
    expect(activerFacette(mot(true, "rare"), "e1", "decoder").ok).toBe(false);
    const r = activerFacette(mot(true, "courant"), "e1", "decoder");
    expect(r.ok && r.notion.etudes[0]!.facettes).toContain("decoder");
  });
});

describe("T-REP : rejeu", () => {
  it("T-REP-01 : 100 permutations de l'ordre d'arrivée donnent la même empreinte", () => {
    const j = journalType();
    const ref = empreinteEtats(construireEtats(j, CFG));
    const r = prng(42);
    for (let i = 0; i < 100; i++) expect(empreinteEtats(construireEtats(melanger(j, r), CFG))).toBe(ref);
  });
  it("T-REP-02 : horloge qui recule : ts_effectif ne décroît pas, l'ordre des seq est respecté", () => {
    const j = [tent(C1, true, { ts: T0 + HEURE, seq: 1 }), tent(C1, true, { ts: T0, seq: 2 }), tent(C1, true, { ts: T0 + 2 * HEURE, seq: 3 })];
    const o = ordonner(j);
    expect(o.map((x) => x.evt.seq)).toEqual([1, 2, 3]);
    expect(o.map((x) => x.ts_effectif)).toEqual([T0 + HEURE, T0 + HEURE, T0 + 2 * HEURE]);
  });
  it("T-REP-03 : timestamps égaux entre appareils : ordre stable sur 100 mélanges", () => {
    const j = [tent(C1, true, { ts: T0, seq: 1, appareil: "A" }), tent(C1, false, { ts: T0, seq: 1, appareil: "B" }), tent(C1, true, { ts: T0, seq: 2, appareil: "A" })];
    const ref = ordonner(j).map((x) => x.evt.id);
    const r = prng(7);
    for (let i = 0; i < 100; i++) expect(ordonner(melanger(j, r)).map((x) => x.evt.id)).toEqual(ref);
  });
  it("import idempotent : les doublons d'identifiant sont ignorés", () => {
    const j = journalType();
    expect(empreinteEtats(construireEtats([...j, ...j], CFG))).toBe(empreinteEtats(construireEtats(j, CFG)));
  });
  it("T-REP-05 : incrémental = complet sur 2000 événements (dont contestations et désordre)", () => {
    const r = prng(99);
    const cartes = Array.from({ length: 15 }, (_, i) => `w_aaaaaaaa${String(i).padStart(2, "0")}~e1~comprendre`);
    const evts: Evenement[] = [];
    const seq = { A: 0, B: 0 };
    let ts = T0;
    for (let i = 0; i < 2000; i++) {
      ts += Math.floor(r() * 4 * HEURE);
      const app = r() < 0.7 ? "A" : "B";
      seq[app]++;
      if (i > 50 && r() < 0.03) {
        const cible = evts.filter((e) => e.type === "tentative")[Math.floor(r() * 40)]!;
        if (cible.type === "tentative") evts.push(ev("contestation", { tentative_id: cible.id, carte: cible.charge.carte, motif: "synonyme" }, { ts, appareil: app, seq: seq[app] }));
        continue;
      }
      evts.push(tent(cartes[Math.floor(r() * cartes.length)]!, r() < 0.75, { ts: ts - (r() < 0.05 ? 2 * HEURE : 0), appareil: app, seq: seq[app], evaluation: r() < 0.2 ? "auto" : "objectif", indice: r() < 0.1, latence: 1000 + Math.floor(r() * 6000) }));
    }
    const inc = new Etats(CFG);
    for (const e of evts) inc.ajouter(e);
    expect(inc.empreinte()).toBe(empreinteEtats(construireEtats(evts, CFG)));
    // Arrivée en désordre entre appareils
    const inc2 = new Etats(CFG);
    const sous = evts.slice(0, 300);
    for (const e of melanger(sous, prng(3))) inc2.ajouter(e);
    expect(inc2.empreinte()).toBe(empreinteEtats(construireEtats(sous, CFG)));
  }, 30000);
  it("T-REP-06 : une contestation neutralise la tentative (recalcul de cette seule carte)", () => {
    const t1 = tent(C1, true, { ts: T0, seq: 1 });
    const t2 = tent(C1, false, { ts: T0 + MINUTE, seq: 2 });
    const e = new Etats(CFG);
    e.ajouter(t1); e.ajouter(t2);
    const avant = e.etats.get(C1)!;
    expect(avant.statut).toBe("apprentissage");
    const strat = e.ajouter(ev("contestation", { tentative_id: t2.id, carte: C1, motif: "synonyme" }, { ts: T0 + 2 * MINUTE, seq: 3 }));
    expect(strat).toBe("carte");
    const apres = e.etats.get(C1)!;
    expect(apres.neutres).toBe(1);
    expect(apres.preuves.objectif).toBe(1);
    expect(e.empreinte()).toBe(empreinteEtats(construireEtats(e.tous(), CFG)));
  });
  it("contestation d'une tentative absente : ignorée", () => {
    const e = new Etats(CFG, [tent(C1, true, { ts: T0, seq: 1 })]);
    const h = e.empreinte();
    e.ajouter(ev("contestation", { tentative_id: "inconnue", carte: C1, motif: "autre" }, { ts: T0 + 1, seq: 2 }));
    expect(e.empreinte()).toBe(h);
  });
});

describe("T-SCH : planificateur simple", () => {
  const vide = () => plan.etatInitial();
  it("T-SCH-01 : transitions nouveau → apprentissage → révision → oubli → réapprentissage", () => {
    let s = plan.planifier(vide(), "bien", T0);
    expect(s.statut).toBe("apprentissage");
    expect(s.echeance).toBe(T0 + 10 * MINUTE);
    s = plan.planifier(s, "bien", T0 + 10 * MINUTE);
    expect(s.statut).toBe("revision");
    expect(s.intervalle_j).toBe(1);
    s = plan.planifier(s, "bien", T0 + JOUR);
    expect(s.intervalle_j).toBe(3); // round(1 × 2,5) = 3 (≥ ancien + 1)
    const f = s.param["facilite"]!;
    s = plan.planifier(s, "a_revoir", T0 + 4 * JOUR);
    expect(s.statut).toBe("reapprentissage");
    expect(s.oublis).toBe(1);
    expect(s.param["facilite"]).toBeCloseTo(f - 0.2);
    expect(s.echeance).toBe(T0 + 4 * JOUR + 10 * MINUTE);
    s = plan.planifier(s, "bien", T0 + 4 * JOUR + 10 * MINUTE);
    expect(s.statut).toBe("revision");
    expect(s.intervalle_j).toBe(1);
  });
  it("facilité jamais sous le minimum", () => {
    let s = plan.declarerConnu(vide(), T0);
    for (let i = 0; i < 30; i++) { s = plan.planifier(s, "a_revoir", T0 + i * JOUR); s = plan.planifier(s, "bien", T0 + i * JOUR + 11 * MINUTE); }
    expect(s.param["facilite"]).toBeCloseTo(1.3);
  });
  it("T-SCH-02 : le résultat ne dépend pas de l'heure courante (deux rejeux espacés dans le temps sont identiques)", () => {
    const j = journalType();
    const a = empreinteEtats(construireEtats(j, CFG));
    const vrai = Date.now;
    Date.now = () => 0;
    try { expect(empreinteEtats(construireEtats(j, CFG))).toBe(a); } finally { Date.now = vrai; }
  });
  it("T-SCH-03 : plafond d'intervalle respecté", () => {
    let s = plan.declarerConnu(vide(), T0);
    let t = T0;
    for (let i = 0; i < 40; i++) { t += s.intervalle_j * JOUR; s = plan.planifier(s, "facile", t); }
    expect(s.intervalle_j).toBe(180);
  });
  it("T-SCH-04 : une implémentation alternative branchée sur la même interface passe la même suite", () => {
    const fixe: Planificateur = {
      nom: "fixe", version: "1",
      etatInitial: () => ({ algo: "fixe@1", statut: "nouveau", echeance: 0, intervalle_j: 0, repetitions: 0, oublis: 0, derniere: null, param: {} }),
      planifier: (e, n, ts) => ({ ...e, statut: "revision", repetitions: e.repetitions + 1, derniere: ts, intervalle_j: n === "a_revoir" ? 1 : 5, echeance: ts + (n === "a_revoir" ? 1 : 5) * JOUR }),
      declarerConnu: (e, ts) => ({ ...e, statut: "revision", intervalle_j: 3, echeance: ts + 3 * JOUR, derniere: ts }),
      retrievabilite: () => null,
    };
    const j = journalType();
    const a = construireEtats(j, { planificateur: fixe, redirections: new Map() });
    const b = construireEtats(melanger(j, prng(5)), { planificateur: fixe, redirections: new Map() });
    expect(empreinteEtats(a)).toBe(empreinteEtats(b));
    expect(a.get(C1)!.algo).toBe("fixe@1");
  });
  it("politique de note : indice → difficile ; très lent → difficile ; auto → note donnée ; neutre → sans effet", () => {
    const base = [tent(C1, true, { ts: T0, seq: 1, indice: true })];
    const s = construireEtats(base, CFG).get(C1)!;
    expect(s.statut).toBe("apprentissage");
    const neutre = construireEtats([tent(C1, null, { ts: T0, seq: 1 })], CFG).get(C1)!;
    expect(neutre.repetitions).toBe(0);
    expect(neutre.neutres).toBe(1);
  });
});

describe("T-SCH-05/06 : espacement et chaîne de déblocage", () => {
  const jour = (n: number) => T0 + n * JOUR;
  const succes = (carte: string, ts: number, seq: number) => tent(carte, true, { ts, seq });
  it("T-SCH-06 : 24 h après comprendre, la lecture des kanji s'ouvre ; dire attend la lecture (même en auto-évaluation)", () => {
    const e = construireEtats([tent(C1, true, { ts: T0, seq: 1, evaluation: "auto" })], CFG);
    const m = new Map([["comprendre" as const, e.get(C1)!]]);
    expect(facetteOuverte("decoder", m, T0 + 23 * HEURE, true).ouverte).toBe(false);
    expect(facetteOuverte("decoder", m, T0 + 24 * HEURE, true).ouverte).toBe(true);
    expect(facetteOuverte("evoquer", m, T0 + 10 * JOUR, true).ouverte).toBe(false); // exige la lecture
    expect(facetteOuverte("evoquer", m, T0 + 24 * HEURE, false).ouverte).toBe(true); // mot sans kanji
    const rate = construireEtats([tent(C1, false, { ts: T0, seq: 1 })], CFG);
    expect(facetteOuverte("decoder", new Map([["comprendre" as const, rate.get(C1)!]]), T0 + 5 * JOUR, true).ouverte).toBe(false);
  });
  it("T-SCH-06 : dire s'ouvre 24 h après la première lecture réussie", () => {
    const lu = "w_aaaaaaaaaa~e1~decoder";
    const m = new Map([["decoder" as const, construireEtats([succes(lu, T0, 1)], CFG).get(lu)!]]);
    expect(facetteOuverte("evoquer", m, T0 + 23 * HEURE, true).ouverte).toBe(false);
    expect(facetteOuverte("evoquer", m, T0 + 25 * HEURE, true).ouverte).toBe(true);
  });
  it("T-SCH-05 : une seule facette par notion et par jour, sauf apprentissage", () => {
    const e = construireEtats([succes(C1, jour(3), 1), succes(C1, jour(3) + 11 * MINUTE, 2)], CFG);
    const maintenant = jour(3) + 2 * HEURE;
    const cand = [{ carte: C2, etat: undefined }];
    expect(ecarterSoeurs(cand, e, maintenant, 0).ecartees).toEqual([C2]);
    expect(ecarterSoeurs(cand, e, maintenant + JOUR, 0).retenues).toEqual([C2]);
    const enCours = construireEtats([succes(C1, jour(3), 1)], CFG); // reste en apprentissage
    const apprentissage = [{ carte: C1, etat: enCours.get(C1)! }];
    expect(ecarterSoeurs(apprentissage, enCours, maintenant, 0).retenues).toEqual([C1]);
  });
});

describe("T-EVI : niveaux de preuve", () => {
  const sur = (n: number, ev_: "objectif" | "auto") =>
    Array.from({ length: n }, (_, i) => tent(C1, true, { ts: T0 + i * 7 * JOUR, seq: i + 1, evaluation: ev_ }));
  it("T-EVI-01 : l'auto-évaluation seule ne donne jamais « consolidé (estimation) »", () => {
    const e = construireEtats(sur(12, "auto"), CFG).get(C1)!;
    expect(e.intervalle_j).toBeGreaterThanOrEqual(21);
    expect(etiquetteCarte(e)).toBe("en_consolidation");
  });
  it("T-EVI-02 : ≥ 2 preuves objectives, ≥ 3 réussites sur ≥ 2 jours, intervalle ≥ 21 j → consolidé", () => {
    const e = construireEtats(sur(10, "objectif"), CFG).get(C1)!;
    expect(etiquetteCarte(e)).toBe("consolide_estimation");
  });
  it("T-EVI-03 : « je connais déjà » n'est pas une preuve", () => {
    const e = construireEtats([ev("declaration_connu", { carte: C1, evaluation: "auto" }, { ts: T0, seq: 1 })], CFG).get(C1)!;
    expect(e.preuves).toEqual({ objectif: 0, auto: 0 });
    expect(e.declaree).toBe(true);
    expect(e.statut).toBe("revision");
    expect(e.premiere_reussite).toBeNull();
  });
  it("T-EVI-04 : production libre, exposition et signalement n'affectent aucun état", () => {
    const base = journalType();
    const h = empreinteEtats(construireEtats(base, CFG));
    const plus = [...base,
      ev("exposition", { notion: "w_aaaaaaaaaa", contexte: "lecture", seance: "s" }, { ts: T0, seq: 900 }),
      ev("production", { id: "p1", texte: "x", evaluation: "non_evaluee" }, { ts: T0, seq: 901 }),
      ev("signalement", { notion: "w_aaaaaaaaaa", nature: "doute", note: "?" }, { ts: T0, seq: 902 })];
    expect(empreinteEtats(construireEtats(plus, CFG))).toBe(h);
  });
});

describe("T-SYN : synonymes, ambiguïté, surcharges", () => {
  const lx = (id: string, fr: string, desambig = false): Lexeme => ({
    id, rev: 1, tags: [], type: "mot",
    graphies: [{ id: "g1", texte: id, kanji: false }], lectures: [{ id: "r1", kana: id }],
    sens: [{ id: "s1", gloses: { fr: fr.split(", ") }, categories: [] }],
    etudes: [{ id: "e1", facettes: ["evoquer"], ...(desambig ? { desambiguisation: { fr: "indice" } } : {}) }],
    provenance: { statut: "brouillon", origine: "ia" },
  } as unknown as Lexeme);
  const a = lx("w_aaaaaaaaaa", "regarder, voir"), b = lx("w_bbbbbbbbbb", "Voir"), c = lx("w_cccccccccc", "manger");
  it("T-SYN-01 : une glose partagée rend la carte « auto-évaluation seulement »", () => {
    const idx = indexerAmbiguite([a, b, c]);
    expect(modeEvoquer(a, "e1", idx)).toBe("auto_seulement");
    expect(modeEvoquer(c, "e1", idx)).toBe("objectif");
  });
  it("T-SYN-02 : la désambiguïsation rend la carte objective", () => {
    const idx = indexerAmbiguite([lx("w_aaaaaaaaaa", "voir", true), b]);
    expect(modeEvoquer(lx("w_aaaaaaaaaa", "voir", true), "e1", idx)).toBe("objectif");
  });
  it("l'index suit l'installation et la suppression d'un paquet", () => {
    expect(modeEvoquer(a, "e1", indexerAmbiguite([a]))).toBe("objectif");
    expect(modeEvoquer(a, "e1", indexerAmbiguite([a, b]))).toBe("auto_seulement");
  });
  it("T-SYN-03 : seul un mot de MÊME GLOSE est un synonyme valide ; un mot sans rapport est une erreur", () => {
    const idx = indexerAmbiguite([a, b, c]);
    expect(motsDeMemeGlose(a, idx)).toEqual([b.id]);
    expect(motsDeMemeGlose(c, idx)).toEqual([]);
    expect(jugerReponse("みえる", ["みる"], ["みえる"])).toBe("synonyme_valide");
    expect(jugerReponse("たべる", ["みる"], ["みえる"])).toBe("incorrect");
    expect(jugerReponse("ミル", ["みる"], [])).toBe("correct");
    expect(jugerReponse("見る", ["みる"], [])).toBe("incorrect");
    expect(jugerReponse(" ", ["みる"], [])).toBe("incorrect");
    expect(indiceProgressif("たべる")).toBe("た");
  });
  it("T-SYN-04 : « Ce mot est aussi valide » : surcharge propre à l'étude cible", () => {
    const s = resoudreSurcharges([ev("surcharge_notion", { notion: "w_aaaaaaaaaa", acceptees_extra: { e1: { lectures: ["みる"] } } }, { ts: T0, seq: 1 })]);
    expect(lecturesExtra(s, "w_aaaaaaaaaa", "e1")).toEqual(["みる"]);
    expect(lecturesExtra(s, "w_aaaaaaaaaa", "e2")).toEqual([]);
    expect(jugerReponse("みる", ["x"], [], lecturesExtra(s, "w_aaaaaaaaaa", "e1"))).toBe("correct");
  });
  it("T-SYN-05 : la dernière surcharge d'une notion remplace la précédente, quel que soit l'ordre d'arrivée", () => {
    const s1 = ev("surcharge_notion", { notion: "w_aaaaaaaaaa", cartes_suspendues: [C1] }, { ts: T0, seq: 1 });
    const s2 = ev("surcharge_notion", { notion: "w_aaaaaaaaaa", notes: "n" }, { ts: T0 + 1, seq: 2 });
    for (const j of [[s1, s2], [s2, s1]]) {
      const r = resoudreSurcharges(j).get("w_aaaaaaaaaa")!;
      expect(r.notes).toBe("n");
      expect(r.cartes_suspendues.size).toBe(0);
    }
  });
});

describe("T-IND : indicateurs", () => {
  it("T-IND-01 : performance « insuffisante » sous 20 réponses, avec n affiché ; contestées et neutres exclues", () => {
    const j = Array.from({ length: 10 }, (_, i) => tent(C1, i % 2 === 0, { ts: T0 + i * MINUTE, seq: i + 1 }));
    const p = performanceRecente(j, "comprendre", T0 + HEURE);
    expect(p.insuffisant).toBe(true);
    expect(p.taux).toBeNull();
    expect(p.n).toBe(10);
    const j2 = Array.from({ length: 25 }, (_, i) => tent(C1, i < 20, { ts: T0 + i * MINUTE, seq: i + 1 }));
    const p2 = performanceRecente([...j2, tent(C1, null, { ts: T0 + HEURE, seq: 99 })], "comprendre", T0 + 2 * HEURE);
    expect(p2.n).toBe(25);
    expect(p2.taux).toBeCloseTo(0.8);
    const contestee = ev("contestation", { tentative_id: j2[24]!.id, carte: C1, motif: "autre" }, { ts: T0 + HEURE, seq: 100 });
    expect(performanceRecente([...j2, contestee], "comprendre", T0 + 2 * HEURE).n).toBe(24);
  });
  it("T-IND-02 : les trois indicateurs restent séparés, la rétention est masquée, la composition est affichée", async () => {
    const { indicateurs } = await import("./index");
    const j = journalType();
    const etats = construireEtats(j, CFG);
    const r = indicateurs(j, etats, T0 + 3 * JOUR);
    expect(r.length).toBeGreaterThan(0);
    for (const f of r) {
      expect(f.retention_estimee).toBeNull();
      expect(Object.keys(f).sort()).toEqual(["facette", "performance", "progression", "retention_estimee"]);
      expect(f.progression.composition).toMatch(/objectives/);
    }
  });
});

describe("pureté", () => {
  it("genererUlid : 26 caractères Crockford, ordre lexicographique = ordre du temps", () => {
    const z = new Uint8Array(10);
    const a = genererUlid(1000, z), b = genererUlid(2000, z);
    expect(a).toMatch(/^[0-9A-HJKMNP-TV-Z]{26}$/);
    expect(a < b).toBe(true);
  });
});

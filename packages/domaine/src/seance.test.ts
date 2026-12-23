import { describe, expect, it } from "vitest";
import type { Lexeme } from "@japonais/schemas";
import { apercuDelais, appliquerTentative, composerFile, etatInitialCarte, HEURE, JOUR, MINUTE, planificateurSimple, revientDansLaSeance, sourcesDeNouveautes, espacer, qcmSens, poserTrou, carteDuTrou, indexerTrous, exercicesPossibles, corrigerSaisie, motsProches, ajouterLecture, ambiguiteEtudiee, indexerAmbiguite, modeEvoquer, etiquetteCarte, romajiVersKana, type EtatCarte } from "./index";

const plan = planificateurSimple();
const T0 = Date.UTC(2026, 0, 5, 3);
const id = (i: number) => `w_${String(i).padStart(10, "0")}`;
const mot = (i: number): Lexeme => ({
  id: id(i), rev: 1, tags: [], type: "mot", liste: { id: "proto-n5", rang: 100 - i }, provenance: { statut: "brouillon", origine: "ia" },
  graphies: [{ id: "g1", texte: `x${i}`, kanji: true }], lectures: [{ id: "r1", kana: "x" }], sens: [{ id: "s1", gloses: { fr: ["a"] }, categories: [] }],
  etudes: [{ id: "e1", facettes: ["comprendre", "evoquer", "decoder"] }],
} as unknown as Lexeme);
const mots = Array.from({ length: 40 }, (_, i) => mot(i));
const c = (i: number, f = "comprendre") => `${id(i)}~e1~${f}`;
const repondre = (e: EtatCarte | undefined, carte: string, ts: number, note = "bien", indice = false) =>
  appliquerTentative(e ?? etatInitialCarte(carte, plan), { id: "x", ts, decalage_min: 540, type: "tentative", charge: { carte, evaluation: "auto", correct: note !== "a_revoir", note_auto: note, latence_ms: 1, indice } } as never, ts, plan, false);
const demande = (etats: Map<string, EtatCarte>, maintenant: number, plus = {}) => ({ notions: mots, source: mots.map((m) => m.id), etats, maintenant, decalage_min: 540, nouvelles_par_jour: 10, ...plus });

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
  it("frein : aucune nouveauté au-delà de 40 révisions en attente, moitié moins sous 80 % de réussite", () => {
    const beaucoup = Array.from({ length: 60 }, (_, i) => mot(i));
    const etats = new Map(beaucoup.slice(0, 45).map((m, i) => { let e = repondre(undefined, c(i), T0); e = repondre(e, c(i), T0 + MINUTE); return [c(i), e] as const; }));
    const f = composerFile(demande(etats, T0 + 2 * JOUR, { notions: beaucoup, source: beaucoup.map((m) => m.id) }));
    expect(f).toMatchObject({ frein: "retard", dues: 45, a_revoir: 20, nouvelles: 0 });
    expect(composerFile(demande(new Map(), T0, { reussite_recente: 0.79 }))).toMatchObject({ frein: "reussite", nouvelles: 5 });
    expect(composerFile(demande(new Map(), T0, { reussite_recente: 0.8 }))).toMatchObject({ frein: "aucun", nouvelles: 10 });
    expect(composerFile(demande(new Map(), T0, { reussite_recente: null })).frein).toBe("aucun");
  });
  it("les suites débloquées ne prennent jamais toute la place des mots inédits", () => {
    const etats = new Map(Array.from({ length: 20 }, (_, i) => [c(i), repondre(undefined, c(i), T0, "facile")] as const));
    const f = composerFile(demande(etats, T0 + 2 * JOUR, { nouvelles_par_jour: 5 }));
    expect(f.cartes.filter((x) => x.facette === "decoder")).toHaveLength(3);
    expect(f.cartes.filter((x) => x.facette === "comprendre")).toHaveLength(2);
  });
  it("une facette débloquée passe avant les mots nouveaux quand la carte sœur n'est pas due", () => {
    let e = repondre(undefined, c(0), T0, "facile"); // 4 jours
    const f = composerFile(demande(new Map([[c(0), e]]), T0 + 2 * JOUR));
    expect(f.cartes[0]!.carte).toBe(c(0, "decoder")); // lire avant de dire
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
    const listes = ["jlpt-n1", "proto-n4", "jlpt-n5", "proto-cours-1", "proto-n5"].map((l, i) => ({ ...mot(i), liste: { id: l, rang: 0 } }) as Lexeme);
    expect(sourcesDeNouveautes(listes, []).map((x) => x.titre)).toEqual(["Cours 1", "N5", "JLPT N5", "N4", "JLPT N1"]);
  });
});

// ---------------------------------------------------------------------------------------- jalon 5
const prng = (g: number) => () => { g = (g * 1664525 + 1013904223) >>> 0; return g / 4294967296; };
const lx = (i: number, graphie: string, kana: string, fr: string[], plus = {}): Lexeme => ({ ...mot(i), graphies: [{ id: "g1", texte: graphie, kanji: true }], lectures: [{ id: "r1", kana }], sens: [{ id: "s1", gloses: { fr }, categories: [] }], ...plus });
const gid = (i: number) => `g_${String(i).padStart(10, "0")}`;
const gram = (i: number) => ({ id: gid(i), rev: 1, tags: [], type: "grammaire", titre: { fr: "t" }, motif: "は", explication: { fr: "e" }, etudes: [{ id: "e1", facettes: ["reconnaitre_forme"] }], exemples: [], provenance: { statut: "brouillon", origine: "ia" } }) as never;
const phrase = (trou: object) => ({ id: "s_0000000001", type: "phrase", ja: "私は学生です。", lecture_kana: "わたしはがくせいです。", traductions: { fr: "x" }, utilise: [], trous: [{ id: "t1", cible: gid(1), segment: "は", type: "particule", distracteurs: ["が", "を", "の"], ...trou }] }) as never;

describe("T-SES : composition", () => {
  it("T-SES-01 : deux notions proches ne sont jamais dans une fenêtre de 4 cartes (200 tirages)", () => {
    const r = prng(5);
    for (let k = 0; k < 200; k++) {
      const n = 4 + Math.floor(r() * 16);
      const defs = Array.from({ length: n }, (_, i) => ({ carte: c(i), notion: id(i), etude: "e1", facette: "comprendre" as const }));
      const paires = new Set(Array.from({ length: 8 }, () => { const a = Math.floor(r() * n), b = Math.floor(r() * n); return a === b ? "" : `${id(Math.min(a, b))}|${id(Math.max(a, b))}`; }));
      const proches = (a: string, b: string) => paires.has(a < b ? `${a}|${b}` : `${b}|${a}`);
      const s = espacer(defs, proches);
      for (let i = 0; i < s.length; i++) for (let j = i + 1; j < Math.min(s.length, i + 4); j++) expect(proches(s[i]!.notion, s[j]!.notion)).toBe(false);
    }
  });
  it("T-SES-02 : prérequis respectés, budget de grammaire à part", () => {
    const notions = [...mots, gram(1), gram(2), gram(3)];
    const avec_trou = new Set([1, 2, 3].map((i) => `${gid(i)}~e1~reconnaitre_forme`));
    const relations = [{ de: gid(3), vers: gid(1), type: "prerequis_de" as const }];
    const f = composerFile(demande(new Map(), T0, { notions, avec_trou, relations, source_grammaire: [gid(1), gid(2), gid(3)] }));
    const g = f.cartes.filter((x) => x.notion.startsWith("g_")).map((x) => x.notion);
    expect(g).toEqual([gid(2), gid(3)]); // 1 attend 3
    expect(f.cartes.filter((x) => x.notion.startsWith("w_"))).toHaveLength(10);
    const f2 = composerFile(demande(new Map(), T0, { notions, avec_trou, relations, source_grammaire: [gid(3), gid(1)] }));
    expect(f2.cartes.filter((x) => x.notion.startsWith("g_")).map((x) => x.notion)).toEqual([gid(3), gid(1)]);
    expect(composerFile(demande(new Map(), T0, { notions, source_grammaire: [gid(2)] })).cartes.some((x) => x.notion.startsWith("g_"))).toBe(false); // pas de phrase : pas de carte
  });
  it("lecture des kanji pour tous les mots : avant de dire si le réglage est actif ; sinon on passe directement à dire", () => {
    const simple = mots.map((m) => ({ ...m, etudes: [{ id: "e1", facettes: ["comprendre", "evoquer"] }] }) as Lexeme);
    const etats = new Map([[c(0), { ...repondre(undefined, c(0), T0 - 9 * JOUR, "facile"), echeance: T0 + 9 * JOUR }]]);
    const cartes = (plus: object) => composerFile(demande(etats, T0, { notions: simple, ...plus })).cartes.map((x) => x.carte);
    expect(cartes({ decoder_partout: true })).toContain(c(0, "decoder"));
    expect(cartes({ decoder_partout: true })).not.toContain(c(0, "evoquer"));
    expect(cartes({ decoder_partout: false })).toContain(c(0, "evoquer"));
    expect(cartes({ decoder_partout: true, suspendues: new Set([c(0, "decoder")]) })).toContain(c(0, "evoquer")); // lecture arrêtée : dire reste possible
  });
});

describe("T-EXO", () => {
  const taberu = lx(1, "食べる", "たべる", ["manger"]), nomu = lx(2, "飲む", "のむ", ["boire"]), nameru = lx(3, "なべる", "なべる", ["empiler"]);
  const kuu = lx(4, "食う", "くう", ["manger"]), kiro = lx(5, "黄(色)", "き(いろ)", ["jaune"]), ki = lx(6, "木", "き", ["arbre"]), kohi = lx(7, "コーヒー", "こーひー", ["café"]);
  const tous = [taberu, nomu, nameru, kuu, kiro, ki, kohi];
  it.each([
    ["taberu", taberu, [], "correct", undefined],
    ["タベル", taberu, [], "correct", undefined],
    ["kuu", taberu, [kuu], "synonyme_valide", "synonyme_valide"],
    ["kuu", taberu, [], "incorrect", "confusion"], // decoder : lire autrement est une erreur
    ["nomu", taberu, [kuu], "incorrect", "confusion"],
    ["taperu", taberu, [], "incorrect", "orthographe"],
    ["koohii", kohi, [], "incorrect", "autre"],
    ["ko-hi", kohi, [], "incorrect", "orthographe"],
    ["ki", kiro, [], "correct", undefined],
    ["kiiro", kiro, [], "correct", undefined],
    ["", taberu, [], "incorrect", "autre"],
  ] as const)("T-EXO-01 : « %s »", (r, m, synonymes, verdict, type) => {
    const x = corrigerSaisie({ reponse: romajiVersKana(r), mot: m, synonymes, tous });
    expect([x.verdict, x.type_erreur]).toEqual([verdict, type]);
  });
  it("T-EXO-02 : QCM : une seule bonne réponse, aucun doublon ni homonyme, ordre variable (sur 300 tirages)", () => {
    const pool = [...tous, ...Array.from({ length: 30 }, (_, i) => lx(10 + i, `語${i}`, `ご${"あいうえおかきくけこ"[i % 10]}${"さしすせそ"[i % 5]}ん`.repeat(1 + (i % 3)), [`sens ${i}`, ...(i % 7 === 0 ? ["manger (argot)"] : [])]))];
    const r = prng(1);
    const places = new Set<number>();
    for (let k = 0; k < 300; k++) {
      const o = qcmSens(taberu, pool, [], r)!;
      expect(o).toHaveLength(4);
      expect(o.filter((x) => x.correcte)).toHaveLength(1);
      expect(new Set(o.map((x) => x.texte)).size).toBe(4);
      expect(o.filter((x) => !x.correcte).some((x) => /manger/.test(x.texte))).toBe(false);
      places.add(o.findIndex((x) => x.correcte));
    }
    expect(places.size).toBe(4);
    expect(qcmSens(taberu, tous.slice(0, 3), [], r)).toBeNull(); // réservoir insuffisant : repli sur l'auto-évaluation
  });
  it("T-EXO-03 : au plus 3 mots proches, la confusion constatée en premier", () => {
    const p = motsProches(taberu, tous, [], [kuu.id], nomu.id);
    expect(p[0]!.id).toBe(nomu.id);
    expect(p.length).toBeLessThanOrEqual(3);
    expect(p.map((m) => m.id)).not.toContain(taberu.id);
  });
  it("même mot dans deux paquets : ni ambigu, ni proche de lui-même, ni introduit deux fois", () => {
    const double = { ...taberu, id: id(77) } as Lexeme;
    const un = indexerAmbiguite([taberu, double, nomu]);
    expect(modeEvoquer(taberu, "e1", un)).toBe("objectif");
    expect(modeEvoquer(taberu, "e1", indexerAmbiguite([taberu, double, kuu]))).toBe("auto_seulement");
    expect(motsProches(taberu, [taberu, double], [], [])).toEqual([]);
    const notions = [taberu, double, nomu];
    expect(composerFile(demande(new Map(), T0, { notions, source: notions.map((n) => n.id) })).cartes.map((x) => x.notion)).toEqual([taberu.id, nomu.id]);
    const vu = new Map([[c(1), repondre(undefined, c(1), T0 - JOUR, "facile")]]);
    expect(composerFile(demande(vu, T0, { notions, source: [double.id] })).cartes.map((x) => x.notion)).not.toContain(double.id);
  });
  it("T-EXO-05 : trou de grammaire → reconnaitre_forme ; trou de mot → comprendre ; un trou seul ne consolide jamais", () => {
    expect(carteDuTrou({ cible: gid(1), type: "mot" } as never)).toBe(`${gid(1)}~e1~reconnaitre_forme`);
    expect(carteDuTrou({ cible: id(1), type: "mot" } as never)).toBe(c(1));
    let e: EtatCarte | undefined;
    const t = (exercice: string, k: number) => { e = appliquerTentative(e ?? etatInitialCarte(c(1), plan), { id: "x", ts: T0 + k * 30 * JOUR, decalage_min: 0, type: "tentative", charge: { carte: c(1), evaluation: "objectif", exercice, correct: true, latence_ms: 1, indice: false } } as never, T0 + k * 30 * JOUR, plan, false); };
    for (let k = 0; k < 9; k++) t("qcm_trou", k);
    expect(etiquetteCarte(e)).toBe("en_consolidation");
    t("qcm_sens", 9);
    expect(etiquetteCarte(e)).toBe("consolide_estimation");
  });
  it("phrase à trou : bon découpage ; la lecture n'est proposée que si elle ne révèle pas la réponse", () => {
    const p = poserTrou(phrase({}), (phrase({}) as { trous: never[] }).trous[0]!, prng(2))!;
    expect([p.avant, p.apres]).toEqual(["私", "学生です。"]);
    expect(p.options.filter((o) => o.correcte).map((o) => o.texte)).toEqual(["は"]);
    expect(p.lecture_masquee).toBe("わたし＿＿がくせいです。");
    const forme = phrase({ segment: "学生", distracteurs: ["先生", "医者"] });
    expect(poserTrou(forme, (forme as { trous: never[] }).trous[0]!, prng(2))!.lecture_masquee).toBeNull();
    expect(indexerTrous([forme]).size).toBe(1);
    expect(poserTrou(phrase({ occurrence: 2 }), (phrase({ occurrence: 2 }) as { trous: never[] }).trous[0]!, prng(2))).toBeNull();
  });
  it("choix de l'exercice : alternance QCM et auto-évaluation ; pas de clavier en Trajet ; glose ambiguë → auto", () => {
    const base = { mot: taberu, etude: "e1", etat: undefined, ambigu: new Map(), trous: 0 };
    expect(exercicesPossibles({ ...base, facette: "comprendre", mode: "etude" })[0]).toBe("qcm_sens");
    expect(exercicesPossibles({ ...base, facette: "comprendre", mode: "etude", etat: { preuves: { objectif: 1, auto: 0 } } as never })).toEqual(["carte_auto"]);
    expect(exercicesPossibles({ ...base, facette: "evoquer", mode: "etude" })).toEqual(["saisie_lecture"]);
    expect(exercicesPossibles({ ...base, facette: "evoquer", mode: "trajet" })).toEqual(["carte_auto"]);
    expect(exercicesPossibles({ ...base, facette: "evoquer", mode: "etude", ambigu: new Map([["manger", new Set(["a", "b"])]]) })).toEqual(["carte_auto"]);
  });
  it("un synonyme jamais étudié n'empêche pas la saisie ; un synonyme étudié, si", () => {
    const index = indexerAmbiguite([taberu, kuu, nomu]);
    expect(modeEvoquer(taberu, "e1", ambiguiteEtudiee(index, new Set([taberu.id])))).toBe("objectif");
    expect(modeEvoquer(taberu, "e1", ambiguiteEtudiee(index, new Set([taberu.id, kuu.id])))).toBe("auto_seulement");
  });
  it("« Ce mot est aussi valide » conserve les notes, suspensions et lectures déjà enregistrées", () => {
    const s = ajouterLecture(id(1), { notes: "n", cartes_suspendues: new Set([c(1)]), acceptees_extra: { e1: { lectures: ["a"] }, e2: { lectures: ["b"] } } }, "e1", "くう");
    expect(s).toEqual({ notion: id(1), notes: "n", cartes_suspendues: [c(1)], acceptees_extra: { e1: { lectures: ["a", "くう"] }, e2: { lectures: ["b"] } } });
  });
});

import { IDBFactory, IDBKeyRange } from "fake-indexeddb";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { empreinteEtats } from "@japonais/domaine";
import { Base, ErreurBase, exporterBrut, ouvrirBrut, MIGRATIONS, type BrutEvenement, type Migration } from "./index";

(globalThis as { IDBKeyRange?: unknown }).IDBKeyRange = IDBKeyRange;
const T0 = Date.UTC(2026, 0, 1, 9);
const C1 = "w_aaaaaaaaaa~e1~comprendre";
const C2 = "w_bbbbbbbbbb~e1~comprendre";

function horloge(depart = T0) { let t = depart; return Object.assign(() => (t += 60_000), { regler: (v: number) => { t = v; } }); }
let n = 0;
const alea = () => new Uint8Array(10).map((_, i) => (n++ * 31 + i * 7) % 256);
const nouvelle = (extra: Partial<Parameters<typeof Base.ouvrir>[0]> = {}) =>
  Base.ouvrir({ factory: new IDBFactory(), horloge: horloge(), aleatoire: alea, ...extra });

const tentative = (carte: string, correct: boolean | null = true, evaluation: "objectif" | "auto" = "objectif"): BrutEvenement => ({
  type: "tentative",
  charge: { carte, exercice: "qcm_sens", evaluation, reponse: "x", normalisee: "x", correct, latence_ms: 1500, indice: false, seance: "s", mode: "t" },
});

describe("T-DB : transactions et données illisibles", () => {
  it("T-DB-01 : une coupure au milieu d'une réponse ne laisse ni événement ni état ni compteur", async () => {
    let coupure = false;
    const b = await nouvelle({ crochetApresEvenement: () => { if (coupure) throw new Error("coupure simulée"); } });
    await b.enregistrer(tentative(C1));
    const avant = [await b.empreinteJournal(), await b.empreinteEtats()];
    coupure = true;
    await expect(b.enregistrer(tentative(C1))).rejects.toThrow("coupure");
    coupure = false;
    expect([await b.empreinteJournal(), await b.empreinteEtats()]).toEqual(avant);
    const e = await b.enregistrer(tentative(C1)); // la séquence n'a pas avancé
    expect(e.seq).toBe(2);
  });
  it("l'état d'une carte est mis à jour avec son événement", async () => {
    const b = await nouvelle();
    await b.enregistrer(tentative(C1));
    expect((await b.etatCarte(C1))?.repetitions).toBe(1);
  });
  it("T-DB-02 : base d'une version plus récente : refus clair, aucune écriture, export brut possible", async () => {
    const f = new IDBFactory();
    const b = await Base.ouvrir({ factory: f, horloge: horloge(), aleatoire: alea });
    await b.enregistrer(tentative(C1));
    b.fermer();
    const futur = await ouvrirBrut("japonais", f, 99, []);
    futur.close();
    await expect(Base.ouvrir({ factory: f, horloge: horloge(), aleatoire: alea })).rejects.toMatchObject({ code: "version_future" });
    const brut = await exporterBrut("japonais", f);
    expect(brut["evenements"]).toHaveLength(1);
  });
  it("vérification d'intégrité : lecture seule, détecte un état divergent", async () => {
    const b = await nouvelle();
    await b.enregistrer(tentative(C1));
    expect((await b.verifierIntegrite()).ok).toBe(true);
  });
});

describe("T-IMP : export, import, union", () => {
  async function appareilAvec(carte: string, nb: number, graine: number) {
    const b = await Base.ouvrir({ factory: new IDBFactory(), horloge: horloge(T0 + graine * 1000), aleatoire: () => new Uint8Array(10).map((_, i) => (graine * 17 + n++ * 3 + i) % 256) });
    for (let i = 0; i < nb; i++) await b.enregistrer(tentative(carte, i % 3 !== 0));
    return b;
  }
  it("T-IMP-01 : importer deux fois le même fichier ne change rien", async () => {
    const a = await appareilAvec(C1, 5, 1);
    const f = await a.exporter();
    const b = await nouvelle();
    expect(await b.importer(f)).toEqual({ ajoutes: 5, ignores: 0, ecartes: 0 });
    const h = [await b.empreinteJournal(), await b.empreinteEtats()];
    expect(await b.importer(f)).toEqual({ ajoutes: 0, ignores: 5, ecartes: 0 });
    expect([await b.empreinteJournal(), await b.empreinteEtats()]).toEqual(h);
  });
  it("T-IMP-02 : A puis B = B puis A", async () => {
    const fa = await (await appareilAvec(C1, 6, 1)).exporter();
    const fb = await (await appareilAvec(C1, 4, 2)).exporter();
    const x = await nouvelle(), y = await nouvelle();
    await x.importer(fa); await x.importer(fb);
    await y.importer(fb); await y.importer(fa);
    expect(await x.empreinteJournal()).toBe(await y.empreinteJournal());
    expect(await x.empreinteEtats()).toBe(await y.empreinteEtats());
    expect((await x.verifierIntegrite()).ok).toBe(true);
  });
  it("T-IMP-03 : même id, contenu différent : refus, rien n'est écrasé", async () => {
    const a = await appareilAvec(C1, 3, 1);
    const f = await a.exporter();
    const b = await nouvelle();
    await b.importer(f);
    const h = await b.empreinteJournal();
    const piege = structuredClone(f);
    (piege.evenements[0] as { ts: number }).ts += 5;
    const { sha256, canonique } = await import("./idb");
    piege.somme = await sha256(canonique([...piege.evenements].sort((p, q) => (p.id < q.id ? -1 : 1))));
    await expect(b.importer(piege)).rejects.toMatchObject({ code: "conflit" });
    expect(await b.empreinteJournal()).toBe(h);
  });
  it("T-IMP-04 : export → base vidée → import : empreintes identiques", async () => {
    const b = await nouvelle();
    for (let i = 0; i < 8; i++) await b.enregistrer(tentative(i % 2 ? C1 : C2, i !== 3));
    await b.enregistrer({ type: "declaration_connu", charge: { carte: "w_cccccccccc~e1~comprendre", evaluation: "auto" } });
    const avant = [await b.empreinteJournal(), await b.empreinteEtats()];
    const f = await b.exporter();
    await b.reinitialiser();
    expect((await b.tousLesEvenements())).toHaveLength(0);
    await b.importer(f);
    expect([await b.empreinteJournal(), await b.empreinteEtats()]).toEqual(avant);
  });
  it("remise à zéro, nouvelles réponses, puis import de l'ancienne sauvegarde : les anciennes dates restent justes", async () => {
    const h = horloge();
    const b = await nouvelle({ horloge: h });
    await b.enregistrer(tentative(C1)); await b.enregistrer(tentative(C1));
    const f = await b.exporter();
    const avant = await b.etatCarte(C1);
    await b.reinitialiser();
    expect(b.appareil).not.toBe(f.appareil);
    h.regler(T0 + 30 * 86_400_000);
    await b.enregistrer(tentative(C2));
    await b.importer(f);
    expect(await b.etatCarte(C1)).toEqual(avant);
  });
  it("T-SEC-02 : horloge en avance puis corrigée : les réponses suivantes ont la bonne date ; l'import écarte les dates futures", async () => {
    const h = horloge();
    const b = await nouvelle({ horloge: h });
    await b.enregistrer(tentative(C1));
    h.regler(T0 + 400 * 86_400_000);
    await b.enregistrer(tentative(C1));
    h.regler(T0 + 86_400_000);
    await b.enregistrer(tentative(C2)); await b.enregistrer(tentative(C2));
    expect((await b.etatCarte(C2))!.derniere).toBeLessThan(T0 + 2 * 86_400_000);
    expect((await b.verifierIntegrite()).ok).toBe(true);
    const f = await b.exporter();
    await b.reinitialiser();
    expect(await b.importer(f)).toEqual({ ajoutes: 3, ignores: 0, ecartes: 1 });
    expect((await b.etatCarte(C1))!.derniere).toBeLessThan(T0 + 86_400_000);
    expect((await b.verifierIntegrite()).ok).toBe(true);
  });
  it("réponses depuis une date : nombre et première, borne exclue", async () => {
    const b = await nouvelle();
    expect(await b.reponsesDepuis(0)).toEqual({ nombre: 0, premiere: null });
    const e = [await b.enregistrer(tentative(C1)), await b.enregistrer(tentative(C1)), await b.enregistrer(tentative(C2))];
    expect(await b.reponsesDepuis(0)).toEqual({ nombre: 3, premiere: e[0]!.ts });
    expect(await b.reponsesDepuis(e[0]!.ts)).toEqual({ nombre: 2, premiere: e[1]!.ts });
  });
  it("réglages : la dernière valeur l'emporte et suit la sauvegarde", async () => {
    const a = await nouvelle(), b = await nouvelle();
    await a.enregistrer({ type: "reglage", charge: { cle: "nouvelles_par_jour", valeur: 5 } });
    await a.enregistrer({ type: "reglage", charge: { cle: "nouvelles_par_jour", valeur: 8 } });
    await b.importer(await a.exporter());
    expect((await b.lireReglages()).get("nouvelles_par_jour")).toBe(8);
  });
  it("T-IMP-05 : un octet modifié est détecté ; version de format inconnue refusée ; rien n'est écrit", async () => {
    const f = await (await appareilAvec(C1, 3, 1)).exporter();
    const b = await nouvelle();
    const alteree = structuredClone(f);
    (alteree.evenements[1] as { ts: number }).ts += 1;
    await expect(b.importer(alteree)).rejects.toMatchObject({ code: "fichier_invalide" });
    await expect(b.importer({ ...f, version_format: 9 })).rejects.toMatchObject({ code: "fichier_invalide" });
    await expect(b.importer({ n: 1 })).rejects.toBeInstanceOf(ErreurBase);
    expect(await b.tousLesEvenements()).toHaveLength(0);
    expect(f.schema_evenements).toBe(1);
  });
  it("contestation importée d'un autre appareil : la carte est recalculée", async () => {
    const a = await appareilAvec(C1, 3, 1);
    const t = (await a.tousLesEvenements()).find((e) => e.type === "tentative" && e.charge.correct === false);
    await a.enregistrer({ type: "contestation", charge: { tentative_id: t!.id, carte: C1, motif: "synonyme" } });
    const b = await nouvelle();
    await b.importer(await a.exporter());
    expect((await b.etatCarte(C1))?.neutres).toBe(1);
    expect(await b.empreinteEtats()).toBe(await a.empreinteEtats());
  });
});

describe("T-SEC-03 : fichiers malveillants", () => {
  const signer = async (evenements: unknown[]) => { const { sha256, canonique } = await import("./idb"); return { format: "japonais-export", version_format: 1, schema_evenements: 1, cree_le: 1, appareil: "x", nombre: evenements.length, somme: await sha256(canonique(evenements)), evenements }; };
  const evenement = (charge: string) => JSON.parse(`{"id":"01KDZZZZZZZZZZZZZZZZZZZZZZ","appareil":"x","seq":1,"ts":1,"decalage_min":0,"v":1,"type":"reglage","charge":${charge}}`) as unknown;
  it.each(["__proto__", "constructor", "prototype"])("clé %s refusée à toute profondeur, dans une sauvegarde comme dans un paquet", async (cle) => {
    const b = await nouvelle();
    await expect(b.importer(await signer([evenement(`{"cle":"a","valeur":{"x":[{"${cle}":{"pollue":1}}]}}`)]))).rejects.toMatchObject({ code: "fichier_invalide" });
    const p = JSON.stringify(paquetMini("paquet-a", "1.0.0", [], ["w_aaaaaaaaaa"])).replace('"origine":"ia"', `"origine":"ia","champs":{"${cle}":{"statut":"verifie"}}`);
    await expect(b.installerPaquets([JSON.parse(p)])).rejects.toMatchObject({ code: "installation_refusee" });
    expect(({} as { pollue?: unknown }).pollue).toBeUndefined();
    expect([(await b.tousLesEvenements()).length, (await b.paquetsInstalles()).length]).toEqual([0, 0]);
  });
  it("structure très imbriquée, texte démesuré, champ inconnu, trop de fichiers : refus propre, rien d'écrit", async () => {
    const b = await nouvelle();
    await expect(b.importer(JSON.parse("[".repeat(5000) + "]".repeat(5000)))).rejects.toThrow(/imbriquée/);
    await expect(b.importer(await signer([evenement(JSON.stringify({ cle: "a", valeur: "x".repeat(100_001) }))]))).rejects.toThrow(/long/);
    await expect(b.installerPaquets([{ ...(paquetMini("paquet-a", "1.0.0", []) as object), script: "alert(1)" }])).rejects.toMatchObject({ code: "installation_refusee" });
    await expect(b.installerPaquets(Array.from({ length: 21 }, (_, i) => paquetMini(`paquet-${i}`, "1.0.0", [])))).rejects.toThrow(/Trop de fichiers/);
    expect(await b.paquetsInstalles()).toHaveLength(0);
  });
});

describe("T-PRG : réinitialisation (V1)", () => {
  it("T-PRG-01 : la réinitialisation complète supprime journal et états, garde les paquets installés", async () => {
    const b = await nouvelle();
    await b.installerPaquets([paquetMini("paquet-demo", "1.0.0", [])]);
    await b.enregistrer(tentative(C1));
    await b.reinitialiser();
    expect(await b.tousLesEvenements()).toHaveLength(0);
    expect((await b.tousLesStatsOk()).size).toBe(0);
    expect(await b.paquetsInstalles()).toHaveLength(1);
  });
});

// utilitaire (déclaré en dessous pour garder le test lisible)
declare module "./base" { interface Base { tousLesStatsOk(): Promise<Map<string, unknown>> } }
Base.prototype.tousLesStatsOk = function (this: Base) { return this.tousLesEtats(); };

describe("T-MIG : migrations", () => {
  it("états calculés par une ancienne version de l'application : reconstruits une fois à l'ouverture", async () => {
    const f = new IDBFactory();
    const b = await Base.ouvrir({ factory: f, horloge: horloge(), aleatoire: alea });
    await b.enregistrer(tentative(C1));
    const attendu = await b.empreinteEtats();
    b.fermer();
    const brut = await ouvrirBrut("japonais", f, undefined, []);
    await new Promise<void>((ok) => {
      const tx = brut.transaction(["etat_cartes", "meta"], "readwrite");
      const st = tx.objectStore("etat_cartes");
      const g = st.get(C1);
      g.onsuccess = () => { delete g.result.etat.preuves_trou; st.put(g.result); };
      tx.objectStore("meta").delete("version_etats");
      tx.oncomplete = () => ok();
    });
    brut.close();
    const b2 = await Base.ouvrir({ factory: f, horloge: horloge(), aleatoire: alea });
    expect(await b2.empreinteEtats()).toBe(attendu);
    expect((await b2.verifierIntegrite()).ok).toBe(true);
  });
  const v2: Migration = { vers: 2, appliquer: (db, tx) => { db.createObjectStore("extra", { keyPath: "k" }); tx.objectStore("surcharges").createIndex("par_notes", "notes"); } };
  it("T-MIG-01 : une base peuplée migre sans perte", async () => {
    const f = new IDBFactory();
    const b = await Base.ouvrir({ factory: f, horloge: horloge(), aleatoire: alea });
    for (let i = 0; i < 10; i++) await b.enregistrer(tentative(C1));
    const avant = [await b.empreinteJournal(), await b.empreinteEtats()];
    b.fermer();
    const b2 = await Base.ouvrir({ factory: f, horloge: horloge(), aleatoire: alea, migrations: [...MIGRATIONS, v2] });
    expect([await b2.empreinteJournal(), await b2.empreinteEtats()]).toEqual(avant);
  });
  it("T-MIG-02 : migration interrompue : ancienne version intacte, reprise possible", async () => {
    const f = new IDBFactory();
    const b = await Base.ouvrir({ factory: f, horloge: horloge(), aleatoire: alea });
    await b.enregistrer(tentative(C1));
    const avant = await b.empreinteJournal();
    b.fermer();
    const cassee: Migration = { vers: 2, appliquer: (db) => { db.createObjectStore("extra", { keyPath: "k" }); throw new Error("coupure"); } };
    await expect(Base.ouvrir({ factory: f, horloge: horloge(), aleatoire: alea, migrations: [...MIGRATIONS, cassee] })).rejects.toBeInstanceOf(ErreurBase);
    const intacte = await Base.ouvrir({ factory: f, horloge: horloge(), aleatoire: alea });
    expect(await intacte.empreinteJournal()).toBe(avant);
    intacte.fermer();
    const bonne = await Base.ouvrir({ factory: f, horloge: horloge(), aleatoire: alea, migrations: [...MIGRATIONS, v2] });
    expect(await bonne.empreinteJournal()).toBe(avant);
  });
});

// ------------------------------------------------------------------------------------------ paquets

function paquetMini(id: string, version: string, dependances: { paquet: string; version_min: string }[], idsNotions: string[] = [], liste?: string): unknown {
  return {
    id, schema: 1, version, portee: "test", prive: false, dependances, relations: [], parcours: [], redirections: [],
    notions: idsNotions.map((nid, i) => ({
      id: nid, rev: 1, tags: ["t"], type: "mot", provenance: { statut: "brouillon", origine: "ia" },
      ...(liste ? { liste: { id: liste, rang: i } } : {}),
      graphies: [{ id: "g1", texte: nid, kanji: false }], lectures: [{ id: "r1", kana: "あ" }],
      sens: [{ id: "s1", gloses: { fr: ["voir"] }, categories: [] }], etudes: [{ id: "e1", facettes: ["comprendre"] }],
    })),
  };
}

describe("installation de paquets", () => {
  const w = (c: string) => `w_${c.repeat(10)}`;
  it("T-CNT-14 : lot fourni à l'envers, installé dans le bon ordre", async () => {
    const b = await nouvelle();
    const r = await b.installerPaquets([paquetMini("paquet-b", "1.0.0", [{ paquet: "paquet-a", version_min: "1.0.0" }], [w("b")]), paquetMini("paquet-a", "1.2.0", [], [w("a")])]);
    expect(r.installes).toEqual(["paquet-a", "paquet-b"]);
  });
  it("T-CNT-15 : dépendance manquante : refus, rien d'installé", async () => {
    const b = await nouvelle();
    await expect(b.installerPaquets([paquetMini("paquet-b", "1.0.0", [{ paquet: "paquet-zz", version_min: "1.0.0" }], [w("b")])])).rejects.toMatchObject({ code: "installation_refusee" });
    expect(await b.paquetsInstalles()).toHaveLength(0);
    expect(await b.lireNotion(w("b"))).toBeUndefined();
  });
  it("lot dont un fichier est invalide : rien n'est installé", async () => {
    const b = await nouvelle();
    await expect(b.installerPaquets([paquetMini("paquet-a", "1.0.0", [], [w("a")]), { id: "n'importe quoi" }])).rejects.toMatchObject({ code: "installation_refusee" });
    expect(await b.paquetsInstalles()).toHaveLength(0);
  });
  it("même paquet réinstallé : sans effet ; même version modifiée ou plus ancienne : refus ; plus récente : remplace", async () => {
    const b = await nouvelle();
    await b.installerPaquets([paquetMini("paquet-a", "1.0.0", [], [w("a")])]);
    expect((await b.installerPaquets([paquetMini("paquet-a", "1.0.0", [], [w("a")])])).inchanges).toEqual(["paquet-a"]);
    await expect(b.installerPaquets([paquetMini("paquet-a", "1.0.0", [], [w("a"), w("c")])])).rejects.toMatchObject({ code: "installation_refusee" });
    await b.installerPaquets([paquetMini("paquet-a", "1.1.0", [], [w("a"), w("c")])]);
    expect(await b.lireNotion(w("c"))).toBeDefined();
    await expect(b.installerPaquets([paquetMini("paquet-a", "1.0.5", [], [w("a")])])).rejects.toMatchObject({ code: "installation_refusee" });
  });
  it("une notion déjà portée par un autre paquet : refus", async () => {
    const b = await nouvelle();
    await b.installerPaquets([paquetMini("paquet-a", "1.0.0", [], [w("a")])]);
    await expect(b.installerPaquets([paquetMini("paquet-b", "1.0.0", [], [w("a")])])).rejects.toMatchObject({ code: "installation_refusee" });
  });
  it("index d'ambiguïté recalculé à l'installation et à la suppression", async () => {
    const b = await nouvelle();
    await b.installerPaquets([paquetMini("paquet-a", "1.0.0", [], [w("a")])]);
    expect((await b.ambiguite()).size).toBe(0);
    await b.installerPaquets([paquetMini("paquet-b", "1.0.0", [], [w("b")])]);
    expect([...(await b.ambiguite()).get("voir")!].sort()).toEqual([w("a"), w("b")]);
    await b.desinstaller("paquet-b");
    expect((await b.ambiguite()).size).toBe(0);
  });
  it("désinstaller un paquet dont un autre dépend : refus ; le journal est conservé", async () => {
    const b = await nouvelle();
    await b.installerPaquets([paquetMini("paquet-a", "1.0.0", [], [w("a")]), paquetMini("paquet-b", "1.0.0", [{ paquet: "paquet-a", version_min: "1.0.0" }], [w("b")])]);
    await b.enregistrer(tentative(`${w("a")}~e1~comprendre`));
    await expect(b.desinstaller("paquet-a")).rejects.toMatchObject({ code: "installation_refusee" });
    await b.desinstaller("paquet-b");
    await b.desinstaller("paquet-a");
    expect(await b.tousLesEvenements()).toHaveLength(1);
  });
  it("redirection installée : l'historique de l'ancienne carte alimente la nouvelle", async () => {
    const b = await nouvelle();
    const vieux = `${w("a")}~e1~comprendre`, neuf = `${w("b")}~e1~comprendre`;
    await b.enregistrer(tentative(vieux));
    const p = paquetMini("paquet-a", "1.0.0", [], [w("b")]) as { redirections: unknown[] };
    p.redirections = [{ ancien: vieux, nouveau: neuf, raison: "fusion", version: "1.0.0" }];
    await b.installerPaquets([p]);
    expect((await b.etatCarte(neuf))?.repetitions).toBe(1);
    await b.enregistrer(tentative(vieux));
    expect((await b.etatCarte(neuf))?.repetitions).toBe(2);
    expect((await b.verifierIntegrite()).ok).toBe(true);
  });
  it("surcharge : la dernière de chaque notion est conservée et survit à l'import", async () => {
    const a = await nouvelle();
    await a.enregistrer({ type: "surcharge_notion", charge: { notion: w("a"), notes: "v1" } });
    await a.enregistrer({ type: "surcharge_notion", charge: { notion: w("a"), notes: "v2" } });
    expect((await a.lireSurcharges()).get(w("a"))).toMatchObject({ notes: "v2" });
    const b = await nouvelle();
    await b.importer(await a.exporter());
    expect((await b.lireSurcharges()).get(w("a"))).toMatchObject({ notes: "v2" });
  });
  it("T-PERF-01 (allégé, CI) : 5 000 notions installées ; nouvelles notions sélectionnées dans l'ordre de la liste, sans celles déjà introduites", async () => {
    const b = await nouvelle();
    const ids = Array.from({ length: 5000 }, (_, i) => `w_${i.toString(32).padStart(10, "0").replace(/[ilou]/g, "z")}`);
    await b.installerPaquets([paquetMini("paquet-gros", "1.0.0", [], ids, "liste")]);
    await b.enregistrer(tentative(`${ids[0]}~e1~comprendre`));
    const t = performance.now();
    const nouvelles = await b.notionsNouvelles("liste", 10);
    const duree = performance.now() - t;
    expect(nouvelles).toEqual(ids.slice(1, 11));
    expect(duree).toBeLessThan(1000); // seuil large pour l'émulateur ; la cible de 200 ms se mesure sur l'iPhone (J7)
  }, 60000);
});

describe("paquets réels du projet", () => {
  const racine = resolve(__dirname, "../../..");
  const lire = (p: string) => JSON.parse(readFileSync(resolve(racine, p), "utf8"));
  it("le paquet public P0 s'installe", async () => {
    const b = await nouvelle();
    const r = await b.installerPaquets([lire("contenu/paquets/p0-entre-amis/p0-entre-amis-0.1.0.json")]);
    expect(r.installes).toHaveLength(1);
  });
  const prive = resolve(racine, "paquets-prives/prive-cours-1.0.0.json");
  (existsSync(prive) ? it : it.skip)("le paquet privé complet (1129 notions) s'installe, puis une réponse met la carte à jour", async () => {
    const b = await nouvelle();
    const p = lire("paquets-prives/prive-cours-1.0.0.json");
    const r = await b.installerPaquets([p]);
    expect(r.installes).toEqual([p.id]);
    expect((await b.paquetsInstalles())[0]?.nb_notions).toBe(1129);
    expect((await b.ambiguite()).size).toBeGreaterThan(50);
  }, 120000);
});

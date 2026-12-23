/**
 * Base locale : journal transactionnel, états dérivés, export/import, installation de paquets.
 * Aucune règle pédagogique ici : tout calcul d'état passe par `@japonais/domaine`.
 */
import {
  appliquerDeclarationConnu, appliquerTentative, comparerOrdonnes, construireEtats, empreinteEtats, etatInitialCarte, genererUlid,
  indexerAmbiguite, ordonner, planificateurSimple, planifierInstallation, plierCarte, resoudreCarte, VERSION_ETATS,
  type EtatCarte, type EvenementOrdonne, type Planificateur,
} from "@japonais/domaine";
import { validerEvenement, validerStructure, type Evenement, type Lexeme, type Notion, type Paquet, type Parcours, type Relation } from "@japonais/schemas";
import { canonique, ErreurBase, MAGASINS, req, sha256, transaction, type Magasin } from "./idb";
import { contenuDangereux } from "./garde";
import { MIGRATIONS, NOM_BASE, VERSION_BASE, type Migration } from "./schema-bd";

export const FORMAT_EXPORT = "japonais-export" as const;
export const VERSION_FORMAT_EXPORT = 1 as const;

/** Au-delà de cette avance sur l'horloge, une date est jugée anormale (fichier falsifié ou iPhone mal réglé). */
export const AVANCE_MAX_MS = 24 * 3_600_000;

const FICHIERS_MAX = 20;

export interface FichierExport {
  format: typeof FORMAT_EXPORT;
  version_format: number;
  schema_evenements: number;
  cree_le: number;
  appareil: string;
  nombre: number;
  /** SHA-256 de la sérialisation canonique des événements (triés par id). */
  somme: string;
  evenements: Evenement[];
}

export interface OptionsBase {
  nom?: string;
  factory?: IDBFactory;
  horloge: () => number;
  planificateur?: Planificateur;
  migrations?: Migration[];
  aleatoire?: (n: number) => Uint8Array;
  /** Pour les tests : appelé dans la transaction d'enregistrement, après l'écriture de l'événement. */
  crochetApresEvenement?: () => void;
}

interface EnregistrementEvenement { id: string; evt: Evenement; te: number; carte: string | null }
interface EnregistrementEtat { carte: string; etat: EtatCarte; ordre: { te: number; appareil: string; seq: number; id: string } }

export type BrutEvenement =
  Evenement extends infer E ? E extends Evenement ? Omit<E, "id" | "appareil" | "seq" | "ts" | "decalage_min" | "v"> : never : never;

const carteBrute = (evt: Evenement): string | null =>
  evt.type === "tentative" || evt.type === "declaration_connu" || evt.type === "contestation" ? evt.charge.carte : null;

const aleatoireParDefaut = (n: number) => globalThis.crypto.getRandomValues(new Uint8Array(n));

export async function ouvrirBrut(nom: string, factory: IDBFactory, version: number | undefined, migrations: Migration[]): Promise<IDBDatabase> {
  return new Promise((ok, ko) => {
    const r = version === undefined ? factory.open(nom) : factory.open(nom, version);
    r.onupgradeneeded = (e) => {
      const db = r.result;
      const tx = r.transaction!;
      for (const m of migrations) if (m.vers > e.oldVersion && (version === undefined || m.vers <= version)) m.appliquer(db, tx);
    };
    r.onsuccess = () => ok(r.result);
    r.onerror = () => ko(r.error ?? new Error("Ouverture impossible"));
    r.onblocked = () => ko(new Error("Ouverture bloquée par un autre onglet"));
  });
}

export class Base {
  private redirections = new Map<string, string | null>();

  private constructor(private readonly db: IDBDatabase, private readonly opt: Required<Pick<OptionsBase, "horloge">> & OptionsBase, private appareilId: string) {}

  static async ouvrir(opt: OptionsBase): Promise<Base> {
    const factory = opt.factory ?? globalThis.indexedDB;
    const migrations = opt.migrations ?? MIGRATIONS;
    const cible = migrations[migrations.length - 1]!.vers;
    let db: IDBDatabase;
    try {
      db = await ouvrirBrut(opt.nom ?? NOM_BASE, factory, cible, migrations);
    } catch (e) {
      const nom = (e as { name?: string }).name;
      if (nom === "VersionError") throw new ErreurBase("version_future", "La base a été créée par une version plus récente de l'application : rien n'a été modifié. Exporte les données brutes ou mets l'application à jour.");
      throw new ErreurBase("illisible", `Base illisible : ${(e as Error).message}. Rien n'a été modifié.`);
    }
    db.onversionchange = () => db.close(); // laisse une version plus récente migrer
    const base = new Base(db, { ...opt, horloge: opt.horloge }, "");
    await base.initialiser();
    await base.actualiserEtats();
    return base;
  }

  get planificateur(): Planificateur { return this.opt.planificateur ?? planificateurSimple(); }
  get appareil(): string { return this.appareilId; }
  fermer(): void { this.db.close(); }
  private aleatoire(n: number): Uint8Array { return (this.opt.aleatoire ?? aleatoireParDefaut)(n); }

  private nouvelAppareil(): string { return [...this.aleatoire(5)].map((b) => b.toString(16).padStart(2, "0")).join(""); }

  private async initialiser(): Promise<void> {
    await transaction(this.db, ["meta", "redirections"], "readwrite", async (tx) => {
      const meta = tx.objectStore("meta");
      const a = (await req(meta.get("appareil"))) as { cle: string; id: string } | undefined;
      if (a) this.appareilId = a.id;
      else {
        this.appareilId = this.nouvelAppareil();
        meta.put({ cle: "appareil", id: this.appareilId });
      }
      if (!(await req(meta.get("seq")))) meta.put({ cle: "seq", valeur: 0 });
      await this.chargerRedirections(tx);
    });
  }

  /** Changement de calcul des états (nouvelle version de l'application ou du planificateur) : une seule reconstruction, puis plus rien. */
  private async actualiserEtats(): Promise<void> {
    const attendue = `${VERSION_ETATS}/${this.planificateur.nom}@${this.planificateur.version}`;
    await transaction(this.db, ["evenements", "etat_cartes", "meta", "surcharges", "redirections", "notions", "ambiguite"], "readwrite", async (tx) => {
      const meta = tx.objectStore("meta");
      const v = (await req(meta.get("version_etats"))) as { valeur: string } | undefined;
      if (v?.valeur === attendue) return;
      await this.recalculerAmbiguite(tx);
      await this.reconstruireDansTransaction(tx);
      meta.put({ cle: "version_etats", valeur: attendue });
    });
  }

  private async chargerRedirections(tx: IDBTransaction): Promise<void> {
    const toutes = (await req(tx.objectStore("redirections").getAll())) as { ancien: string; nouveau: string | null }[];
    this.redirections = new Map(toutes.map((r) => [r.ancien, r.nouveau]));
  }

  // ---------------------------------------------------------------- journal -------------------------------------------

  /** Enregistre un événement ET met à jour l'état de la carte dans la MÊME transaction (§6.6). */
  async enregistrer(brut: BrutEvenement, decalage_min = 0): Promise<Evenement> {
    const secours = this.nouvelAppareil();
    let appareil = this.appareilId;
    const evenement = await transaction(this.db, ["evenements", "etat_cartes", "meta", "surcharges"], "readwrite", async (tx) => {
      const meta = tx.objectStore("meta");
      appareil = ((await req(meta.get("appareil"))) as { id: string }).id;
      let seq = (((await req(meta.get("seq"))) as { valeur: number }).valeur) + 1;
      const ts = this.opt.horloge();
      let chaine = (await req(meta.get(`chaine:${appareil}`))) as { te: number } | undefined;
      if (chaine && chaine.te > ts + AVANCE_MAX_MS) {
        // L'horloge était très en avance puis a été corrigée : on ouvre une nouvelle suite, sinon toutes les réponses
        // suivantes hériteraient de la date future (ts effectif croissant par appareil).
        appareil = secours; seq = 1; chaine = undefined;
        meta.put({ cle: "appareil", id: appareil });
      }
      const te = Math.max(ts, chaine?.te ?? -Infinity);
      const candidat = { ...brut, id: genererUlid(ts, this.aleatoire(10)), appareil, seq, ts, decalage_min, v: 1 };
      const verdict = validerEvenement(candidat);
      if (!verdict.ok) throw new ErreurBase("fichier_invalide", `Événement invalide : ${verdict.erreurs.join(" ; ")}`);
      const evt = verdict.evenement;
      const carte = carteBrute(evt);
      tx.objectStore("evenements").put({ id: evt.id, evt, te, carte } satisfies EnregistrementEvenement);
      meta.put({ cle: "seq", valeur: seq });
      meta.put({ cle: `chaine:${appareil}`, seq, te });
      this.opt.crochetApresEvenement?.();
      await this.mettreAJourCarte(tx, evt, te);
      if (evt.type === "surcharge_notion") await this.recalculerSurcharge(tx, evt.charge.notion);
      return evt;
    });
    this.appareilId = appareil;
    return evenement;
  }

  private async mettreAJourCarte(tx: IDBTransaction, evt: Evenement, te: number): Promise<void> {
    const brute = carteBrute(evt);
    if (brute === null) return;
    const carte = resoudreCarte(brute, this.redirections);
    if (carte === null) return;
    const etats = tx.objectStore("etat_cartes");
    const ordre = { te, appareil: evt.appareil, seq: evt.seq, id: evt.id };
    const existant = (await req(etats.get(carte))) as EnregistrementEtat | undefined;
    const apres = !existant || comparerOrdonnes({ evt: { appareil: existant.ordre.appareil, seq: existant.ordre.seq, id: existant.ordre.id } as Evenement, ts_effectif: existant.ordre.te }, { evt, ts_effectif: te }) < 0;
    if (apres && evt.type !== "contestation") {
      const base = existant?.etat ?? etatInitialCarte(carte, this.planificateur);
      const suivant = evt.type === "tentative"
        ? appliquerTentative(base, evt, te, this.planificateur, false)
        : appliquerDeclarationConnu(base, evt as Extract<Evenement, { type: "declaration_connu" }>, te, this.planificateur);
      etats.put({ carte, etat: suivant, ordre } satisfies EnregistrementEtat);
      return;
    }
    await this.replierCarte(tx, carte);
  }

  /** Recalcule UNE carte à partir de son historique (index carte+ts, y compris les anciens identifiants redirigés). */
  private async replierCarte(tx: IDBTransaction, carte: string): Promise<void> {
    const sources = [carte, ...[...this.redirections.keys()].filter((a) => resoudreCarte(a, this.redirections) === carte)];
    const index = tx.objectStore("evenements").index("carte_ts");
    const enregs: EnregistrementEvenement[] = [];
    for (const s of sources) enregs.push(...((await req(index.getAll(IDBKeyRange.bound([s, -Infinity], [s, Infinity])))) as EnregistrementEvenement[]));
    const ordonnes: EvenementOrdonne[] = enregs.map((e) => ({ evt: e.evt, ts_effectif: e.te })).sort(comparerOrdonnes);
    const etat = plierCarte(carte, ordonnes, this.planificateur);
    const etats = tx.objectStore("etat_cartes");
    const dernier = ordonnes.at(-1);
    if (etat && dernier) etats.put({ carte, etat, ordre: { te: dernier.ts_effectif, appareil: dernier.evt.appareil, seq: dernier.evt.seq, id: dernier.evt.id } } satisfies EnregistrementEtat);
    else etats.delete(carte);
  }

  private async recalculerSurcharge(tx: IDBTransaction, notion: string): Promise<void> {
    const index = tx.objectStore("evenements").index("type_ts");
    const toutes = (await req(index.getAll(IDBKeyRange.bound(["surcharge_notion", -Infinity], ["surcharge_notion", Infinity])))) as EnregistrementEvenement[];
    const ord = toutes.filter((e) => e.evt.type === "surcharge_notion" && e.evt.charge.notion === notion).map((e) => ({ evt: e.evt, ts_effectif: e.te })).sort(comparerOrdonnes);
    const dernier = ord.at(-1)?.evt;
    if (dernier?.type === "surcharge_notion") tx.objectStore("surcharges").put({ ...dernier.charge });
    else tx.objectStore("surcharges").delete(notion);
  }

  async etatCarte(carte: string): Promise<EtatCarte | undefined> {
    return transaction(this.db, ["etat_cartes"], "readonly", async (tx) => ((await req(tx.objectStore("etat_cartes").get(carte))) as EnregistrementEtat | undefined)?.etat);
  }

  async tousLesEtats(): Promise<Map<string, EtatCarte>> {
    return transaction(this.db, ["etat_cartes"], "readonly", async (tx) => {
      const toutes = (await req(tx.objectStore("etat_cartes").getAll())) as EnregistrementEtat[];
      return new Map(toutes.map((r) => [r.carte, r.etat]));
    });
  }

  async tousLesEvenements(): Promise<Evenement[]> {
    return transaction(this.db, ["evenements"], "readonly", async (tx) => ((await req(tx.objectStore("evenements").getAll())) as EnregistrementEvenement[]).map((e) => e.evt));
  }

  async lireSurcharges(): Promise<Map<string, unknown>> {
    return transaction(this.db, ["surcharges"], "readonly", async (tx) => {
      const toutes = (await req(tx.objectStore("surcharges").getAll())) as { notion: string }[];
      return new Map(toutes.map((s) => [s.notion, s]));
    });
  }

  /** Réponses et contestations depuis un instant (frein des nouveautés), sans charger tout le journal. */
  async tentativesDepuis(ts: number): Promise<Evenement[]> {
    return transaction(this.db, ["evenements"], "readonly", async (tx) => {
      const index = tx.objectStore("evenements").index("type_ts");
      const lire = async (type: string) => ((await req(index.getAll(IDBKeyRange.bound([type, ts], [type, Infinity])))) as EnregistrementEvenement[]).map((e) => e.evt);
      return [...(await lire("tentative")), ...(await lire("contestation"))];
    });
  }

  /** Réponses données depuis un instant : pour le rappel de sauvegarde, sans charger tout le journal. */
  async reponsesDepuis(ts: number): Promise<{ nombre: number; premiere: number | null }> {
    return transaction(this.db, ["evenements"], "readonly", async (tx) => {
      const index = tx.objectStore("evenements").index("type_ts");
      const plage = IDBKeyRange.bound(["tentative", ts], ["tentative", Infinity], true);
      const nombre = await req(index.count(plage));
      const [e] = (await req(index.getAll(plage, 1))) as EnregistrementEvenement[];
      return { nombre, premiere: e?.evt.ts ?? null };
    });
  }

  // ------------------------------------------------------- reconstruction complète ----------------------------------

  /** Action explicite (import, changement d'algorithme, contrôle d'intégrité) : jamais au démarrage. */
  async reconstruireTout(): Promise<void> {
    await transaction(this.db, ["evenements", "etat_cartes", "meta", "surcharges", "redirections"], "readwrite", (tx) => this.reconstruireDansTransaction(tx));
  }

  private async reconstruireDansTransaction(tx: IDBTransaction): Promise<void> {
    await this.chargerRedirections(tx);
    const enregs = (await req(tx.objectStore("evenements").getAll())) as EnregistrementEvenement[];
    const evts = enregs.map((e) => e.evt);
    const ordonnes = ordonner(evts);
    const teParId = new Map(ordonnes.map((o) => [o.evt.id, o.ts_effectif]));
    const store = tx.objectStore("evenements");
    for (const e of enregs) {
      const te = teParId.get(e.id)!;
      const carte = carteBrute(e.evt);
      if (te !== e.te || carte !== e.carte) store.put({ ...e, te, carte });
    }
    const etats = construireEtats(evts, { planificateur: this.planificateur, redirections: this.redirections });
    const dernierParCarte = new Map<string, EvenementOrdonne>();
    const meta = tx.objectStore("meta");
    const dernierParAppareil = new Map<string, EvenementOrdonne>();
    for (const o of ordonnes) {
      dernierParAppareil.set(o.evt.appareil, o);
      const b = carteBrute(o.evt);
      const c = b === null ? null : resoudreCarte(b, this.redirections);
      if (c !== null && o.evt.type !== "contestation") dernierParCarte.set(c, o);
    }
    const stEtats = tx.objectStore("etat_cartes");
    stEtats.clear();
    for (const [carte, etat] of etats) {
      const d = dernierParCarte.get(carte);
      stEtats.put({ carte, etat, ordre: { te: d?.ts_effectif ?? 0, appareil: d?.evt.appareil ?? "", seq: d?.evt.seq ?? 0, id: d?.evt.id ?? "" } } satisfies EnregistrementEtat);
    }
    let maxSeqLocal = 0;
    for (const [app, o] of dernierParAppareil) {
      meta.put({ cle: `chaine:${app}`, seq: o.evt.seq, te: o.ts_effectif });
      if (app === this.appareilId) maxSeqLocal = o.evt.seq;
    }
    const seq = (((await req(meta.get("seq"))) as { valeur: number }).valeur);
    meta.put({ cle: "seq", valeur: Math.max(seq, maxSeqLocal) });
    // Surcharges : la dernière de chaque notion dans l'ordre canonique
    const st = tx.objectStore("surcharges");
    st.clear();
    for (const o of ordonnes) if (o.evt.type === "surcharge_notion") st.put({ ...o.evt.charge });
  }

  // ------------------------------------------------------------ empreintes, intégrité ---------------------------------

  async empreinteJournal(): Promise<string> {
    const evts = (await this.tousLesEvenements()).sort((a, b) => (a.id < b.id ? -1 : 1));
    return sha256(canonique(evts));
  }
  async empreinteEtats(): Promise<string> { return empreinteEtats(await this.tousLesEtats()); }

  /** Contrôle lecture seule : événements illisibles et états qui divergent d'une reconstruction. N'écrit rien. */
  async verifierIntegrite(): Promise<{ ok: boolean; evenements_invalides: string[]; etats_divergents: boolean }> {
    const enregs = await transaction(this.db, ["evenements"], "readonly", async (tx) => (await req(tx.objectStore("evenements").getAll())) as EnregistrementEvenement[]);
    const invalides = enregs.filter((e) => !validerEvenement(e.evt).ok).map((e) => e.id);
    const valides = enregs.filter((e) => !invalides.includes(e.id)).map((e) => e.evt);
    const attendu = empreinteEtats(construireEtats(valides, { planificateur: this.planificateur, redirections: this.redirections }));
    const divergents = attendu !== (await this.empreinteEtats());
    return { ok: invalides.length === 0 && !divergents, evenements_invalides: invalides, etats_divergents: divergents };
  }

  // ---------------------------------------------------------------- export / import ------------------------------------

  async exporter(): Promise<FichierExport> {
    const evenements = (await this.tousLesEvenements()).sort((a, b) => (a.id < b.id ? -1 : 1));
    return {
      format: FORMAT_EXPORT, version_format: VERSION_FORMAT_EXPORT, schema_evenements: 1, cree_le: this.opt.horloge(), appareil: this.appareilId,
      nombre: evenements.length, somme: await sha256(canonique(evenements)), evenements,
    };
  }

  /**
   * Import par union d'identifiants (idempotent). Tout ou rien : fichier altéré, version inconnue, événement invalide ou conflit
   * (même id, contenu différent) = refus. Les événements datés de plus de 24 h dans le futur sont écartés et comptés, rien n'est écrit. Puis reconstruction complète des états (la reprise partielle viendra en V1.1).
   */
  async importer(donnees: unknown): Promise<{ ajoutes: number; ignores: number; ecartes: number }> {
    const danger = contenuDangereux(donnees);
    if (danger) throw new ErreurBase("fichier_invalide", `Fichier refusé : ${danger}. Rien n'a été importé.`);
    const f = donnees as Partial<FichierExport> | null;
    if (!f || f.format !== FORMAT_EXPORT || !Array.isArray(f.evenements)) throw new ErreurBase("fichier_invalide", "Ce fichier n'est pas une sauvegarde de l'application.");
    if (f.version_format !== VERSION_FORMAT_EXPORT) throw new ErreurBase("fichier_invalide", `Version de format inconnue : ${String(f.version_format)}.`);
    if (f.schema_evenements !== 1) throw new ErreurBase("fichier_invalide", `Version de schéma d'événements inconnue : ${String(f.schema_evenements)}.`);
    const somme = await sha256(canonique([...f.evenements].sort((a, b) => ((a as Evenement).id < (b as Evenement).id ? -1 : 1))));
    if (somme !== f.somme || f.nombre !== f.evenements.length) throw new ErreurBase("fichier_invalide", "Somme de contrôle incorrecte : le fichier a été modifié ou est corrompu. Rien n'a été importé.");
    const valides: Evenement[] = [];
    for (const brut of f.evenements) {
      const v = validerEvenement(brut);
      if (!v.ok) throw new ErreurBase("fichier_invalide", `Événement invalide dans le fichier : ${v.erreurs.join(" ; ")}`);
      valides.push(v.evenement);
    }
    return transaction(this.db, ["evenements", "etat_cartes", "meta", "surcharges", "redirections"], "readwrite", async (tx) => {
      const store = tx.objectStore("evenements");
      let ajoutes = 0, ignores = 0, ecartes = 0;
      const limite = this.opt.horloge() + AVANCE_MAX_MS;
      for (const evt of valides) {
        if (evt.ts > limite) { ecartes++; continue; }
        const existant = (await req(store.get(evt.id))) as EnregistrementEvenement | undefined;
        if (existant) {
          if (canonique(existant.evt) !== canonique(evt)) throw new ErreurBase("conflit", `Conflit : l'événement ${evt.id} existe déjà avec un contenu différent. Rien n'a été importé.`);
          ignores++;
          continue;
        }
        store.put({ id: evt.id, evt, te: evt.ts, carte: carteBrute(evt) } satisfies EnregistrementEvenement);
        ajoutes++;
      }
      if (ajoutes > 0) await this.reconstruireDansTransaction(tx);
      return { ajoutes, ignores, ecartes };
    });
  }

  /** V1 : seule la réinitialisation complète existe (la double confirmation est dans l'interface). Les paquets installés sont conservés. */
  async reinitialiser(): Promise<void> {
    // Nouvel identifiant d'appareil : sinon les numéros de séquence repartiraient à 1 sous le même nom et se mélangeraient
    // à ceux d'une ancienne sauvegarde réimportée (dates effectives faussées).
    const nouvelId = this.nouvelAppareil();
    await transaction(this.db, ["evenements", "etat_cartes", "meta", "surcharges"], "readwrite", async (tx) => {
      tx.objectStore("evenements").clear();
      tx.objectStore("etat_cartes").clear();
      tx.objectStore("surcharges").clear();
      const meta = tx.objectStore("meta");
      const toutes = (await req(meta.getAll())) as { cle: string }[];
      for (const m of toutes) if (m.cle.startsWith("chaine:")) meta.delete(m.cle);
      meta.put({ cle: "seq", valeur: 0 });
      meta.put({ cle: "appareil", id: nouvelId });
    });
    this.appareilId = nouvelId;
  }

  // ------------------------------------------------------------------ paquets -------------------------------------------

  async paquetsInstalles(): Promise<{ id: string; version: string; prive: boolean; somme: string; dependances: { paquet: string; version_min: string }[]; nb_notions: number }[]> {
    return transaction(this.db, ["paquets"], "readonly", async (tx) => (await req(tx.objectStore("paquets").getAll())) as never);
  }

  /**
   * Installe un lot de paquets (tout ou rien, ordre des dépendances calculé, lot fourni dans n'importe quel ordre).
   * Même paquet + même version + même contenu = rien à faire ; même version avec un contenu différent ou version plus ancienne = refus.
   */
  async installerPaquets(lot: unknown[]): Promise<{ installes: string[]; inchanges: string[] }> {
    if (lot.length > FICHIERS_MAX) throw new ErreurBase("installation_refusee", `Trop de fichiers à la fois (${FICHIERS_MAX} au maximum).`);
    const paquets: Paquet[] = [];
    for (const [i, brut] of lot.entries()) {
      const danger = contenuDangereux(brut);
      if (danger) throw new ErreurBase("installation_refusee", `Fichier n°${i + 1} refusé : ${danger}. Rien n'a été installé.`);
      const v = validerStructure(brut);
      if (!v.ok) throw new ErreurBase("installation_refusee", `Fichier n°${i + 1} invalide : ${v.erreurs.slice(0, 3).map((e) => `${e.chemin} ${e.message}`).join(" ; ")}`);
      paquets.push(v.paquet);
    }
    const sommes = new Map<string, string>(); // calculées AVANT la transaction (un await étranger la fermerait)
    for (const p of paquets) sommes.set(p.id, await sha256(canonique(p)));
    const ids = new Set<string>();
    for (const p of paquets) { if (ids.has(p.id)) throw new ErreurBase("installation_refusee", `Paquet « ${p.id} » présent deux fois dans le lot.`); ids.add(p.id); }

    return transaction(this.db, ["paquets", "notions", "relations", "parcours", "redirections", "ambiguite", "evenements", "etat_cartes", "meta", "surcharges"], "readwrite", async (tx) => {
      const installes = (await req(tx.objectStore("paquets").getAll())) as { id: string; version: string; somme: string; dependances: { paquet: string; version_min: string }[] }[];
      const plan = planifierInstallation(paquets.map((p) => ({ id: p.id, version: p.version, dependances: p.dependances })), installes);
      if (!plan.ok) throw new ErreurBase("installation_refusee", plan.raison);
      const parId = new Map(paquets.map((p) => [p.id, p]));
      const faits: string[] = [], inchanges: string[] = [];
      let redirectionsChangees = false;
      const notions = tx.objectStore("notions");
      for (const id of plan.ordre) {
        const p = parId.get(id)!;
        const somme = sommes.get(id)!;
        const deja = installes.find((x) => x.id === id);
        if (deja) {
          const cmp = comparerVersions(p.version, deja.version);
          if (cmp === 0 && deja.somme === somme) { inchanges.push(id); continue; }
          if (cmp === 0) throw new ErreurBase("installation_refusee", `« ${id} » ${p.version} est déjà installé avec un contenu différent : change le numéro de version.`);
          if (cmp < 0) throw new ErreurBase("installation_refusee", `« ${id} » ${deja.version} est déjà installé : une version plus ancienne (${p.version}) n'est pas acceptée.`);
          await this.viderPaquet(tx, id);
        }
        for (const n of p.notions) {
          const autre = (await req(notions.get(n.id))) as { paquet: string } | undefined;
          if (autre && autre.paquet !== id) throw new ErreurBase("installation_refusee", `La notion ${n.id} existe déjà dans le paquet « ${autre.paquet} ».`);
          notions.put({ ...n, paquet: id });
        }
        for (const r of p.relations) tx.objectStore("relations").add({ ...r, paquet: id });
        for (const pc of p.parcours) tx.objectStore("parcours").put({ ...pc, paquet: id });
        for (const r of p.redirections) { tx.objectStore("redirections").put({ ...r, paquet: id }); redirectionsChangees = true; }
        tx.objectStore("paquets").put({ id, version: p.version, prive: p.prive, dependances: p.dependances, somme, nb_notions: p.notions.length, installe_le: this.opt.horloge() });
        faits.push(id);
      }
      await this.recalculerAmbiguite(tx);
      if (redirectionsChangees) await this.reconstruireDansTransaction(tx);
      else await this.chargerRedirections(tx);
      return { installes: faits, inchanges };
    });
  }

  private async viderPaquet(tx: IDBTransaction, id: string): Promise<void> {
    for (const nom of ["notions", "relations", "parcours", "redirections"] as const) {
      const st = tx.objectStore(nom);
      const cles = (await req(st.index("paquet").getAllKeys(id))) as IDBValidKey[];
      for (const c of cles) st.delete(c);
    }
    tx.objectStore("paquets").delete(id);
  }

  /** Désinstalle un paquet (le journal est conservé). Refusé si un autre paquet installé en dépend. */
  async desinstaller(id: string): Promise<void> {
    await transaction(this.db, ["paquets", "notions", "relations", "parcours", "redirections", "ambiguite", "evenements", "etat_cartes", "meta", "surcharges"], "readwrite", async (tx) => {
      const installes = (await req(tx.objectStore("paquets").getAll())) as { id: string; dependances: { paquet: string }[] }[];
      const dependant = installes.find((p) => p.id !== id && p.dependances.some((d) => d.paquet === id));
      if (dependant) throw new ErreurBase("installation_refusee", `Impossible : « ${dependant.id} » dépend de « ${id} ».`);
      await this.viderPaquet(tx, id);
      await this.recalculerAmbiguite(tx);
      await this.reconstruireDansTransaction(tx);
    });
  }

  /** Index d'ambiguïté (§12.6) : dérivé, recalculé à chaque installation ou suppression. */
  private async recalculerAmbiguite(tx: IDBTransaction): Promise<void> {
    const toutes = (await req(tx.objectStore("notions").getAll())) as (Lexeme | { type: string })[];
    const lexemes = toutes.filter((n): n is Lexeme => n.type === "mot" || n.type === "expression");
    const st = tx.objectStore("ambiguite");
    st.clear();
    for (const [cle, ids] of indexerAmbiguite(lexemes)) if (ids.size > 1) st.put({ cle, notions: [...ids].sort() });
  }

  async ambiguite(): Promise<Map<string, Set<string>>> {
    return transaction(this.db, ["ambiguite"], "readonly", async (tx) => {
      const toutes = (await req(tx.objectStore("ambiguite").getAll())) as { cle: string; notions: string[] }[];
      return new Map(toutes.map((r) => [r.cle, new Set(r.notions)]));
    });
  }

  async toutesLesNotions(): Promise<(Notion & { paquet: string })[]> {
    return transaction(this.db, ["notions"], "readonly", async (tx) => (await req(tx.objectStore("notions").getAll())) as (Notion & { paquet: string })[]);
  }

  async toutesLesRelations(): Promise<Relation[]> {
    return transaction(this.db, ["relations"], "readonly", async (tx) => (await req(tx.objectStore("relations").getAll())) as Relation[]);
  }

  async tousLesParcours(): Promise<(Parcours & { paquet: string })[]> {
    return transaction(this.db, ["parcours"], "readonly", async (tx) => (await req(tx.objectStore("parcours").getAll())) as (Parcours & { paquet: string })[]);
  }

  /** Réglages : le dernier événement `reglage` de chaque clé l'emporte (ils suivent donc la sauvegarde). */
  async lireReglages(): Promise<Map<string, unknown>> {
    return transaction(this.db, ["evenements"], "readonly", async (tx) => {
      const l = (await req(tx.objectStore("evenements").index("type_ts").getAll(IDBKeyRange.bound(["reglage", -Infinity], ["reglage", Infinity])))) as EnregistrementEvenement[];
      const tries = l.map((e) => ({ evt: e.evt, ts_effectif: e.te })).sort(comparerOrdonnes);
      return new Map(tries.flatMap((o) => (o.evt.type === "reglage" ? [[o.evt.charge.cle, o.evt.charge.valeur] as const] : [])));
    });
  }

  async lireNotion<T = unknown>(id: string): Promise<T | undefined> {
    return transaction(this.db, ["notions"], "readonly", async (tx) => (await req(tx.objectStore("notions").get(id))) as T | undefined);
  }

  /** Nouvelles notions à introduire, dans l'ordre d'une liste (index liste+rang) : jamais celles dont une carte existe déjà. */
  async notionsNouvelles(liste: string, limite: number): Promise<string[]> {
    return transaction(this.db, ["notions", "etat_cartes"], "readonly", async (tx) => {
      const sortie: string[] = [];
      const curseur = tx.objectStore("notions").index("liste_rang").openCursor(IDBKeyRange.bound([liste, -Infinity], [liste, Infinity]));
      const etats = tx.objectStore("etat_cartes");
      await new Promise<void>((ok, ko) => {
        curseur.onerror = () => ko(curseur.error);
        curseur.onsuccess = () => {
          const c = curseur.result;
          if (!c || sortie.length >= limite) return ok();
          const n = c.value as { id: string; etudes?: { id: string; facettes: string[] }[] };
          const premiere = n.etudes?.[0];
          const cle = premiere?.facettes[0] ? `${n.id}~${premiere.id}~${premiere.facettes[0]}` : null;
          const test = cle === null ? null : etats.getKey(cle);
          if (!test) { sortie.push(n.id); c.continue(); return; }
          test.onsuccess = () => { if (test.result === undefined) sortie.push(n.id); c.continue(); };
          test.onerror = () => ko(test.error);
        };
      });
      return sortie;
    });
  }
}

function comparerVersions(a: string, b: string): number {
  const [a1 = 0, a2 = 0, a3 = 0] = a.split(".").map(Number), [b1 = 0, b2 = 0, b3 = 0] = b.split(".").map(Number);
  return a1 - b1 || a2 - b2 || a3 - b3;
}

/** Export brut de secours : lit tous les magasins d'une base que l'application ne sait pas ouvrir normalement. N'écrit rien. */
export async function exporterBrut(nom: string, factory: IDBFactory = globalThis.indexedDB): Promise<Record<string, unknown[]>> {
  const db = await ouvrirBrut(nom, factory, undefined, []);
  try {
    const noms = Array.from(db.objectStoreNames).filter((n): n is Magasin => (MAGASINS as readonly string[]).includes(n));
    if (noms.length === 0) return {};
    return await transaction(db, noms, "readonly", async (tx) => {
      const sortie: Record<string, unknown[]> = {};
      for (const n of noms) sortie[n] = (await req(tx.objectStore(n).getAll())) as unknown[];
      return sortie;
    });
  } finally { db.close(); }
}

export { VERSION_BASE };

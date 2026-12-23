/**
 * Schéma IndexedDB et migrations. Chaque migration porte une version cible ; elles s'exécutent dans la transaction
 * `versionchange` : si l'une échoue, TOUT est annulé et la base reste à l'ancienne version (T-MIG-02).
 */
import type { Magasin } from "./idb";

export const NOM_BASE = "japonais";
export type Migration = { vers: number; appliquer: (db: IDBDatabase, tx: IDBTransaction) => void };

const creer = (db: IDBDatabase, nom: Magasin, options: IDBObjectStoreParameters) => db.createObjectStore(nom, options);

export const MIGRATIONS: Migration[] = [
  {
    vers: 1,
    appliquer(db) {
      creer(db, "paquets", { keyPath: "id" });
      const n = creer(db, "notions", { keyPath: "id" });
      n.createIndex("type", "type");
      n.createIndex("tags", "tags", { multiEntry: true });
      n.createIndex("paquet", "paquet");
      n.createIndex("liste_rang", ["liste.id", "liste.rang"]);
      const r = creer(db, "relations", { autoIncrement: true });
      r.createIndex("de", "de"); r.createIndex("vers", "vers"); r.createIndex("paquet", "paquet");
      creer(db, "parcours", { keyPath: "id" }).createIndex("paquet", "paquet");
      creer(db, "redirections", { keyPath: "ancien" }).createIndex("paquet", "paquet");
      const e = creer(db, "evenements", { keyPath: "id" });
      e.createIndex("appareil_seq", ["evt.appareil", "evt.seq"]);
      e.createIndex("type_ts", ["evt.type", "evt.ts"]);
      e.createIndex("carte_ts", ["carte", "evt.ts"]);
      creer(db, "etat_cartes", { keyPath: "carte" });
      creer(db, "surcharges", { keyPath: "notion" });
      creer(db, "ambiguite", { keyPath: "cle" });
      creer(db, "meta", { keyPath: "cle" });
    },
  },
];

export const VERSION_BASE = MIGRATIONS[MIGRATIONS.length - 1]!.vers;

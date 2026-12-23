/** Petits utilitaires autour d'IndexedDB (seule couche du projet qui le connaît). */

export const MAGASINS = [
  "paquets", "notions", "relations", "parcours", "redirections", "evenements", "etat_cartes", "surcharges", "ambiguite", "meta",
] as const;
export type Magasin = (typeof MAGASINS)[number];

export class ErreurBase extends Error {
  constructor(public readonly code: "version_future" | "illisible" | "conflit" | "fichier_invalide" | "installation_refusee" | "echec_transaction", message: string) {
    super(message);
    this.name = "ErreurBase";
  }
}

export const req = <T,>(r: IDBRequest<T>): Promise<T> =>
  new Promise((ok, ko) => { r.onsuccess = () => ok(r.result); r.onerror = () => ko(r.error ?? new Error("Erreur IndexedDB")); });

export const finTransaction = (tx: IDBTransaction): Promise<void> =>
  new Promise((ok, ko) => {
    tx.oncomplete = () => ok();
    tx.onerror = () => ko(tx.error ?? new Error("Erreur de transaction"));
    tx.onabort = () => ko(tx.error ?? new Error("Transaction annulée"));
  });

/** Exécute `travail` dans une transaction ; toute exception l'annule entièrement (tout ou rien). */
export async function transaction<T>(db: IDBDatabase, magasins: readonly Magasin[], mode: IDBTransactionMode, travail: (tx: IDBTransaction) => Promise<T>): Promise<T> {
  const tx = db.transaction([...magasins], mode);
  const fini = finTransaction(tx);
  fini.catch(() => undefined); // évite un rejet non géré si on annule nous-mêmes
  try {
    const r = await travail(tx);
    await fini;
    return r;
  } catch (e) {
    try { tx.abort(); } catch { /* déjà terminée */ }
    throw e;
  }
}

/** Sérialisation canonique (clés triées) : sert aux sommes de contrôle et aux comparaisons de contenu. */
export function canonique(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(canonique).join(",")}]`;
  if (v && typeof v === "object") return `{${Object.keys(v).sort().filter((k) => (v as Record<string, unknown>)[k] !== undefined).map((k) => `${JSON.stringify(k)}:${canonique((v as Record<string, unknown>)[k])}`).join(",")}}`;
  return JSON.stringify(v) ?? "null";
}

export async function sha256(texte: string): Promise<string> {
  const buf = await globalThis.crypto.subtle.digest("SHA-256", new TextEncoder().encode(texte));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

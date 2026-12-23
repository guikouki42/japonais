/**
 * Installation de paquets : ordre des dépendances et refus d'un lot incomplet (§13.6, T-CNT-14/15).
 * Fonctions pures : l'écriture dans IndexedDB est faite plus tard par `donnees`.
 */
export interface ManifestePaquet {
  id: string;
  version: string;
  dependances: { paquet: string; version_min: string }[];
}

export type PlanInstallation =
  | { ok: true; ordre: string[] }
  | { ok: false; raison: string; paquet: string };

const analyser = (v: string): [number, number, number] => {
  const [a = 0, b = 0, c = 0] = v.split(".").map(Number);
  return [a, b, c];
};

/** Vrai si `installee` satisfait `minimale` : même version majeure et version supérieure ou égale. */
export function versionCompatible(installee: string, minimale: string): boolean {
  const [ma, mb, mc] = analyser(installee);
  const [na, nb, nc] = analyser(minimale);
  if (ma !== na) return false;
  return mb !== nb ? mb > nb : mc >= nc;
}

/** Trie le lot par dépendances. Tout ou rien : un seul problème refuse tout le lot. */
export function planifierInstallation(lot: ManifestePaquet[], installes: ManifestePaquet[]): PlanInstallation {
  const dansLot = new Map(lot.map((p) => [p.id, p]));
  const dejaInstalles = new Map(installes.map((p) => [p.id, p]));
  for (const p of lot) {
    for (const d of p.dependances) {
      const source = dansLot.get(d.paquet) ?? dejaInstalles.get(d.paquet);
      if (!source) return { ok: false, paquet: d.paquet, raison: `Dépendance manquante : « ${d.paquet} » (requise par « ${p.id} »).` };
      if (!versionCompatible(source.version, d.version_min)) {
        return { ok: false, paquet: d.paquet, raison: `Version insuffisante : « ${d.paquet} » ${source.version} (minimum ${d.version_min}, même version majeure, requis par « ${p.id} »).` };
      }
    }
  }
  const ordre: string[] = [];
  const etat = new Map<string, "en_cours" | "fait">();
  let cycle: string | null = null;
  const visiter = (id: string) => {
    if (etat.get(id) === "fait") return;
    if (etat.get(id) === "en_cours") { cycle = id; return; }
    etat.set(id, "en_cours");
    for (const d of dansLot.get(id)?.dependances ?? []) if (dansLot.has(d.paquet)) visiter(d.paquet);
    etat.set(id, "fait");
    ordre.push(id);
  };
  for (const p of lot) visiter(p.id);
  if (cycle) return { ok: false, paquet: cycle, raison: `Dépendances circulaires autour de « ${cycle} ».` };
  return { ok: true, ordre };
}

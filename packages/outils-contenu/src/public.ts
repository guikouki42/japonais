/** T-CNT-13 : le site publié ne doit contenir aucun paquet privé (D11). */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

export function trouverPaquetsPrives(dossier: string): string[] {
  const trouves: string[] = [];
  const parcourir = (d: string) => {
    for (const nom of readdirSync(d)) {
      const chemin = join(d, nom);
      if (statSync(chemin).isDirectory()) { parcourir(chemin); continue; }
      if (!/\.json$/i.test(nom)) continue;
      let contenu: unknown;
      try { contenu = JSON.parse(readFileSync(chemin, "utf8")); } catch { continue; }
      const o = contenu as { prive?: unknown; notions?: unknown; schema?: unknown };
      const ressembleAPaquet = typeof o === "object" && o !== null && Array.isArray(o.notions) && o.schema !== undefined;
      if (ressembleAPaquet && o.prive !== false) trouves.push(chemin); // privé OU non déclaré : refusé par prudence
    }
  };
  parcourir(dossier);
  return trouves;
}

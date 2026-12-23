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

const RE_NOTION = /(?<![A-Za-z0-9_])[wxgs]_[0-9abcdefghjkmnpqrstvwxyz]{10}(?![A-Za-z0-9_])/g;

/**
 * Contrôle du site CONSTRUIT : il ne contient que du code (D11), donc aucun identifiant de notion, dans aucun fichier texte
 * (un paquet importé dans le code finirait dans un `.js`, pas dans un `.json`).
 */
export function trouverContenuDeCours(dossier: string): string[] {
  const trouves = [...trouverPaquetsPrives(dossier)];
  const parcourir = (d: string) => {
    for (const nom of readdirSync(d)) {
      const chemin = join(d, nom);
      if (statSync(chemin).isDirectory()) { parcourir(chemin); continue; }
      if (/\.(png|ico|jpe?g|webp|woff2?)$/i.test(nom)) continue;
      const ids = new Set(readFileSync(chemin, "utf8").match(RE_NOTION) ?? []);
      if (ids.size > 0) trouves.push(`${chemin} (${ids.size} notion(s))`);
    }
  };
  parcourir(dossier);
  return trouves;
}

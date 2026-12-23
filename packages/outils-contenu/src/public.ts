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

/** Contrôle de la page construite : politique de sécurité présente, aucun script en ligne, aucune ressource d'un autre site. */
export function problemesDePage(html: string): string[] {
  const p: string[] = [];
  const csp = /<meta http-equiv="Content-Security-Policy" content="([^"]*)"/.exec(html)?.[1]?.replace(/&#39;/g, "'") ?? "";
  if (!csp) p.push("politique de sécurité (CSP) absente");
  for (const d of ["default-src 'none'", "script-src 'self'", "connect-src 'self'", "object-src 'none'", "base-uri 'none'", "form-action 'none'"]) if (csp && !csp.includes(d)) p.push(`CSP : « ${d} » manque`);
  if (/unsafe-|https?:|\*/.test(csp)) p.push("CSP trop permissive");
  if (csp && html.indexOf("Content-Security-Policy") > html.search(/<(script|link)\b/)) p.push("CSP placée après une ressource");
  if (/<script(?![^>]*\bsrc=)[^>]*>/.test(html)) p.push("script en ligne");
  if (/<(?:script|link|img|iframe)[^>]*(?:src|href)="(?:https?:)?\/\//.test(html)) p.push("ressource d'un autre site");
  if (/\son[a-z]+="/.test(html)) p.push("gestionnaire d'événement en ligne");
  return p;
}

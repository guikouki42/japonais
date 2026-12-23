// T-CNT-13 : ni le site publié (code seul, D11) ni le dépôt public ne contiennent de paquet privé.
import { describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { problemesDePage, trouverContenuDeCours, trouverPaquetsPrives } from "@japonais/outils-contenu";

describe("T-CNT-13 : aucun paquet privé dans le site", () => {
  it("apps/pwa/public", () => expect(trouverPaquetsPrives("apps/pwa/public")).toEqual([]));
  it("le contrôle du site construit repère un paquet, même caché dans un .js", () => {
    const d = mkdtempSync(join(tmpdir(), "site-"));
    writeFileSync(join(d, "a.js"), "const x=1;");
    expect(trouverContenuDeCours(d)).toEqual([]);
    writeFileSync(join(d, "a.js"), 'const p={id:"w_0123456789"};');
    expect(trouverContenuDeCours(d)).toHaveLength(1);
  });
});

const suivis = (): string[] | null => {
  if (!existsSync(".git")) return null; // copie décompressée d'un zip
  return execFileSync("git", ["ls-files", "-z"], { encoding: "utf8" }).split("\0").filter(Boolean);
};

describe("T-SEC-01 : aucun paquet privé suivi par Git", () => {
  const liste = suivis();
  it.skipIf(liste === null)("dépôt", () => {
    const fautifs = liste!.filter((f) => {
      if (f.startsWith("paquets-prives/")) return true;
      if (!f.endsWith(".json") || !existsSync(f)) return false;
      const o = JSON.parse(readFileSync(f, "utf8")) as { prive?: unknown; notions?: unknown; schema?: unknown };
      return Array.isArray(o.notions) && o.schema !== undefined && o.prive !== false;
    });
    expect(fautifs).toEqual([]);
  });
  it.skipIf(liste === null)("ni sauvegarde, ni clé, ni variable d'environnement, ni archive", () => {
    expect(liste!.filter((f) => /(^|\/)\.env|\.(pem|key|zip|p12)$|jmdict.*\.json$/i.test(f))).toEqual([]);
    expect(liste!.filter((f) => f.endsWith(".json") && existsSync(f) && /"format"\s*:\s*"japonais-export"/.test(readFileSync(f, "utf8")))).toEqual([]);
  });
});

describe("T-SEC-05 : page et code sans porte d'injection", () => {
  it("index.html porte une CSP stricte ; les affaiblissements sont détectés", () => {
    const html = readFileSync("apps/pwa/index.html", "utf8");
    expect(problemesDePage(html)).toEqual([]);
    expect(problemesDePage(html.replace("connect-src 'self'", "connect-src *"))).not.toEqual([]);
    expect(problemesDePage(html.replace("script-src 'self'", "script-src 'self' 'unsafe-inline'"))).not.toEqual([]);
    expect(problemesDePage(html.replace("</head>", "<script>alert(1)</script></head>"))).toContain("script en ligne");
    expect(problemesDePage(html.replace("</head>", '<script src="https://x.example/a.js"></script></head>'))).toContain("ressource d'un autre site");
  });
  it("aucune fonction dangereuse ni appel réseau dans le code de l'application", () => {
    const interdits = /dangerouslySetInnerHTML|\b(?:inner|outer)HTML\b|insertAdjacentHTML|document\.write|\beval\s*\(|new Function\s*\(|javascript:|srcdoc|\bfetch\s*\(|XMLHttpRequest|WebSocket|EventSource|sendBeacon|importScripts/;
    const parcourir = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? parcourir(join(d, e.name)) : /\.(ts|tsx)$/.test(e.name) && !/\.test\./.test(e.name) ? [join(d, e.name)] : []));
    const code = (f: string) => readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
    const fichiers = ["apps/pwa/src", "packages/domaine/src", "packages/donnees/src", "packages/schemas/src"].flatMap(parcourir);
    expect(fichiers.length).toBeGreaterThan(20);
    expect(fichiers.filter((f) => interdits.test(code(f)))).toEqual([]);
  });
});

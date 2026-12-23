// T-ARCH : règles de dépendance du §8.1 (domaine pur, IndexedDB confiné, pas d'horloge directe).
import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

function fichiers(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? fichiers(p) : /\.(ts|tsx)$/.test(p) && !p.endsWith(".test.ts") ? [p] : [];
  });
}
const lire = (p: string) => readFileSync(p, "utf8");
const sansCommentaires = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
const imports = (s: string) => [...sansCommentaires(s).matchAll(/(?:from\s+|import\s*\(?\s*|require\s*\(\s*)["']([^"']+)["']/g)].map((m) => m[1] as string);

describe("T-ARCH-01 : sens des dépendances", () => {
  it("schemas n'importe aucun autre paquet du projet", () => {
    for (const f of fichiers("packages/schemas/src")) {
      expect(imports(lire(f)).filter((i) => i.startsWith("@japonais/")), f).toEqual([]);
    }
  });
  it("domaine n'importe que schemas", () => {
    for (const f of fichiers("packages/domaine/src")) {
      expect(imports(lire(f)).filter((i) => i.startsWith("@japonais/") && i !== "@japonais/schemas"), f).toEqual([]);
    }
  });
  it("apps/pwa n'importe pas les outils de contenu (qui utilisent Node)", () => {
    for (const f of fichiers("apps/pwa/src")) {
      expect(imports(lire(f)).filter((i) => i.includes("outils-contenu")), f).toEqual([]);
    }
  });
  it("outils-contenu n'importe ni donnees ni apps/pwa", () => {
    for (const f of fichiers("packages/outils-contenu/src")) {
      expect(imports(lire(f)).filter((i) => i.includes("donnees") || i.includes("pwa")), f).toEqual([]);
    }
  });
  it("donnees n'importe pas apps/pwa", () => {
    for (const f of fichiers("packages/donnees/src")) {
      expect(imports(lire(f)).filter((i) => i.includes("pwa")), f).toEqual([]);
    }
  });
});

describe("T-ARCH-02 : domaine et schemas sans API de navigateur ni horloge directe", () => {
  const interdits = [/\bwindow\b/, /\bdocument\b/, /\bnavigator\b/, /\blocalStorage\b/, /\bindexedDB\b/, /\bDate\.now\s*\(/, /\bnew Date\s*\(\s*\)/, /\bMath\.random\s*\(/];
  for (const dir of ["packages/schemas/src", "packages/domaine/src"]) {
    it(dir, () => {
      for (const f of fichiers(dir)) {
        const code = sansCommentaires(lire(f));
        for (const re of interdits) expect(re.test(code), `${f} : ${re}`).toBe(false);
      }
    });
  }
});

describe("T-ARCH-03 : IndexedDB confiné à donnees", () => {
  it("aucun autre paquet ne cite indexedDB", () => {
    for (const dir of ["packages/schemas/src", "packages/domaine/src", "apps/pwa/src"]) {
      for (const f of fichiers(dir)) expect(/\bindexedDB\b/.test(sansCommentaires(lire(f))), f).toBe(false);
    }
  });
});

describe("T-ARCH-04 : noms de fichiers portables (Windows ne distingue pas la casse)", () => {
  it("aucun dossier ne contient deux fichiers qui ne diffèrent que par la casse", () => {
    const racines = ["packages", "apps", "tests", "docs"];
    const doublons: string[] = [];
    const parcourir = (dir: string) => {
      const noms = readdirSync(dir).filter((n) => n !== "node_modules" && n !== "dist");
      const vus = new Map<string, string>();
      for (const n of noms) {
        const k = n.toLowerCase();
        if (vus.has(k)) doublons.push(`${dir}: ${vus.get(k)} / ${n}`);
        vus.set(k, n);
        const p = join(dir, n);
        if (statSync(p).isDirectory()) parcourir(p);
      }
    };
    racines.forEach(parcourir);
    expect(doublons).toEqual([]);
  });
});

// T-CNT-13 : ni le site publié (code seul, D11) ni le dépôt public ne contiennent de paquet privé.
import { describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { trouverContenuDeCours, trouverPaquetsPrives } from "@japonais/outils-contenu";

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
});

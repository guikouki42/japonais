// Validation du contenu versionné (T-CI-01 : l'échec d'un paquet bloque la fusion).
import { describe, expect, it } from "vitest";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { validerStructure, type Paquet } from "@japonais/schemas";
import { construirePaquet, validerContenu } from "@japonais/outils-contenu";

const RACINE = "contenu/paquets";
const dossiers = existsSync(RACINE) ? readdirSync(RACINE) : [];

describe("paquets versionnés dans contenu/paquets", () => {
  it("il y en a au moins un", () => expect(dossiers.length).toBeGreaterThan(0));

  for (const d of dossiers) {
    const fichiers = readdirSync(join(RACINE, d)).filter((f) => /-\d+\.\d+\.\d+\.json$/.test(f));
    for (const f of fichiers) {
      describe(`${d}/${f}`, () => {
        const brut = JSON.parse(readFileSync(join(RACINE, d, f), "utf8")) as unknown;
        const s = validerStructure(brut);
        it("respecte la structure", () => expect(s.ok).toBe(true));
        if (!s.ok) return;
        const paquet: Paquet = s.paquet;
        it("passe la validation de contenu sans erreur", () => {
          const r = validerContenu(paquet);
          expect(r.erreurs.map((e) => `${e.code} ${e.chemin} ${e.message}`)).toEqual([]);
        });
        it("n'est pas privé (un paquet privé n'a rien à faire dans le dépôt)", () => expect(paquet.prive).toBe(false));
        it("se reconstruit à l'identique depuis sa source", () => {
          const source = JSON.parse(readFileSync(join(RACINE, d, "source.json"), "utf8")) as unknown;
          const ids = JSON.parse(readFileSync(join(RACINE, d, "ids.json"), "utf8")) as Record<string, string>;
          const r = construirePaquet(source, ids, new Set(Object.values(ids)));
          expect(r.nouveaux).toEqual([]);
          const rebuilt = validerStructure(r.donnees);
          expect(rebuilt.ok && JSON.stringify(rebuilt.paquet)).toBe(JSON.stringify(paquet));
        });
      });
    }
  }
});

describe("registre des identifiants", () => {
  it("contient tous les identifiants des paquets, sans doublon", () => {
    const registre = readFileSync("contenu/registre-ids.txt", "utf8").split(/\s+/).filter(Boolean);
    expect(new Set(registre).size).toBe(registre.length);
    for (const d of dossiers) {
      const ids = JSON.parse(readFileSync(join(RACINE, d, "ids.json"), "utf8")) as Record<string, string>;
      for (const id of Object.values(ids)) expect(registre, id).toContain(id);
    }
  });
});

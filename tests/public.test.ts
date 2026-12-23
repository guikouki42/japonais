// T-CNT-13 : le site publié (code seul, D11) ne contient aucun paquet privé.
import { describe, expect, it } from "vitest";
import { existsSync } from "node:fs";
import { trouverPaquetsPrives } from "@japonais/outils-contenu";

describe("T-CNT-13 : aucun paquet privé dans le site", () => {
  for (const dossier of ["apps/pwa/public", "apps/pwa/dist"]) {
    it(dossier, () => {
      if (!existsSync(dossier)) return; // dist n'existe qu'après une construction
      expect(trouverPaquetsPrives(dossier)).toEqual([]);
    });
  }
});

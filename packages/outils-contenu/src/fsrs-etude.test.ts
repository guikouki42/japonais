import { describe, expect, it } from "vitest";
import { comparer, planificateurFsrs, simuler } from "./fsrs-etude";
import { JOUR } from "@japonais/domaine";

const P = { cartes: 300, jours: 120, nouvelles_par_jour: 10, graine: 11, plafond_revisions_jour: 150 };

describe("étude FSRS (sans fuzz)", () => {
  it("déterminisme : mêmes entrées, mêmes sorties, deux fois", () => {
    expect(simuler(planificateurFsrs(), P)).toEqual(simuler(planificateurFsrs(), P));
  });
  it("sans fuzz : deux cartes identiques reçoivent exactement la même échéance", () => {
    const f = planificateurFsrs();
    const t = Date.UTC(2026, 0, 1);
    const a = f.planifier(f.planifier(f.etatInitial(), "bien", t), "bien", t + 20 * 60_000);
    const b = f.planifier(f.planifier(f.etatInitial(), "bien", t), "bien", t + 20 * 60_000);
    expect(a.echeance).toBe(b.echeance);
    expect(a.echeance).toBeGreaterThan(t + 20 * 60_000);
    expect(f.retrievabilite(a, a.echeance)).toBeLessThanOrEqual(1);
    expect(a.echeance - t).toBeGreaterThan(0.5 * JOUR);
  });
  it("les deux algorithmes terminent et produisent des mesures cohérentes", () => {
    for (const r of comparer(P)) {
      expect(r.revisions).toBeGreaterThan(0);
      expect(r.rappel_moyen).toBeGreaterThan(0.3);
      expect(r.rappel_moyen).toBeLessThanOrEqual(1);
    }
  });
});

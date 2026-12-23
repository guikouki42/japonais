import { describe, expect, it } from "vitest";
import { planifierInstallation, versionCompatible, type ManifestePaquet } from "./paquets";
import { decouperGloses, normaliserTexte, sansParentheses } from "./texte";

const p = (id: string, version: string, deps: [string, string][] = []): ManifestePaquet => ({ id, version, dependances: deps.map(([paquet, version_min]) => ({ paquet, version_min })) });

describe("T-CNT-14 : lot de paquets fourni dans le désordre", () => {
  it("installe la dépendance avant le paquet qui en dépend", () => {
    const r = planifierInstallation([p("entre-amis", "1.0.0", [["prive-cours", "1.0.0"]]), p("prive-cours", "1.0.1")], []);
    expect(r).toEqual({ ok: true, ordre: ["prive-cours", "entre-amis"] });
  });
  it("accepte une dépendance déjà installée", () => {
    expect(planifierInstallation([p("entre-amis", "1.0.0", [["prive-cours", "1.0.0"]])], [p("prive-cours", "1.2.0")]).ok).toBe(true);
  });
});

describe("T-CNT-15 : dépendance manquante ou insuffisante", () => {
  it("refuse le lot entier et nomme le paquet manquant", () => {
    const r = planifierInstallation([p("autre", "1.0.0"), p("entre-amis", "1.0.0", [["prive-cours", "1.0.0"]])], []);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.paquet).toBe("prive-cours");
  });
  it("refuse une version majeure différente ou trop ancienne", () => {
    expect(planifierInstallation([p("a", "1.0.0", [["b", "1.0.0"]])], [p("b", "2.0.0")]).ok).toBe(false);
    expect(planifierInstallation([p("a", "1.0.0", [["b", "1.2.0"]])], [p("b", "1.1.9")]).ok).toBe(false);
  });
  it("refuse les dépendances circulaires", () => {
    expect(planifierInstallation([p("a", "1.0.0", [["b", "1.0.0"]]), p("b", "1.0.0", [["a", "1.0.0"]])], []).ok).toBe(false);
  });
});

describe("version compatible (§13.3)", () => {
  it("même majeure, supérieure ou égale", () => {
    expect(versionCompatible("1.0.1", "1.0.0")).toBe(true);
    expect(versionCompatible("1.1.0", "1.0.9")).toBe(true);
    expect(versionCompatible("1.0.0", "1.0.1")).toBe(false);
    expect(versionCompatible("2.0.0", "1.0.0")).toBe(false);
  });
});

describe("texte", () => {
  it("normalise en NFKC, minuscules, sans ponctuation", () => {
    expect(normaliserTexte("ＡＢＣ  Têt-e !")).toBe("abc têt e");
  });
  it("retire les parenthèses", () => expect(sansParentheses("souris (informatique)")).toBe("souris"));
  it("découpe les gloses hors parenthèses", () => {
    expect(decouperGloses("glace, crème glacée ; sorbet (froid, sucré)")).toEqual(["glace", "crème glacée", "sorbet (froid, sucré)"]);
  });
});

import { beforeEach, describe, expect, it } from "vitest";

// Mini localStorage de test (l'environnement de test est Node, sans navigateur).
const mem = new Map<string, string>();
(globalThis as unknown as { localStorage: Storage }).localStorage = {
  getItem: (k: string) => mem.get(k) ?? null,
  setItem: (k: string, v: string) => void mem.set(k, v),
  removeItem: (k: string) => void mem.delete(k),
  clear: () => mem.clear(),
  key: () => null,
  length: 0,
};
const { ajouterErreur, lireJournal, viderJournal } = await import("./journal-erreurs");

describe("journal d'erreurs", () => {
  beforeEach(() => viderJournal());
  it("conserve au plus 50 entrées, les plus récentes", () => {
    for (let i = 0; i < 60; i++) ajouterErreur(`e${i}`, i);
    const j = lireJournal();
    expect(j).toHaveLength(50);
    expect(j[0]?.message).toBe("e10");
    expect(j.at(-1)?.message).toBe("e59");
  });
  it("tolère un contenu corrompu", () => {
    mem.set("japonais.journal-erreurs", "{pas du json");
    expect(lireJournal()).toEqual([]);
  });
});

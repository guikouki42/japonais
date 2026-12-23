import { describe, expect, it } from "vitest";
import { LIGNES, resultatEnTexte } from "./test-vocal";

describe("test vocal", () => {
  it("les lignes en hiragana n'ont plus aucun kanji", () => {
    const kana = LIGNES.filter((l) => l.id.endsWith("-kana"));
    expect(kana).toHaveLength(4);
    for (const l of kana) expect(l.texte).not.toMatch(/\p{Script=Han}/u);
    expect(new Set(LIGNES.map((l) => l.id)).size).toBe(LIGNES.length);
  });
  it("le résultat copié dit ce qui n'a pas été testé", () => {
    const t = resultatEnTexte({ avis: { courte: "correct" }, remarque: " trop vite " }, "Kyoko", "iPhone");
    expect(t).toContain("voix : Kyoko");
    expect(t).toContain("1. Phrase courte : correct");
    expect(t).toContain("2. Phrase longue : non testé");
    expect(t).toContain("Remarque : trop vite");
  });
});

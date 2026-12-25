import { describe, expect, it } from "vitest";
import { arrondirTrace, extraireTraits, kanjiJisNiveau1 } from "./traces";

describe("ordre des traits", () => {
  it("l'arrondi ne colle jamais deux nombres", () => {
    expect(arrondirTrace("M21.26,16c3.79,1.52,2.93-0.04,.28-.5")).toBe("M21.3,16c3.8,1.5,2.9-0,0.3-0.5");
  });
  it("garde l'ordre des tracés du fichier", () => {
    expect(extraireTraits('<g><path id="a-s1" kvg:type="x" d="M1,2"/><g><path id="a-s2" d="M3,4"/></g></g>')).toEqual(["M1,2", "M3,4"]);
  });
  it("2 965 kanji de premier niveau", () => { const l = kanjiJisNiveau1(); expect(l).toHaveLength(2965); expect(l).toContain("江"); });
});

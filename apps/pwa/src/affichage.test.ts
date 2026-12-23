import { describe, expect, it } from "vitest";
import { AFFICHAGE_DEFAUT, lireAffichage, pileDePolices } from "./affichage";

describe("réglages d'affichage", () => {
  it("lit un réglage valide et ignore ce qui est inconnu ou abîmé", () => {
    expect(lireAffichage('{"theme":"sombre","texte":"grand","japonais":"tres_grand","police":"scolaire"}')).toEqual({ theme: "sombre", texte: "grand", japonais: "tres_grand", police: "scolaire" });
    expect(lireAffichage('{"theme":"rose","texte":"énorme","police":"mincho"}')).toEqual({ ...AFFICHAGE_DEFAUT, police: "mincho" });
    for (const x of [null, "", "{oups", "null", "3", '{"police":"toString"}']) expect(lireAffichage(x)).toEqual(AFFICHAGE_DEFAUT);
  });
  it("chaque police garde la gothique en secours", () => expect(pileDePolices("mincho")).toMatch(/Mincho.*Hiragino Sans.*sans-serif$/));
});

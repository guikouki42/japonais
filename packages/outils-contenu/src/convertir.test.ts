import { describe, expect, it } from "vitest";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { convertirPrototype, extrairePrototype } from "./convertir-prototype";
import { idStable, nouvelId } from "./ids";
import { validerContenu } from "./valider";
import { trouverPaquetsPrives } from "./public";
import { RE_ID_NOTION } from "@japonais/schemas";

// Mini prototype : même format de données que le vrai fichier (jamais le vrai contenu).
const HTML = `<script>
const S={
k:{n:'Katakana',d:\`ドア|porte|door
アメリカ|États-Unis, Amérique|America\`},
v:{n:'Cours 1',d:\`青 / 青い|あお / あおい|bleu|blue
犬|いぬ|chien|dog
上|うえ|haut, dessus|up\`},
l:{n:'Kanji (cours 2)',d:\`胃|い|estomac|stomach\`},
n5:{n:'N5 (vocabulaire utile)',d:\`行く|いく / ゆく|aller|to go
足 / 脚|あし|pied, jambe|foot, leg
食べる|たべる|manger|to eat\`},
n4:{n:'N4 (sélection)',d:\`高い|たかい|haut, élevé ; cher|high, expensive\`}
};
const cards=[];
const G=[{"l": 1, "q": "私＿学生です。", "o": ["は", "が", "を", "の"], "a": 0, "t": "Je suis étudiant(e).", "w": "«は» marque le thème.", "k": "わたし＿がくせいです。"},{"l": 2, "q": "これはペン＿ペン＿です。", "o": ["の", "は", "を", "も"], "a": 0, "t": "Test.", "w": "Test.", "k": "これはぺん＿ぺん＿です。"}];
const VG={"行く|いく / ゆく": "i", "食べる|たべる": "2"};
</script>`;

describe("T-CNT-08 conversion du prototype", () => {
  const donnees = extrairePrototype(HTML);
  it("lit les données sans exécuter le code", () => {
    expect(Object.keys(donnees.series)).toEqual(["k", "v", "l", "n5", "n4"]);
    expect(donnees.grammaire).toHaveLength(2);
  });
  it("totalise les lignes sources et sépare les paires", () => {
    // La 2e question du fixture est volontairement mal formée : on la retire pour ce test.
    const d = { ...donnees, grammaire: donnees.grammaire.slice(0, 1) };
    const { paquet, rapport } = convertirPrototype(d);
    expect(rapport.lignes_source).toBe(2 + 3 + 1 + 3 + 1);
    expect(rapport.mots_issus_de_separation).toBe(1); // 青 / 青い
    expect(rapport.notions_mots).toBe(rapport.lignes_source + 1);
    expect(rapport.verbes_classes).toBe(2);
    expect(rapport.verbes_attendus).toBe(2);
    expect(paquet.notions.filter((n) => n.type === "grammaire")).toHaveLength(1);
  });
  it("applique les statuts du §7.2", () => {
    const { paquet } = convertirPrototype({ ...donnees, grammaire: donnees.grammaire.slice(0, 1) });
    const trouver = (t: string) => paquet.notions.find((n) => n.type === "mot" && n.graphies[0]?.texte === t)!;
    expect(trouver("ドア").provenance).toMatchObject({ origine: "cours_utilisateur", statut: "a_verifier" });
    const n5 = trouver("食べる").provenance;
    expect(n5).toMatchObject({ origine: "liste_publique", statut: "a_verifier" });
    expect(n5.champs?.["gloses.fr"]).toEqual({ statut: "brouillon", origine: "ia" });
    expect(n5.champs?.["morphologie"]).toEqual({ statut: "a_verifier", origine: "dictionnaire" });
    const g = paquet.notions.filter((n) => n.type === "grammaire" || n.type === "phrase");
    expect(g.every((n) => n.provenance.origine === "ia" && n.provenance.statut === "brouillon")).toBe(true);
  });
  it("produit un paquet privé valide, sans doublon, avec des identifiants stables", () => {
    const d = { ...donnees, grammaire: donnees.grammaire.slice(0, 1) };
    const a = convertirPrototype(d);
    const b = convertirPrototype(d);
    expect(a.paquet.prive).toBe(true);
    expect(validerContenu(a.paquet).ok).toBe(true);
    expect(new Set(a.paquet.notions.map((n) => n.id)).size).toBe(a.paquet.notions.length);
    expect(a.paquet.notions.map((n) => n.id)).toEqual(b.paquet.notions.map((n) => n.id));
    for (const n of a.paquet.notions) expect(n.id).toMatch(RE_ID_NOTION);
  });
  it("gère lectures multiples, graphies multiples et katakana", () => {
    const { paquet } = convertirPrototype({ ...donnees, grammaire: donnees.grammaire.slice(0, 1) });
    const mots = paquet.notions.flatMap((n) => (n.type === "mot" ? [n] : []));
    const iku = mots.find((m) => m.graphies[0]?.texte === "行く")!;
    expect(iku.lectures.map((l) => l.kana)).toEqual(["いく", "ゆく"]);
    expect(iku.morphologie?.classe).toBe("verbe_1");
    expect(iku.tags).toContain("forme_te_irreguliere");
    const ashi = mots.find((m) => m.graphies.some((g) => g.texte === "脚"))!;
    expect(ashi.graphies.map((g) => g.texte)).toEqual(["足", "脚"]);
    expect(mots.find((m) => m.graphies[0]?.texte === "ドア")!.lectures[0]?.kana).toBe("どあ");
    expect(mots.find((m) => m.graphies[0]?.texte === "青い")!.lectures[0]?.kana).toBe("あおい");
  });
  it("sépare correctement les gloses et met le trou de grammaire au bon endroit", () => {
    const { paquet } = convertirPrototype({ ...donnees, grammaire: donnees.grammaire.slice(0, 1) });
    const haut = paquet.notions.find((n) => n.type === "mot" && n.graphies[0]?.texte === "高い");
    expect(haut?.type === "mot" && haut.sens[0]?.gloses.fr).toEqual(["haut", "élevé", "cher"]);
    const ph = paquet.notions.find((n) => n.type === "phrase");
    expect(ph?.type === "phrase" && ph.ja).toBe("私は学生です。");
    expect(ph?.type === "phrase" && ph.trous?.[0]?.distracteurs).toEqual(["が", "を", "の"]);
  });
  it("refuse une question de grammaire mal formée", () => {
    expect(() => convertirPrototype(donnees)).toThrow(/mal formée/); // 2e question : deux « ＿ »
  });
});

describe("identifiants", () => {
  it("idStable : même clé, même identifiant ; clés différentes, identifiants différents", () => {
    expect(idStable("w", "a")).toBe(idStable("w", "a"));
    expect(idStable("w", "a")).not.toBe(idStable("w", "b"));
    expect(idStable("w", "a")).toMatch(RE_ID_NOTION);
  });
  it("nouvelId : n'émet jamais un identifiant déjà au registre", () => {
    const registre = new Set<string>();
    const fixes = [new Uint8Array(8), new Uint8Array(8), new Uint8Array(8).fill(7)];
    let i = 0;
    const premier = nouvelId("w", registre, () => fixes[i++]!);
    registre.add(premier);
    i = 0; // le générateur retombe d'abord sur le même identifiant
    const second = nouvelId("w", registre, () => fixes[i++ === 0 ? 0 : 2]!);
    expect(second).not.toBe(premier);
    expect(second).toMatch(RE_ID_NOTION);
  });
});

describe("T-CNT-13 aucun paquet privé dans le site publié", () => {
  const faux = (prive: boolean | undefined) => JSON.stringify({ id: "x", schema: 1, version: "1.0.0", notions: [], ...(prive === undefined ? {} : { prive }) });
  it("détecte un paquet privé ou non déclaré, même caché dans un sous-dossier", () => {
    const d = mkdtempSync(join(tmpdir(), "pub-"));
    mkdirSync(join(d, "data"));
    writeFileSync(join(d, "data", "prive.json"), faux(true));
    writeFileSync(join(d, "inconnu.json"), faux(undefined));
    writeFileSync(join(d, "public.json"), faux(false));
    writeFileSync(join(d, "manifest.webmanifest"), "{}");
    writeFileSync(join(d, "autre.json"), JSON.stringify({ a: 1 }));
    const t = trouverPaquetsPrives(d).map((c) => c.slice(d.length + 1).replace(/\\/g, "/")).sort();
    expect(t).toEqual(["data/prive.json", "inconnu.json"]);
  });
});

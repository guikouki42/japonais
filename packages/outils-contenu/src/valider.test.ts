import { describe, expect, it } from "vitest";
import { validerContenu } from "./valider";
import { grammaire, id, mot, paquet, phrase, provenanceOk } from "./fixtures";
import { validerStructure } from "@japonais/schemas";

const codes = (r: ReturnType<typeof validerContenu>, g: "erreurs" | "avertissements" | "infos" = "erreurs") => r[g].map((p) => p.code);

describe("structure", () => {
  it("refuse un champ inconnu et un identifiant mal formé", () => {
    const p = JSON.parse(JSON.stringify(paquet([mot(1, "犬", "いぬ", "chien")])));
    p.notions[0].graphie = "oups";
    p.notions[0].id = "w_ABC";
    const r = validerStructure(p);
    expect(r.ok).toBe(false);
  });
});

describe("T-CNT-01 identifiants uniques", () => {
  it("accepte un paquet sans doublon", () => {
    expect(validerContenu(paquet([mot(1, "犬", "いぬ", "chien"), mot(2, "猫", "ねこ", "chat")])).ok).toBe(true);
  });
  it("refuse un identifiant de notion en double", () => {
    const r = validerContenu(paquet([mot(1, "犬", "いぬ", "chien"), mot(1, "猫", "ねこ", "chat")]));
    expect(codes(r)).toContain("T-CNT-01");
  });
  it("refuse un identifiant déjà pris dans une dépendance", () => {
    const dep = paquet([mot(1, "犬", "いぬ", "chien")], { id: "dep" });
    const r = validerContenu(paquet([mot(1, "猫", "ねこ", "chat")]), { dependances: [dep] });
    expect(codes(r)).toContain("T-CNT-01");
  });
  it("refuse un identifiant local en double dans une notion", () => {
    const m = mot(1, "犬", "いぬ", "chien");
    m.graphies.push({ id: "g1", texte: "イヌ", kanji: false });
    expect(codes(validerContenu(paquet([m])))).toContain("T-CNT-01");
  });
});

describe("T-CNT-02 références valides", () => {
  it("refuse une phrase qui cite une notion inconnue", () => {
    const p = phrase(1, "犬です。", "いぬです。", [{ ref: id("w", 99), role: "mot" }]);
    expect(codes(validerContenu(paquet([p])))).toContain("T-CNT-02");
  });
  it("accepte une référence vers une dépendance", () => {
    const dep = paquet([mot(1, "犬", "いぬ", "chien")], { id: "dep" });
    const p = phrase(2, "犬です。", "いぬです。", [{ ref: id("w", 1), role: "mot" }]);
    expect(validerContenu(paquet([p], { dependances: [{ paquet: "dep", version_min: "1.0.0" }] }), { dependances: [dep] }).ok).toBe(true);
  });
  it("refuse une cible d'étude vers une graphie inexistante", () => {
    const m = mot(1, "犬", "いぬ", "chien");
    m.etudes[0]!.cible = { graphie: "g9" };
    expect(codes(validerContenu(paquet([m])))).toContain("T-CNT-02");
  });
  it("refuse une relation vers une notion inconnue et une redirection vers une carte inexistante", () => {
    const m = mot(1, "犬", "いぬ", "chien");
    const r = validerContenu(paquet([m], {
      relations: [{ de: m.id, vers: id("w", 77), type: "prerequis_de" }],
      redirections: [{ ancien: "x~e1~comprendre", nouveau: `${m.id}~e1~decoder`, raison: "test", version: "1.0.0" }],
    }));
    expect(codes(r).filter((c) => c === "T-CNT-02")).toHaveLength(2);
  });
});

describe("T-CNT-03 identifiants locaux non réutilisés", () => {
  it("refuse qu'un identifiant local change de sens entre deux versions", () => {
    const v1 = paquet([mot(1, "犬", "いぬ", "chien")]);
    const v2 = paquet([mot(1, "猫", "ねこ", "chat")], { version: "1.0.1" });
    expect(codes(validerContenu(v2, { precedente: v1 }))).toContain("T-CNT-03");
  });
  it("accepte une version qui garde le même sens", () => {
    const v1 = paquet([mot(1, "犬", "いぬ", "chien")]);
    const v2 = paquet([mot(1, "犬", "いぬ", "chien")], { version: "1.0.1" });
    expect(validerContenu(v2, { precedente: v1 }).ok).toBe(true);
  });
});

describe("T-CNT-04 règle de statut", () => {
  it("refuse une origine ia vérifiée sans enregistrement", () => {
    const m = mot(1, "犬", "いぬ", "chien", { provenance: { origine: "ia", statut: "verifie" } });
    expect(codes(validerContenu(paquet([m])))).toContain("T-CNT-04");
  });
  it("refuse un champ ia vérifié sans enregistrement", () => {
    const m = mot(1, "犬", "いぬ", "chien", { provenance: { origine: "humain", statut: "a_verifier", champs: { "gloses.fr": { statut: "verifie", origine: "ia" } } } });
    expect(codes(validerContenu(paquet([m])))).toContain("T-CNT-04");
  });
  it("accepte avec un enregistrement de vérification", () => {
    const m = mot(1, "犬", "いぬ", "chien", { provenance: { origine: "ia", statut: "verifie", verification: { methode: "source", reference: "JMdict", date: "2026-12-23" } } });
    expect(validerContenu(paquet([m])).ok).toBe(true);
  });
});

describe("T-CNT-05 ambiguïté des gloses", () => {
  it("déclare « auto seulement » une carte evoquer à glose partagée sans désambiguïsation", () => {
    const r = validerContenu(paquet([mot(1, "橋", "はし", "pont"), mot(2, "ブリッジ", "ぶりっじ", "pont (jeu de cartes)")]));
    expect(r.auto_seulement.map((x) => x.notion).sort()).toEqual([id("w", 1), id("w", 2)]);
  });
  it("n'y touche pas si une désambiguïsation est fournie", () => {
    const a = mot(1, "橋", "はし", "pont");
    a.etudes[0]!.desambiguisation = { fr: "construction au-dessus d'une rivière" };
    const r = validerContenu(paquet([a, mot(2, "ブリッジ", "ぶりっじ", "pont (jeu de cartes)")]));
    expect(r.auto_seulement.map((x) => x.notion)).toEqual([id("w", 2)]);
  });
  it("ne signale rien pour des gloses distinctes", () => {
    expect(validerContenu(paquet([mot(1, "犬", "いぬ", "chien"), mot(2, "猫", "ねこ", "chat")])).auto_seulement).toEqual([]);
  });
});

describe("T-CNT-06 règle decoder", () => {
  it("refuse decoder sur une graphie sans kanji", () => {
    const m = mot(1, "いぬ", "いぬ", "chien");
    m.etudes[0]!.facettes = ["comprendre", "decoder"];
    expect(codes(validerContenu(paquet([m])))).toContain("T-CNT-06");
  });
  it("refuse decoder sur une graphie en kana usuel ou rare", () => {
    for (const usage of ["kana_usuel", "rare"] as const) {
      const m = mot(1, "犬", "いぬ", "chien");
      m.graphies[0]!.usage = usage;
      m.etudes[0]!.facettes = ["decoder"];
      expect(codes(validerContenu(paquet([m])))).toContain("T-CNT-06");
    }
  });
  it("accepte decoder sur un kanji courant", () => {
    const m = mot(1, "犬", "いぬ", "chien");
    m.etudes[0]!.facettes = ["comprendre", "decoder"];
    expect(validerContenu(paquet([m])).ok).toBe(true);
  });
});

describe("T-CNT-07 quasi-doublons", () => {
  it("signale 足 et 足 / 脚 (même lecture, graphie commune)", () => {
    const a = mot(1, "足", "あし", "pied");
    const b = mot(2, "足", "あし", "jambe");
    b.graphies.push({ id: "g2", texte: "脚", kanji: true });
    const r = validerContenu(paquet([a, b]));
    expect(codes(r, "avertissements")).toContain("T-CNT-07");
  });
  it("ne signale pas deux homographes de lectures différentes", () => {
    const r = validerContenu(paquet([mot(1, "上", "うえ", "haut"), mot(2, "上", "じょう", "supérieur")]));
    expect(codes(r, "avertissements")).not.toContain("T-CNT-07");
  });
});

describe("T-CNT-09 / 09b phrases et unités", () => {
  const unite = (notions: string[], suivante: string[] = []) => [{ id: id("pc", 1), titre: "P", unites: [{ id: id("u", 1), titre: "U1", situation: "s", notions, objectifs: [] }, { id: id("u", 2), titre: "U2", situation: "s", notions: suivante, objectifs: [] }] }];
  it("accepte une phrase dont le focus est dans l'unité", () => {
    const w1 = mot(1, "犬", "いぬ", "chien");
    const p = phrase(10, "犬です。", "いぬです。", [{ ref: w1.id, role: "mot" }], { focus: [w1.id] });
    const r = validerContenu(paquet([w1, p], { parcours: unite([w1.id, p.id]) }));
    expect(r.ok).toBe(true);
  });
  it("refuse un focus appartenant à une unité postérieure", () => {
    const w1 = mot(1, "犬", "いぬ", "chien");
    const w3 = mot(3, "猫", "ねこ", "chat");
    const p = phrase(10, "犬と猫です。", "いぬとねこです。", [{ ref: w1.id, role: "mot" }, { ref: w3.id, role: "mot" }], { focus: [w3.id] });
    const r = validerContenu(paquet([w1, w3, p], { parcours: unite([w1.id, p.id], [w3.id]) }));
    expect(codes(r)).toContain("T-CNT-09b");
  });
  it("refuse une phrase d'unité sans focus", () => {
    const w1 = mot(1, "犬", "いぬ", "chien");
    const p = phrase(10, "犬です。", "いぬです。", [{ ref: w1.id, role: "mot" }]);
    expect(codes(validerContenu(paquet([w1, p], { parcours: unite([w1.id, p.id]) })))).toContain("T-CNT-09b");
  });
  it("n'exige rien d'une phrase de la liste libre, et avertit d'une référence hors parcours", () => {
    const w1 = mot(1, "犬", "いぬ", "chien");
    const w2 = mot(2, "猫", "ねこ", "chat");
    const libre = phrase(10, "犬です。", "いぬです。", [{ ref: w1.id, role: "mot" }]);
    expect(validerContenu(paquet([w1, libre])).ok).toBe(true);
    const p = phrase(11, "犬と猫です。", "いぬとねこです。", [{ ref: w1.id, role: "mot" }, { ref: w2.id, role: "mot" }], { focus: [w1.id] });
    const r = validerContenu(paquet([w1, w2, p], { parcours: unite([w1.id, p.id]) }));
    expect(r.ok).toBe(true);
    expect(codes(r, "avertissements")).toContain("T-CNT-09");
  });
});

describe("T-CNT-10 gloses", () => {
  it("refuse une glose vide", () => {
    expect(codes(validerContenu(paquet([mot(1, "犬", "いぬ", "")])))).toContain("T-CNT-10");
  });
  it("avertit si la parenthèse révèle la réponse", () => {
    expect(codes(validerContenu(paquet([mot(1, "ドア", "どあ", "porte (ドア)")])), "avertissements")).toContain("T-CNT-10");
    expect(codes(validerContenu(paquet([mot(1, "犬", "いぬ", "chien (animal)")])), "avertissements")).not.toContain("T-CNT-10");
  });
});

describe("T-CNT-11 / T-CNT-12 trous", () => {
  const w = mot(1, "犬", "いぬ", "chien");
  const g = grammaire(2, "は");
  const base = (trou: object, ja = "私は学生です。") => paquet([w, g, phrase(3, ja, "わたしはがくせいです。", [{ ref: g.id, role: "grammaire" }], { trous: [{ id: "t1", cible: g.id, segment: "は", type: "particule", distracteurs: ["が", "を"], ...trou }] as never })]);
  it("accepte un trou valide", () => expect(validerContenu(base({})).ok).toBe(true));
  it("refuse un segment absent de la phrase", () => expect(codes(validerContenu(base({ segment: "を" })))).toContain("T-CNT-11"));
  it("exige l'occurrence quand le segment se répète", () => {
    expect(codes(validerContenu(base({}, "これはペンは")))).toContain("T-CNT-11");
    expect(validerContenu(base({ occurrence: 2 }, "これはペンは")).ok).toBe(true);
    expect(codes(validerContenu(base({ occurrence: 3 }, "これはペンは")))).toContain("T-CNT-11");
  });
  it("refuse une cible absente de utilise", () => expect(codes(validerContenu(base({ cible: w.id })))).toContain("T-CNT-11"));
  it("refuse moins de 2 distracteurs, des doublons et un distracteur égal à la réponse", () => {
    expect(codes(validerContenu(base({ distracteurs: ["が"] })))).toContain("T-CNT-12");
    expect(codes(validerContenu(base({ distracteurs: ["が", "が"] })))).toContain("T-CNT-12");
    expect(codes(validerContenu(base({ distracteurs: ["は", "が"] })))).toContain("T-CNT-12");
  });
});

describe("provenance par défaut des fixtures", () => {
  it("est un contenu humain à vérifier", () => expect(provenanceOk.statut).toBe("a_verifier"));
});

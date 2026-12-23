/**
 * Convertisseur à usage unique : données du prototype (flashcards-japonais.html) → paquet privé.
 * Il lit uniquement des DONNÉES (listes de mots, QCM de grammaire, groupes verbaux) ; aucun code du prototype n'est repris.
 * Règles de provenance : §7.2 du document de synthèse.
 */
import { readFileSync } from "node:fs";
import { decouperGloses } from "@japonais/domaine";
import { type Etude, type Lexeme, type Notion, type Paquet, type Grammaire, type Phrase, type Trou, validerStructure } from "@japonais/schemas";
import { idStable } from "./ids";

export interface DonneesPrototype {
  series: Record<string, { nom: string; lignes: string[][] }>;
  grammaire: { l: number; q: string; o: string[]; a: number; t: string; w: string; k: string }[];
  groupes_verbaux: Record<string, string>;
}

export interface RapportConversion {
  lignes_source: number;
  par_serie: Record<string, number>;
  notions_mots: number;
  mots_issus_de_separation: number;
  verbes_classes: number;
  verbes_attendus: number;
  grammaire: number;
  phrases: number;
  notations_a_revoir: string[];
  table_ids: Record<string, string>;
}

// ---- lecture des données du prototype (sans exécuter son code) ---------------------------

export function extrairePrototype(html: string): DonneesPrototype {
  const debutS = html.indexOf("const S={");
  const finS = html.indexOf("const cards=[]");
  if (debutS < 0 || finS < 0) throw new Error("Données S introuvables dans le prototype");
  const series: DonneesPrototype["series"] = {};
  for (const m of html.slice(debutS, finS).matchAll(/(\w+):\{n:'([^']*)',d:`([^`]*)`\}/g)) {
    series[m[1]!] = { nom: m[2]!, lignes: m[3]!.split("\n").filter((l) => l.trim() !== "").map((l) => l.split("|")) };
  }
  const json = (nom: string, ouvrant: string, fermant: string) => {
    const d = html.indexOf(`const ${nom}=${ouvrant}`);
    if (d < 0) throw new Error(`Données ${nom} introuvables dans le prototype`);
    const debut = d + `const ${nom}=`.length;
    const fin = html.indexOf(`${fermant};`, debut);
    return JSON.parse(html.slice(debut, fin + 1)) as unknown;
  };
  return {
    series,
    grammaire: json("G", "[", "]") as DonneesPrototype["grammaire"],
    groupes_verbaux: json("VG", "{", "}") as Record<string, string>,
  };
}

export function lirePrototypeHtml(chemin: string): DonneesPrototype {
  return extrairePrototype(readFileSync(chemin, "utf8"));
}

// ---- conversion --------------------------------------------------------------------------

const LISTES: Record<string, { id: string; origine: "cours_utilisateur" | "liste_publique"; jlpt?: string }> = {
  k: { id: "proto-katakana", origine: "cours_utilisateur" },
  v: { id: "proto-cours-1", origine: "cours_utilisateur" },
  l: { id: "proto-kanji-cours-2", origine: "cours_utilisateur" },
  n5: { id: "proto-n5", origine: "liste_publique", jlpt: "N5" },
  n4: { id: "proto-n4", origine: "liste_publique", jlpt: "N4" },
};

const RE_KANJI = /[\u4E00-\u9FFF々]/;
const katakanaVersHiragana = (s: string) => s.replace(/[\u30A1-\u30F6]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));

const CLASSES: Record<string, string> = { "1": "verbe_1", "2": "verbe_2", "3": "verbe_irr", i: "verbe_1" };
const PARTICULES = new Set(["は", "が", "を", "の", "に", "で", "へ", "と", "も", "や", "か", "から", "まで", "より", "だけ", "ね", "よ", "でも", "ので", "のに", "ほど"]);
const FINALES_FORME = /(て|で|た|だ|ない|なかった|ます|ません|ました|ましょう|たい|ている|ています|てください|られる|れる|ば|たら|なければ)$/;

interface LigneNormalisee { serie: string; j: string; r: string; fr: string; en: string; rang: number }

function normaliserLignes(donnees: DonneesPrototype): LigneNormalisee[] {
  const sortie: LigneNormalisee[] = [];
  for (const serie of Object.keys(LISTES)) {
    const s = donnees.series[serie];
    if (!s) throw new Error(`Série absente du prototype : ${serie}`);
    s.lignes.forEach((l, i) => {
      if (serie === "k") sortie.push({ serie, j: l[0]!, r: katakanaVersHiragana(l[0]!), fr: l[1] ?? "", en: l[2] ?? "", rang: i });
      else sortie.push({ serie, j: l[0] || l[1]!, r: l[1]!, fr: l[2] ?? "", en: l[3] ?? "", rang: i });
    });
  }
  return sortie;
}

const decouper = (s: string) => s.split(" / ").map((x) => x.trim()).filter(Boolean);

export function convertirPrototype(donnees: DonneesPrototype): { paquet: Paquet; rapport: RapportConversion } {
  const lignes = normaliserLignes(donnees);
  const notions: Notion[] = [];
  const idsVus = new Map<string, string>();
  const tableIds: Record<string, string> = {};
  const aRevoir: string[] = [];
  let issusDeSeparation = 0;
  let verbesClasses = 0;
  const cleVerbesUtilisees = new Set<string>();

  const idUnique = (prefixe: string, cle: string) => {
    const id = idStable(prefixe, cle);
    const autre = idsVus.get(id);
    if (autre !== undefined && autre !== cle) throw new Error(`Collision d'identifiant entre « ${autre} » et « ${cle} »`);
    if (autre === cle) throw new Error(`Clé en double dans la source : ${cle}`);
    idsVus.set(id, cle);
    tableIds[cle] = id;
    return id;
  };

  const cmp = new Map<string, number>(); // rang par liste, après séparation
  for (const l of lignes) {
    const liste = LISTES[l.serie]!;
    const gs = decouper(l.j);
    const ls = decouper(l.r);
    // Paires « 青 / 青い|あお / あおい » : deux mots distincts ; sinon un seul mot à plusieurs graphies ou lectures.
    const paires = gs.length > 1 && ls.length === gs.length;
    const groupes = paires ? gs.map((g, i) => ({ gs: [g], ls: [ls[i]!] })) : [{ gs, ls }];
    if (paires) issusDeSeparation += groupes.length - 1;

    groupes.forEach((grp, idx) => {
      const cle = `proto|${l.serie}|${l.j}|${l.r}|${idx}`;
      const id = idUnique("w", cle);
      const rang = cmp.get(l.serie) ?? 0;
      cmp.set(l.serie, rang + 1);

      const classeBrute = donnees.groupes_verbaux[`${l.j}|${l.r}`] ?? donnees.groupes_verbaux[`${grp.gs[0]}|${grp.ls[0]}`];
      if (classeBrute !== undefined) { verbesClasses++; cleVerbesUtilisees.add(donnees.groupes_verbaux[`${l.j}|${l.r}`] !== undefined ? `${l.j}|${l.r}` : `${grp.gs[0]}|${grp.ls[0]}`); }

      const graphies = grp.gs.map((texte, i) => ({ id: `g${i + 1}`, texte, kanji: RE_KANJI.test(texte) }));
      const lectures = grp.ls.map((kana, i) => ({ id: `r${i + 1}`, kana }));
      if (graphies.some((g) => /[()（）]/.test(g.texte)) || lectures.some((x) => /[()（）]/.test(x.kana))) aRevoir.push(`${l.serie} « ${l.j} | ${l.r} » : notation entre parenthèses dans la graphie ou la lecture`);

      const etude: Etude = { id: "e1", cible: { graphie: "g1", lecture: "r1", sens: ["s1"] }, facettes: ["comprendre", "evoquer"] };
      const champs: Record<string, { statut: "brouillon" | "a_verifier" | "verifie"; origine?: "ia" | "dictionnaire" }> = {};
      if (liste.origine === "liste_publique") champs["gloses.fr"] = { statut: "brouillon", origine: "ia" };
      if (classeBrute !== undefined) champs["morphologie"] = { statut: "a_verifier", origine: "dictionnaire" };

      const sens = {
        id: "s1",
        gloses: { fr: decouperGloses(l.fr), ...(l.en ? { en: decouperGloses(l.en) } : {}) },
        categories: classeBrute !== undefined ? ["verbe"] : [],
      };
      const mot: Lexeme = {
        id, type: "mot", rev: 1,
        tags: [`serie:${l.serie}`, ...(classeBrute === "i" ? ["forme_te_irreguliere"] : [])],
        ...(liste.jlpt ? { niveau: { jlpt: liste.jlpt } } : {}),
        liste: { id: liste.id, rang },
        provenance: {
          origine: liste.origine, statut: "a_verifier",
          source: liste.origine === "cours_utilisateur" ? `Prototype, liste « ${donnees.series[l.serie]!.nom} » (notes de cours recopiées, non recoupées)` : "Prototype, liste N5/N4 (licence de redistribution non vérifiée : paquet privé uniquement)",
          ...(Object.keys(champs).length ? { champs } : {}),
        },
        graphies, lectures, sens: [sens],
        ...(classeBrute !== undefined ? { morphologie: { classe: CLASSES[classeBrute] ?? "verbe_1" } } : {}),
        ...(graphies.length > 1 || lectures.length > 1 ? { acceptees: { graphies: graphies.map((g) => g.id), lectures: lectures.map((x) => x.id) } } : {}),
        etudes: [etude],
      };
      notions.push(mot);
    });
  }

  // Grammaire : une notion + une phrase à trou par question du prototype.
  const compteurLecon = new Map<number, number>();
  donnees.grammaire.forEach((g, i) => {
    const marque = g.q.indexOf("＿");
    const reponse = g.o[g.a];
    if (marque < 0 || g.q.indexOf("＿", marque + 1) >= 0 || reponse === undefined || g.k.indexOf("＿") < 0) {
      throw new Error(`Question de grammaire ${i + 1} mal formée (un seul « ＿ » et une réponse valide sont attendus)`);
    }
    const ja = g.q.slice(0, marque) + reponse + g.q.slice(marque + 1);
    const kana = g.k.replace("＿", reponse);
    const positions: number[] = [];
    for (let p = ja.indexOf(reponse); p !== -1; p = ja.indexOf(reponse, p + 1)) positions.push(p);
    const occurrence = positions.filter((p) => p <= marque).length;
    const n = (compteurLecon.get(g.l) ?? 0) + 1;
    compteurLecon.set(g.l, n);

    const gId = idUnique("g", `proto|G|${i}`);
    const sId = idUnique("s", `proto|S|${i}`);
    const type: Trou["type"] = PARTICULES.has(reponse) ? "particule" : g.l >= 11 && FINALES_FORME.test(reponse) ? "forme" : "mot";
    const trou: Trou = {
      id: "t1", cible: gId, segment: reponse, ...(positions.length > 1 ? { occurrence } : {}),
      type, distracteurs: g.o.filter((_, k) => k !== g.a),
    };
    const prov = { origine: "ia" as const, statut: "brouillon" as const, source: "Prototype, QCM de grammaire (rédigé par une IA, non relu)" };
    const gram: Grammaire = {
      id: gId, type: "grammaire", rev: 1, tags: [`lecon:${g.l}`], provenance: prov,
      liste: { id: "proto-grammaire", rang: i },
      titre: { fr: `Leçon ${g.l}, point ${n}` }, motif: reponse, explication: { fr: g.w },
      etudes: [{ id: "e1", facettes: ["reconnaitre_forme"] }], exemples: [sId],
    };
    const ph: Phrase = {
      id: sId, type: "phrase", rev: 1, tags: [`lecon:${g.l}`], provenance: prov,
      liste: { id: "proto-grammaire", rang: i },
      ja, lecture_kana: kana, traductions: { fr: g.t },
      utilise: [{ ref: gId, role: "grammaire" }], cible: gId, trous: [trou],
    };
    notions.push(gram, ph);
  });

  const verbesAttendus = Object.keys(donnees.groupes_verbaux).length;
  const paquet: Paquet = {
    id: "prive-cours", schema: 1, version: "1.0.0",
    portee: "Données converties du prototype de flashcards (listes de cours, N5/N4, QCM de grammaire)",
    licence: "Usage personnel (contenu privé : ne pas redistribuer)",
    prive: true, dependances: [], notions, relations: [], parcours: [], redirections: [],
  };
  const verifie = validerStructure(paquet);
  if (!verifie.ok) throw new Error("Paquet converti invalide : " + JSON.stringify(verifie.erreurs.slice(0, 5)));

  const parSerie: Record<string, number> = {};
  for (const l of lignes) parSerie[l.serie] = (parSerie[l.serie] ?? 0) + 1;
  return {
    paquet: verifie.paquet,
    rapport: {
      lignes_source: lignes.length, par_serie: parSerie,
      notions_mots: notions.filter((x) => x.type === "mot").length,
      mots_issus_de_separation: issusDeSeparation,
      verbes_classes: cleVerbesUtilisees.size, verbes_attendus: verbesAttendus,
      grammaire: notions.filter((x) => x.type === "grammaire").length,
      phrases: notions.filter((x) => x.type === "phrase").length,
      notations_a_revoir: aRevoir, table_ids: tableIds,
    },
  };
}

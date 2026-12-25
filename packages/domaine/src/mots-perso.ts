/**
 * Mots ajoutés par l'utilisateur. Ils vivent dans le journal (réglage `mot_perso:<id>`), donc dans la sauvegarde,
 * et deviennent des mots ordinaires à la lecture. Aucun paquet n'est modifié.
 */
import { ALPHABET_BASE32, RE_ID_NOTION, type Lexeme } from "@japonais/schemas";
import { romajiVersKana, saisieInvalide } from "./kana";
import { cleLecture, cleMot } from "./synonymes";
import { decouperGloses, normaliserTexte } from "./texte";

export const CLE_MOT_PERSO = "mot_perso:";
export interface MotPerso { ecriture: string; lecture: string; sens: string; ts: number }
export interface EntreeMotPerso extends MotPerso { id: string; mot: Lexeme }

const LONGUEUR_MAX = 40, SENS_MAX = 200;
const HAN = /[\p{Script=Han}々]/u;
const JAPONAIS = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u;

/** Vérifie et normalise la saisie. La lecture se tape en kana ou en rōmaji ; sans kanji, elle se déduit de l'écriture. */
export function preparerMotPerso(s: { ecriture: string; lecture: string; sens: string }): { ok: true; mot: Omit<MotPerso, "ts"> } | { ok: false; erreur: string } {
  const ecriture = s.ecriture.normalize("NFKC").trim();
  const sens = s.sens.normalize("NFC").replace(/\s+/g, " ").trim();
  if (!ecriture) return { ok: false, erreur: "Écris le mot en japonais." };
  if (!JAPONAIS.test(ecriture)) return { ok: false, erreur: "Écris le mot en kanji ou en kana." };
  if (ecriture.length > LONGUEUR_MAX) return { ok: false, erreur: "Ce mot est trop long. Garde les phrases pour les notes." };
  const brute = s.lecture.trim() || (/[\p{Script=Han}々\p{Script=Latin}\d]/u.test(ecriture) ? "" : ecriture);
  if (!brute) return { ok: false, erreur: "Écris la lecture en kana ou en rōmaji." };
  const lecture = romajiVersKana(brute);
  const defaut = saisieInvalide(lecture);
  if (defaut) return { ok: false, erreur: defaut };
  if (!/^[\p{Script=Hiragana}ー・]+$/u.test(lecture) || lecture.length > LONGUEUR_MAX) return { ok: false, erreur: "La lecture doit être en kana ou en rōmaji." };
  if (!normaliserTexte(sens)) return { ok: false, erreur: "Écris ta traduction." };
  if (sens.length > SENS_MAX) return { ok: false, erreur: "Ta traduction est trop longue." };
  return { ok: true, mot: { ecriture, lecture, sens } };
}

/** Identifiant déduit du mot : ajouté sur l'iPhone et sur le PC, le même mot reste un seul mot. */
export function idMotPerso(ecriture: string, lecture: string, pris: (id: string) => boolean = () => false): string {
  for (let essai = 0; ; essai++) {
    const cle = `${normaliserTexte(ecriture)}|${cleLecture(lecture)}${essai ? `#${essai}` : ""}`;
    let a = 0xdeadbeef, b = 0x41c6ce57;
    for (const c of cle) { const n = c.codePointAt(0)!; a = Math.imul(a ^ n, 2654435761); b = Math.imul(b ^ n, 1597334677); }
    a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
    b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
    let id = "w_";
    for (let i = 0; i < 5; i++) id += ALPHABET_BASE32[(a >>> (5 * i)) & 31]! + ALPHABET_BASE32[(b >>> (5 * i)) & 31]!;
    if (!pris(id)) return id;
  }
}

function lexemePerso(id: string, m: MotPerso): Lexeme {
  return {
    id, rev: 1, tags: ["perso"], type: "mot",
    provenance: { origine: "cours_utilisateur", source: "Ajouté par toi, non vérifié", statut: "a_verifier" },
    graphies: [{ id: "g1", texte: m.ecriture, kanji: HAN.test(m.ecriture) }],
    lectures: [{ id: "r1", kana: m.lecture }],
    sens: [{ id: "s1", gloses: { fr: decouperGloses(m.sens) }, categories: [] }],
    etudes: [{ id: "e1", facettes: ["comprendre", "evoquer"] }],
  };
}

/** Mots ajoutés, le plus récent d'abord. Une valeur supprimée (null) ou illisible (sauvegarde modifiée) est ignorée. */
export function lireMotsPerso(reglages: ReadonlyMap<string, unknown>): EntreeMotPerso[] {
  return [...reglages].flatMap(([cle, v]) => {
    const id = cle.slice(CLE_MOT_PERSO.length);
    if (!cle.startsWith(CLE_MOT_PERSO) || !RE_ID_NOTION.test(id) || typeof v !== "object" || v === null) return [];
    const x = v as Partial<MotPerso>;
    if (typeof x.ecriture !== "string" || typeof x.lecture !== "string" || typeof x.sens !== "string" || typeof x.ts !== "number") return [];
    const p = preparerMotPerso({ ecriture: x.ecriture, lecture: x.lecture, sens: x.sens });
    if (!p.ok) return [];
    const m = { ...p.mot, ts: x.ts };
    return [{ id, ...m, mot: lexemePerso(id, m) }];
  }).sort((a, b) => b.ts - a.ts);
}

/** Doublons : même écriture ET même lecture = le même mot ; un seul des deux = à comparer par l'utilisateur. */
export function chercherDoublons(lexemes: Iterable<Lexeme>, s: { ecriture: string; lecture: string }, sauf?: string): { identiques: Lexeme[]; proches: Lexeme[] } {
  const e = normaliserTexte(s.ecriture), l = s.lecture ? cleLecture(s.lecture) : "";
  const vus = new Set<string>(), identiques: Lexeme[] = [], proches: Lexeme[] = [];
  if (!e) return { identiques, proches };
  for (const m of lexemes) {
    if (m.id === sauf) continue;
    const g = m.graphies.some((x) => normaliserTexte(x.texte) === e), r = !!l && m.lectures.some((x) => cleLecture(x.kana) === l);
    if (!g && !r) continue;
    const cle = cleMot(m);
    if (vus.has(cle)) continue;
    vus.add(cle);
    (g && r ? identiques : proches).push(m);
  }
  const memeEcriture = (m: Lexeme) => (m.graphies.some((x) => normaliserTexte(x.texte) === e) ? 0 : 1);
  return { identiques, proches: proches.sort((a, b) => memeEcriture(a) - memeEcriture(b)) };
}

/** Complète l'index d'ambiguïté des paquets avec les traductions des mots ajoutés (sinon deux mots de même sens seraient confondus). */
export function completerAmbiguite(index: ReadonlyMap<string, ReadonlySet<string>>, lexemes: Iterable<Lexeme>, perso: readonly Lexeme[]): Map<string, Set<string>> {
  const sortie = new Map([...index].map(([k, v]) => [k, new Set(v)]));
  const gloses = (m: Lexeme) => m.sens.flatMap((x) => x.gloses.fr ?? []).map(normaliserTexte).filter(Boolean);
  const visees = new Set(perso.flatMap(gloses));
  if (visees.size === 0) return sortie;
  const porteurs = new Map<string, Map<string, string>>();
  for (const m of lexemes) for (const g of gloses(m)) if (visees.has(g)) porteurs.set(g, (porteurs.get(g) ?? new Map<string, string>()).set(m.id, cleMot(m)));
  for (const [g, ids] of porteurs) if (new Set(ids.values()).size > 1) sortie.set(g, new Set(ids.keys()));
  return sortie;
}

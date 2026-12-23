/** Choix de l'exercice pour une carte, QCM de sens et phrases à trou (T-EXO-02, T-EXO-05). */
import type { Exercice, Facette, Lexeme, Notion, Phrase, Relation, Trou } from "@japonais/schemas";
import { composerIdCarte } from "@japonais/schemas";
import type { EtatCarte } from "./etat-carte";
import { modeEvoquer, cleLecture } from "./synonymes";
import { normaliserTexte, sansParentheses } from "./texte";

export type ModeSeance = "trajet" | "etude";
export type Alea = () => number;

export function melanger<T>(t: readonly T[], alea: Alea): T[] {
  const a = [...t];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(alea() * (i + 1)); [a[i], a[j]] = [a[j]!, a[i]!]; }
  return a;
}

export const glosesDe = (m: Lexeme): string[] => m.sens.flatMap((s) => s.gloses.fr ?? s.gloses.en ?? []);
export const texteGloses = (m: Lexeme): string => m.sens.map((s) => (s.gloses.fr?.length ? s.gloses.fr.join(", ") : s.gloses.en?.length ? `${s.gloses.en.join(", ")} (en anglais)` : "")).filter(Boolean).join(" ; ");
const clesGloses = (m: Lexeme): Set<string> => new Set(glosesDe(m).flatMap((g) => [normaliserTexte(g), normaliserTexte(sansParentheses(g))]).filter(Boolean));

/** Famille grossière : un QCM qui mélange verbes et noms se devine sans connaître le mot. */
const famille = (m: Lexeme): string => (/[～~]/.test(m.graphies[0]!.texte) ? "affixe" : (m.morphologie?.classe.split("_")[0] ?? "autre"));

export interface Option { texte: string; correcte: boolean; notion?: string }
export const NB_DISTRACTEURS = 3;

/** QCM de sens, ou null si l'on ne trouve pas assez de distracteurs sûrs (repli : auto-évaluation). */
export function qcmSens(mot: Lexeme, tous: Iterable<Lexeme>, relations: readonly Relation[], alea: Alea): Option[] | null {
  const cles = clesGloses(mot);
  const lectures = new Set(mot.lectures.map((l) => cleLecture(l.kana)));
  const graphies = new Set(mot.graphies.map((g) => g.texte));
  const lies = new Set(relations.filter((r) => r.type === "a_ne_pas_confondre_avec").flatMap((r) => (r.de === mot.id ? [r.vers] : r.vers === mot.id ? [r.de] : [])));
  const pool: { m: Lexeme; rang: number }[] = [];
  for (const m of tous) {
    if (m.id === mot.id || !glosesDe(m).length) continue;
    // Écarté si une réponse serait aussi juste : glose commune, même écriture ou même lecture.
    if ([...clesGloses(m)].some((c) => cles.has(c)) || m.lectures.some((l) => lectures.has(cleLecture(l.kana))) || m.graphies.some((g) => graphies.has(g.texte))) continue;
    if (!lies.has(m.id) && famille(m) !== famille(mot)) continue;
    const memeListe = m.liste && mot.liste && m.liste.id === mot.liste.id ? Math.abs(m.liste.rang - mot.liste.rang) : 10_000;
    pool.push({ m, rang: lies.has(m.id) ? -1 : memeListe });
  }
  pool.sort((a, b) => a.rang - b.rang || (a.m.id < b.m.id ? -1 : 1));
  const candidats = [...pool.filter((p) => p.rang < 0), ...melanger(pool.filter((p) => p.rang >= 0).slice(0, 40), alea)];
  const options: Option[] = [{ texte: texteGloses(mot), correcte: true, notion: mot.id }];
  const prises = new Set(cles);
  for (const { m } of candidats) {
    if (options.length > NB_DISTRACTEURS) break;
    const c = clesGloses(m);
    if ([...c].some((x) => prises.has(x))) continue;
    c.forEach((x) => prises.add(x));
    options.push({ texte: texteGloses(m), correcte: false, notion: m.id });
  }
  return options.length === NB_DISTRACTEURS + 1 ? melanger(options, alea) : null;
}

// ---- phrases à trou ----------------------------------------------------------------------

export interface TrouPose {
  phrase: Phrase; trou: Trou; avant: string; apres: string; options: Option[];
  /** Lecture avec le trou masqué, ou null si la montrer révélerait la réponse. */
  lecture_masquee: string | null;
}

/** Carte créditée : un trou visant une grammaire → `reconnaitre_forme` ; visant un mot → `comprendre` (§13.4). */
export const carteDuTrou = (t: Trou): string => composerIdCarte(t.cible, "e1", t.cible.startsWith("g_") ? "reconnaitre_forme" : "comprendre");

export function poserTrou(phrase: Phrase, trou: Trou, alea: Alea): TrouPose | null {
  let position = -1;
  for (let n = trou.occurrence ?? 1; n > 0; n--) { position = phrase.ja.indexOf(trou.segment, position + 1); if (position < 0) return null; }
  const distracteurs = [...new Set(trou.distracteurs)].filter((d) => d !== trou.segment);
  if (distracteurs.length < 2) return null;
  const kana = trou.lecture_segment ?? (/^[\u3040-\u30ff]+$/.test(trou.segment) ? trou.segment : null);
  const morceaux = kana ? phrase.lecture_kana.split(kana) : [];
  return {
    phrase, trou, avant: phrase.ja.slice(0, position), apres: phrase.ja.slice(position + trou.segment.length),
    options: melanger([{ texte: trou.segment, correcte: true }, ...distracteurs.map((texte) => ({ texte, correcte: false }))], alea),
    lecture_masquee: morceaux.length === 2 ? morceaux.join("＿＿") : null,
  };
}

/** Phrases à trou par carte créditée. */
export function indexerTrous(notions: readonly Notion[]): Map<string, { phrase: Phrase; trou: Trou }[]> {
  const index = new Map<string, { phrase: Phrase; trou: Trou }[]>();
  for (const n of notions) if (n.type === "phrase") for (const trou of n.trous ?? []) {
    const c = carteDuTrou(trou);
    index.set(c, [...(index.get(c) ?? []), { phrase: n, trou }]);
  }
  return index;
}

/** Ordre de préférence des exercices ; l'écran prend le premier réalisable. `carte_auto` est toujours possible pour un mot. */
export function exercicesPossibles(d: {
  facette: Facette; mot: Lexeme | undefined; etude: string; etat: EtatCarte | undefined; mode: ModeSeance;
  ambigu: ReadonlyMap<string, ReadonlySet<string>>; trous: number;
}): Exercice[] {
  if (d.facette === "reconnaitre_forme") return d.trous > 0 ? ["qcm_grammaire"] : [];
  if (d.facette === "comprendre") {
    const p = d.etat?.preuves ?? { objectif: 0, auto: 0 };
    if (p.objectif > p.auto) return ["carte_auto"]; // alternance : auto-évaluation après une preuve objective
    return d.trous > 0 && p.objectif % 2 === 1 ? ["qcm_trou", "qcm_sens", "carte_auto"] : ["qcm_sens", "carte_auto"];
  }
  if (d.mode === "trajet") return ["carte_auto"]; // une main, sans clavier
  if (d.facette === "evoquer" && d.mot && modeEvoquer(d.mot, d.etude, d.ambigu) === "auto_seulement") return ["carte_auto"];
  return ["saisie_lecture"];
}

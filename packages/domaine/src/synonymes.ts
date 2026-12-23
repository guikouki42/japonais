/**
 * Ambiguïté des gloses (§12.6) et surcharges (§12.8).
 */
import type { Evenement, EvenementSurcharge, Lexeme } from "@japonais/schemas";
import { decouperGloses, normaliserTexte } from "./texte";
import { ordonner } from "./evenements";
import { katakanaVersHiragana } from "./kana";

/** Un même mot présent dans deux paquets (食べる/たべる) garde deux identifiants mais n'est pas un synonyme. */
export const cleMot = (m: Lexeme): string => `${m.graphies[0]?.texte}|${cleLecture(m.lectures[0]?.kana ?? "")}`;

/** Index : glose normalisée → notions qui la portent (reconstruit à l'installation/suppression d'un paquet). */
export function indexerAmbiguite(lexemes: readonly Lexeme[], langue: "fr" | "en" = "fr"): Map<string, Set<string>> {
  const index = new Map<string, Set<string>>();
  for (const lx of lexemes) {
    for (const sens of lx.sens) {
      const gloses = (sens.gloses as Record<string, string | string[] | undefined>)[langue];
      const liste = Array.isArray(gloses) ? gloses : gloses ? decouperGloses(gloses) : [];
      for (const g of liste) {
        const cle = normaliserTexte(g);
        if (!cle) continue;
        const s = index.get(cle) ?? new Set<string>();
        s.add(lx.id);
        index.set(cle, s);
      }
    }
  }
  // Une glose partagée seulement par des exemplaires du même mot n'est pas ambiguë.
  const parId = new Map(lexemes.map((l) => [l.id, cleMot(l)]));
  for (const [cle, ids] of index) if (ids.size > 1 && new Set([...ids].map((id) => parId.get(id))).size === 1) index.set(cle, new Set([...ids].slice(0, 1)));
  return index;
}

/**
 * Ambiguïté réduite aux mots étudiés : avec 8 000 mots installés, presque toute glose est partagée, mais seul un synonyme déjà
 * étudié peut être confondu. Un synonyme inconnu tapé quand même reste une réponse neutre (« synonyme valide »).
 */
export function ambiguiteEtudiee(index: ReadonlyMap<string, ReadonlySet<string>>, etudies: ReadonlySet<string>): Map<string, Set<string>> {
  const sortie = new Map<string, Set<string>>();
  for (const [cle, ids] of index) { const s = new Set([...ids].filter((id) => etudies.has(id))); if (s.size > 1) sortie.set(cle, s); }
  return sortie;
}

export type ModeEvoquer = "objectif" | "auto_seulement";

/** Une carte `evoquer` est objective seulement si aucune de ses gloses n'est partagée, ou si elle porte une désambiguïsation. */
export function modeEvoquer(lx: Lexeme, etudeId: string, index: ReadonlyMap<string, ReadonlySet<string>>, langue: "fr" | "en" = "fr"): ModeEvoquer {
  const etude = lx.etudes.find((e) => e.id === etudeId);
  if (etude?.desambiguisation && Object.keys(etude.desambiguisation).length > 0) return "objectif";
  for (const sens of lx.sens) {
    const gloses = (sens.gloses as Record<string, string | string[] | undefined>)[langue];
    const liste = Array.isArray(gloses) ? gloses : gloses ? decouperGloses(gloses) : [];
    for (const g of liste) if ((index.get(normaliserTexte(g))?.size ?? 0) > 1) return "auto_seulement";
  }
  return "objectif";
}

export type Verdict = "correct" | "synonyme_valide" | "incorrect";

/** Clé de comparaison d'une lecture : hiragana et katakana équivalents (jamais kanji et kana, §6.8). */
export function cleLecture(s: string): string {
  return katakanaVersHiragana(normaliserTexte(s)).replace(/\s/g, "");
}

/** Autres mots installés qui partagent une glose avec `lx` (candidats « synonyme valide »). */
export function motsDeMemeGlose(lx: Lexeme, index: ReadonlyMap<string, ReadonlySet<string>>, langue: "fr" | "en" = "fr"): string[] {
  const ids = new Set<string>();
  for (const sens of lx.sens) for (const g of sens.gloses[langue] ?? []) for (const id of index.get(normaliserTexte(g)) ?? []) if (id !== lx.id) ids.add(id);
  return [...ids].sort();
}

/**
 * Juge une réponse japonaise saisie pour `evoquer`. `synonymes` : UNIQUEMENT les formes des mots de même glose
 * (voir `motsDeMemeGlose`) ; un mot japonais existant mais sans rapport est une erreur.
 */
export function jugerReponse(reponse: string, attendues: readonly string[], synonymes: readonly string[], extra: readonly string[] = []): Verdict {
  const r = cleLecture(reponse);
  if (!r) return "incorrect";
  if ([...attendues, ...extra].some((a) => cleLecture(a) === r)) return "correct";
  return synonymes.some((a) => cleLecture(a) === r) ? "synonyme_valide" : "incorrect";
}

/** Indice progressif : la première more de la lecture attendue. */
export function indiceProgressif(lecture: string): string {
  return [...lecture.normalize("NFKC")][0] ?? "";
}

export interface SurchargeEffective {
  notes?: string;
  acceptees_extra: Record<string, { lectures?: string[] }>;
  cartes_suspendues: Set<string>;
}

/** La dernière surcharge de chaque notion (dans l'ordre canonique) remplace les précédentes. */
export function resoudreSurcharges(evenements: readonly Evenement[]): Map<string, SurchargeEffective> {
  const sortie = new Map<string, SurchargeEffective>();
  for (const o of ordonner(evenements)) {
    if (o.evt.type !== "surcharge_notion") continue;
    const c: EvenementSurcharge["charge"] = o.evt.charge;
    sortie.set(c.notion, {
      ...(c.notes !== undefined ? { notes: c.notes } : {}),
      acceptees_extra: Object.fromEntries(Object.entries(c.acceptees_extra ?? {}).map(([k, v]) => [k, { ...(v.lectures ? { lectures: [...v.lectures] } : {}) }])),
      cartes_suspendues: new Set(c.cartes_suspendues ?? []),
    });
  }
  return sortie;
}

/** Lectures supplémentaires acceptées pour une étude précise : ce qui est ajouté à e1 n'est pas accepté pour e2. */
export function lecturesExtra(s: ReadonlyMap<string, SurchargeEffective>, notion: string, etude: string): string[] {
  return s.get(notion)?.acceptees_extra[etude]?.lectures ?? [];
}

/** Trois indicateurs séparés, par facette, jamais fusionnés (v1 §8.1). */
import type { Evenement } from "@japonais/schemas";
import { decomposerIdCarte, type Facette } from "@japonais/schemas";
import type { EtatCarte } from "./etat-carte";
import { etiquetteCarte, compositionPreuves, type EtiquetteCarte } from "./preuves";
import { FENETRE_PERFORMANCE_J, MIN_REPONSES_PERFORMANCE } from "./seuils";
import { ordonner } from "./evenements";
import { JOUR } from "./temps";

export interface Progression {
  total: number;
  par_etiquette: Record<EtiquetteCarte, number>;
  composition: string;
}

export interface Performance {
  /** `null` sous le seuil d'échantillon : on affiche « insuffisant » plutôt qu'un pourcentage trompeur. */
  taux: number | null;
  n: number;
  insuffisant: boolean;
}

export interface IndicateursFacette {
  facette: Facette;
  progression: Progression;
  performance: Performance;
  /** Masqué tant que la calibration n'est pas faite (§8.3). */
  retention_estimee: null;
}

const facetteDe = (carte: string): Facette => (decomposerIdCarte(carte)?.facette ?? "comprendre") as Facette;

export function progressionParFacette(etats: Iterable<EtatCarte>): Map<Facette, Progression> {
  const sortie = new Map<Facette, Progression>();
  const comptes = new Map<Facette, { o: number; a: number }>();
  for (const e of etats) {
    const f = facetteDe(e.carte);
    const p = sortie.get(f) ?? { total: 0, par_etiquette: { nouveau: 0, en_apprentissage: 0, en_consolidation: 0, consolide_estimation: 0 }, composition: "" };
    p.total += 1;
    p.par_etiquette[etiquetteCarte(e)] += 1;
    sortie.set(f, p);
    const c = comptes.get(f) ?? { o: 0, a: 0 };
    c.o += e.preuves.objectif; c.a += e.preuves.auto;
    comptes.set(f, c);
  }
  for (const [f, p] of sortie) { const c = comptes.get(f)!; p.composition = `${c.o} objectives, ${c.a} auto-évaluées`; }
  return sortie;
}

/** Performance récente : tentatives non neutres de la facette dans la fenêtre glissante. Les contestées sont exclues. */
export function performanceRecente(evenements: readonly Evenement[], facette: Facette, maintenant: number, fenetreJ = FENETRE_PERFORMANCE_J): Performance {
  const contestees = new Set<string>();
  for (const e of evenements) if (e.type === "contestation") contestees.add(e.charge.tentative_id);
  let n = 0, ok = 0;
  const debut = maintenant - fenetreJ * JOUR;
  for (const o of ordonner(evenements)) {
    const e = o.evt;
    if (e.type !== "tentative" || e.charge.correct === null || contestees.has(e.id) || o.ts_effectif < debut || o.ts_effectif > maintenant) continue;
    if (facetteDe(e.charge.carte) !== facette) continue;
    n += 1;
    if (e.charge.correct) ok += 1;
  }
  const insuffisant = n < MIN_REPONSES_PERFORMANCE;
  return { taux: insuffisant ? null : ok / n, n, insuffisant };
}

export function indicateurs(evenements: readonly Evenement[], etats: ReadonlyMap<string, EtatCarte>, maintenant: number): IndicateursFacette[] {
  const prog = progressionParFacette(etats.values());
  return [...prog.entries()].map(([facette, progression]) => ({
    facette, progression, performance: performanceRecente(evenements, facette, maintenant), retention_estimee: null as null,
  }));
}

export { compositionPreuves };

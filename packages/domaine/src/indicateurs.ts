/** Trois indicateurs séparés, par facette, jamais fusionnés (v1 §8.1). */
import type { Evenement, EvenementTentative } from "@japonais/schemas";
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
  /** Réponses corrigées par l'application : les seules qui fondent le taux (§3.3). */
  n: number;
  /** Auto-évaluations de la même période, affichées à part. */
  n_auto: number;
  latence_mediane_ms: number | null;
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
    const p = sortie.get(f) ?? { total: 0, par_etiquette: { nouveau: 0, declare_connu: 0, en_apprentissage: 0, en_consolidation: 0, consolide_estimation: 0 }, composition: "" };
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

/** Tentatives qui comptent (ni neutres ni contestées), dans l'ordre canonique. */
export function tentativesValables(evenements: readonly Evenement[]): { evt: EvenementTentative; ts: number }[] {
  const contestees = new Set<string>();
  for (const e of evenements) if (e.type === "contestation") contestees.add(e.charge.tentative_id);
  return ordonner(evenements).flatMap((o) => (o.evt.type === "tentative" && o.evt.charge.correct !== null && !contestees.has(o.evt.id) ? [{ evt: o.evt, ts: o.ts_effectif }] : []));
}

/** Performance récente : réponses corrigées de la facette dans la fenêtre glissante. */
export function performanceRecente(evenements: readonly Evenement[], facette: Facette, maintenant: number, fenetreJ = FENETRE_PERFORMANCE_J): Performance {
  const debut = maintenant - fenetreJ * JOUR;
  const t = tentativesValables(evenements).filter((x) => x.ts >= debut && x.ts <= maintenant && facetteDe(x.evt.charge.carte) === facette).map((x) => x.evt.charge);
  const corrigees = t.filter((x) => x.evaluation === "objectif");
  const justes = corrigees.filter((x) => x.correct);
  const latences = justes.map((x) => x.latence_ms).sort((a, b) => a - b);
  const n = corrigees.length;
  const insuffisant = n < MIN_REPONSES_PERFORMANCE;
  return { taux: insuffisant ? null : justes.length / n, n, n_auto: t.length - n, latence_mediane_ms: insuffisant ? null : (latences[Math.floor(latences.length / 2)] ?? null), insuffisant };
}

/** Réussite corrigée des derniers jours, toutes facettes : sert seulement au frein des nouveautés. Null si trop peu de réponses. */
export function reussiteRecente(evenements: readonly Evenement[], maintenant: number, jours = 7): number | null {
  const t = tentativesValables(evenements).filter((x) => x.evt.charge.evaluation === "objectif" && x.ts >= maintenant - jours * JOUR && x.ts <= maintenant);
  return t.length < MIN_REPONSES_PERFORMANCE ? null : t.filter((x) => x.evt.charge.correct).length / t.length;
}

export function indicateurs(evenements: readonly Evenement[], etats: ReadonlyMap<string, EtatCarte>, maintenant: number): IndicateursFacette[] {
  const prog = progressionParFacette(etats.values());
  return [...prog.entries()].map(([facette, progression]) => ({
    facette, progression, performance: performanceRecente(evenements, facette, maintenant), retention_estimee: null as null,
  }));
}

export { compositionPreuves };

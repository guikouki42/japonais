/** Suivi (jalon 6) : objectifs d'unité, mots les plus ratés, confusions, statuts, recherche, rappel de sauvegarde. */
import type { Evenement, Lexeme, Notion, Unite } from "@japonais/schemas";
import { composerIdCarte, decomposerIdCarte } from "@japonais/schemas";
import type { EtatCarte } from "./etat-carte";
import { tentativesValables } from "./indicateurs";
import { cleLecture, cleMot } from "./synonymes";
import { romajiVersKana } from "./kana";
import { normaliserTexte } from "./texte";
import { ordonner } from "./evenements";
import { JOUR } from "./temps";

// ---- provenance ---------------------------------------------------------------------------

/** Règle de grammaire écrite par une IA et jamais contrôlée : la seule provenance qui mérite une mention en tête (T-STAT-01). */
export const regleNonRelue = (n: Notion): boolean => n.type === "grammaire" && n.provenance.origine === "ia" && n.provenance.statut !== "verifie";

/** Provenance en une ligne. « Présent dans un dictionnaire » ne dit rien de la traduction : elle est décrite à part. */
export function texteSource(n: Notion): string {
  const fr = n.provenance.champs?.["gloses.fr"];
  const traduction = !fr || fr.statut === "verifie" ? "" : (fr.origine ?? n.provenance.origine) === "ia" ? "traduction écrite par une IA, non relue" : "traduction non contrôlée";
  return [n.provenance.source ?? "", traduction].filter(Boolean).join(" · ");
}

// ---- objectifs « je sais faire » ---------------------------------------------------------

/** Le taux porte sur les dernières réponses corrigées, au plus ce nombre [Provisoire]. */
export const REPONSES_OBJECTIF = 10;

export interface SuiviObjectif {
  id: string; enonce: string;
  etat: "non_commence" | "en_cours" | "atteint_estimation";
  introduites: number; notions: number;
  /** Réponses corrigées ; une auto-évaluation ou une production libre ne compte jamais (§3.3). */
  preuves: number; preuves_requises: number;
  taux: number | null; taux_requis: number;
}

const estVue = (e: EtatCarte | undefined): boolean => e !== undefined && e.statut !== "nouveau";

export function suivreObjectifs(unite: Unite, evenements: readonly Evenement[], etats: ReadonlyMap<string, EtatCarte>): SuiviObjectif[] {
  const corrigees = tentativesValables(evenements).filter((t) => t.evt.charge.evaluation === "objectif");
  return unite.objectifs.map((o) => {
    const cartes = new Set(o.indicateurs.notions.flatMap((n) => o.indicateurs.facettes.map((f) => composerIdCarte(n, "e1", f))));
    const t = corrigees.filter((x) => cartes.has(x.evt.charge.carte));
    const dernieres = t.slice(-REPONSES_OBJECTIF);
    const taux = dernieres.length ? dernieres.filter((x) => x.evt.charge.correct).length / dernieres.length : null;
    const introduites = o.indicateurs.notions.filter((n) => o.indicateurs.facettes.some((f) => estVue(etats.get(composerIdCarte(n, "e1", f))))).length;
    const atteint = introduites === o.indicateurs.notions.length && t.length >= o.indicateurs.preuves_objectives && taux !== null && taux >= o.indicateurs.reussite_recente;
    return {
      id: o.id, enonce: o.enonce.fr ?? o.enonce.en ?? "", etat: atteint ? "atteint_estimation" : introduites || t.length ? "en_cours" : "non_commence",
      introduites, notions: o.indicateurs.notions.length, preuves: t.length, preuves_requises: o.indicateurs.preuves_objectives, taux, taux_requis: o.indicateurs.reussite_recente,
    };
  });
}

/** Notions déjà étudiées parmi une liste (progression : « étudié » n'est pas « su »). */
export function notionsEtudiees(etats: ReadonlyMap<string, EtatCarte>): Set<string> {
  return new Set([...etats.values()].filter(estVue).map((e) => e.carte.split("~")[0]!));
}

export function compterIntroduites(notions: readonly string[], etats: ReadonlyMap<string, EtatCarte>): number {
  const vues = notionsEtudiees(etats);
  return notions.filter((n) => vues.has(n)).length;
}

// ---- erreurs -----------------------------------------------------------------------------

export interface NotionRatee { notion: string; erreurs: number; reponses: number; a_revoir_auto: number }

/** Notions les plus ratées sur la période : erreurs corrigées d'abord, « À revoir » personnels à part. */
export function notionsRatees(evenements: readonly Evenement[], maintenant: number, jours = 30, limite = 10): NotionRatee[] {
  const m = new Map<string, NotionRatee>();
  for (const { evt, ts } of tentativesValables(evenements)) {
    if (ts < maintenant - jours * JOUR || ts > maintenant) continue;
    const notion = decomposerIdCarte(evt.charge.carte)?.notion;
    if (!notion) continue;
    const r = m.get(notion) ?? { notion, erreurs: 0, reponses: 0, a_revoir_auto: 0 };
    if (evt.charge.evaluation === "objectif") { r.reponses++; if (!evt.charge.correct) r.erreurs++; } else if (!evt.charge.correct) r.a_revoir_auto++;
    m.set(notion, r);
  }
  return [...m.values()].filter((r) => r.erreurs + r.a_revoir_auto >= 2).sort((a, b) => b.erreurs - a.erreurs || b.a_revoir_auto - a.a_revoir_auto || (a.notion < b.notion ? -1 : 1)).slice(0, limite);
}

export interface Confusion { notion: string; avec: string; fois: number }
export function confusionsFrequentes(evenements: readonly Evenement[], limite = 10): Confusion[] {
  const m = new Map<string, Confusion>();
  for (const { evt } of tentativesValables(evenements)) {
    const notion = decomposerIdCarte(evt.charge.carte)?.notion;
    if (!notion || evt.charge.correct || !evt.charge.confondu_avec) continue;
    const cle = `${notion}|${evt.charge.confondu_avec}`;
    const c = m.get(cle) ?? { notion, avec: evt.charge.confondu_avec, fois: 0 };
    c.fois++;
    m.set(cle, c);
  }
  return [...m.values()].sort((a, b) => b.fois - a.fois || (a.notion < b.notion ? -1 : 1)).slice(0, limite);
}

// ---- signalements et productions ---------------------------------------------------------

export interface SignalementOuvert { id: string; notion: string; nature: "erreur" | "doute"; note: string; ts: number }
export const CLE_SIGNALEMENT_CLOS = "signalement_clos:";

export function signalementsOuverts(evenements: readonly Evenement[], reglages: ReadonlyMap<string, unknown>): SignalementOuvert[] {
  return ordonner(evenements).flatMap(({ evt, ts_effectif }) =>
    evt.type === "signalement" && reglages.get(CLE_SIGNALEMENT_CLOS + evt.id) !== true
      ? [{ id: evt.id, notion: evt.charge.notion, nature: evt.charge.nature, note: evt.charge.note, ts: ts_effectif }] : []).reverse();
}

export interface ProductionLibre { id: string; unite?: string; consigne?: string; texte: string; ts: number; criteres: { id: string; ok: boolean }[] | null }

/** Historique des textes libres : non évalués par l'application, avec la dernière auto-évaluation s'il y en a une. */
export function productionsLibres(evenements: readonly Evenement[]): ProductionLibre[] {
  const m = new Map<string, ProductionLibre>();
  for (const { evt, ts_effectif } of ordonner(evenements)) {
    if (evt.type === "production") {
      const { id, unite, consigne, texte } = evt.charge;
      m.set(id, { id, texte, ts: ts_effectif, criteres: null, ...(unite ? { unite } : {}), ...(consigne ? { consigne } : {}) });
    } else if (evt.type === "evaluation_production") {
      const p = m.get(evt.charge.production);
      if (p) p.criteres = evt.charge.criteres;
    }
  }
  return [...m.values()].reverse();
}

// ---- recherche ---------------------------------------------------------------------------

/** Cherche en kanji, kana, rōmaji ou français ; les correspondances exactes d'abord. */
export function chercherMots(lexemes: Iterable<Lexeme>, requete: string, limite = 30, etudie: (id: string) => boolean = () => false): Lexeme[] {
  const q = normaliserTexte(requete);
  if (!q) return [];
  const sansAccent = (s: string) => normaliserTexte(s).normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const kana = cleLecture(romajiVersKana(requete));
  const fr = sansAccent(requete);
  const notes: { m: Lexeme; score: number }[] = [];
  for (const m of lexemes) {
    let score = 0;
    for (const g of m.graphies) { const t = normaliserTexte(g.texte); if (t === q) score = 4; else if (t.includes(q)) score = Math.max(score, 2); }
    for (const l of m.lectures) { const t = cleLecture(l.kana); if (t === kana) score = Math.max(score, 4); else if (kana.length >= 2 && t.startsWith(kana)) score = Math.max(score, 2); }
    for (const s of m.sens) for (const g of s.gloses.fr ?? []) { const t = sansAccent(g); if (t === fr) score = Math.max(score, 3); else if (fr.length >= 3 && t.split(/[\s']+/).some((x) => x.startsWith(fr))) score = Math.max(score, 1); }
    if (score) notes.push({ m, score });
  }
  // Un mot présent dans deux paquets n'apparaît qu'une fois : l'exemplaire étudié l'emporte.
  const uniques = new Map<string, { m: Lexeme; score: number }>();
  for (const n of notes) { const c = cleMot(n.m), u = uniques.get(c); if (!u || (!etudie(u.m.id) && etudie(n.m.id))) uniques.set(c, n); }
  return [...uniques.values()].sort((a, b) => b.score - a.score || a.m.graphies[0]!.texte.length - b.m.graphies[0]!.texte.length || (a.m.id < b.m.id ? -1 : 1)).slice(0, limite).map((x) => x.m);
}

// ---- sauvegarde --------------------------------------------------------------------------

export const RAPPEL_JOURS = 7;
export const RAPPEL_REPONSES = 100;

/** Rappel tous les 7 jours ou toutes les 100 réponses, selon le premier atteint (§6.5) ; jamais sans nouvelle réponse. */
export function sauvegardeConseillee(d: { reponses_depuis: number; premiere_depuis: number | null; maintenant: number }): boolean {
  if (d.reponses_depuis === 0 || d.premiere_depuis === null) return false;
  return d.reponses_depuis >= RAPPEL_REPONSES || d.maintenant - d.premiere_depuis >= RAPPEL_JOURS * JOUR;
}

// ---- carnet : mots croisés dans la vie quotidienne ---------------------------------------

export const CLE_CARNET = "carnet:";
export interface EntreeCarnet { id: string; texte: string; contexte: string; ts: number; notion?: string }

/** Entrées du carnet, la plus récente d'abord. Une valeur illisible ou supprimée (null) est ignorée. */
export function lireCarnet(reglages: ReadonlyMap<string, unknown>): EntreeCarnet[] {
  return [...reglages].flatMap(([cle, v]) => {
    if (!cle.startsWith(CLE_CARNET) || typeof v !== "object" || v === null) return [];
    const { texte, contexte, ts, notion } = v as Partial<EntreeCarnet>;
    if (typeof texte !== "string" || typeof ts !== "number") return [];
    return [{ id: cle.slice(CLE_CARNET.length), texte, contexte: typeof contexte === "string" ? contexte : "", ts, ...(typeof notion === "string" ? { notion } : {}) }];
  }).sort((a, b) => b.ts - a.ts);
}

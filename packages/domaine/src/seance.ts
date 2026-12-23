/** Composition d'une séance (§7.3) : révisions dues, facettes débloquées, puis nouveautés, avec prérequis et écart entre notions proches. */
import type { Facette, Grammaire, Lexeme, Notion, Note, Parcours, Relation } from "@japonais/schemas";
import { activerFacette, cartesDeNotion, type CarteDef } from "./cartes";
import { ecarterSoeurs, facetteOuverte } from "./deblocage";
import { etatInitialCarte, type EtatCarte } from "./etat-carte";
import type { Planificateur } from "./planificateur";
import { comparerChaines } from "./evenements";
import type { ModeSeance } from "./exercices";
import { cleMot } from "./synonymes";
import { jourLocal, MINUTE } from "./temps";

/** Choix de l'utilisateur (2026-12-23). Compte des cartes, toutes facettes de vocabulaire comprises. */
export const NOUVELLES_PAR_JOUR = 5;
/** Part du quota réservée aux mots inédits : sinon les facettes débloquées l'occuperaient entièrement [Provisoire]. */
const PART_INEDITS = 0.4;
/** Frein des nouveautés [Provisoire] : aucune au-delà de ce retard ; moitié moins sous ce taux de réussite. */
export const RETARD_MAX = 40;
export const REUSSITE_MIN = 0.8;
export const GRAMMAIRE_PAR_JOUR = 2;
/** Nombre de cartes par préréglage : Trajet ≈ 5 à 10 min, Étude ≈ 15 à 20 min [Provisoire]. */
export const TAILLES: Record<ModeSeance, number> = { trajet: 12, etude: 20 };
/** Deux notions proches ne sont jamais présentées dans une fenêtre de 4 cartes (T-SES-01). */
export const FENETRE_PROCHES = 4;
/** Une carte en apprentissage est proposée jusqu'à 20 min avant son échéance [Provisoire]. */
const AVANCE_APPRENTISSAGE = 20 * MINUTE;
const FACETTES_MOT: readonly Facette[] = ["comprendre", "evoquer", "decoder"];
/** Facettes par lesquelles une notion est introduite (écran de découverte). */
export const estIntroduction = (f: Facette): boolean => f === "comprendre" || f === "reconnaitre_forme";

export const estLexeme = (n: Notion): n is Lexeme => n.type === "mot" || n.type === "expression";

const estGrammaire = (n: Notion): n is Grammaire => n.type === "grammaire";

/** Une source de nouveautés : une unité de parcours ou une liste ordonnée, d'un seul type (mots ou grammaire). */
export interface Source { id: string; titre: string; type: "mots" | "grammaire"; notions: string[] }

/** Listes de cours d'abord, puis N5, N4… jusqu'à N1. */
const niveauDeListe = (id: string): number => { const n = /n([1-5])$/.exec(id); return n ? 6 - Number(n[1]) : 0; };

export function sourcesDeNouveautes(notions: readonly Notion[], parcours: readonly Parcours[]): Source[] {
  const sortie: Source[] = [];
  for (const type of ["mots", "grammaire"] as const) {
    const eligibles = new Map(notions.filter((n): n is Lexeme | Grammaire => (type === "mots" ? estLexeme(n) : estGrammaire(n))).map((n) => [n.id, n]));
    for (const p of parcours) for (const u of p.unites) sortie.push({ id: `unite:${u.id}`, titre: u.titre, type, notions: u.notions.filter((id) => eligibles.has(id)) });
    const listes = new Map<string, (Lexeme | Grammaire)[]>();
    for (const n of eligibles.values()) if (n.liste) listes.set(n.liste.id, [...(listes.get(n.liste.id) ?? []), n]);
    for (const [id, l] of [...listes].sort(([x], [y]) => niveauDeListe(x) - niveauDeListe(y) || comparerChaines(y, x))) {
      const nom = id.replace(/^proto-/, "").replace(/-/g, " ");
      l.sort((x, y) => x.liste!.rang - y.liste!.rang || comparerChaines(x.id, y.id));
      sortie.push({ id: `liste:${id}`, titre: nom.startsWith("jlpt ") ? nom.toUpperCase() : nom.charAt(0).toUpperCase() + nom.slice(1), type, notions: l.map((n) => n.id) });
    }
  }
  return sortie.filter((s) => s.notions.length > 0);
}

export interface DemandeFile {
  notions: readonly Notion[];
  /** Mots à introduire, dans l'ordre voulu (les mots choisis par « Étudier » d'abord). */
  source: readonly string[];
  source_grammaire?: readonly string[];
  etats: ReadonlyMap<string, EtatCarte>;
  relations?: readonly Relation[];
  /** Cartes de grammaire pour lesquelles une phrase à trou existe. */
  avec_trou?: { has(carte: string): boolean };
  /** Notions à ne pas présenter côte à côte (en plus des relations déclarées). */
  proches?: (a: string, b: string) => boolean;
  suspendues?: ReadonlySet<string>;
  /** Réglage : ajoute la lecture des kanji (`decoder`) à tous les mots qui s'y prêtent (§12.2). */
  decoder_partout?: boolean;
  maintenant: number;
  decalage_min: number;
  nouvelles_par_jour?: number;
  taille?: number;
  /** Taux de réussite corrigé des derniers jours, ou null s'il n'est pas encore fiable. */
  reussite_recente?: number | null;
}

export type Frein = "aucun" | "retard" | "reussite";
/** `dues` : révisions en attente au total, dont `a_revoir` dans cette séance. */
export interface FileSeance { cartes: CarteDef[]; a_revoir: number; nouvelles: number; quota_restant: number; dues: number; frein: Frein }

const estCarteGrammaire = (carte: string) => carte.startsWith("g_");

export function composerFile(d: DemandeFile): FileSeance {
  const aujourdhui = jourLocal(d.maintenant, d.decalage_min);
  const introduites = [...d.etats.values()].filter((e) => !e.declaree && e.premiere_vue !== null && jourLocal(e.premiere_vue, d.decalage_min) === aujourdhui);
  const grammaireVue = introduites.filter((e) => estCarteGrammaire(e.carte)).length;

  const cartesParNotion = new Map<string, CarteDef[]>();
  for (const n of d.notions) {
    if (estLexeme(n)) {
      let mot = n;
      if (d.decoder_partout) for (const e of n.etudes) { const r = activerFacette(mot, e.id, "decoder"); if (r.ok) mot = r.notion; }
      cartesParNotion.set(n.id, cartesDeNotion(mot, d.suspendues).filter((c) => FACETTES_MOT.includes(c.facette)));
    } else if (estGrammaire(n)) cartesParNotion.set(n.id, cartesDeNotion(n, d.suspendues).filter((c) => c.facette === "reconnaitre_forme" && (d.avec_trou?.has(c.carte) ?? false)));
  }

  const dues: { def: CarteDef; etat: EtatCarte }[] = [];
  const debloquees: CarteDef[] = [];
  for (const def of [...cartesParNotion.values()].flat()) {
    const etat = d.etats.get(def.carte);
    if (etat && etat.statut !== "nouveau") {
      const avance = etat.statut === "revision" ? 0 : AVANCE_APPRENTISSAGE;
      if (etat.echeance <= d.maintenant + avance) dues.push({ def, etat });
    } else if (!estIntroduction(def.facette)) {
      if (facetteOuverte(def.facette, new Map(toutesFacettes(def, d.etats)), d.maintenant, (cartesParNotion.get(def.notion) ?? []).some((c) => c.facette === "decoder" && c.etude === def.etude)).ouverte) debloquees.push(def);
    }
  }
  const priorite = (e: EtatCarte) => (e.statut === "revision" ? 1 : 0);
  dues.sort((a, b) => priorite(a.etat) - priorite(b.etat) || a.etat.echeance - b.etat.echeance || comparerChaines(a.def.carte, b.def.carte));

  // Nouveautés : jamais avant leurs prérequis (déjà vus, ou introduits plus tôt dans cette même file). T-SES-02
  const vues = new Set([...d.etats.values()].filter((e) => e.statut !== "nouveau").map((e) => e.carte.split("~")[0]!));
  // Le même mot peut venir de deux paquets : on ne l'introduit qu'une fois.
  const cles = new Map(d.notions.filter(estLexeme).map((m) => [m.id, cleMot(m)]));
  const motsVus = new Set([...vues].flatMap((id) => cles.get(id) ?? []));
  const prerequis = new Map<string, string[]>();
  for (const r of d.relations ?? []) if (r.type === "prerequis_de") prerequis.set(r.vers, [...(prerequis.get(r.vers) ?? []), r.de]);
  const inedites = (ids: readonly string[], quota: number): CarteDef[] => {
    const sortie: CarteDef[] = [];
    for (const id of new Set(ids)) {
      if (sortie.length >= quota) break;
      const c = cartesParNotion.get(id)?.find((x) => estIntroduction(x.facette));
      if (!c || (d.etats.get(c.carte)?.statut ?? "nouveau") !== "nouveau") continue;
      if ((prerequis.get(id) ?? []).some((p) => !vues.has(p) && cartesParNotion.has(p))) continue;
      const cle = cles.get(id);
      if (cle !== undefined) { if (motsVus.has(cle)) continue; motsVus.add(cle); }
      vues.add(id);
      sortie.push(c);
    }
    return sortie;
  };

  const taille = d.taille ?? TAILLES.etude;
  const retenir = (l: CarteDef[]) => {
    const ok = new Set(ecarterSoeurs(l.map((c) => ({ carte: c.carte, etat: d.etats.get(c.carte) })), d.etats, d.maintenant, d.decalage_min).retenues);
    return l.filter((c) => ok.has(c.carte));
  };
  const enAttente = retenir(dues.map((x) => x.def));
  const frein: Frein = enAttente.length > RETARD_MAX ? "retard" : typeof d.reussite_recente === "number" && d.reussite_recente < REUSSITE_MIN ? "reussite" : "aucun";
  const freiner = (n: number) => (frein === "retard" ? 0 : frein === "reussite" ? Math.ceil(n / 2) : n);
  const quota_restant = Math.max(0, freiner(d.nouvelles_par_jour ?? NOUVELLES_PAR_JOUR) - (introduites.length - grammaireVue));
  const quota_grammaire = Math.max(0, freiner(GRAMMAIRE_PAR_JOUR) - grammaireVue);
  const revues = enAttente.slice(0, taille);
  const notionsRevues = new Set(revues.map((c) => c.notion));
  const possibles = retenir(debloquees).filter((c) => !notionsRevues.has(c.notion));
  const grammaire = inedites(d.source_grammaire ?? [], quota_grammaire);
  const mots = inedites(d.source, Math.max(Math.ceil(quota_restant * PART_INEDITS), quota_restant - possibles.length));
  const suites = possibles.slice(0, quota_restant - mots.length);
  const neuves = [...suites, ...grammaire, ...mots].slice(0, taille - revues.length);

  const lies = new Set((d.relations ?? []).filter((r) => r.type === "a_ne_pas_confondre_avec").flatMap((r) => [`${r.de}|${r.vers}`, `${r.vers}|${r.de}`]));
  const cartes = espacer([...revues, ...neuves], (a, b) => lies.has(`${a}|${b}`) || (d.proches?.(a, b) ?? false));
  const gardees = new Set(cartes.map((c) => c.carte));
  return { cartes, a_revoir: revues.filter((c) => gardees.has(c.carte)).length, nouvelles: neuves.filter((c) => gardees.has(c.carte)).length, quota_restant, dues: enAttente.length, frein };
}

/** Réordonne au minimum pour séparer les notions proches ; une carte impossible à placer attend la séance suivante. */
export function espacer(cartes: readonly CarteDef[], proches: (a: string, b: string) => boolean): CarteDef[] {
  const reste = [...cartes];
  const sortie: CarteDef[] = [];
  while (reste.length > 0) {
    const recentes = sortie.slice(-(FENETRE_PROCHES - 1));
    const i = reste.findIndex((c) => !recentes.some((r) => proches(r.notion, c.notion)));
    if (i < 0) break;
    sortie.push(...reste.splice(i, 1));
  }
  return sortie;
}

function* toutesFacettes(def: CarteDef, etats: ReadonlyMap<string, EtatCarte>): Generator<[Facette, EtatCarte]> {
  for (const f of FACETTES_MOT) { const e = etats.get(`${def.notion}~${def.etude}~${f}`); if (e) yield [f, e]; }
}

/** Remet une carte dans la file, au plus tôt à la place `min`, sans la coller à une notion proche ; à défaut, à la fin. */
export function reinserer<T extends { def: CarteDef }>(reste: readonly T[], element: T, min: number, proches: (a: string, b: string) => boolean): T[] {
  const libre = (i: number) => !reste.slice(Math.max(0, i - FENETRE_PROCHES + 1), i + FENETRE_PROCHES - 1).some((x) => proches(x.def.notion, element.def.notion));
  let i = Math.min(min, reste.length);
  while (i < reste.length && !libre(i)) i++;
  return [...reste.slice(0, i), element, ...reste.slice(i)];
}

/** Une carte encore en apprentissage revient avant la fin de la séance. */
export const revientDansLaSeance = (e: EtatCarte | undefined): boolean => e?.statut === "apprentissage" || e?.statut === "reapprentissage";

/** Délai (ms) avant la prochaine présentation pour chaque note : affiché sur les boutons. */
export function apercuDelais(carte: string, etat: EtatCarte | undefined, plan: Planificateur, maintenant: number, indice: boolean): Record<Note, number> {
  const e = etat ?? etatInitialCarte(carte, plan);
  const delai = (n: Note) => plan.planifier(e, indice && n !== "a_revoir" ? "difficile" : n, maintenant).echeance - maintenant;
  return { a_revoir: delai("a_revoir"), difficile: delai("difficile"), bien: delai("bien"), facile: delai("facile") };
}

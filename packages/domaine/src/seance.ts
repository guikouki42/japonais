/** File d'une séance d'auto-évaluation (tranche mince du jalon 4 ; le planificateur complet de séance vient au jalon 5). */
import type { Facette, Lexeme, Notion, Note, Parcours } from "@japonais/schemas";
import { cartesDeNotion, type CarteDef } from "./cartes";
import { ecarterSoeurs, facetteOuverte } from "./deblocage";
import { etatInitialCarte, type EtatCarte } from "./etat-carte";
import type { Planificateur } from "./planificateur";
import { comparerChaines } from "./evenements";
import { jourLocal, MINUTE } from "./temps";

export const NOUVELLES_PAR_JOUR = 10;
export const TAILLE_SEANCE = 20;
/** Une carte en apprentissage est proposée jusqu'à 20 min avant son échéance [Provisoire]. */
const AVANCE_APPRENTISSAGE = 20 * MINUTE;
const FACETTES_AUTO: readonly Facette[] = ["comprendre", "evoquer", "decoder"];

export const estLexeme = (n: Notion): n is Lexeme => n.type === "mot" || n.type === "expression";

/** Une source de nouveautés : une unité de parcours ou une liste ordonnée. */
export interface Source { id: string; titre: string; notions: string[] }

export function sourcesDeNouveautes(notions: readonly Notion[], parcours: readonly Parcours[]): Source[] {
  const mots = new Map(notions.filter(estLexeme).map((n) => [n.id, n]));
  const sortie: Source[] = [];
  for (const p of parcours) for (const u of p.unites) sortie.push({ id: `unite:${u.id}`, titre: u.titre, notions: u.notions.filter((id) => mots.has(id)) });
  const listes = new Map<string, Lexeme[]>();
  for (const m of mots.values()) if (m.liste) listes.set(m.liste.id, [...(listes.get(m.liste.id) ?? []), m]);
  for (const [id, l] of [...listes].sort(([a], [b]) => comparerChaines(a, b))) {
    const nom = id.replace(/^proto-/, "").replace(/-/g, " ");
    l.sort((a, b) => a.liste!.rang - b.liste!.rang || comparerChaines(a.id, b.id));
    sortie.push({ id: `liste:${id}`, titre: nom.charAt(0).toUpperCase() + nom.slice(1), notions: l.map((m) => m.id) });
  }
  return sortie.filter((s) => s.notions.length > 0);
}

export interface DemandeFile {
  notions: readonly Notion[];
  /** Notions à introduire, dans l'ordre voulu. */
  source: readonly string[];
  etats: ReadonlyMap<string, EtatCarte>;
  suspendues?: ReadonlySet<string>;
  maintenant: number;
  decalage_min: number;
  nouvelles_par_jour?: number;
  taille?: number;
}

export interface FileSeance { cartes: CarteDef[]; a_revoir: number; nouvelles: number; quota_restant: number }

export function composerFile(d: DemandeFile): FileSeance {
  const aujourdhui = jourLocal(d.maintenant, d.decalage_min);
  const introduites = [...d.etats.values()].filter((e) => !e.declaree && e.premiere_vue !== null && jourLocal(e.premiere_vue, d.decalage_min) === aujourdhui).length;
  const quota_restant = Math.max(0, (d.nouvelles_par_jour ?? NOUVELLES_PAR_JOUR) - introduites);

  const lexemes = new Map(d.notions.filter(estLexeme).map((n) => [n.id, n]));
  const cartesDe = (id: string) => { const n = lexemes.get(id); return n ? cartesDeNotion(n, d.suspendues).filter((c) => FACETTES_AUTO.includes(c.facette)) : []; };
  const toutes = [...lexemes.keys()].flatMap(cartesDe);

  const dues: { def: CarteDef; etat: EtatCarte }[] = [];
  const debloquees: CarteDef[] = [];
  for (const def of toutes) {
    const etat = d.etats.get(def.carte);
    if (etat && etat.statut !== "nouveau") {
      const avance = etat.statut === "revision" ? 0 : AVANCE_APPRENTISSAGE;
      if (etat.echeance <= d.maintenant + avance) dues.push({ def, etat });
    } else if (def.facette !== "comprendre") {
      const soeurs = new Map(toutesFacettes(def, d.etats));
      if (facetteOuverte(def.facette, soeurs, d.maintenant).ouverte) debloquees.push(def);
    }
  }
  const priorite = (e: EtatCarte) => (e.statut === "revision" ? 1 : 0);
  dues.sort((a, b) => priorite(a.etat) - priorite(b.etat) || a.etat.echeance - b.etat.echeance || comparerChaines(a.def.carte, b.def.carte));
  const inedites = [...new Set(d.source)].flatMap(cartesDe).filter((c) => c.facette === "comprendre" && (d.etats.get(c.carte)?.statut ?? "nouveau") === "nouveau");

  const candidats = [...dues.map((x) => x.def), ...debloquees, ...inedites];
  const retenues = new Set(ecarterSoeurs(candidats.map((c) => ({ carte: c.carte, etat: d.etats.get(c.carte) })), d.etats, d.maintenant, d.decalage_min).retenues);
  const taille = d.taille ?? TAILLE_SEANCE;
  const revues = dues.map((x) => x.def).filter((c) => retenues.has(c.carte)).slice(0, taille);
  const neuves = [...debloquees, ...inedites].filter((c) => retenues.has(c.carte)).slice(0, Math.min(quota_restant, taille - revues.length));
  return { cartes: [...revues, ...neuves], a_revoir: revues.length, nouvelles: neuves.length, quota_restant };
}

function* toutesFacettes(def: CarteDef, etats: ReadonlyMap<string, EtatCarte>): Generator<[Facette, EtatCarte]> {
  for (const f of FACETTES_AUTO) { const e = etats.get(`${def.notion}~${def.etude}~${f}`); if (e) yield [f, e]; }
}

/** Une carte encore en apprentissage revient avant la fin de la séance. */
export const revientDansLaSeance = (e: EtatCarte | undefined): boolean => e?.statut === "apprentissage" || e?.statut === "reapprentissage";

/** Délai (ms) avant la prochaine présentation pour chaque note : affiché sur les boutons. */
export function apercuDelais(carte: string, etat: EtatCarte | undefined, plan: Planificateur, maintenant: number, indice: boolean): Record<Note, number> {
  const e = etat ?? etatInitialCarte(carte, plan);
  const delai = (n: Note) => plan.planifier(e, indice && n !== "a_revoir" ? "difficile" : n, maintenant).echeance - maintenant;
  return { a_revoir: delai("a_revoir"), difficile: delai("difficile"), bien: delai("bien"), facile: delai("facile") };
}

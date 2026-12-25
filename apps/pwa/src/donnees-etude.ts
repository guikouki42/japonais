/** Tout ce qu'une séance doit lire dans la base, chargé une fois (les règles sont dans `@japonais/domaine`). */
import type { Base } from "@japonais/donnees";
import {
  ambiguiteEtudiee, completerAmbiguite, composerFile, lireMotsPerso, estLexeme, notionsEtudiees, indexerTrous, JOUR, motsDeMemeGlose, reussiteRecente, NOUVELLES_PAR_JOUR, sauvegardeConseillee, sourcesDeNouveautes, TAILLES,
  type EntreeMotPerso, type EtatCarte, type FileSeance, type ModeSeance, type Source, type SurchargeEffective,
} from "@japonais/domaine";
import type { Grammaire, Lexeme, Notion, Phrase, Relation, Unite } from "@japonais/schemas";
import { CLE_SAUVEGARDE, decalageLocal } from "./outils";

export type Surcharge = Partial<Omit<SurchargeEffective, "cartes_suspendues">> & { cartes_suspendues?: string[] };

export interface DonneesEtude {
  lexemes: Map<string, Lexeme>;
  grammaires: Map<string, Grammaire>;
  phrases: Phrase[];
  relations: Relation[];
  trous: ReturnType<typeof indexerTrous>;
  ambigu: Map<string, Set<string>>;
  /** Même index, réduit aux mots déjà étudiés : décide si la saisie est possible. */
  ambigu_etudie: Map<string, Set<string>>;
  etats: Map<string, EtatCarte>;
  surcharges: Map<string, Surcharge>;
  sources: Source[];
  source: Source | undefined;
  source_grammaire: Source | undefined;
  mode: ModeSeance;
  nouvelles_par_jour: number;
  decoder_partout: boolean;
  a_etudier: Set<string>;
  /** Mots ajoutés par l'utilisateur (déjà présents dans `lexemes`). */
  perso: EntreeMotPerso[];
  proches: (a: string, b: string) => boolean;
  file: FileSeance;
  sauvegarder: boolean;
  reglages: Map<string, unknown>;
  unites: Unite[];
}

export const CLE_ETUDIER = "a_etudier:";

export async function chargerEtude(base: Base): Promise<DonneesEtude> {
  const [installees, parcours, relations, etats, ambigu_paquets, reglages, brutes] = await Promise.all([
    base.toutesLesNotions(), base.tousLesParcours(), base.toutesLesRelations(), base.tousLesEtats(), base.ambiguite(), base.lireReglages(), base.lireSurcharges(),
  ]);
  const perso = lireMotsPerso(reglages);
  const notions: Notion[] = [...installees, ...perso.map((p) => p.mot)];
  const surcharges = brutes as Map<string, Surcharge>;
  const lexemes = new Map<string, Lexeme>();
  const grammaires = new Map<string, Grammaire>();
  const phrases: Phrase[] = [];
  for (const n of notions) {
    if (estLexeme(n)) lexemes.set(n.id, n);
    else if (n.type === "grammaire") grammaires.set(n.id, n);
    else if (n.type === "phrase") phrases.push(n);
  }
  const ambigu = completerAmbiguite(ambigu_paquets, lexemes.values(), perso.map((p) => p.mot));
  const sources = sourcesDeNouveautes(notions, parcours);
  const choisir = (type: Source["type"], cle: string) => {
    const voulue = reglages.get(cle);
    return voulue === "aucune" ? undefined : (sources.find((s) => s.type === type && s.id === voulue) ?? sources.find((s) => s.type === type));
  };
  const source = choisir("mots", "source_nouveautes");
  const source_grammaire = choisir("grammaire", "source_grammaire");
  const mode: ModeSeance = reglages.get("mode_seance") === "trajet" ? "trajet" : "etude";
  const n = Number(reglages.get("nouvelles_par_jour"));
  const nouvelles_par_jour = Number.isInteger(n) && n >= 0 && n <= 50 && reglages.has("nouvelles_par_jour") ? n : NOUVELLES_PAR_JOUR;
  const decoder_partout = reglages.get("decoder_partout") !== false; // actif par défaut
  const a_etudier = new Set([...reglages].flatMap(([k, v]) => (k.startsWith(CLE_ETUDIER) && v === true ? [k.slice(CLE_ETUDIER.length)] : [])));
  const trous = indexerTrous(notions);
  const memeGlose = new Map<string, Set<string>>();
  const proches = (a: string, b: string) => {
    let s = memeGlose.get(a);
    if (!s) { const m = lexemes.get(a); s = new Set(m ? motsDeMemeGlose(m, ambigu) : []); memeGlose.set(a, s); }
    return s.has(b);
  };
  const sauvegarde = Number(reglages.get(CLE_SAUVEGARDE) ?? 0);
  const depuis = await base.reponsesDepuis(Number.isFinite(sauvegarde) ? sauvegarde : 0);
  const sauvegarder = sauvegardeConseillee({ reponses_depuis: depuis.nombre, premiere_depuis: depuis.premiere, maintenant: Date.now() });
  const maintenant = Date.now();
  const reussite_recente = reussiteRecente(await base.tentativesDepuis(maintenant - 7 * JOUR), maintenant);
  const file = composerFile({
    reussite_recente,
    notions, source: [...a_etudier, ...(source?.notions ?? [])], source_grammaire: source_grammaire?.notions ?? [], etats, relations, avec_trou: trous, proches,
    suspendues: new Set([...surcharges.values()].flatMap((s) => s.cartes_suspendues ?? [])),
    decoder_partout, nouvelles_par_jour, taille: TAILLES[mode], maintenant, decalage_min: decalageLocal(),
  });
  return { lexemes, grammaires, phrases, relations, trous, ambigu, ambigu_etudie: ambiguiteEtudiee(ambigu, notionsEtudiees(etats)), etats, surcharges, sources, source, source_grammaire, mode, nouvelles_par_jour, decoder_partout, a_etudier, perso, proches, file, sauvegarder, reglages, unites: parcours.flatMap((p) => p.unites) };
}

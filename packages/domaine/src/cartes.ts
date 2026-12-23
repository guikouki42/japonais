/** Identité des cartes, activation des facettes et redirections (§3.1, §3.2, T-CARD-01 à 03). */
import { composerIdCarte, type Etude, type Facette, type Grammaire, type Lexeme, type Redirection } from "@japonais/schemas";

export type NotionAvecEtudes = Lexeme | Grammaire;

export interface CarteDef { carte: string; notion: string; etude: string; facette: Facette }

/** Toutes les cartes actives d'une notion (une carte = notion + étude + facette). */
export function cartesDeNotion(notion: NotionAvecEtudes, suspendues: ReadonlySet<string> = new Set()): CarteDef[] {
  return notion.etudes.flatMap((e) =>
    e.facettes.map((facette) => ({ carte: composerIdCarte(notion.id, e.id, facette), notion: notion.id, etude: e.id, facette })),
  ).filter((c) => !suspendues.has(c.carte));
}

export type ResultatActivation = { ok: true } | { ok: false; raison: string };

/** `decoder` n'est activable que sur une graphie à kanji, d'usage ni « kana usuel » ni « rare » (T-CNT-06, T-CARD-03). */
export function peutActiver(notion: Lexeme, etude: Etude, facette: Facette): ResultatActivation {
  if (facette !== "decoder") return { ok: true };
  const g = notion.graphies.find((x) => x.id === (etude.cible?.graphie ?? notion.graphies[0]?.id));
  if (!g) return { ok: false, raison: "Graphie d'étude introuvable" };
  if (!g.kanji) return { ok: false, raison: "La graphie d'étude ne contient pas de kanji" };
  if (g.usage === "kana_usuel" || g.usage === "rare") return { ok: false, raison: `Graphie d'usage « ${g.usage} » : decoder interdit` };
  return { ok: true };
}

/** Active une facette pour une cible ; la notion d'origine n'est pas modifiée (copie). */
export function activerFacette(notion: Lexeme, etudeId: string, facette: Facette): { ok: true; notion: Lexeme } | { ok: false; raison: string } {
  const etude = notion.etudes.find((e) => e.id === etudeId);
  if (!etude) return { ok: false, raison: `Étude inconnue : ${etudeId}` };
  const verdict = peutActiver(notion, etude, facette);
  if (!verdict.ok) return verdict;
  if (etude.facettes.includes(facette)) return { ok: true, notion };
  return { ok: true, notion: { ...notion, etudes: notion.etudes.map((e) => (e.id === etudeId ? { ...e, facettes: [...e.facettes, facette] } : e)) } };
}

/** Suit les redirections (ancien → nouveau, ou → null : ignorée par les indicateurs, conservée dans le journal). */
export function resoudreCarte(carte: string, redirections: ReadonlyMap<string, string | null>): string | null {
  let courant: string = carte;
  const vus = new Set<string>();
  while (redirections.has(courant)) {
    if (vus.has(courant)) return null; // cycle : on ignore plutôt que de boucler
    vus.add(courant);
    const suivant = redirections.get(courant);
    if (suivant === null || suivant === undefined) return null;
    courant = suivant;
  }
  return courant;
}

export function indexerRedirections(liste: readonly Redirection[]): Map<string, string | null> {
  return new Map(liste.map((r) => [r.ancien, r.nouveau]));
}

/**
 * Rejeu du journal : états dérivés des cartes (§3.6, §6.6, §13.2).
 *  - `construireEtats` : reconstruction complète (opération explicite).
 *  - `Etats.ajouter` : mise à jour incrémentale, même résultat que la reconstruction complète.
 */
import type { Evenement } from "@japonais/schemas";
import { resoudreCarte } from "./cartes";
import { appliquerDeclarationConnu, appliquerTentative, etatInitialCarte, type EtatCarte, type EvenementDeCarte } from "./etat-carte";
import { comparerOrdonnes, ordonner, type EvenementOrdonne } from "./evenements";
import type { Planificateur } from "./planificateur";

export interface ConfigRejeu {
  planificateur: Planificateur;
  redirections: ReadonlyMap<string, string | null>;
}

/** Carte (après redirections) concernée par un événement, ou null s'il ne touche aucune carte ou si elle est supprimée. */
export function carteDeEvenement(evt: Evenement, redirections: ReadonlyMap<string, string | null>): string | null {
  switch (evt.type) {
    case "tentative":
    case "declaration_connu":
    case "contestation":
      return resoudreCarte(evt.charge.carte, redirections);
    default:
      return null;
  }
}

/** Pli d'une carte sur ses événements, déjà dans l'ordre canonique. */
export function plierCarte(carte: string, ordonnes: readonly EvenementOrdonne[], plan: Planificateur): EtatCarte | undefined {
  const contestees = new Set<string>();
  for (const o of ordonnes) if (o.evt.type === "contestation") contestees.add(o.evt.charge.tentative_id);
  let etat: EtatCarte | undefined;
  for (const o of ordonnes) {
    const e = o.evt as EvenementDeCarte;
    if (e.type === "contestation") continue;
    etat = etat ?? etatInitialCarte(carte, plan);
    etat = e.type === "tentative"
      ? appliquerTentative(etat, e, o.ts_effectif, plan, contestees.has(e.id))
      : appliquerDeclarationConnu(etat, e, o.ts_effectif, plan);
  }
  return etat;
}

export function construireEtats(evenements: readonly Evenement[], cfg: ConfigRejeu): Map<string, EtatCarte> {
  const ordonnes = ordonner(evenements);
  const parCarte = new Map<string, EvenementOrdonne[]>();
  for (const o of ordonnes) {
    const c = carteDeEvenement(o.evt, cfg.redirections);
    if (c === null) continue;
    const liste = parCarte.get(c) ?? [];
    liste.push(o);
    parCarte.set(c, liste);
  }
  const etats = new Map<string, EtatCarte>();
  for (const [carte, liste] of parCarte) {
    const e = plierCarte(carte, liste, cfg.planificateur);
    if (e) etats.set(carte, e);
  }
  return etats;
}

// ---- empreinte ---------------------------------------------------------------------------

const canonique = (v: unknown): string => {
  if (Array.isArray(v)) return `[${v.map(canonique).join(",")}]`;
  if (v && typeof v === "object") return `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${canonique((v as Record<string, unknown>)[k])}`).join(",")}}`;
  return JSON.stringify(v) ?? "null";
};

/** Hachage non cryptographique (cyrb53) : suffit pour comparer des états et contrôler un import. */
function cyrb53(texte: string): string {
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let i = 0; i < texte.length; i++) {
    const c = texte.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761);
    h2 = Math.imul(h2 ^ c, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16).padStart(14, "0");
}

export function empreinteEtats(etats: ReadonlyMap<string, EtatCarte>): string {
  const triees = [...etats.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return cyrb53(canonique(triees));
}

// ---- mise à jour incrémentale ------------------------------------------------------------

export type StrategieMaj = "incrementale" | "carte" | "complete" | "ignore" | "aucune_carte";

export class Etats {
  private readonly evenements = new Map<string, Evenement>();
  private etatsCartes = new Map<string, EtatCarte>();
  private readonly dernierParAppareil = new Map<string, { seq: number; ts_effectif: number }>();
  private readonly dernierParCarte = new Map<string, EvenementOrdonne>();
  private readonly parCarte = new Map<string, Evenement[]>();

  constructor(private readonly cfg: ConfigRejeu, initiaux: readonly Evenement[] = []) {
    for (const e of initiaux) this.ajouterSansRecalcul(e);
    this.reconstruire();
  }

  get etats(): ReadonlyMap<string, EtatCarte> { return this.etatsCartes; }
  get nombreEvenements(): number { return this.evenements.size; }
  empreinte(): string { return empreinteEtats(this.etatsCartes); }
  tous(): Evenement[] { return [...this.evenements.values()]; }

  private ajouterSansRecalcul(evt: Evenement): boolean {
    if (this.evenements.has(evt.id)) return false;
    this.evenements.set(evt.id, evt);
    const c = carteDeEvenement(evt, this.cfg.redirections);
    if (c !== null) { const l = this.parCarte.get(c) ?? []; l.push(evt); this.parCarte.set(c, l); }
    return true;
  }

  /** Reconstruction complète : opération explicite (import, changement d'algorithme, contrôle d'intégrité). */
  reconstruire(): void {
    const ordonnes = ordonner(this.tous());
    const parCarte = new Map<string, EvenementOrdonne[]>();
    this.dernierParAppareil.clear();
    this.dernierParCarte.clear();
    for (const o of ordonnes) {
      this.dernierParAppareil.set(o.evt.appareil, { seq: o.evt.seq, ts_effectif: o.ts_effectif });
      const c = carteDeEvenement(o.evt, this.cfg.redirections);
      if (c === null) continue;
      this.dernierParCarte.set(c, o);
      const l = parCarte.get(c) ?? [];
      l.push(o);
      parCarte.set(c, l);
    }
    this.etatsCartes = new Map();
    for (const [carte, liste] of parCarte) {
      const e = plierCarte(carte, liste, this.cfg.planificateur);
      if (e) this.etatsCartes.set(carte, e);
    }
  }

  /**
   * Ajoute un événement et met à jour les états.
   *  - événement déjà connu : ignoré ;
   *  - en ordre pour son appareil et après le dernier événement de la carte : un seul pas de pli ;
   *  - `contestation` ou événement antérieur sur la carte (mais en ordre pour l'appareil) : pli de cette seule carte ;
   *  - événement en désordre pour son appareil : reconstruction complète.
   */
  ajouter(evt: Evenement): StrategieMaj {
    if (this.evenements.has(evt.id)) return "ignore";
    const dernier = this.dernierParAppareil.get(evt.appareil);
    const enOrdre = dernier === undefined || evt.seq > dernier.seq;
    if (!enOrdre) {
      this.ajouterSansRecalcul(evt);
      this.reconstruire();
      return "complete";
    }
    const ts_effectif = Math.max(evt.ts, dernier?.ts_effectif ?? -Infinity);
    const ordonne: EvenementOrdonne = { evt, ts_effectif };
    this.ajouterSansRecalcul(evt);
    this.dernierParAppareil.set(evt.appareil, { seq: evt.seq, ts_effectif });
    const carte = carteDeEvenement(evt, this.cfg.redirections);
    if (carte === null) return "aucune_carte";

    const precedent = this.dernierParCarte.get(carte);
    const apres = precedent === undefined || comparerOrdonnes(precedent, ordonne) < 0;
    if (apres && evt.type !== "contestation") {
      const existant = this.etatsCartes.get(carte) ?? etatInitialCarte(carte, this.cfg.planificateur);
      const e = evt as EvenementDeCarte;
      const suivant = e.type === "tentative"
        ? appliquerTentative(existant, e, ts_effectif, this.cfg.planificateur, false)
        : appliquerDeclarationConnu(existant, e as Extract<EvenementDeCarte, { type: "declaration_connu" }>, ts_effectif, this.cfg.planificateur);
      this.etatsCartes.set(carte, suivant);
      this.dernierParCarte.set(carte, ordonne);
      return "incrementale";
    }
    // Contestation, ou événement qui s'insère avant d'autres de la même carte : on replie cette carte seule.
    this.replierCarte(carte);
    return "carte";
  }

  private replierCarte(carte: string): void {
    const evts = this.parCarte.get(carte) ?? [];
    // Les ts effectifs dépendent de la chaîne de chaque appareil : on les recalcule sur tout le journal.
    const effectifs = new Map(ordonner(this.tous()).map((o) => [o.evt.id, o] as const));
    const liste = evts.map((e) => effectifs.get(e.id)!).sort(comparerOrdonnes);
    const e = plierCarte(carte, liste, this.cfg.planificateur);
    if (e) this.etatsCartes.set(carte, e); else this.etatsCartes.delete(carte);
    const dernier = liste.at(-1);
    if (dernier) this.dernierParCarte.set(carte, dernier);
  }
}

/**
 * Étude comparative J2 : planificateur simple vs FSRS (ts-fsrs, sans fuzz) sur un apprenant simulé.
 * Hors du domaine : ts-fsrs n'est pas une dépendance de l'application en V1 (décision finale : l'utilisateur).
 * L'apprenant simulé est UNE hypothèse (oubli exponentiel, stabilité qui croît à chaque succès) : les chiffres comparent
 * deux algorithmes entre eux, ils ne prédisent pas la mémoire réelle.
 */
import { createEmptyCard, fsrs, generatorParameters, Rating, State, type Card, type Grade } from "ts-fsrs";
import { JOUR, planificateurSimple, type EtatPlanification, type Planificateur } from "@japonais/domaine";
import type { Note } from "@japonais/schemas";

export interface ResultatEtude { algo: string; revisions: number; rappel_moyen: number; oublis: number; charge_max_jour: number; cartes_vues: number }
export interface ParametresEtude { cartes: number; jours: number; nouvelles_par_jour: number; graine: number; plafond_revisions_jour: number }

const prng = (g: number) => () => { g = (g * 1664525 + 1013904223) >>> 0; return g / 4294967296; };
const NOTE_RATING: Record<Note, Grade> = { a_revoir: Rating.Again, difficile: Rating.Hard, bien: Rating.Good, facile: Rating.Easy };

/** Adapte FSRS à l'interface `Planificateur` (même suite de tests, §T-SCH-04). */
export function planificateurFsrs(): Planificateur {
  const f = fsrs(generatorParameters({ enable_fuzz: false, enable_short_term: true }));
  const vers = (e: EtatPlanification): Card => {
    if (e.statut === "nouveau") return createEmptyCard(new Date(0));
    return {
      due: new Date(e.echeance), stability: e.param["stabilite"] ?? 0, difficulty: e.param["difficulte"] ?? 0, elapsed_days: 0,
      scheduled_days: e.intervalle_j, learning_steps: e.param["etape"] ?? 0, reps: e.repetitions, lapses: e.oublis,
      state: (e.param["etat"] ?? State.New) as State, ...(e.derniere !== null ? { last_review: new Date(e.derniere) } : {}),
    } as Card;
  };
  const depuis = (c: Card, ts: number): EtatPlanification => ({
    algo: "fsrs@ts-fsrs", echeance: c.due.getTime(), intervalle_j: c.scheduled_days, repetitions: c.reps, oublis: c.lapses, derniere: ts,
    statut: c.state === State.New ? "nouveau" : c.state === State.Learning ? "apprentissage" : c.state === State.Review ? "revision" : "reapprentissage",
    param: { stabilite: c.stability, difficulte: c.difficulty, etat: c.state, etape: c.learning_steps },
  });
  return {
    nom: "fsrs", version: "ts-fsrs",
    etatInitial: () => ({ algo: "fsrs@ts-fsrs", statut: "nouveau", echeance: 0, intervalle_j: 0, repetitions: 0, oublis: 0, derniere: null, param: { etat: State.New } }),
    planifier: (e, n, ts) => depuis(f.next(vers(e), new Date(ts), NOTE_RATING[n]).card, ts),
    declarerConnu: (e, ts) => depuis(f.next(vers(e), new Date(ts), Rating.Easy).card, ts),
    retrievabilite: (e, ts) => (e.statut === "nouveau" || e.derniere === null ? null : f.get_retrievability(vers(e), new Date(ts), false) as number),
  };
}

/** Simule `jours` jours d'étude : chaque jour on apprend des cartes neuves puis on révise les échues (plafonnées). */
export function simuler(plan: Planificateur, p: ParametresEtude): ResultatEtude {
  const r = prng(p.graine);
  const debut = Date.UTC(2026, 0, 1, 9, 0, 0);
  const etats: EtatPlanification[] = Array.from({ length: p.cartes }, () => plan.etatInitial());
  // Mémoire « vraie » de l'apprenant : stabilité (en jours) propre à chaque carte, facilité de départ variable.
  const stab = etats.map(() => 0.6 + r() * 1.2);
  const dernierRappel = etats.map(() => 0);
  let revisions = 0, oublis = 0, somme = 0, nb = 0, chargeMax = 0, vues = 0;

  for (let j = 0; j < p.jours; j++) {
    const base = debut + j * JOUR;
    let nouvelles = 0, charge = 0;
    for (let i = 0; i < p.cartes; i++) {
      const e = etats[i]!;
      const neuve = e.statut === "nouveau";
      if (neuve) { if (nouvelles >= p.nouvelles_par_jour) continue; nouvelles++; vues++; }
      else if (e.echeance > base + 8 * 3600_000) continue;
      if (charge >= p.plafond_revisions_jour && !neuve) continue;
      charge++;
      // Une carte en apprentissage peut être revue plusieurs fois dans la journée
      let ts = base + (neuve ? 0 : Math.max(0, e.echeance - base));
      for (let tour = 0; tour < 4; tour++) {
        const ecoule = (ts - dernierRappel[i]!) / JOUR;
        const rappel = neuve && tour === 0 ? 1 : Math.exp(-Math.max(0, ecoule) / stab[i]!);
        const reussi = (neuve && tour === 0) ? true : r() < rappel;
        if (!(neuve && tour === 0)) { somme += rappel; nb++; }
        revisions++;
        if (!reussi) { oublis++; stab[i] = Math.max(0.5, stab[i]! * 0.5); }
        else stab[i] = stab[i]! * (1 + 1.1 * (1 - rappel) + 0.4);
        dernierRappel[i] = ts;
        const note: Note = !reussi ? "a_revoir" : r() < 0.15 ? "difficile" : "bien";
        const suivant = plan.planifier(etats[i]!, note, ts);
        etats[i] = suivant;
        if (suivant.echeance - ts > 6 * 3600_000 || suivant.statut === "revision") break;
        ts = suivant.echeance; // étape courte : on la refait le même jour
      }
    }
    chargeMax = Math.max(chargeMax, charge);
  }
  return { algo: plan.nom, revisions, rappel_moyen: nb ? somme / nb : 0, oublis, charge_max_jour: chargeMax, cartes_vues: vues };
}

export function comparer(p: ParametresEtude): ResultatEtude[] {
  return [simuler(planificateurSimple(), p), simuler(planificateurFsrs(), p)];
}

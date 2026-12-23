/**
 * Validation du contenu d'un paquet (T-CNT-01 à T-CNT-12).
 * Fonction pure : reçoit des données déjà lues, ne touche ni au disque ni au réseau.
 */
import { decomposerIdCarte, type Etude, type Lexeme, type Paquet, type Phrase } from "@japonais/schemas";
import { normaliserTexte, sansParentheses } from "@japonais/domaine";

export type Gravite = "erreur" | "avertissement" | "info";
export interface Probleme { code: string; gravite: Gravite; chemin: string; message: string }
export interface Rapport {
  ok: boolean;
  erreurs: Probleme[];
  avertissements: Probleme[];
  infos: Probleme[];
  /** Cartes `evoquer` à glose partagée sans désambiguïsation : auto-évaluation seulement (T-CNT-05). */
  auto_seulement: { notion: string; etude: string }[];
}
export interface OptionsValidation {
  /** Paquets dont celui-ci dépend (références et unités). */
  dependances?: Paquet[];
  /** Version précédente du même paquet (T-CNT-03). */
  precedente?: Paquet;
}

const estLexeme = (n: { type: string }): n is Lexeme => n.type === "mot" || n.type === "expression";

export function validerContenu(paquet: Paquet, options: OptionsValidation = {}): Rapport {
  const problemes: Probleme[] = [];
  const ajouter = (code: string, gravite: Gravite, chemin: string, message: string) => problemes.push({ code, gravite, chemin, message });
  const deps = options.dependances ?? [];

  const notions = new Map(paquet.notions.map((n) => [n.id, n]));
  const notionsDeps = new Map(deps.flatMap((d) => d.notions.map((n) => [n.id, n] as const)));
  const existe = (id: string) => notions.has(id) || notionsDeps.has(id);
  const chercher = (id: string) => notions.get(id) ?? notionsDeps.get(id);

  // ---- T-CNT-01 : identifiants uniques --------------------------------------------------
  const vus = new Set<string>();
  const unique = (id: string, chemin: string) => {
    if (vus.has(id)) ajouter("T-CNT-01", "erreur", chemin, `Identifiant en double : ${id}`);
    vus.add(id);
  };
  for (const n of paquet.notions) {
    unique(n.id, `notions.${n.id}`);
    if (notionsDeps.has(n.id)) ajouter("T-CNT-01", "erreur", `notions.${n.id}`, `Identifiant déjà utilisé dans une dépendance : ${n.id}`);
  }
  for (const pc of paquet.parcours) {
    unique(pc.id, `parcours.${pc.id}`);
    for (const u of pc.unites) {
      unique(u.id, `unites.${u.id}`);
      for (const o of u.objectifs) unique(o.id, `objectifs.${o.id}`);
    }
  }
  const localUnique = (ids: string[], chemin: string, genre: string) => {
    const s = new Set<string>();
    for (const i of ids) {
      if (s.has(i)) ajouter("T-CNT-01", "erreur", chemin, `Identifiant local en double (${genre}) : ${i}`);
      s.add(i);
    }
  };
  for (const n of paquet.notions) {
    if (estLexeme(n)) {
      localUnique(n.graphies.map((g) => g.id), `notions.${n.id}.graphies`, "graphie");
      localUnique(n.lectures.map((l) => l.id), `notions.${n.id}.lectures`, "lecture");
      localUnique(n.sens.map((s) => s.id), `notions.${n.id}.sens`, "sens");
      localUnique(n.etudes.map((e) => e.id), `notions.${n.id}.etudes`, "étude");
    } else if (n.type === "grammaire") {
      localUnique(n.etudes.map((e) => e.id), `notions.${n.id}.etudes`, "étude");
    } else if (n.type === "phrase" && n.trous) {
      localUnique(n.trous.map((t) => t.id), `notions.${n.id}.trous`, "trou");
    }
  }

  // ---- T-CNT-02 : références valides ----------------------------------------------------
  const ref = (id: string, chemin: string) => {
    if (!existe(id)) ajouter("T-CNT-02", "erreur", chemin, `Référence inconnue : ${id}`);
  };
  for (const n of paquet.notions) {
    if (estLexeme(n)) {
      const g = new Set(n.graphies.map((x) => x.id));
      const l = new Set(n.lectures.map((x) => x.id));
      const s = new Set(n.sens.map((x) => x.id));
      for (const lec of n.lectures) for (const r of lec.restreint_a ?? []) if (!g.has(r)) ajouter("T-CNT-02", "erreur", `notions.${n.id}.lectures.${lec.id}`, `restreint_a : graphie inconnue ${r}`);
      for (const se of n.sens) {
        for (const r of se.restreint_a?.graphies ?? []) if (!g.has(r)) ajouter("T-CNT-02", "erreur", `notions.${n.id}.sens.${se.id}`, `restreint_a : graphie inconnue ${r}`);
        for (const r of se.restreint_a?.lectures ?? []) if (!l.has(r)) ajouter("T-CNT-02", "erreur", `notions.${n.id}.sens.${se.id}`, `restreint_a : lecture inconnue ${r}`);
      }
      for (const r of n.acceptees?.graphies ?? []) if (!g.has(r)) ajouter("T-CNT-02", "erreur", `notions.${n.id}.acceptees`, `graphie inconnue ${r}`);
      for (const r of n.acceptees?.lectures ?? []) if (!l.has(r)) ajouter("T-CNT-02", "erreur", `notions.${n.id}.acceptees`, `lecture inconnue ${r}`);
      for (const e of n.etudes) {
        const c = e.cible;
        if (c?.graphie && !g.has(c.graphie)) ajouter("T-CNT-02", "erreur", `notions.${n.id}.etudes.${e.id}`, `cible : graphie inconnue ${c.graphie}`);
        if (c?.lecture && !l.has(c.lecture)) ajouter("T-CNT-02", "erreur", `notions.${n.id}.etudes.${e.id}`, `cible : lecture inconnue ${c.lecture}`);
        for (const r of c?.sens ?? []) if (!s.has(r)) ajouter("T-CNT-02", "erreur", `notions.${n.id}.etudes.${e.id}`, `cible : sens inconnu ${r}`);
      }
    } else if (n.type === "grammaire") {
      for (const ex of n.exemples) {
        ref(ex, `notions.${n.id}.exemples`);
        const p = chercher(ex);
        if (p && p.type !== "phrase") ajouter("T-CNT-02", "erreur", `notions.${n.id}.exemples`, `${ex} n'est pas une phrase`);
      }
    } else {
      for (const u of n.utilise) ref(u.ref, `notions.${n.id}.utilise`);
      if (n.cible) ref(n.cible, `notions.${n.id}.cible`);
      for (const f of n.focus ?? []) ref(f, `notions.${n.id}.focus`);
    }
  }
  paquet.relations.forEach((r, i) => { ref(r.de, `relations.${i}.de`); ref(r.vers, `relations.${i}.vers`); });
  for (const pc of paquet.parcours) for (const u of pc.unites) {
    for (const id of u.notions) ref(id, `unites.${u.id}.notions`);
    for (const o of u.objectifs) for (const id of o.indicateurs.notions) ref(id, `objectifs.${o.id}.indicateurs`);
  }
  for (const r of paquet.redirections) {
    if (r.nouveau === null) continue;
    const c = decomposerIdCarte(r.nouveau);
    const n = c ? chercher(c.notion) : undefined;
    const etude = n && n.type !== "phrase" ? n.etudes.find((e) => e.id === c?.etude) : undefined;
    if (!c || !etude || !etude.facettes.includes(c.facette as Etude["facettes"][number])) {
      ajouter("T-CNT-02", "erreur", `redirections.${r.ancien}`, `La carte cible n'existe pas : ${r.nouveau}`);
    }
  }

  // ---- T-CNT-03 : identifiants locaux non réutilisés ------------------------------------
  if (options.precedente) {
    const avant = new Map(options.precedente.notions.map((n) => [n.id, n]));
    for (const n of paquet.notions) {
      const a = avant.get(n.id);
      if (!a || !estLexeme(n) || !estLexeme(a)) continue;
      for (const g of n.graphies) { const o = a.graphies.find((x) => x.id === g.id); if (o && o.texte !== g.texte) ajouter("T-CNT-03", "erreur", `notions.${n.id}.graphies.${g.id}`, `L'identifiant ${g.id} change de sens : « ${o.texte} » → « ${g.texte} »`); }
      for (const l of n.lectures) { const o = a.lectures.find((x) => x.id === l.id); if (o && o.kana !== l.kana) ajouter("T-CNT-03", "erreur", `notions.${n.id}.lectures.${l.id}`, `L'identifiant ${l.id} change de sens : « ${o.kana} » → « ${l.kana} »`); }
      for (const s of n.sens) { const o = a.sens.find((x) => x.id === s.id); if (o && JSON.stringify(o.gloses) !== JSON.stringify(s.gloses)) ajouter("T-CNT-03", "erreur", `notions.${n.id}.sens.${s.id}`, `L'identifiant ${s.id} change de sens (gloses différentes)`); }
    }
  }

  // ---- T-CNT-04 : statut et origine ia --------------------------------------------------
  for (const n of paquet.notions) {
    const p = n.provenance;
    const ia = p.origine === "ia" || Object.values(p.champs ?? {}).some((c) => c.origine === "ia");
    const verifie = p.statut === "verifie" || Object.values(p.champs ?? {}).some((c) => c.statut === "verifie");
    if (ia && verifie && !p.verification) ajouter("T-CNT-04", "erreur", `notions.${n.id}.provenance`, "Contenu d'origine ia marqué « vérifié » sans enregistrement de vérification");
  }

  // ---- T-CNT-05 : ambiguïté des gloses (evoquer) ----------------------------------------
  const indexGloses = new Map<string, Set<string>>();
  const tousLexemes = [...paquet.notions, ...deps.flatMap((d) => d.notions)].filter(estLexeme);
  const clesGloses = (n: Lexeme, sensIds?: string[]) =>
    n.sens.filter((s) => !sensIds || sensIds.includes(s.id)).flatMap((s) => (s.gloses.fr ?? []).map((g) => normaliserTexte(sansParentheses(g)))).filter(Boolean);
  for (const n of tousLexemes) for (const k of clesGloses(n)) { const s = indexGloses.get(k) ?? new Set<string>(); s.add(n.id); indexGloses.set(k, s); }
  const autoSeulement: Rapport["auto_seulement"] = [];
  for (const n of paquet.notions.filter(estLexeme)) {
    for (const e of n.etudes) {
      if (!e.facettes.includes("evoquer")) continue;
      const partage = clesGloses(n, e.cible?.sens).some((k) => (indexGloses.get(k)?.size ?? 0) > 1);
      if (partage && !e.desambiguisation) {
        autoSeulement.push({ notion: n.id, etude: e.id });
        ajouter("T-CNT-05", "info", `notions.${n.id}.etudes.${e.id}`, "Glose partagée sans désambiguïsation : carte evoquer en auto-évaluation seulement");
      }
    }
  }

  // ---- T-CNT-06 : decoder seulement sur une graphie à kanji d'usage courant -------------
  for (const n of paquet.notions.filter(estLexeme)) {
    for (const e of n.etudes) {
      if (!e.facettes.includes("decoder")) continue;
      const g = n.graphies.find((x) => x.id === (e.cible?.graphie ?? n.graphies[0]?.id));
      if (!g || !g.kanji || g.usage === "kana_usuel" || g.usage === "rare") {
        ajouter("T-CNT-06", "erreur", `notions.${n.id}.etudes.${e.id}`, "Carte decoder sur une graphie sans kanji, en kana usuel ou rare");
      }
    }
  }

  // ---- T-CNT-07 : quasi-doublons --------------------------------------------------------
  const lexemes = paquet.notions.filter(estLexeme);
  const parLecture = new Map<string, Lexeme[]>();
  for (const n of lexemes) for (const l of n.lectures) { const a = parLecture.get(l.kana) ?? []; if (!a.includes(n)) a.push(n); parLecture.set(l.kana, a); }
  const signales = new Set<string>();
  for (const groupe of parLecture.values()) {
    for (let i = 0; i < groupe.length; i++) for (let j = i + 1; j < groupe.length; j++) {
      const a = groupe[i]!, b = groupe[j]!;
      const graphiesCommunes = a.graphies.some((x) => b.graphies.some((y) => y.texte === x.texte));
      const glosesCommunes = clesGloses(a).some((k) => clesGloses(b).includes(k));
      const cle = [a.id, b.id].sort().join("|");
      if ((graphiesCommunes || glosesCommunes) && !signales.has(cle)) {
        signales.add(cle);
        ajouter("T-CNT-07", "avertissement", `notions.${a.id}`, `Quasi-doublon avec ${b.id} : ${a.graphies.map((g) => g.texte).join(" / ")} ≈ ${b.graphies.map((g) => g.texte).join(" / ")}`);
      }
    }
  }

  // ---- T-CNT-09 / 09b : phrases, focus et unités ----------------------------------------
  for (const pc of paquet.parcours) {
    const permises = new Set<string>(deps.flatMap((d) => d.parcours.flatMap((p) => p.unites.flatMap((u) => u.notions))));
    for (const u of pc.unites) {
      for (const id of u.notions) permises.add(id);
      for (const id of u.notions) {
        const ph = notions.get(id);
        if (!ph || ph.type !== "phrase") continue;
        if (!ph.focus || ph.focus.length === 0) {
          ajouter("T-CNT-09b", "erreur", `notions.${id}`, "Phrase d'une unité sans focus (sous-ensemble non vide de utilise attendu)");
          continue;
        }
        const utilises = new Set(ph.utilise.map((x) => x.ref));
        for (const f of ph.focus) {
          if (!utilises.has(f)) ajouter("T-CNT-09b", "erreur", `notions.${id}.focus`, `focus ${f} absent de utilise`);
          if (!permises.has(f)) ajouter("T-CNT-09b", "erreur", `notions.${id}.focus`, `focus ${f} n'appartient ni à l'unité ${u.id} ni à une unité antérieure`);
        }
        for (const x of ph.utilise) if (!permises.has(x.ref) && !(ph.focus ?? []).includes(x.ref)) ajouter("T-CNT-09", "avertissement", `notions.${id}.utilise`, `${x.ref} est hors parcours (autorisé : puce grisée)`);
      }
    }
  }

  // ---- T-CNT-10 : gloses ----------------------------------------------------------------
  for (const n of lexemes) {
    for (const s of n.sens) {
      const toutes = Object.values(s.gloses).flat();
      if (toutes.length === 0 || toutes.some((g) => g.trim() === "")) ajouter("T-CNT-10", "erreur", `notions.${n.id}.sens.${s.id}`, "Glose vide");
      const secrets = [...n.graphies.map((g) => g.texte), ...n.lectures.map((l) => l.kana)];
      for (const g of s.gloses.fr ?? []) for (const m of g.matchAll(/\(([^)]*)\)/g)) {
        const dedans = m[1] ?? "";
        if (secrets.some((x) => x.length > 0 && dedans.includes(x))) ajouter("T-CNT-10", "avertissement", `notions.${n.id}.sens.${s.id}`, `La parenthèse révèle la réponse : « ${g} »`);
      }
      if (!s.gloses.fr?.length) ajouter("T-CNT-10", "info", `notions.${n.id}.sens.${s.id}`, "Aucune glose française");
    }
  }

  // ---- T-CNT-11 / T-CNT-12 : trous ------------------------------------------------------
  for (const n of paquet.notions) {
    if (n.type !== "phrase" || !n.trous) continue;
    const ph: Phrase = n;
    for (const t of ph.trous ?? []) {
      const chemin = `notions.${ph.id}.trous.${t.id}`;
      const positions: number[] = [];
      for (let i = ph.ja.indexOf(t.segment); i !== -1; i = ph.ja.indexOf(t.segment, i + 1)) positions.push(i);
      const occ = t.occurrence ?? 1;
      if (positions.length === 0) ajouter("T-CNT-11", "erreur", chemin, `Le segment « ${t.segment} » n'existe pas dans la phrase`);
      else {
        if (positions.length > 1 && t.occurrence === undefined) ajouter("T-CNT-11", "erreur", chemin, `Le segment « ${t.segment} » apparaît ${positions.length} fois : occurrence obligatoire`);
        if (occ > positions.length) ajouter("T-CNT-11", "erreur", chemin, `Occurrence ${occ} introuvable (${positions.length} présente(s))`);
      }
      if (!ph.utilise.some((x) => x.ref === t.cible)) ajouter("T-CNT-11", "erreur", chemin, `La cible ${t.cible} ne figure pas dans utilise`);
      if (t.distracteurs.length < 2) ajouter("T-CNT-12", "erreur", chemin, "Au moins 2 distracteurs sont nécessaires");
      if (new Set(t.distracteurs).size !== t.distracteurs.length) ajouter("T-CNT-12", "erreur", chemin, "Distracteurs en double");
      if (t.distracteurs.includes(t.segment)) ajouter("T-CNT-12", "erreur", chemin, "Un distracteur est identique à la réponse");
    }
  }

  const par = (g: Gravite) => problemes.filter((p) => p.gravite === g);
  return { ok: par("erreur").length === 0, erreurs: par("erreur"), avertissements: par("avertissement"), infos: par("info"), auto_seulement: autoSeulement };
}

export function statistiques(paquet: Paquet): Record<string, number> {
  const s: Record<string, number> = { notions: paquet.notions.length };
  for (const n of paquet.notions) {
    s[`type:${n.type}`] = (s[`type:${n.type}`] ?? 0) + 1;
    s[`statut:${n.provenance.statut}`] = (s[`statut:${n.provenance.statut}`] ?? 0) + 1;
    s[`origine:${n.provenance.origine}`] = (s[`origine:${n.provenance.origine}`] ?? 0) + 1;
  }
  return s;
}

import { useEffect, useMemo, useState } from "preact/hooks";
import {
  chercherMots, CLE_SIGNALEMENT_CLOS, compositionPreuves, compterIntroduites, confusionsFrequentes, etiquetteCarte, indicateurs, modifierSurcharge, notionsEtudiees, notionsRatees,
  productionsLibres, signalementsOuverts, suivreObjectifs, texteGloses, type EtiquetteCarte,
} from "@japonais/domaine";
import type { Evenement, Unite } from "@japonais/schemas";
import { Badge, Dictionnaire, ecriture, Fiche } from "./commun";
import { chargerEtude, CLE_ETUDIER, type DonneesEtude } from "./donnees-etude";
import { OutilsNotion } from "./OutilsNotion";
import { decalageLocal, messageErreur, type PropsEcran } from "./outils";

const FACETTES: Record<string, string> = { comprendre: "Comprendre un mot", evoquer: "Le dire en japonais", decoder: "Lire les kanji", reconnaitre_forme: "Grammaire en contexte" };
const ETIQUETTES: Record<EtiquetteCarte, string> = { nouveau: "Nouveau", declare_connu: "Déclaré connu", en_apprentissage: "En apprentissage", en_consolidation: "En consolidation", consolide_estimation: "Consolidé (estimation)" };
const ORDRE: EtiquetteCarte[] = ["consolide_estimation", "en_consolidation", "en_apprentissage", "declare_connu"];
const pourcent = (x: number) => `${Math.round(x * 100)} %`;
const date = (ts: number) => new Date(ts).toLocaleDateString("fr-FR", { day: "numeric", month: "long" });
const s = (n: number) => (n > 1 ? "s" : "");

type Vue = { type: "accueil" } | { type: "mot"; id: string } | { type: "production"; unite: Unite };

export function EcranSuivi({ base }: PropsEcran) {
  const [d, setD] = useState<DonneesEtude | null>(null);
  const [evts, setEvts] = useState<Evenement[]>([]);
  const [erreur, setErreur] = useState("");
  const [vue, setVue] = useState<Vue>({ type: "accueil" });
  const charger = async () => {
    try { const [x, e] = await Promise.all([chargerEtude(base), base.tousLesEvenements()]); setEvts(e); setD(x); } catch (e) { setErreur(messageErreur(e)); }
  };
  useEffect(() => { void charger(); }, []);
  const aller = (v: Vue) => { setVue(v); scrollTo(0, 0); if (v.type === "accueil") void charger(); };
  if (erreur) return <p class="alerte" role="alert">{erreur}</p>;
  if (!d) return <p>Chargement…</p>;
  const retour = <button class="lien" onClick={() => aller({ type: "accueil" })}>Retour au suivi</button>;
  if (vue.type === "mot") return <section>{retour}<DetailMot key={vue.id} base={base} d={d} id={vue.id} surErreur={setErreur} /></section>;
  if (vue.type === "production") return <section>{retour}<Production base={base} unite={vue.unite} evts={evts} recharger={charger} /></section>;
  return <Accueil base={base} d={d} evts={evts} aller={aller} recharger={charger} />;
}

function Accueil({ base, d, evts, aller, recharger }: PropsEcran & { d: DonneesEtude; evts: Evenement[]; aller: (v: Vue) => void; recharger: () => Promise<void> }) {
  const [requete, setRequete] = useState("");
  const [copie, setCopie] = useState("");
  const maintenant = useMemo(() => Date.now(), [evts]);
  const calcul = useMemo(() => ({
    facettes: indicateurs(evts, d.etats, maintenant).filter((f) => f.progression.total > 0),
    ratees: notionsRatees(evts, maintenant), confusions: confusionsFrequentes(evts), signalements: signalementsOuverts(evts, d.reglages),
    unites: d.unites.map((u) => ({ u, objectifs: suivreObjectifs(u, evts, d.etats), etudiables: u.notions.filter((n) => d.lexemes.has(n) || d.grammaires.has(n)) })),
  }), [evts, d]);
  const etudiees = useMemo(() => notionsEtudiees(d.etats), [d]);
  const trouves = useMemo(() => chercherMots(d.lexemes.values(), requete, 30, (id) => etudiees.has(id)), [requete, d]);
  const nom = (id: string) => { const m = d.lexemes.get(id); return m ? ecriture(m).graphie : (d.grammaires.get(id)?.motif ?? d.phrases.find((p) => p.id === id)?.ja ?? id); };
  const lien = (id: string) => (d.lexemes.has(id) ? <button class="lien texte" lang="ja" onClick={() => aller({ type: "mot", id })}>{nom(id)}</button> : <span lang="ja">{nom(id)}</span>);

  return (
    <section>
      <h2>Chercher un mot</h2>
      <input type="search" aria-label="Chercher un mot" class="recherche" placeholder="kanji, kana, rōmaji ou français" value={requete} onInput={(e) => setRequete(e.currentTarget.value)} autocomplete="off" autocorrect="off" autocapitalize="none" spellcheck={false} />
      {requete.trim() && (trouves.length === 0 ? <p>Aucun mot trouvé dans tes paquets.</p>
        : <ul class="resultats">{trouves.map((m) => { const e = ecriture(m); return <li key={m.id}><button onClick={() => aller({ type: "mot", id: m.id })}><span lang="ja">{e.graphie}{e.lecture !== e.graphie ? `（${e.lecture}）` : ""}</span> <span>{texteGloses(m)}</span> <Badge notion={m} court /></button></li>; })}</ul>)}

      <h2>Ce que tu as étudié</h2>
      <p class="discret">« Étudié » ne veut pas dire « su ».</p>
      {calcul.facettes.length === 0 && <p>Rien encore : fais une première séance.</p>}
      {calcul.facettes.map((f) => (
        <div class="bloc" key={f.facette}>
          <h3>{FACETTES[f.facette] ?? f.facette}</h3>
          <dl class="mesures">
            {ORDRE.filter((e) => f.progression.par_etiquette[e] > 0).map((e) => <div key={e}><dt>{ETIQUETTES[e]}</dt><dd>{f.progression.par_etiquette[e]}</dd></div>)}
          </dl>
          <p class="discret">Preuves : {f.progression.composition}</p>
          <p><strong>14 derniers jours :</strong> {f.performance.insuffisant
            ? (f.performance.n === 0 && f.performance.n_auto > 0 ? "aucune réponse corrigée" : `pas assez de réponses corrigées (${f.performance.n} sur 20)`)
            : `${pourcent(f.performance.taux!)} de réussite sur ${f.performance.n} réponses corrigées, ${((f.performance.latence_mediane_ms ?? 0) / 1000).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} s en médiane`}.
            {f.performance.n_auto > 0 && <span class="discret"> À part : {f.performance.n_auto} auto-évaluation{s(f.performance.n_auto)}.</span>}</p>
        </div>
      ))}

      {calcul.unites.map(({ u, objectifs, etudiables }) => (
        <div key={u.id}>
          <h2>{u.titre}</h2>
          <p>{u.situation}</p>
          <p class="discret">{compterIntroduites(etudiables, d.etats)} notion{s(compterIntroduites(etudiables, d.etats))} étudiée{s(compterIntroduites(etudiables, d.etats))} sur {etudiables.length}</p>
          <ul class="liste">{objectifs.map((o) => (
            <li key={o.id} class="bloc">
              <strong>{o.enonce}</strong>
              <p class={o.etat === "atteint_estimation" ? "succes" : "discret"}>
                {o.etat === "atteint_estimation" ? "Atteint (estimation)" : o.etat === "en_cours" ? "En cours" : "Pas commencé"} · {o.preuves} réponse{s(o.preuves)} corrigée{s(o.preuves)} (il en faut {o.preuves_requises}){o.taux !== null ? ` · ${pourcent(o.taux)} de réussite récente (il faut ${pourcent(o.taux_requis)})` : ""}
              </p>
            </li>))}</ul>
          <button onClick={() => aller({ type: "production", unite: u })}>Écrire un texte libre</button>
        </div>
      ))}

      {calcul.ratees.length > 0 && <>
        <h2>Les plus ratés</h2>
        <ul class="resultats">{calcul.ratees.map((r) => <li key={r.notion}>{lien(r.notion)} <span class="discret">{r.reponses > 0 ? `${r.erreurs} erreur${s(r.erreurs)} sur ${r.reponses} réponse${s(r.reponses)} corrigée${s(r.reponses)}` : ""}{r.a_revoir_auto > 0 ? `${r.reponses > 0 ? " · " : ""}${r.a_revoir_auto} « À revoir »` : ""}</span></li>)}</ul>
      </>}
      {calcul.confusions.length > 0 && <>
        <h2>Tes confusions</h2>
        <ul class="resultats">{calcul.confusions.map((c) => <li key={c.notion + c.avec}>{lien(c.notion)} pris pour {lien(c.avec)} <span class="discret">{c.fois} fois</span></li>)}</ul>
      </>}
      {calcul.signalements.length > 0 && <>
        <h2>Signalements ({calcul.signalements.length})</h2>
        <ul class="liste">{calcul.signalements.map((x) => (
          <li key={x.id} class="bloc">{lien(x.notion)} <span class="discret">{x.nature}, {date(x.ts)}</span><p>{x.note}</p>
            <button class="lien" onClick={() => void base.enregistrer({ type: "reglage", charge: { cle: CLE_SIGNALEMENT_CLOS + x.id, valeur: true } }, decalageLocal()).then(recharger)}>Réglé</button></li>))}</ul>
        <button onClick={() => {
          const texte = calcul.signalements.map((x) => `${nom(x.notion)} (${x.notion}) [${x.nature}] ${x.note}`).join("\n");
          if (navigator.clipboard?.writeText) navigator.clipboard.writeText(texte).then(() => setCopie("Copié."), () => setCopie("Copie impossible."));
          else setCopie("Copie impossible.");
        }}>Copier la liste</button> {copie && <span role="status">{copie}</span>}
      </>}
    </section>
  );
}

function DetailMot({ base, d, id, surErreur }: PropsEcran & { d: DonneesEtude; id: string; surErreur: (m: string) => void }) {
  const [, redessiner] = useState(0);
  const mot = d.lexemes.get(id);
  if (!mot) return <p>Ce mot n'est plus installé.</p>;
  const suspendues = new Set(d.surcharges.get(id)?.cartes_suspendues ?? []);
  const cartes = mot.etudes.flatMap((e) => ["comprendre", "evoquer", "decoder"].filter((f) => e.facettes.some((x) => x === f) || d.etats.has(`${id}~${e.id}~${f}`)).map((f) => ({ f, carte: `${id}~${e.id}~${f}` })));
  const etudie = cartes.some((c) => d.etats.has(c.carte));
  const exemples = d.phrases.filter((p) => p.utilise.some((u) => u.ref === id));
  const enregistrer = (p: Promise<unknown>, apres: () => void) => void p.then(() => { apres(); redessiner((n) => n + 1); }, (e) => surErreur(messageErreur(e)));
  return (
    <>
      <div class="fiche"><Fiche mot={mot} /></div>
      <Dictionnaire mot={mot} />
      {mot.provenance.source && <p class="discret">Source : {mot.provenance.source}</p>}
      {exemples.map((p) => <div class="exemple" key={p.id}><p lang="ja">{p.ja}</p><p class="discret">{p.traductions.fr}</p></div>)}
      <h2>Tes cartes</h2>
      <ul class="liste">{cartes.map(({ f, carte }) => {
        const e = d.etats.get(carte);
        const arret = suspendues.has(carte);
        return (
          <li key={carte} class="bloc">
            <strong>{FACETTES[f]}</strong>
            <p>{arret ? "Suspendue" : ETIQUETTES[etiquetteCarte(e)]}{e && !arret && e.statut !== "nouveau" ? ` · prochaine révision le ${date(e.echeance)}` : ""}</p>
            {e && <p class="discret">Preuves : {compositionPreuves(e)}</p>}
            <button class="lien" onClick={() => { const x = modifierSurcharge(id, d.surcharges.get(id), arret ? { reprendre: carte } : { suspendre: carte }); enregistrer(base.enregistrer({ type: "surcharge_notion", charge: x }, decalageLocal()), () => d.surcharges.set(id, x)); }}>{arret ? "Reprendre" : "Ne plus me la montrer"}</button>
          </li>);
      })}</ul>
      {!etudie && (d.a_etudier.has(id) ? <p class="succes">Prévu dans tes prochains nouveaux mots.</p>
        : <button class="principal" onClick={() => enregistrer(base.enregistrer({ type: "reglage", charge: { cle: CLE_ETUDIER + id, valeur: true } }, decalageLocal()), () => d.a_etudier.add(id))}>Étudier ce mot</button>)}
      <OutilsNotion base={base} notion={id} surcharges={d.surcharges} />
    </>
  );
}

function Production({ base, unite, evts, recharger }: PropsEcran & { unite: Unite; evts: Evenement[]; recharger: () => Promise<void> }) {
  const [texte, setTexte] = useState("");
  const [message, setMessage] = useState("");
  const consigne = `Sans modèle, écris quelques phrases en japonais. ${unite.situation}`;
  const passees = productionsLibres(evts).filter((p) => p.unite === unite.id);
  const faire = (p: Promise<unknown>, m: string) => p.then(async () => { await recharger(); setMessage(m); return true; }, (e) => { setMessage(messageErreur(e)); return false; });
  return (
    <>
      <h2>Texte libre</h2>
      <p>{consigne}</p>
      <p class="discret">L'application ne corrige pas ce texte et il ne change aucun de tes résultats. Fais-le relire par un professeur ou un ami japonais.</p>
      <textarea spellcheck={false} autocomplete="off" lang="ja" rows={6} aria-label="Ton texte" value={texte} onInput={(e) => setTexte(e.currentTarget.value)} />
      <button class="principal" disabled={!texte.trim()} onClick={() => void faire(base.enregistrer({ type: "production", charge: { id: `p-${Date.now()}`, unite: unite.id, consigne, texte: texte.trim(), evaluation: "non_evaluee" } }, decalageLocal()), "Texte enregistré.").then((ok) => { if (ok) setTexte(""); })}>Enregistrer</button>
      {message && <p role="status">{message}</p>}
      {passees.length > 0 && <h2>Tes textes</h2>}
      <ul class="liste">{passees.map((p) => {
        const oui = new Set((p.criteres ?? []).filter((c) => c.ok).map((c) => c.id));
        return (
          <li key={p.id} class="bloc">
            <p class="discret">{date(p.ts)} · non évalué</p>
            <p class="texte-libre" lang="ja">{p.texte}</p>
            <fieldset class="criteres"><legend>Ton propre avis</legend>
              {unite.objectifs.map((o) => <label class="case" key={o.id}><input type="checkbox" checked={oui.has(o.id)} onChange={(e) => {
                const coche = e.currentTarget.checked;
                void faire(base.enregistrer({ type: "evaluation_production", charge: { production: p.id, evaluation: "auto", criteres: unite.objectifs.map((x) => ({ id: x.id, ok: x.id === o.id ? coche : oui.has(x.id) })) } }, decalageLocal()), "Avis enregistré.");
              }} /> <span>{o.enonce.fr}</span></label>)}
            </fieldset>
          </li>);
      })}</ul>
    </>
  );
}

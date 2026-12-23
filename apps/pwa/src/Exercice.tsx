import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import type { ComponentChildren } from "preact";
import {
  ajouterLecture, apercuDelais, cleMot, corrigerSaisie, exercicesPossibles, indiceProgressif, modifierSurcharge, motsDeMemeGlose, motsProches, poserTrou, qcmSens,
  romajiVersKana, saisieInvalide, texteGloses, type CarteDef, type EtatCarte, type Option, type TrouPose,
} from "@japonais/domaine";
import type { EvenementTentative, Exercice as TypeExercice, Grammaire, Lexeme, Note, Phrase } from "@japonais/schemas";
import { CLE_ETUDIER, type DonneesEtude } from "./donnees-etude";
import { Ecouter, ecriture, Fiche, MentionRegle, MotJaponais, Source } from "./commun";
import { Icone } from "./Icones";
import { OutilsNotion } from "./OutilsNotion";
import { decalageLocal, dureeLisible, messageErreur, type PropsEcran } from "./outils";

export type Issue = "decouverte" | "repondu" | "neutralisee";
export interface PropsExercice {
  base: PropsEcran["base"]; d: DonneesEtude; def: CarteDef; seance: string; decouvrir: boolean;
  surFin: (issue: Issue, etat: EtatCarte | undefined) => void;
  surResultat: (r: "juste" | "fausse" | "auto" | "annulee", libelle: string) => void;
  surErreur: (m: string) => void;
}

const NOTES: { note: Note; titre: string }[] = [
  { note: "a_revoir", titre: "À revoir" }, { note: "difficile", titre: "Difficile" }, { note: "bien", titre: "Bien" }, { note: "facile", titre: "Facile" },
];
const ERREURS: Record<string, string> = {
  orthographe: "Presque : un kana de différence. Vérifie les voyelles longues, le petit っ et les ゛.",
  confusion: "Tu as donné un autre mot.",
};

export function Exercice(p: PropsExercice) {
  const { d, def } = p;
  const mot = d.lexemes.get(def.notion);
  const grammaire = d.grammaires.get(def.notion);
  // Choisi une seule fois par présentation : sinon les options changeraient d'ordre à chaque affichage.
  const choix = useMemo((): { type: TypeExercice; options?: Option[]; trou?: TrouPose } | null => {
    const trous = d.trous.get(def.carte) ?? [];
    for (const type of exercicesPossibles({ facette: def.facette, mot, etude: def.etude, etat: d.etats.get(def.carte), mode: d.mode, ambigu: d.ambigu_etudie, trous: trous.length })) {
      if (type === "qcm_sens") {
        const options = mot && qcmSens(mot, d.lexemes.values(), d.relations, Math.random);
        if (options) return { type, options };
      } else if (type === "qcm_grammaire" || type === "qcm_trou") {
        const t = trous[Math.floor(Math.random() * trous.length)];
        const trou = t && poserTrou(t.phrase, t.trou, Math.random);
        if (trou) return { type, trou };
      } else return { type };
    }
    return null;
  }, []);

  useEffect(() => { if (!choix && !p.decouvrir) p.surFin("neutralisee", undefined); }, []);

  if (p.decouvrir) return <Decouverte {...p} mot={mot} grammaire={grammaire} />;
  if (!choix) return null;
  if (choix.trou) return <QcmTrou {...p} type={choix.type} trou={choix.trou} grammaire={grammaire} />;
  if (!mot) return null;
  if (choix.options) return <QcmSens {...p} mot={mot} options={choix.options} />;
  return choix.type === "saisie_lecture" ? <Saisie {...p} mot={mot} /> : <CarteAuto {...p} mot={mot} />;
}

// ------------------------------------------------------------------------------------------------ communs

type Tentative = Omit<EvenementTentative["charge"], "carte" | "seance" | "mode" | "latence_ms" | "normalisee"> & { normalisee?: string };

/** Enregistre au moment de la réponse (et non au « Continuer ») : fermer l'application ne perd rien. */
function useReponse({ base, d, def, seance, surErreur }: PropsExercice) {
  const debut = useRef(performance.now());
  const occupe = useRef(false);
  const etat = useRef<EtatCarte | undefined>(d.etats.get(def.carte));
  const executer = async (travail: () => Promise<void>): Promise<boolean> => {
    if (occupe.current) return false; // double tap
    occupe.current = true;
    try { await travail(); etat.current = await base.etatCarte(def.carte); return true; }
    catch (e) { surErreur(`Réponse non enregistrée. ${messageErreur(e)}`); return false; }
    finally { occupe.current = false; }
  };
  const latence = () => Math.max(0, Math.round(performance.now() - debut.current));
  const tenter = async (t: Tentative, latence_ms = latence()): Promise<string | null> => {
    let id: string | null = null;
    const avant = d.etats.get(def.carte);
    const recall_predit = avant ? base.planificateur.retrievabilite(avant, Date.now()) : null; // sert à la calibration (§8.3), jamais affiché
    await executer(async () => { id = (await base.enregistrer({ type: "tentative", charge: { ...t, ...(recall_predit === null ? {} : { recall_predit }), normalisee: t.normalisee ?? t.reponse, carte: def.carte, latence_ms, seance, mode: d.mode } }, decalageLocal())).id; });
    return id;
  };
  const contester = (tentative_id: string, motif: "synonyme" | "autre", avant?: () => Promise<unknown>) =>
    executer(async () => { await avant?.(); await base.enregistrer({ type: "contestation", charge: { tentative_id, carte: def.carte, motif } }, decalageLocal()); });
  return { etat, executer, tenter, contester, latence };
}

function Proches({ d, mot, confondu, sauf }: { d: DonneesEtude; mot: Lexeme; confondu?: string | undefined; sauf?: string | undefined }) {
  const liste = useMemo(() => motsProches(mot, d.lexemes.values(), d.relations, motsDeMemeGlose(mot, d.ambigu), confondu).filter((m) => m.id !== sauf), []);
  if (liste.length === 0) return null;
  return (
    <>
      <dt>À ne pas confondre avec</dt>
      {liste.map((m) => { const e = ecriture(m); return <dd key={m.id}><span lang="ja">{e.graphie}{e.lecture !== e.graphie ? `（${e.lecture}）` : ""}</span> {texteGloses(m)}</dd>; })}
    </>
  );
}

const Actions = ({ children }: { children: ComponentChildren }) => <div class="actions">{children}</div>;

/** Signe et mot ensemble : le résultat ne repose jamais sur la couleur seule. */
const Verdict = ({ juste, texte }: { juste: boolean; texte?: string }) => (
  <p class={`verdict ${juste ? "ok" : "non"}`} role="status"><Icone nom={juste ? "juste" : "fermer"} />{texte ?? (juste ? "Juste" : "Pas tout à fait")}</p>
);

function Continuer({ onClick }: { onClick: () => void }) {
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => ref.current?.focus({ preventScroll: true }), []);
  return <button ref={ref} class="principal" onClick={onClick}>Continuer</button>;
}

function ExemplePhrase({ phrase }: { phrase: Phrase }) {
  return <div class="exemple"><p lang="ja">{phrase.ja}</p><p class="discret" lang="ja">{phrase.lecture_kana}</p><p class="discret">{phrase.traductions.fr}</p></div>;
}

/** Vocabulaire passif : on garde « comprendre » et « lire », on arrête « dire ». Réversible dans la fiche du mot. */
function LireSuffit({ base, d, def, mot, surErreur, onFait }: PropsExercice & { mot: Lexeme; onFait: () => void }) {
  if (def.facette !== "evoquer") return null;
  const charge = modifierSurcharge(mot.id, d.surcharges.get(mot.id), { suspendre: def.carte });
  return <button class="lien" onClick={() => void base.enregistrer({ type: "surcharge_notion", charge }, decalageLocal()).then(() => { d.surcharges.set(mot.id, charge); onFait(); }, (e) => surErreur(messageErreur(e)))}>Le comprendre me suffit</button>;
}

// ------------------------------------------------------------------------------------------------ découverte

function Decouverte(p: PropsExercice & { mot: Lexeme | undefined; grammaire: Grammaire | undefined }) {
  const { d, def, mot, grammaire, base, seance } = p;
  const { etat, executer } = useReponse(p);
  const exemple = d.phrases.find((x) => x.utilise.some((u) => u.ref === def.notion));
  const suivre = (issue: Issue, travail: () => Promise<unknown>) => void executer(async () => { await travail(); }).then((ok) => { if (ok) p.surFin(issue, etat.current); });
  return (
    <div class="carte">
      <p class="question">{mot ? "Nouveau mot" : "Nouveau point de grammaire"}</p>
      {mot && <Fiche mot={mot} etude={def.etude} />}
      {grammaire && <><MentionRegle grammaire={grammaire} /><h2>{grammaire.titre.fr}</h2><p class="motif" lang="ja">{grammaire.motif}</p><p class="explication">{grammaire.explication.fr}</p></>}
      {exemple && <ExemplePhrase phrase={exemple} />}
      {grammaire && <Source notion={grammaire} />}
      <Actions>
        <button class="principal" onClick={() => suivre("decouverte", () => base.enregistrer({ type: "exposition", charge: { notion: def.notion, contexte: "introduction", seance } }, decalageLocal()))}>J'ai lu</button>
        <button class="lien" onClick={() => suivre("repondu", () => base.enregistrer({ type: "declaration_connu", charge: { carte: def.carte, evaluation: "auto" } }, decalageLocal()))}>Je connais déjà</button>
      </Actions>
    </div>
  );
}

// ------------------------------------------------------------------------------------------------ carte auto-évaluée

const QUESTIONS: Record<string, string> = { comprendre: "Que veut dire ce mot ?", evoquer: "Comment le dit-on en japonais ?", decoder: "Comment se lit ce mot ?" };

function Recto({ mot, def }: { mot: Lexeme; def: CarteDef }) {
  const { graphie, lecture } = ecriture(mot, def.etude);
  const indice = mot.etudes.find((e) => e.id === def.etude)?.desambiguisation?.fr;
  return (
    <>
      <p class="question">{QUESTIONS[def.facette]}</p>
      {def.facette === "evoquer"
        ? <><p class="recto">{texteGloses(mot)}</p>{indice && <p class="discret">{indice}</p>}</>
        : <MotJaponais texte={graphie} />}
      {def.facette === "comprendre" && lecture !== graphie && <p class="lecture" lang="ja">{lecture}</p>}
    </>
  );
}

function CarteAuto(p: PropsExercice & { mot: Lexeme }) {
  const { d, def, mot, base } = p;
  const { etat, tenter, latence } = useReponse(p);
  const [retournee, setRetournee] = useState(false);
  const mesure = useRef(0);
  const delais = useMemo(() => apercuDelais(def.carte, d.etats.get(def.carte), base.planificateur, Date.now(), false), [retournee]);
  const autres = def.facette === "evoquer" ? motsDeMemeGlose(mot, d.ambigu).flatMap((id) => d.lexemes.get(id) ?? []).filter((m) => cleMot(m) !== cleMot(mot)) : [];
  const noter = async (note: Note) => {
    const id = await tenter({ exercice: "carte_auto", evaluation: "auto", reponse: "", correct: note !== "a_revoir", note_auto: note, indice: false }, mesure.current);
    if (id) { p.surResultat("auto", ""); p.surFin("repondu", etat.current); }
  };
  return (
    <div class="carte">
      {retournee ? <><p class="question">{QUESTIONS[def.facette]}</p><Fiche mot={mot} etude={def.etude} /></> : <Recto mot={mot} def={def} />}
      {retournee && <OutilsNotion base={base} notion={mot.id} surcharges={d.surcharges} />}
      {retournee && <LireSuffit {...p} onFait={() => p.surFin("neutralisee", d.etats.get(def.carte))} />}
      {retournee && autres.length > 0 && <p class="discret">Même traduction : <span lang="ja">{autres.slice(0, 4).map((m) => ecriture(m).graphie).join("、")}</span>. Si tu as pensé à l'un d'eux, ce n'est pas une faute de sens.</p>}
      <Actions>
        {!retournee
          ? <button class="principal" onClick={() => { mesure.current = latence(); setRetournee(true); }}>Montrer la réponse</button>
          : <div class="notes">{NOTES.map((n) => <button key={n.note} class={n.note} onClick={() => void noter(n.note)}>{n.titre}<small>{dureeLisible(delais[n.note])}</small></button>)}</div>}
      </Actions>
    </div>
  );
}

// ------------------------------------------------------------------------------------------------ QCM

function Options({ options, japonais, onChoix }: { options: Option[]; japonais: boolean; onChoix: (o: Option) => void }) {
  return <div class="options">{options.map((o) => <button key={o.texte} {...(japonais ? { lang: "ja" } : {})} onClick={() => onChoix(o)}>{o.texte}</button>)}</div>;
}

/** Réponse jugée fausse à tort (contenu non vérifié) : la tentative est neutralisée, sans effet sur les révisions. */
function Contester({ onClick, fait }: { onClick: () => void; fait: boolean }) {
  return fait ? <p class="succes" role="status">Réponse non comptée.</p> : <button class="lien" onClick={onClick}>Ma réponse était aussi valable</button>;
}

function useQcm(p: PropsExercice, type: TypeExercice, libelle: string) {
  const r = useReponse(p);
  const [choisie, setChoisie] = useState<Option | null>(null);
  const [neutre, setNeutre] = useState(false);
  const id = useRef<string | null>(null);
  const choisir = async (o: Option, indice: boolean) => {
    id.current = await r.tenter({ exercice: type, evaluation: "objectif", reponse: o.texte, correct: o.correcte, indice, ...(o.correcte ? {} : { type_erreur: o.notion ? "confusion" as const : "forme" as const, ...(o.notion ? { confondu_avec: o.notion } : {}) }) });
    if (!id.current) return;
    p.surResultat(o.correcte ? "juste" : "fausse", libelle);
    setChoisie(o);
  };
  const contester = async () => { if (id.current && await r.contester(id.current, "autre")) { p.surResultat("annulee", ""); setNeutre(true); } };
  return { choisie, neutre, choisir, contester, continuer: () => p.surFin(neutre ? "neutralisee" : "repondu", r.etat.current) };
}

function QcmSens(p: PropsExercice & { mot: Lexeme; options: Option[] }) {
  const { mot, def, d } = p;
  const q = useQcm(p, "qcm_sens", ecriture(mot, def.etude).graphie);
  if (!q.choisie) return <div class="carte"><Recto mot={mot} def={def} /><Options options={p.options} japonais={false} onChoix={(o) => void q.choisir(o, false)} /></div>;
  const faux = !q.choisie.correcte;
  const pris = d.lexemes.get(q.choisie.notion ?? "");
  return (
    <div class="carte retour">
      <Verdict juste={!faux} />
      <Fiche mot={mot} etude={def.etude} />
      {faux && <div class="encart"><dl>
        <dt>Ta réponse</dt>
        <dd>{q.choisie.texte} {pris && <span class="discret" lang="ja">{ecriture(pris).graphie}{ecriture(pris).lecture !== ecriture(pris).graphie ? `（${ecriture(pris).lecture}）` : ""}</span>}</dd>
        <Proches d={d} mot={mot} confondu={q.choisie.notion} sauf={q.choisie.notion} />
      </dl></div>}
      <OutilsNotion base={p.base} notion={mot.id} surcharges={d.surcharges} />
      <Actions><Continuer onClick={q.continuer} />{faux && <Contester fait={q.neutre} onClick={() => void q.contester()} />}</Actions>
    </div>
  );
}

function QcmTrou(p: PropsExercice & { type: TypeExercice; trou: TrouPose; grammaire: Grammaire | undefined }) {
  const { trou, grammaire } = p;
  const q = useQcm(p, p.type, grammaire ? grammaire.motif : trou.trou.segment);
  const [lecture, setLecture] = useState(false);
  const [aide, setAide] = useState(false);
  const phrase = <p class="phrase" lang="ja">{trou.avant}<span class={`trou ${q.choisie ? "rempli" : ""}`}>{q.choisie ? trou.trou.segment : "\u00a0"}</span>{trou.apres}</p>;
  const traduction = <p class="traduction">{trou.phrase.traductions.fr}</p>;
  if (!q.choisie) {
    return (
      <div class="carte">
        <p class="question">Complète la phrase</p>
        {phrase}
        {traduction}
        {lecture && <p class="discret" lang="ja">{trou.lecture_masquee}</p>}
        {aide && <p class="discret">{trou.trou.indice?.fr}</p>}
        <div>
          {!lecture && trou.lecture_masquee && <button class="lien" onClick={() => setLecture(true)}>Lecture</button>}
          {!aide && trou.trou.indice?.fr && <button class="lien" onClick={() => setAide(true)}>Indice</button>}
        </div>
        <Options options={trou.options} japonais onChoix={(o) => void q.choisir(o, lecture || aide)} />
      </div>
    );
  }
  const faux = !q.choisie.correcte;
  return (
    <div class="carte retour">
      <Verdict juste={!faux} />
      {phrase}
      <p class="discret" lang="ja">{trou.phrase.lecture_kana}</p>
      {traduction}
      <Ecouter texte={trou.phrase.ja} />
      {(faux || grammaire) && <div class="encart">
        {faux && <dl><dt>Ta réponse</dt><dd lang="ja">{q.choisie.texte}</dd></dl>}
        {grammaire && <><MentionRegle grammaire={grammaire} /><p class="explication">{grammaire.explication.fr}</p></>}
      </div>}
      <Puces {...p} phrase={trou.phrase} />
      <OutilsNotion base={p.base} notion={trou.phrase.id} surcharges={p.d.surcharges} />
      <Actions><Continuer onClick={q.continuer} />{faux && <Contester fait={q.neutre} onClick={() => void q.contester()} />}</Actions>
    </div>
  );
}

/** Mots de la phrase : un appui montre la définition et propose de les étudier. */
function Puces({ d, phrase, base, surErreur }: PropsExercice & { phrase: Phrase }) {
  const [ouvert, setOuvert] = useState<string | null>(null);
  const [, redessiner] = useState(0);
  const mots = [...new Set(phrase.utilise.map((u) => u.ref))].flatMap((id) => d.lexemes.get(id) ?? []);
  if (mots.length === 0) return null;
  const m = mots.find((x) => x.id === ouvert);
  const connu = m && (d.a_etudier.has(m.id) || m.etudes.some((e) => e.facettes.some((f) => (d.etats.get(`${m.id}~${e.id}~${f}`)?.statut ?? "nouveau") !== "nouveau")));
  const etudier = (id: string) => void base.enregistrer({ type: "reglage", charge: { cle: `${CLE_ETUDIER}${id}`, valeur: true } }, decalageLocal())
    .then(() => { d.a_etudier.add(id); redessiner((n) => n + 1); }, (e) => surErreur(messageErreur(e)));
  return (
    <div class="puces">
      {mots.map((x) => <button key={x.id} lang="ja" aria-expanded={x.id === ouvert} onClick={() => setOuvert(x.id === ouvert ? null : x.id)}>{ecriture(x).graphie}</button>)}
      {m && <p><span lang="ja">{ecriture(m).lecture}</span> : {texteGloses(m)} {connu ? <span class="discret">(déjà dans tes révisions ou prévu)</span> : <button class="lien" onClick={() => etudier(m.id)}>Étudier ce mot</button>}</p>}
    </div>
  );
}

// ------------------------------------------------------------------------------------------------ saisie de la lecture

function Saisie(p: PropsExercice & { mot: Lexeme }) {
  const { d, def, mot, base } = p;
  const r = useReponse(p);
  const champ = useRef<HTMLInputElement>(null);
  const [texte, setTexte] = useState("");
  const [message, setMessage] = useState("");
  const [synonyme, setSynonyme] = useState<Lexeme | null>(null);
  const [resultat, setResultat] = useState<{ id: string; juste: boolean; type?: string | undefined; confondu?: string | undefined; reponse: string } | null>(null);
  const [neutre, setNeutre] = useState("");
  const [passif, setPassif] = useState(false);
  const { graphie, lecture } = ecriture(mot, def.etude);
  const kana = romajiVersKana(texte);
  useEffect(() => champ.current?.focus(), []);

  const valider = async (abandon: boolean) => {
    if (!abandon) { const m = saisieInvalide(kana); if (m) { setMessage(m); return; } }
    setMessage("");
    const reponse = abandon ? "" : kana;
    const synonymes = def.facette === "evoquer" && !synonyme ? motsDeMemeGlose(mot, d.ambigu).flatMap((id) => d.lexemes.get(id) ?? []) : [];
    const c = corrigerSaisie({ reponse, mot, extra: d.surcharges.get(mot.id)?.acceptees_extra?.[def.etude]?.lectures ?? [], synonymes, tous: d.lexemes.values() });
    const juste = c.verdict === "correct";
    const id = await r.tenter({
      exercice: "saisie_lecture", evaluation: "objectif", reponse: abandon ? "" : texte, normalisee: reponse, correct: c.verdict === "synonyme_valide" ? null : juste, indice: synonyme !== null,
      ...(c.type_erreur ? { type_erreur: c.type_erreur } : {}), ...(c.confondu_avec ? { confondu_avec: c.confondu_avec } : {}),
    });
    if (!id) return;
    if (c.verdict === "synonyme_valide") { setSynonyme(d.lexemes.get(c.confondu_avec ?? "") ?? mot); setTexte(""); champ.current?.focus(); return; }
    champ.current?.blur();
    p.surResultat(juste ? "juste" : "fausse", graphie);
    setResultat({ id, juste, type: c.type_erreur, confondu: c.confondu_avec, reponse });
  };

  const annuler = async (accepter: boolean) => {
    if (!resultat) return;
    const surcharge = accepter ? ajouterLecture(mot.id, d.surcharges.get(mot.id), def.etude, resultat.reponse) : null;
    const ok = await r.contester(resultat.id, accepter ? "synonyme" : "autre", surcharge ? () => base.enregistrer({ type: "surcharge_notion", charge: surcharge }, decalageLocal()) : undefined);
    if (!ok) return;
    if (surcharge) d.surcharges.set(mot.id, surcharge);
    p.surResultat("annulee", "");
    setNeutre(accepter ? `Noté : ${resultat.reponse} sera accepté pour cette carte.` : "Réponse non comptée.");
  };

  if (resultat) {
    return (
      <div class="carte retour">
        <Verdict juste={resultat.juste} {...(resultat.juste || resultat.reponse ? {} : { texte: "Voici la réponse" })} />
        <Fiche mot={mot} etude={def.etude} />
        {!resultat.juste && <div class="encart">
          {ERREURS[resultat.type ?? ""] && <p>{ERREURS[resultat.type!]}</p>}
          <dl>
            {resultat.reponse && <><dt>Ta réponse</dt><dd lang="ja">{resultat.reponse}</dd></>}
            <Proches d={d} mot={mot} confondu={resultat.confondu} />
          </dl>
        </div>}
        <OutilsNotion base={base} notion={mot.id} surcharges={d.surcharges} />
        {passif ? <p class="succes" role="status">Noté : on ne te demandera plus de dire ce mot.</p> : <LireSuffit {...p} onFait={() => setPassif(true)} />}
        <Actions>
          <Continuer onClick={() => p.surFin(neutre || passif ? "neutralisee" : "repondu", r.etat.current)} />
          {neutre ? <p class="succes" role="status">{neutre}</p>
            : !resultat.juste && resultat.reponse && (def.facette === "evoquer" && resultat.type === "confusion"
              ? <button class="lien" onClick={() => void annuler(true)}>Ce mot est aussi valide</button>
              : <Contester fait={false} onClick={() => void annuler(false)} />)}
        </Actions>
      </div>
    );
  }
  return (
    <div class="carte">
      <Recto mot={mot} def={def} />
      {synonyme && <p role="status">Autre mot valide : <span lang="ja">{ecriture(synonyme).graphie}</span>. Ce n'est pas celui attendu : il commence par <strong lang="ja">{indiceProgressif(lecture)}</strong>.</p>}
      <form class="saisie" onSubmit={(e) => { e.preventDefault(); void valider(false); }}>
        <p class="apercu" lang="ja" aria-live="polite">{kana || "　"}</p>
        <label>Lecture, en rōmaji ou en kana
          <input ref={champ} type="text" value={texte} onInput={(e) => { setTexte(e.currentTarget.value); setMessage(""); }}
            autocomplete="off" autocorrect="off" autocapitalize="none" spellcheck={false} enterkeyhint="done" />
        </label>
        {message && <p class="alerte" role="alert">{message}</p>}
        <button class="principal" type="submit">Vérifier</button>
        <button class="lien" type="button" onClick={() => void valider(true)}>Je ne sais pas</button>
        <p class="discret">ー s'écrit avec le tiret : ko-hi-</p>
      </form>
    </div>
  );
}

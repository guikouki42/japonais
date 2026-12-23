import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import {
  apercuDelais, composerFile, estLexeme, motsDeMemeGlose, NOUVELLES_PAR_JOUR, revientDansLaSeance, sourcesDeNouveautes,
  type CarteDef, type EtatCarte, type FileSeance, type Source,
} from "@japonais/domaine";
import type { Lexeme, Note } from "@japonais/schemas";
import { audio, decalageLocal, dureeLisible, messageErreur, type PropsEcran } from "./outils";

const TITRES: Record<string, string> = { comprendre: "Que veut dire ce mot ?", evoquer: "Comment le dit-on en japonais ?", decoder: "Comment se lit ce mot ?" };
const NOTES: { note: Note; titre: string }[] = [
  { note: "a_revoir", titre: "À revoir" }, { note: "difficile", titre: "Difficile" }, { note: "bien", titre: "Bien" }, { note: "facile", titre: "Facile" },
];

interface Donnees { lexemes: Map<string, Lexeme>; sources: Source[]; source: Source | undefined; ambigu: Map<string, Set<string>>; etats: Map<string, EtatCarte>; file: FileSeance }

export function EcranEtude({ base, surSeance, versPaquets }: PropsEcran & { surSeance: (enCours: boolean) => void; versPaquets: () => void }) {
  const [d, setD] = useState<Donnees | null>(null);
  const [erreur, setErreur] = useState("");
  const [file, setFile] = useState<CarteDef[] | null>(null);
  const [bilan, setBilan] = useState<Record<Note, number> | null>(null);
  const seance = useRef("");
  const [cloture, setCloture] = useState(false);

  const charger = async () => {
    try {
      const [notions, parcours, etats, ambigu, reglages, surcharges] = await Promise.all([
        base.toutesLesNotions(), base.tousLesParcours(), base.tousLesEtats(), base.ambiguite(), base.lireReglages(), base.lireSurcharges(),
      ]);
      const sources = sourcesDeNouveautes(notions, parcours);
      const source = sources.find((s) => s.id === reglages.get("source_nouveautes")) ?? sources[0];
      const suspendues = new Set([...surcharges.values()].flatMap((s) => (s as { cartes_suspendues?: string[] }).cartes_suspendues ?? []));
      const file = composerFile({ notions, source: source?.notions ?? [], etats, suspendues, maintenant: Date.now(), decalage_min: decalageLocal() });
      setD({ lexemes: new Map(notions.flatMap((n) => (estLexeme(n) ? [[n.id, n as Lexeme] as const] : []))), sources, source, ambigu, etats, file });
      return file;
    } catch (e) { setErreur(messageErreur(e)); return null; }
  };
  useEffect(() => { void charger(); }, []);
  // Au retour dans l'application (parfois le lendemain), l'accueil doit montrer les cartes dues maintenant.
  useEffect(() => {
    if (file) return undefined;
    const f = () => { if (document.visibilityState === "visible") void charger(); };
    document.addEventListener("visibilitychange", f);
    return () => document.removeEventListener("visibilitychange", f);
  }, [file === null]);

  if (erreur) return <section><p class="alerte" role="alert">{erreur}</p><button onClick={() => { setErreur(""); setFile(null); surSeance(false); void charger(); }}>Réessayer</button></section>;
  if (!d) return <p>Chargement…</p>;

  const terminer = async () => {
    setCloture(true); // retire tout de suite la carte : elle ne doit pas pouvoir être notée deux fois
    try {
      await base.enregistrer({ type: "seance_fin", charge: { id: seance.current, mode: "cartes" } }, decalageLocal());
      await charger(); // avant de quitter la carte : l'accueil affiche tout de suite le bon compte
    } catch (e) { setErreur(messageErreur(e)); }
    setFile(null);
    setCloture(false);
    surSeance(false);
  };

  if (cloture) return <p>Enregistrement…</p>;

  if (file) {
    const def = file[0];
    const mot = def && d.lexemes.get(def.notion);
    if (!def || !mot) return null;
    const suite = (etat: EtatCarte | undefined) => {
      if (etat) d.etats.set(def.carte, etat);
      const reste = file.slice(1);
      const nouvelle = revientDansLaSeance(etat) ? [...reste, def] : reste;
      if (nouvelle.length === 0) void terminer(); else setFile(nouvelle);
    };
    return (
      <Carte
        key={`${def.carte}#${d.etats.get(def.carte)?.repetitions ?? 0}`} base={base} def={def} mot={mot} etat={d.etats.get(def.carte)} restantes={file.length}
        autres={motsDeMemeGlose(mot, d.ambigu).flatMap((id) => { const m = d.lexemes.get(id); return m ? [m] : []; })}
        seance={seance.current} surErreur={setErreur} surQuitter={() => void terminer()}
        surReponse={(note, etat) => { if (note) setBilan((b) => (b ? { ...b, [note]: b[note] + 1 } : b)); suite(etat); }}
      />
    );
  }

  if (d.lexemes.size === 0) {
    return (
      <section>
        <h2>Commence par installer un paquet</h2>
        <p>L'application est vide : tes cours ne sont pas sur le site. Tu les ajoutes depuis un fichier.</p>
        <button class="principal" onClick={versPaquets}>Installer un paquet</button>
      </section>
    );
  }

  const commencer = async () => {
    try {
      const fraiche = await charger();
      if (!fraiche || fraiche.cartes.length === 0) return;
      seance.current = `s-${Date.now()}`;
      await base.enregistrer({ type: "seance_debut", charge: { id: seance.current, mode: "cartes" } }, decalageLocal());
      setBilan({ a_revoir: 0, difficile: 0, bien: 0, facile: 0 });
      setFile(fraiche.cartes);
      surSeance(true);
    } catch (e) { setErreur(messageErreur(e)); }
  };
  const total = d.file.cartes.length;
  return (
    <section>
      {bilan && (
        <div class="bloc" role="status">
          <h2>Séance terminée</h2>
          <p>{NOTES.map((n) => `${n.titre} : ${bilan[n.note]}`).join(" · ")}</p>
          <p class="discret">Ce sont tes auto-évaluations. Elles règlent les dates de révision, mais ne prouvent pas que le mot est acquis.</p>
        </div>
      )}
      <h2>{total ? (bilan ? "Continuer ?" : "Ta séance") : "Rien à faire pour l'instant"}</h2>
      {total
        ? <p>{d.file.a_revoir} à revoir · {d.file.nouvelles} nouvelle{d.file.nouvelles > 1 ? "s" : ""}</p>
        : <p>{d.file.quota_restant === 0 ? `Les ${NOUVELLES_PAR_JOUR} nouvelles cartes du jour sont faites.` : "Aucune carte n'est due. Tu peux choisir une autre source de mots."} Reviens plus tard.</p>}
      {total > 0 && <button class="principal" onClick={() => void commencer()}>Commencer</button>}
      <label class="champ">
        Nouveaux mots pris dans
        <select value={d.source?.id} onChange={(e) => {
          const valeur = e.currentTarget.value;
          void base.enregistrer({ type: "reglage", charge: { cle: "source_nouveautes", valeur } }, decalageLocal()).then(charger, (x) => setErreur(messageErreur(x)));
        }}>
          {d.sources.map((s) => <option key={s.id} value={s.id}>{s.titre} ({s.notions.length} mots)</option>)}
        </select>
      </label>
    </section>
  );
}

interface PropsCarte {
  base: PropsEcran["base"]; def: CarteDef; mot: Lexeme; etat: EtatCarte | undefined; restantes: number; autres: Lexeme[]; seance: string;
  surReponse: (note: Note | null, etat: EtatCarte | undefined) => void; surErreur: (m: string) => void; surQuitter: () => void;
}

function Carte({ base, def, mot, etat, restantes, autres, seance, surReponse, surErreur, surQuitter }: PropsCarte) {
  const [retournee, setRetournee] = useState(false);
  const [indice, setIndice] = useState(false);
  const [msgAudio, setMsgAudio] = useState("");
  const [, voixChangees] = useState(0);
  const debut = useRef(performance.now());
  const latence = useRef(0);
  const occupe = useRef(false);

  useEffect(() => {
    const s = globalThis.speechSynthesis;
    if (!s?.addEventListener) return undefined;
    const f = () => voixChangees((n) => n + 1);
    s.addEventListener("voiceschanged", f);
    return () => s.removeEventListener("voiceschanged", f);
  }, []);

  const etude = mot.etudes.find((e) => e.id === def.etude);
  const graphie = (mot.graphies.find((g) => g.id === etude?.cible?.graphie) ?? mot.graphies[0]!).texte;
  const lecture = (mot.lectures.find((r) => r.id === etude?.cible?.lecture) ?? mot.lectures[0]!).kana;
  const sens = mot.sens.filter((s) => !etude?.cible?.sens || etude.cible.sens.includes(s.id));
  const gloses = sens.map((s) => (s.gloses.fr ?? s.gloses.en ?? []).join(", ")).join(" ; ");
  const aKanji = /\p{Script=Han}/u.test(graphie);
  const etatAudio = audio.etat();
  const delais = useMemo(() => (retournee ? apercuDelais(def.carte, etat, base.planificateur, Date.now(), indice) : null), [retournee, indice]);

  const enregistrer = async (note: Note | null) => {
    if (occupe.current) return; // double tap
    occupe.current = true;
    try {
      if (note === null) await base.enregistrer({ type: "declaration_connu", charge: { carte: def.carte, evaluation: "auto" } }, decalageLocal());
      else {
        await base.enregistrer({
          type: "tentative",
          charge: { carte: def.carte, exercice: "carte_auto", evaluation: "auto", reponse: "", normalisee: "", correct: note !== "a_revoir", note_auto: note, latence_ms: latence.current, indice, seance, mode: "cartes" },
        }, decalageLocal());
      }
      surReponse(note, await base.etatCarte(def.carte));
    } catch (e) { occupe.current = false; surErreur(`Réponse non enregistrée. ${messageErreur(e)}`); }
  };

  return (
    <section class="carte">
      <div class="barre"><span class="discret">{restantes} carte{restantes > 1 ? "s" : ""} restante{restantes > 1 ? "s" : ""}</span><button class="lien" onClick={surQuitter}>Terminer</button></div>
      <p class="question">{TITRES[def.facette]}</p>
      {def.facette === "evoquer"
        ? <><p class="recto">{gloses}</p>{etude?.desambiguisation?.fr && <p class="discret">Indice : {etude.desambiguisation.fr}</p>}</>
        : <p class="recto ja" lang="ja">{graphie}</p>}
      {def.facette === "comprendre" && aKanji && !retournee && (indice
        ? <p class="lecture" lang="ja">{lecture}</p>
        : <button class="lien" onClick={() => setIndice(true)}>Voir la lecture (compte comme un indice)</button>)}

      {retournee && (
        <div class="verso">
          {def.facette === "evoquer" && <p class="recto ja" lang="ja">{graphie}</p>}
          {lecture !== graphie && <p class="lecture" lang="ja">{lecture}</p>}
          {def.facette !== "evoquer" && <p class="sens">{gloses}</p>}
          {etatAudio.disponible
            ? <p><button onClick={() => { setMsgAudio(""); audio.lire(lecture, (m) => setMsgAudio(`Lecture impossible (${m}).`)); }}>Écouter</button> <span class="discret">voix synthétique : l'accent peut être inexact</span></p>
            : <p class="discret">{etatAudio.raison}</p>}
          {msgAudio && <p role="status">{msgAudio}</p>}
          {def.facette === "evoquer" && autres.length > 0 && (
            <p class="discret">Même traduction : <span lang="ja">{autres.slice(0, 4).map((m) => m.graphies[0]!.texte).join("、")}</span>. Si tu as pensé à l'un d'eux, ce n'est pas une faute de sens.</p>
          )}
          {mot.provenance.statut !== "verifie" && <p class="badge">Contenu non vérifié</p>}
        </div>
      )}

      <div class="actions">
        {!retournee
          ? <>
              <button class="principal" onClick={() => { latence.current = Math.round(performance.now() - debut.current); setRetournee(true); }}>Montrer la réponse</button>
              {!etat && def.facette === "comprendre" && <button class="lien" onClick={() => void enregistrer(null)}>Je connais déjà ce mot</button>}
            </>
          : <div class="notes">{NOTES.map((n) => <button key={n.note} class={n.note} onClick={() => void enregistrer(n.note)}>{n.titre}<small>{dureeLisible(delais![n.note])}</small></button>)}</div>}
      </div>
    </section>
  );
}

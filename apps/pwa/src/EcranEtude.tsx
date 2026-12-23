import { useEffect, useRef, useState } from "preact/hooks";
import { estIntroduction, RETARD_MAX, reinserer, REUSSITE_MIN, revientDansLaSeance, type CarteDef, type EtatCarte } from "@japonais/domaine";
import { chargerEtude, type DonneesEtude } from "./donnees-etude";
import { Carnet } from "./Carnet";
import { Icone } from "./Icones";
import { Exercice, type Issue } from "./Exercice";
import { decalageLocal, messageErreur, type PropsEcran } from "./outils";

interface Element { def: CarteDef; presentee: boolean; passage: number }
interface Bilan { justes: number; fausses: number; auto: number; ratees: Map<string, string> }

export function EcranEtude({ base, surSeance, versPaquets, versReglages }: PropsEcran & { surSeance: (enCours: boolean) => void; versPaquets: () => void; versReglages: () => void }) {
  const [d, setD] = useState<DonneesEtude | null>(null);
  const [erreur, setErreur] = useState("");
  const [file, setFile] = useState<Element[] | null>(null);
  const [cloture, setCloture] = useState(false);
  const [carnet, setCarnet] = useState(false);
  const [bilan, setBilan] = useState<Bilan | null>(null);
  const compte = useRef<Bilan>({ justes: 0, fausses: 0, auto: 0, ratees: new Map() });
  const seance = useRef("");
  const nbCartes = useRef(1);

  const charger = async (): Promise<DonneesEtude | null> => {
    try { const x = await chargerEtude(base); setD(x); return x; } catch (e) { setErreur(messageErreur(e)); return null; }
  };
  useEffect(() => { void charger(); }, []);
  // Au retour dans l'application (parfois le lendemain), l'accueil doit montrer les cartes dues maintenant.
  useEffect(() => {
    if (file) return undefined;
    const f = () => { if (document.visibilityState === "visible") void charger(); };
    document.addEventListener("visibilitychange", f);
    return () => document.removeEventListener("visibilitychange", f);
  }, [file === null]);

  if (erreur) return <section><p class="alerte" role="alert">{erreur}</p><button onClick={() => { setErreur(""); setFile(null); setCloture(false); surSeance(false); void charger(); }}>Réessayer</button></section>;
  if (!d) return <p>Chargement…</p>;
  if (cloture) return <p>Enregistrement…</p>;
  if (carnet) return <Carnet base={base} d={d} recharger={charger} surRetour={() => { setCarnet(false); void charger(); }} />;

  const terminer = async () => {
    setCloture(true); // retire tout de suite la carte : elle ne doit pas pouvoir être notée deux fois
    try {
      await base.enregistrer({ type: "seance_fin", charge: { id: seance.current, mode: d.mode } }, decalageLocal());
      await charger(); // avant de quitter : l'accueil affiche tout de suite le bon compte
    } catch (e) { setErreur(messageErreur(e)); }
    setBilan(compte.current);
    setFile(null);
    setCloture(false);
    surSeance(false);
  };

  if (file) {
    const tete = file[0]!;
    const { def } = tete;
    const suite = (issue: Issue, etat: EtatCarte | undefined) => {
      if (etat) d.etats.set(def.carte, etat);
      const reste = file.slice(1);
      const revient = issue === "decouverte" || (issue !== "neutralisee" && revientDansLaSeance(etat));
      // Un mot découvert est interrogé trois cartes plus loin ; une carte en apprentissage revient en fin de séance.
      const nouvelle = revient ? reinserer(reste, { def, presentee: true, passage: tete.passage + 1 }, issue === "decouverte" ? 3 : reste.length, d.proches) : reste;
      if (nouvelle.length === 0) void terminer(); else { setFile(nouvelle); scrollTo(0, 0); }
    };
    return (
      <section class="seance">
        <div class="barre">
          <button class="quitter" aria-label="Terminer" onClick={() => void terminer()}><Icone nom="fermer" /></button>
          <div class="progres" aria-hidden="true"><div style={{ width: `${(100 * (nbCartes.current - file.length)) / nbCartes.current}%` }} /></div>
          <span class="compte" aria-label={`Carte ${nbCartes.current - file.length + 1} sur ${nbCartes.current}`}>{nbCartes.current - file.length + 1} / {nbCartes.current}</span>
        </div>
        <Exercice
          key={`${def.carte}#${tete.passage}`} base={base} d={d} def={def} seance={seance.current}
          decouvrir={!tete.presentee && !d.etats.get(def.carte)?.repetitions && !d.etats.get(def.carte)?.declaree && estIntroduction(def.facette)}
          surErreur={setErreur} surFin={suite}
          surResultat={(r, libelle) => {
            const c = compte.current;
            if (r === "auto") c.auto++;
            else if (r === "juste") c.justes++;
            else if (r === "fausse") { c.fausses++; c.ratees.set(def.notion, libelle); }
            else { c.fausses--; c.ratees.delete(def.notion); }
          }}
        />
      </section>
    );
  }

  if (d.lexemes.size + d.grammaires.size === 0) {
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
      const frais = await charger();
      if (!frais || frais.file.cartes.length === 0) return;
      seance.current = `s-${Date.now()}`;
      await base.enregistrer({ type: "seance_debut", charge: { id: seance.current, mode: frais.mode } }, decalageLocal());
      compte.current = { justes: 0, fausses: 0, auto: 0, ratees: new Map() };
      nbCartes.current = frais.file.cartes.length;
      setFile(frais.file.cartes.map((def) => ({ def, presentee: false, passage: 0 })));
      surSeance(true);
    } catch (e) { setErreur(messageErreur(e)); }
  };
  const regler = (cle: string, valeur: unknown) =>
    void base.enregistrer({ type: "reglage", charge: { cle, valeur } }, decalageLocal()).then(charger, (x) => setErreur(messageErreur(x)));

  const total = d.file.cartes.length;
  const mots = d.sources.filter((s) => s.type === "mots");
  const grammaire = d.sources.filter((s) => s.type === "grammaire");
  return (
    <section>
      {bilan && (
        <div class="bloc" role="status">
          <h2>Séance terminée</h2>
          {bilan.justes + bilan.fausses > 0 && <p>Exercices corrigés : {bilan.justes} juste{bilan.justes > 1 ? "s" : ""}, {bilan.fausses} fausse{bilan.fausses > 1 ? "s" : ""}</p>}
          {bilan.auto > 0 && <p>Cartes que tu as notées toi-même : {bilan.auto}</p>}
          {bilan.ratees.size > 0 && <p>À retravailler : <span lang="ja">{[...bilan.ratees.values()].slice(0, 8).join("、")}</span></p>}
        </div>
      )}
      {d.sauvegarder && <div class="bloc"><p>Pense à sauvegarder ta progression : elle n'existe que sur cet appareil.</p><button onClick={versReglages}>Sauvegarder</button></div>}
      <h2>{total ? (bilan ? "Continuer ?" : "Ta séance") : "Rien à faire pour l'instant"}</h2>
      {total
        ? <p>{d.file.a_revoir} à revoir · {d.file.nouvelles} nouvelle{d.file.nouvelles > 1 ? "s" : ""}{d.file.dues > d.file.a_revoir && <span class="discret"> · encore {d.file.dues - d.file.a_revoir} à revoir ensuite</span>}</p>
        : <p>{d.file.quota_restant === 0 ? "Les nouvelles cartes du jour sont faites." : "Aucune carte n'est due. Tu peux choisir une autre source de mots."} Reviens plus tard.</p>}
      {d.file.frein === "retard" && <p class="note">Nouveautés en pause : {d.file.dues} révisions attendent. Elles reprendront sous {RETARD_MAX}.</p>}
      {d.file.frein === "reussite" && <p class="note">Nouveautés réduites de moitié : moins de {Math.round(REUSSITE_MIN * 100)} % de réussite sur les 7 derniers jours.</p>}
      <fieldset class="modes">
        <legend>Type de séance</legend>
        {([["etude", "Étude", "avec saisie au clavier"], ["trajet", "Trajet", "courte, à une main"]] as const).map(([id, titre, aide]) => (
          <button key={id} type="button" aria-pressed={d.mode === id} onClick={() => regler("mode_seance", id)}>{titre}<small>{aide}</small></button>
        ))}
      </fieldset>
      {total > 0 && <button class="principal" onClick={() => void commencer()}>Commencer</button>}
      <button class="large" onClick={() => setCarnet(true)}>+ Mot vu aujourd'hui</button>

      {mots.length > 0 && <label class="champ">Nouveaux mots pris dans
        <select value={d.source?.id ?? "aucune"} onChange={(e) => regler("source_nouveautes", e.currentTarget.value)}>
          {mots.map((s) => <option key={s.id} value={s.id}>{s.titre} ({s.notions.length})</option>)}
          <option value="aucune">Aucun nouveau mot</option>
        </select></label>}
      {grammaire.length > 0 && <label class="champ">Nouvelle grammaire prise dans
        <select value={d.source_grammaire?.id ?? "aucune"} onChange={(e) => regler("source_grammaire", e.currentTarget.value)}>
          {grammaire.map((s) => <option key={s.id} value={s.id}>{s.titre} ({s.notions.length})</option>)}
          <option value="aucune">Aucune</option>
        </select></label>}
      <label class="champ">Nouvelles cartes de vocabulaire par jour
        <select value={String(d.nouvelles_par_jour)} onChange={(e) => regler("nouvelles_par_jour", Number(e.currentTarget.value))}>
          {[...new Set([0, 3, 5, 8, 10, 15, 20, d.nouvelles_par_jour])].sort((a, b) => a - b).map((n) => <option key={n} value={String(n)}>{n}</option>)}
        </select></label>
      <label class="champ">N'introduire que les contenus
        <select value={d.statut_minimal} onChange={(e) => regler("statut_minimal", e.currentTarget.value)}>
          <option value="brouillon">Tous, brouillons compris</option>
          <option value="a_verifier">À vérifier ou vérifiés</option>
          <option value="verifie">Vérifiés seulement</option>
        </select></label>
      <label class="case"><input type="checkbox" checked={d.decoder_partout} onChange={(e) => regler("decoder_partout", e.currentTarget.checked)} /> <span>Apprendre à lire les kanji <small class="discret">Une carte de plus par mot écrit en kanji, avant d'apprendre à le dire.</small></span></label>
    </section>
  );
}

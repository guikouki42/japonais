import { useMemo, useState } from "preact/hooks";
import { chercherMots, CLE_CARNET, lireCarnet, modifierSurcharge, notionsEtudiees, texteGloses } from "@japonais/domaine";
import type { Lexeme } from "@japonais/schemas";
import { ecriture } from "./commun";
import { CLE_ETUDIER, type DonneesEtude } from "./donnees-etude";
import { CLE_MOT_PERSO, MotPerso } from "./MotPerso";
import { decalageLocal, messageErreur, type PropsEcran } from "./outils";

const date = (ts: number) => new Date(ts).toLocaleDateString("fr-FR", { day: "numeric", month: "long" });

/** « Mot vu aujourd'hui » : garder un mot croisé dehors, avec son contexte, et l'étudier avant les listes. */
export function Carnet({ base, d, surRetour, recharger }: PropsEcran & { d: DonneesEtude; surRetour: () => void; recharger: () => Promise<unknown> }) {
  const [requete, setRequete] = useState("");
  const [contexte, setContexte] = useState("");
  const [choisi, setChoisi] = useState<Lexeme | null>(null);
  const [message, setMessage] = useState("");
  const [occupe, setOccupe] = useState(false);
  const [ajout, setAjout] = useState<string | null>(null); // null : fermé ; "" : nouveau ; sinon : mot à modifier
  const [retrait, setRetrait] = useState("");
  const etudies = useMemo(() => notionsEtudiees(d.etats), [d]);
  const trouves = useMemo(() => chercherMots(d.lexemes.values(), requete, 8, (id) => etudies.has(id)), [requete, d]);
  const carnet = lireCarnet(d.reglages);

  const executer = async (travail: () => Promise<unknown>, texte: string) => {
    if (occupe) return;
    setOccupe(true);
    try { await travail(); await recharger(); setMessage(texte); setRequete(""); setContexte(""); setChoisi(null); } catch (e) { setMessage(messageErreur(e)); }
    setOccupe(false);
  };
  const regler = (cle: string, valeur: unknown) => base.enregistrer({ type: "reglage", charge: { cle, valeur } }, decalageLocal());
  const garder = (mot: Lexeme | null, etudier: boolean) => executer(async () => {
    const ts = Date.now();
    const ou = contexte.trim();
    await regler(`${CLE_CARNET}${ts}`, { texte: mot ? ecriture(mot).graphie : requete.trim(), contexte: ou, ts, ...(mot ? { notion: mot.id } : {}) });
    if (mot && ou) {
      // Le souvenir du lieu est réaffiché après chaque réponse, avec la note personnelle.
      const avant = d.surcharges.get(mot.id);
      await base.enregistrer({ type: "surcharge_notion", charge: modifierSurcharge(mot.id, avant, { notes: [avant?.notes, `Vu le ${date(ts)} : ${ou}`].filter(Boolean).join("\n") }) }, decalageLocal());
    }
    if (mot && etudier) await regler(CLE_ETUDIER + mot.id, true);
  }, mot ? (etudier ? "Noté. Ce mot passera avant ceux de tes listes." : "Noté dans ton carnet.") : "Noté dans ton carnet, sans carte à étudier.");

  if (ajout !== null) return (
    <section>
      <MotPerso d={d} depart={requete.trim()} modifie={d.perso.find((p) => p.id === ajout)} occupe={occupe}
        surRetour={() => setAjout(null)}
        surChoix={(m) => { setAjout(null); setChoisi(m); scrollTo(0, 0); }}
        surValider={(id, valeur, texte) => void executer(async () => {
          await regler(CLE_MOT_PERSO + id, valeur);
          if (!ajout) await regler(CLE_ETUDIER + id, true);
          setAjout(null);
          scrollTo(0, 0);
        }, texte)} />
      {message && <p role="alert" class="alerte">{message}</p>}
    </section>
  );

  const dejaPrevu = choisi && (etudies.has(choisi.id) || d.a_etudier.has(choisi.id));
  const inconnus = carnet.filter((e) => !e.notion);
  return (
    <section>
      <button class="lien" onClick={surRetour}>Retour</button>
      <h2>Mot vu aujourd'hui</h2>
      {choisi ? (
        <div class="bloc">
          <p><span class="lecture" lang="ja">{ecriture(choisi).graphie}</span> <span lang="ja">{ecriture(choisi).lecture}</span></p>
          <p>{texteGloses(choisi)}</p>
          {choisi.niveau?.jlpt && <p class="discret">Niveau JLPT estimé : {choisi.niveau.jlpt}</p>}
          <button class="lien" onClick={() => setChoisi(null)}>Choisir un autre mot</button>
        </div>
      ) : (
        <>
          <label>Le mot
            <input class="recherche" type="search" value={requete} placeholder="kanji, kana, rōmaji ou français" onInput={(e) => { setRequete(e.currentTarget.value); setMessage(""); }}
              autocomplete="off" autocorrect="off" autocapitalize="none" spellcheck={false} />
          </label>
          {requete.trim() && <ul class="resultats">{trouves.map((m) => { const e = ecriture(m); return <li key={m.id}><button onClick={() => setChoisi(m)}><span lang="ja">{e.graphie}{e.lecture !== e.graphie ? `（${e.lecture}）` : ""}</span> {texteGloses(m)}</button></li>; })}</ul>}
          {requete.trim() && trouves.length === 0 && <p>Absent de tes paquets.</p>}
          <button class="large" onClick={() => { setMessage(""); setAjout(""); scrollTo(0, 0); }}>{requete.trim() ? "Aucun ne convient : ajouter mon mot" : "Ajouter un mot à moi"}</button>
        </>
      )}
      {(choisi || requete.trim()) && <>
        <label>Où l'as-tu vu ou entendu ? (facultatif)
          <input class="recherche" type="text" autocomplete="off" spellcheck={false} value={contexte} placeholder="menu du restaurant, panneau de la gare…" onInput={(e) => setContexte(e.currentTarget.value)} />
        </label>
        <div class="pile">
          {choisi && !dejaPrevu && <button class="principal" disabled={occupe} onClick={() => void garder(choisi, true)}>L'étudier en priorité</button>}
          {choisi && dejaPrevu && <p class="discret">Déjà dans tes révisions, ou prévu.</p>}
          <button disabled={occupe} onClick={() => void garder(choisi, false)}>{choisi ? "Seulement le noter" : `Noter « ${requete.trim()} » tel quel`}</button>
        </div>
      </>}
      {message && <p role="status" class="succes">{message}</p>}

      {d.perso.length > 0 && <>
        <h2>Tes mots ajoutés ({d.perso.length})</h2>
        <ul class="resultats">{d.perso.map((p) => (
          <li key={p.id}><span lang="ja">{p.ecriture}{p.lecture !== p.ecriture ? `（${p.lecture}）` : ""}</span> {p.sens}
            <div>{retrait === p.id
              ? <>Supprimer ce mot et ses cartes ? <button class="lien danger" disabled={occupe} onClick={() => { setRetrait(""); void executer(async () => { await regler(CLE_MOT_PERSO + p.id, null); await regler(CLE_ETUDIER + p.id, null); }, "Mot supprimé."); }}>Supprimer</button> <button class="lien" onClick={() => setRetrait("")}>Garder</button></>
              : <><button class="lien" aria-label={`Modifier ${p.ecriture}`} onClick={() => { setMessage(""); setAjout(p.id); scrollTo(0, 0); }}>Modifier</button> <button class="lien" aria-label={`Supprimer ${p.ecriture}`} onClick={() => setRetrait(p.id)}>Supprimer</button></>}</div></li>))}</ul>
      </>}

      {carnet.length > 0 && <>
        <h2>Ton carnet ({carnet.length})</h2>
        <ul class="resultats">{carnet.slice(0, 50).map((e) => (
          <li key={e.id}><span lang="ja">{e.texte}</span> <span class="discret">{e.contexte ? `${e.contexte}, ` : ""}{date(e.ts)}{e.notion ? "" : " · absent des paquets"}</span>
            <button class="lien" aria-label={`Retirer ${e.texte} du carnet`} onClick={() => void executer(() => regler(CLE_CARNET + e.id, null), "Retiré du carnet.")}>Retirer</button></li>))}</ul>
        {inconnus.length > 0 && <button onClick={() => {
          const texte = inconnus.map((e) => `${e.texte}${e.contexte ? ` (${e.contexte})` : ""}`).join("\n");
          if (navigator.clipboard?.writeText) navigator.clipboard.writeText(texte).then(() => setMessage("Copié."), () => setMessage("Copie impossible."));
          else setMessage("Copie impossible.");
        }}>Copier les mots absents</button>}
      </>}
    </section>
  );
}

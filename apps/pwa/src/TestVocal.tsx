import { useState } from "preact/hooks";
import { Ecouter } from "./commun";
import { audio } from "./outils";
import { garderResultat, LIGNES, lireResultat, resultatEnTexte, type Avis, type ResultatTest } from "./test-vocal";

const CHOIX: { id: Avis; titre: string }[] = [{ id: "correct", titre: "Correct" }, { id: "bizarre", titre: "Bizarre" }, { id: "faux", titre: "Faux" }];

export function TestVocal() {
  const [ouvert, setOuvert] = useState(false);
  const [r, setR] = useState<ResultatTest>(lireResultat);
  const [message, setMessage] = useState("");
  const changer = (x: ResultatTest) => { setR(x); garderResultat(x); setMessage(""); };
  const faits = LIGNES.filter((l) => r.avis[l.id]).length;
  const etat = audio.etat();
  const texte = resultatEnTexte(r, etat.disponible ? (etat.voix ?? "non précisée") : "aucune", navigator.userAgent);
  return (
    <section>
      <h2>Test de la voix</h2>
      <p>Environ 10 minutes, pour savoir quels exercices d'écoute sont possibles sur cet appareil. {faits > 0 && `${faits} sur ${LIGNES.length} faits.`}</p>
      {!ouvert ? <button onClick={() => setOuvert(true)}>{faits > 0 ? "Reprendre le test" : "Commencer le test"}</button> : <>
        <ol class="test-vocal">{LIGNES.map((l) => (
          <li key={l.id}>
            <h3>{l.titre}</h3>
            <p class="ja" lang="ja">{l.texte}</p>
            <p class="discret">À vérifier : {l.attendu}</p>
            <Ecouter texte={l.texte} />
            <div class="avis" role="group" aria-label={`Ton avis : ${l.titre}`}>{CHOIX.map((c) => (
              <button key={c.id} type="button" aria-pressed={r.avis[l.id] === c.id} onClick={() => changer({ ...r, avis: { ...r.avis, [l.id]: c.id } })}>{c.titre}</button>))}</div>
          </li>))}</ol>
        <label class="champ">Une remarque ? (facultatif)
          <textarea rows={2} autocomplete="off" spellcheck={false} value={r.remarque} onInput={(e) => changer({ ...r, remarque: e.currentTarget.value })} /></label>
        <button class="principal" onClick={() => {
          if (navigator.clipboard?.writeText) navigator.clipboard.writeText(texte).then(() => setMessage("Copié. Colle-le dans la conversation."), () => setMessage(texte));
          else setMessage(texte);
        }}>Copier le résultat</button>
        <button class="lien" onClick={() => changer({ avis: {}, remarque: "" })}>Recommencer à zéro</button>
        <button class="lien" onClick={() => setOuvert(false)}>Fermer</button>
        {message && <p role="status" class="resultat-test">{message}</p>}
      </>}
    </section>
  );
}

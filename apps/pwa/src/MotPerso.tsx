import { useMemo, useState } from "preact/hooks";
import { chercherDoublons, CLE_MOT_PERSO, idMotPerso, preparerMotPerso, romajiVersKana, texteGloses, type EntreeMotPerso } from "@japonais/domaine";
import type { Lexeme } from "@japonais/schemas";
import { ecriture } from "./commun";
import type { DonneesEtude } from "./donnees-etude";

const JAPONAIS = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u;

/** Créer ou modifier un mot à soi. Les doublons sont cherchés pendant la saisie, avant toute création. */
export function MotPerso({ d, depart, modifie, occupe, surChoix, surValider, surRetour }: {
  d: DonneesEtude; depart: string; modifie?: EntreeMotPerso | undefined; occupe: boolean;
  surChoix: (m: Lexeme) => void; surValider: (id: string, valeur: object, texte: string) => void; surRetour: () => void;
}) {
  const [mot, setMot] = useState(modifie?.ecriture ?? (JAPONAIS.test(depart) ? depart : ""));
  const [lecture, setLecture] = useState(modifie?.lecture ?? "");
  const [sens, setSens] = useState(modifie?.sens ?? (JAPONAIS.test(depart) ? "" : depart));
  const [erreur, setErreur] = useState("");
  const kana = lecture.trim() ? romajiVersKana(lecture) : /[\p{Script=Han}々\p{Script=Latin}\d]/u.test(mot.normalize("NFKC")) ? "" : romajiVersKana(mot);
  const { identiques, proches } = useMemo(() => chercherDoublons(d.lexemes.values(), { ecriture: mot, lecture: kana }, modifie?.id), [d, mot, kana]);
  const deja = identiques[0];
  const ligne = (m: Lexeme) => { const e = ecriture(m); return <><span lang="ja">{e.graphie}{e.lecture !== e.graphie ? `（${e.lecture}）` : ""}</span> {texteGloses(m)}</>; };
  const saisir = (f: (v: string) => void) => (e: { currentTarget: HTMLInputElement }) => { f(e.currentTarget.value); setErreur(""); };
  return (
    <form class="mot-perso" onSubmit={(e) => {
      e.preventDefault();
      if (deja) return;
      const p = preparerMotPerso({ ecriture: mot, lecture, sens });
      if (!p.ok) { setErreur(p.erreur); return; }
      const id = modifie?.id ?? idMotPerso(p.mot.ecriture, p.mot.lecture, (x) => d.lexemes.has(x));
      surValider(id, { ...p.mot, ts: modifie?.ts ?? Date.now() }, modifie ? "Mot modifié." : "Mot ajouté. Il passera avant ceux de tes listes.");
    }}>
      <h2>{modifie ? "Modifier ton mot" : "Ajouter ton mot"}</h2>
      <label>Le mot, en japonais
        <input class="recherche" type="text" lang="ja" value={mot} onInput={saisir(setMot)} placeholder="江戸橋" autocomplete="off" autocorrect="off" autocapitalize="none" spellcheck={false} /></label>
      <label>Sa lecture, en kana ou en rōmaji
        <input class="recherche" type="text" value={lecture} onInput={saisir(setLecture)} placeholder="edobashi" autocomplete="off" autocorrect="off" autocapitalize="none" spellcheck={false} /></label>
      {kana && <p class="discret" lang="ja">{kana}</p>}
      <label>Ta traduction
        <input class="recherche" type="text" value={sens} onInput={saisir(setSens)} placeholder="gare près de l'université" autocomplete="off" /></label>

      {deja ? (
        <div class="bloc" role="status"><p><strong>Ce mot existe déjà.</strong> Pas besoin de le recréer.</p><p>{ligne(deja)}</p>
          <button type="button" class="principal" onClick={() => surChoix(deja)}>Utiliser celui-ci</button></div>
      ) : proches.length > 0 && (
        <div class="bloc"><p>Est-ce l'un de ces mots ?</p>
          <ul class="resultats">{proches.slice(0, 5).map((m) => <li key={m.id}><button type="button" onClick={() => surChoix(m)}>{ligne(m)}</button></li>)}</ul></div>
      )}
      {erreur && <p class="alerte" role="alert">{erreur}</p>}
      {!deja && <button class="principal" type="submit" disabled={occupe}>{modifie ? "Enregistrer" : proches.length > 0 ? "Non, ajouter le mien" : "Ajouter ce mot"}</button>}
      {!modifie && <p class="discret">Vérifie bien la lecture : l'app ne peut pas la contrôler.</p>}
      <button type="button" class="lien" onClick={surRetour}>Annuler</button>
    </form>
  );
}
export { CLE_MOT_PERSO };

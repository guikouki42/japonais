import { useEffect, useState } from "preact/hooks";
import { regleNonRelue, texteGloses, texteSource } from "@japonais/domaine";
import type { Grammaire, Lexeme, Notion } from "@japonais/schemas";
import { Icone } from "./Icones";
import { audio } from "./outils";

export const ecriture = (m: Lexeme, etudeId = "e1") => {
  const c = m.etudes.find((e) => e.id === etudeId)?.cible;
  return {
    graphie: (m.graphies.find((g) => g.id === c?.graphie) ?? m.graphies[0]!).texte,
    lecture: (m.lectures.find((l) => l.id === c?.lecture) ?? m.lectures[0]!).kana,
  };
};

export function Ecouter({ texte }: { texte: string }) {
  const [message, setMessage] = useState("");
  const [, voixChangees] = useState(0);
  useEffect(() => {
    const s = globalThis.speechSynthesis;
    if (!s?.addEventListener) return undefined;
    const f = () => voixChangees((n) => n + 1);
    s.addEventListener("voiceschanged", f);
    return () => s.removeEventListener("voiceschanged", f);
  }, []);
  const e = audio.etat();
  if (!e.disponible) return <p class="discret">{e.raison}</p>;
  return (
    <div class="ecouter">
      <button type="button" onClick={() => { setMessage(""); audio.lire(texte, (m) => setMessage(`Lecture impossible (${m}).`)); }}><Icone nom="ecouter" />Écouter</button>
      <span class="discret">voix synthétique</span>
      {message && <p role="status">{message}</p>}
    </div>
  );
}

/** Une règle fausse coûte plus cher qu'un mot approximatif : seules les règles écrites par une IA portent une mention, en tête. */
export function MentionRegle({ grammaire }: { grammaire: Grammaire }) {
  return regleNonRelue(grammaire) ? <p class="badge">Règle écrite par une IA, non relue</p> : null;
}

/** Provenance, au bas des fiches seulement. Elle ne trie rien et ne bloque rien. */
export function Source({ notion }: { notion: Notion }) {
  const t = texteSource(notion);
  return t ? <p class="discret source">Source : {t}</p> : null;
}

/** Le mot fait le titre de l'écran ; il rapetisse par paliers pour tenir sur la largeur d'un iPhone. */
export function MotJaponais({ texte }: { texte: string }) {
  const n = [...texte].length;
  return <p class={`recto ja ${n > 7 ? "long" : n > 4 ? "moyen" : ""}`} lang="ja">{texte}</p>;
}

export function Fiche({ mot, etude }: { mot: Lexeme; etude?: string }) {
  const { graphie, lecture } = ecriture(mot, etude);
  return (
    <>
      <MotJaponais texte={graphie} />
      {lecture !== graphie && <p class="lecture" lang="ja">{lecture}</p>}
      <p class="sens">{texteGloses(mot)}</p>
      <Ecouter texte={lecture} />
    </>
  );
}


/** Extrait du dictionnaire. Le français n'y est pas relié à un sens anglais précis : il est donc présenté à part. */
export function Dictionnaire({ mot }: { mot: Lexeme }) {
  const x = mot.dictionnaire;
  if (!x) return null;
  return (
    <div class="bloc">
      <h3>Dictionnaire</h3>
      {x.fr && <p>{x.fr.join(", ")}</p>}
      <p class="discret">Sens en anglais</p>
      <ol class="sens-dico" lang="en">{x.en.map((g, i) => <li key={i}>{g.join(", ")}</li>)}</ol>
      <p class="discret">{x.source}, entrée {x.id}</p>
    </div>
  );
}

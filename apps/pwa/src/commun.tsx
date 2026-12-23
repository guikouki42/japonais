import { useEffect, useState } from "preact/hooks";
import { statutLePlusFaible, texteGloses } from "@japonais/domaine";
import type { Lexeme, Notion } from "@japonais/schemas";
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

/** Statut le plus faible de la notion, visible partout où elle s'affiche (T-STAT-01). */
export function Badge({ notion, court }: { notion: Notion; court?: boolean }) {
  const s = statutLePlusFaible(notion);
  if (s === "verifie") return null;
  const seulementChamps = notion.provenance.statut !== "brouillon"; // le mot vient d'une liste, la traduction d'une IA
  const texte = s === "brouillon" ? (court ? "brouillon" : seulementChamps ? "Traduction écrite par une IA, non relue" : "Brouillon écrit par une IA, non relu") : (court ? "à vérifier" : "À vérifier");
  return court ? <small class="etat">{texte}</small> : <p class="badge">{texte}</p>;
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
      <Badge notion={mot} />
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

import { useState } from "preact/hooks";
import type { Base } from "@japonais/donnees";
import { modifierSurcharge } from "@japonais/domaine";
import type { Surcharge } from "./donnees-etude";
import { decalageLocal, messageErreur } from "./outils";

/** Signaler un problème ou garder une note. Le contenu du paquet n'est jamais modifié. */
export function OutilsNotion({ base, notion, surcharges }: { base: Base; notion: string; surcharges: Map<string, Surcharge> }) {
  const [message, setMessage] = useState("");
  const [probleme, setProbleme] = useState("");
  const [nature, setNature] = useState<"erreur" | "doute">("erreur");
  const [note, setNote] = useState(surcharges.get(notion)?.notes ?? "");
  const faire = (p: Promise<unknown>, texte: string) => void p.then(() => setMessage(texte), (e) => setMessage(messageErreur(e)));
  const existante = surcharges.get(notion)?.notes;
  return (
    <>
      {existante && <p class="note">Ta note : {existante}</p>}
      <details class="outils">
        <summary>Signaler ou noter</summary>
        <label>Qu'est-ce qui ne va pas ?
          <textarea spellcheck={false} autocomplete="off" rows={2} value={probleme} onInput={(e) => setProbleme(e.currentTarget.value)} /></label>
        <div class="ligne">
          <select aria-label="Nature du problème" value={nature} onChange={(e) => setNature(e.currentTarget.value as "erreur" | "doute")}><option value="erreur">Erreur</option><option value="doute">Doute</option></select>
          <button type="button" disabled={!probleme.trim()} onClick={() => { faire(base.enregistrer({ type: "signalement", charge: { notion, nature, note: probleme.trim() } }, decalageLocal()), "Signalé. Tu le retrouves dans Suivi."); setProbleme(""); }}>Signaler</button>
        </div>
        <label>Note personnelle
          <textarea spellcheck={false} autocomplete="off" rows={2} value={note} onInput={(e) => setNote(e.currentTarget.value)} /></label>
        <button type="button" disabled={note.trim() === (existante ?? "")} onClick={() => {
          const s = modifierSurcharge(notion, surcharges.get(notion), { notes: note });
          faire(base.enregistrer({ type: "surcharge_notion", charge: s }, decalageLocal()).then(() => surcharges.set(notion, s)), "Note enregistrée.");
        }}>Enregistrer la note</button>
        {message && <p role="status">{message}</p>}
      </details>
    </>
  );
}

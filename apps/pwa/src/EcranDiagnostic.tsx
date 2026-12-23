import { useEffect, useState } from "preact/hooks";
import { collecterDiagnostic, demanderStockagePersistant, diagnosticEnTexte, type Diagnostic } from "./collecte-diagnostic";
import { viderJournal } from "./journal-erreurs";

export function EcranDiagnostic() {
  const [d, setD] = useState<Diagnostic | null>(null);
  const [copie, setCopie] = useState("");

  const rafraichir = () => void collecterDiagnostic().then(setD);

  useEffect(() => {
    rafraichir();
    // La liste des voix peut arriver plus tard sur iOS : on se réabonne.
    if (typeof speechSynthesis !== "undefined") {
      speechSynthesis.addEventListener("voiceschanged", rafraichir);
      return () => speechSynthesis.removeEventListener("voiceschanged", rafraichir);
    }
    return undefined;
  }, []);

  if (!d) return <p>Chargement…</p>;

  const voix = d.voix_japonaises;
  return (
    <section>
      <h2>Diagnostic</h2>
      <dl>
        <dt>Version</dt>
        <dd>{d.version} · {d.commit} · {d.date_build.slice(0, 16).replace("T", " ")}</dd>
        <dt>Installée sur l'écran d'accueil</dt>
        <dd>{d.mode_installe ? "oui" : "non"}</dd>
        <dt>Stockage persistant</dt>
        <dd>{String(d.stockage_persistant)}</dd>
        <dt>Quota / utilisé (octets)</dt>
        <dd>{String(d.quota_octets)} / {String(d.usage_octets)}</dd>
        <dt>Voix japonaises</dt>
        <dd>
          {voix === "synthese-indisponible"
            ? "Synthèse vocale indisponible sur cet appareil."
            : voix.length === 0
              ? "Aucune voix japonaise détectée (le bouton « écouter » sera masqué)."
              : voix.map((v) => `${v.nom} (${v.lang})`).join(", ")}
        </dd>
        <dt>Erreurs récentes ({d.erreurs.length})</dt>
        <dd>
          {d.erreurs.length === 0 ? "aucune" : (
            <ul>{d.erreurs.map((e) => <li key={e.ts + e.message}>{new Date(e.ts).toLocaleString("fr-FR")} : {e.message}</li>)}</ul>
          )}
        </dd>
      </dl>
      <p>
        <button onClick={() => void demanderStockagePersistant().then((ok) => { setCopie(ok ? "Stockage persistant accordé." : "Stockage persistant refusé ou indisponible."); rafraichir(); })}>
          Demander le stockage persistant
        </button>{" "}
        <button onClick={() => {
          const texte = diagnosticEnTexte(d);
          const fin = (m: string) => setCopie(m);
          if (navigator.clipboard?.writeText) navigator.clipboard.writeText(texte).then(() => fin("Copié."), () => fin("Copie impossible."));
          else fin("Copie impossible.");
        }}>
          Copier le diagnostic
        </button>{" "}
        <button onClick={() => { viderJournal(); rafraichir(); }}>Vider le journal</button>
      </p>
      {copie && <p role="status">{copie}</p>}
    </section>
  );
}

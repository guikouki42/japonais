import { useEffect, useState } from "preact/hooks";
import { useRegisterSW } from "virtual:pwa-register/preact";
import { Base, exporterBrut, NOM_BASE } from "@japonais/donnees";
import { EcranDiagnostic } from "./EcranDiagnostic";
import { EcranEtude } from "./EcranEtude";
import { EcranPaquets } from "./EcranPaquets";
import { EcranSuivi } from "./EcranSuivi";
import { EcranTracer } from "./EcranTracer";
import { EcranReglages } from "./EcranReglages";
import { ajouterErreur } from "./journal-erreurs";
import { fichierJson, messageErreur, partagerOuTelecharger } from "./outils";

type Onglet = "etude" | "tracer" | "suivi" | "paquets" | "reglages";
const ONGLETS: { id: Onglet; titre: string }[] = [{ id: "etude", titre: "Étudier" }, { id: "tracer", titre: "Tracer" }, { id: "suivi", titre: "Suivi" }, { id: "paquets", titre: "Paquets" }, { id: "reglages", titre: "Réglages" }];

export function App() {
  const [base, setBase] = useState<Base | null>(null);
  const [erreur, setErreur] = useState("");
  const [onglet, setOnglet] = useState<Onglet>("etude");
  const [enSeance, setEnSeance] = useState(false);
  const { needRefresh, updateServiceWorker } = useRegisterSW({
    onRegisteredSW(_url, r) {
      // Une application installée peut rester ouverte des jours : on cherche une mise à jour à chaque retour.
      if (r) document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") r.update().catch(() => undefined); });
    },
  });

  useEffect(() => {
    Base.ouvrir({ horloge: () => Date.now() }).then(setBase, (e) => { ajouterErreur(`base: ${messageErreur(e)}`); setErreur(messageErreur(e)); });
  }, []);

  return (
    <>
      <main>
        {needRefresh[0] && !enSeance && (
          <p class="bloc" role="status">Une nouvelle version est prête. <button onClick={() => void updateServiceWorker(true)}>Mettre à jour</button></p>
        )}
        {erreur
          ? <BaseIllisible message={erreur} />
          : !base ? <p>Ouverture…</p>
          : onglet === "etude" ? <EcranEtude base={base} surSeance={setEnSeance} versPaquets={() => setOnglet("paquets")} versReglages={() => setOnglet("reglages")} versTracer={() => { setOnglet("tracer"); scrollTo(0, 0); }} />
          : onglet === "tracer" ? <EcranTracer base={base} />
          : onglet === "suivi" ? <EcranSuivi base={base} />
          : onglet === "paquets" ? <EcranPaquets base={base} />
          : <EcranReglages base={base} />}
      </main>
      {base && !enSeance && (
        <nav aria-label="Navigation principale">
          {ONGLETS.map((o) => <button key={o.id} aria-current={onglet === o.id ? "page" : undefined} onClick={() => { setOnglet(o.id); scrollTo(0, 0); }}>{o.titre}</button>)}
        </nav>
      )}
    </>
  );
}

/** T-DB-02 : on n'écrase jamais une base que l'on ne sait pas lire ; on propose une copie brute. */
function BaseIllisible({ message }: { message: string }) {
  const [f, setF] = useState<File | null>(null);
  const [m, setM] = useState("");
  return (
    <section>
      <h2>Tes données n'ont pas pu être ouvertes</h2>
      <p class="alerte" role="alert">{message}</p>
      <button onClick={() => location.reload()}>Réessayer</button>{" "}
      {!f
        ? <button onClick={() => void exporterBrut(NOM_BASE).then((x) => { setF(fichierJson(x, "japonais-copie-brute")); setM("Copie prête."); }, (e) => setM(messageErreur(e)))}>Préparer une copie brute</button>
        : <button onClick={() => void partagerOuTelecharger(f).then((r) => setM(r.message))}>Enregistrer la copie</button>}
      {m && <p role="status">{m}</p>}
      <EcranDiagnostic />
    </section>
  );
}

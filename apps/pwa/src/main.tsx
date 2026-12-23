import { render } from "preact";
import { useRegisterSW } from "virtual:pwa-register/preact";
import { EcranDiagnostic } from "./EcranDiagnostic";
import { installerCaptureErreurs } from "./journal-erreurs";
import "./style.css";

installerCaptureErreurs();

function App() {
  const { needRefresh, updateServiceWorker } = useRegisterSW();
  return (
    <main>
      <h1>日本語</h1>
      <p>Squelette (jalon 0) : cette page vide sert à vérifier l'installation sur l'iPhone.</p>
      {needRefresh[0] && (
        <p role="status">
          Une nouvelle version est prête.{" "}
          <button onClick={() => void updateServiceWorker(true)}>Mettre à jour maintenant</button>
        </p>
      )}
      <EcranDiagnostic />
    </main>
  );
}

render(<App />, document.getElementById("app")!);

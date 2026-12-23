import { render } from "preact";
import { App } from "./App";
import { affichageEnregistre, appliquerAffichage } from "./affichage";
import { installerCaptureErreurs } from "./journal-erreurs";
import "./style.css";

installerCaptureErreurs();
appliquerAffichage(affichageEnregistre()); // avant le premier affichage : pas de saut de taille
render(<App />, document.getElementById("app")!);

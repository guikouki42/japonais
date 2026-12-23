import { render } from "preact";
import { App } from "./App";
import { affichageEnregistre, appliquerAffichage, suivreThemeSysteme } from "./affichage";
import { installerCaptureErreurs } from "./journal-erreurs";
import "./style.css";

installerCaptureErreurs();
appliquerAffichage(affichageEnregistre()); // avant le premier affichage : pas de saut de taille ni de couleur
suivreThemeSysteme();
render(<App />, document.getElementById("app")!);

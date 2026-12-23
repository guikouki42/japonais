import { render } from "preact";
import { App } from "./App";
import { installerCaptureErreurs } from "./journal-erreurs";
import "./style.css";

installerCaptureErreurs();
render(<App />, document.getElementById("app")!);

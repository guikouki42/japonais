/** Journal d'erreurs récent, conservé localement (sans Mac, c'est notre seule fenêtre sur l'iPhone). */
const CLE = "japonais.journal-erreurs";
const MAX = 50;

export interface EntreeErreur {
  ts: number;
  message: string;
}

export function lireJournal(): EntreeErreur[] {
  try {
    const brut = localStorage.getItem(CLE);
    return brut ? (JSON.parse(brut) as EntreeErreur[]) : [];
  } catch {
    return [];
  }
}

export function ajouterErreur(message: string, ts: number = Date.now()): void {
  try {
    const j = lireJournal();
    j.push({ ts, message: message.slice(0, 500) });
    localStorage.setItem(CLE, JSON.stringify(j.slice(-MAX)));
  } catch {
    /* le stockage peut être indisponible : on ne fait jamais échouer l'appli pour un journal */
  }
}

export function viderJournal(): void {
  try {
    localStorage.removeItem(CLE);
  } catch {
    /* idem */
  }
}

export function installerCaptureErreurs(): void {
  window.addEventListener("error", (e) => ajouterErreur(`error: ${e.message}`));
  window.addEventListener("unhandledrejection", (e) => ajouterErreur(`promesse: ${String(e.reason)}`));
}

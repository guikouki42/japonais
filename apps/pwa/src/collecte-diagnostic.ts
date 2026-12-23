/** Collecte des informations de diagnostic (T-DEV-07). Rien ici n'est une règle pédagogique. */
import { lireJournal, type EntreeErreur } from "./journal-erreurs";

export interface VoixJa {
  nom: string;
  lang: string;
  locale: boolean;
}

export interface Diagnostic {
  version: string;
  date_build: string;
  commit: string;
  mode_installe: boolean;
  stockage_persistant: boolean | "inconnu";
  quota_octets: number | "inconnu";
  usage_octets: number | "inconnu";
  voix_japonaises: VoixJa[] | "synthese-indisponible";
  erreurs: EntreeErreur[];
}

export function voixJaponaises(): VoixJa[] | "synthese-indisponible" {
  if (typeof speechSynthesis === "undefined") return "synthese-indisponible";
  return speechSynthesis
    .getVoices()
    .filter((v) => v.lang.toLowerCase().replace("_", "-").startsWith("ja"))
    .map((v) => ({ nom: v.name, lang: v.lang, locale: v.localService }));
}

export function estInstallee(): boolean {
  const nav = navigator as Navigator & { standalone?: boolean };
  return nav.standalone === true || window.matchMedia("(display-mode: standalone)").matches;
}

export async function collecterDiagnostic(): Promise<Diagnostic> {
  let persistant: boolean | "inconnu" = "inconnu";
  let quota: number | "inconnu" = "inconnu";
  let usage: number | "inconnu" = "inconnu";
  try {
    if (navigator.storage?.persisted) persistant = await navigator.storage.persisted();
    if (navigator.storage?.estimate) {
      const e = await navigator.storage.estimate();
      quota = e.quota ?? "inconnu";
      usage = e.usage ?? "inconnu";
    }
  } catch {
    /* on garde « inconnu » */
  }
  return {
    version: __APP_VERSION__,
    date_build: __BUILD_DATE__,
    commit: __BUILD_COMMIT__,
    mode_installe: estInstallee(),
    stockage_persistant: persistant,
    quota_octets: quota,
    usage_octets: usage,
    voix_japonaises: voixJaponaises(),
    erreurs: lireJournal(),
  };
}

export function demanderStockagePersistant(): Promise<boolean> {
  // À appeler depuis un geste de l'utilisateur.
  return navigator.storage?.persist ? navigator.storage.persist() : Promise.resolve(false);
}

export function diagnosticEnTexte(d: Diagnostic): string {
  const voix = d.voix_japonaises === "synthese-indisponible" ? "synthèse indisponible" : d.voix_japonaises.length === 0 ? "aucune voix japonaise" : d.voix_japonaises.map((v) => `${v.nom} (${v.lang})`).join(", ");
  return [
    `Japonais ${d.version} · build ${d.date_build} · ${d.commit}`,
    `Installée sur l'écran d'accueil : ${d.mode_installe ? "oui" : "non"}`,
    `Stockage persistant : ${String(d.stockage_persistant)}`,
    `Quota : ${String(d.quota_octets)} octets · utilisé : ${String(d.usage_octets)}`,
    `Voix japonaises : ${voix}`,
    `Erreurs récentes (${d.erreurs.length}) :`,
    ...d.erreurs.map((e) => `  ${new Date(e.ts).toISOString()} ${e.message}`),
  ].join("\n");
}

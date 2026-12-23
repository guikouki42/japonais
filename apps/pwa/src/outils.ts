import type { Base } from "@japonais/donnees";
import { ServiceAudio } from "./service-audio";

export const audio = new ServiceAudio();

export const messageErreur = (e: unknown): string => (e instanceof Error ? e.message : String(e));

/** Minutes à AJOUTER à l'heure UTC pour obtenir l'heure locale (Japon : +540). */
export const decalageLocal = (): number => -new Date().getTimezoneOffset();

export function dureeLisible(ms: number): string {
  const min = Math.round(ms / 60_000);
  if (min < 60) return `${Math.max(1, min)} min`;
  const h = Math.round(min / 60);
  if (h < 24) return `${h} h`;
  return `${Math.round(h / 24)} j`;
}

const TAILLE_MAX_MO = 20;

/** Lit un fichier JSON choisi par l'utilisateur ; refuse les fichiers trop gros avant de les charger en mémoire. */
export async function lireJson(f: File): Promise<unknown> {
  if (f.size > TAILLE_MAX_MO * 1024 * 1024) throw new Error(`« ${f.name} » dépasse ${TAILLE_MAX_MO} Mo. Rien n'a été importé.`);
  try { return JSON.parse(await f.text()) as unknown; } catch { throw new Error(`« ${f.name} » n'est pas un fichier JSON lisible. Rien n'a été importé.`); }
}

export const CLE_SAUVEGARDE = "derniere_sauvegarde";

export interface PropsEcran { base: Base }

export function enregistrerFichier(f: File): void {
  const url = URL.createObjectURL(f);
  const a = document.createElement("a");
  a.href = url;
  a.download = f.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export const fichierJson = (contenu: unknown, prefixe: string): File =>
  new File([JSON.stringify(contenu)], `${prefixe}-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-")}.json`, { type: "application/json" });

/** Feuille de partage si possible, sinon téléchargement. À appeler directement depuis un tap. */
export async function partagerOuTelecharger(f: File): Promise<{ ok: boolean; message: string }> {
  if (navigator.canShare?.({ files: [f] })) {
    try {
      await navigator.share({ files: [f] });
      return { ok: true, message: "Fichier transmis. Vérifie qu'il est bien dans Fichiers." };
    } catch (e) {
      if ((e as Error).name === "AbortError") return { ok: false, message: "Partage annulé : rien n'a été enregistré." };
    }
  }
  enregistrerFichier(f);
  return { ok: true, message: "Téléchargement lancé." };
}

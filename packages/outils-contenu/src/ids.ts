/** Génération d'identifiants : aléatoires (nouvel-id) ou dérivés d'une clé stable (convertisseur). */
import { createHash, randomBytes } from "node:crypto";
import { encoderBase32, LONGUEUR_ID } from "@japonais/schemas";

/** Identifiant dérivé d'une clé : la même clé donne toujours le même identifiant (conversion reproductible). */
export function idStable(prefixe: string, cle: string): string {
  const empreinte = createHash("sha256").update(cle, "utf8").digest();
  return `${prefixe}_${encoderBase32(empreinte, LONGUEUR_ID)}`;
}

/** Identifiant aléatoire jamais présent dans le registre ; l'appelant ajoute le résultat au registre. */
export function nouvelId(prefixe: string, registre: Set<string>, octets: (n: number) => Uint8Array = randomBytes): string {
  for (let essai = 0; essai < 1000; essai++) {
    const id = `${prefixe}_${encoderBase32(octets(8), LONGUEUR_ID)}`;
    if (!registre.has(id)) return id;
  }
  throw new Error("Impossible de produire un identifiant inédit");
}

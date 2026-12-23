/**
 * Construction d'un paquet à partir d'une source lisible : les identifiants y sont écrits sous forme de clés
 * symboliques (« w:manger », « g:neutre », « u:entre-amis »). L'outil leur attribue de vrais identifiants
 * (outil nouvel-id), les mémorise dans `ids.json` et dans le registre : un identifiant n'est jamais réutilisé.
 */
import { nouvelId } from "./ids";

const RE_CLE = /^(w|x|g|s|pc|u|o):[a-z0-9_-]+$/;

export interface ResultatConstruction { donnees: unknown; ids: Record<string, string>; nouveaux: string[] }

export function construirePaquet(
  source: unknown,
  idsConnus: Record<string, string>,
  registre: Set<string>,
  octets?: (n: number) => Uint8Array,
): ResultatConstruction {
  const ids = { ...idsConnus };
  const nouveaux: string[] = [];
  const idPour = (cle: string): string => {
    const deja = ids[cle];
    if (deja) return deja;
    const prefixe = cle.slice(0, cle.indexOf(":"));
    const id = nouvelId(prefixe, registre, octets);
    registre.add(id);
    ids[cle] = id;
    nouveaux.push(id);
    return id;
  };
  const remplacer = (v: unknown): unknown => {
    if (typeof v === "string") return RE_CLE.test(v) ? idPour(v) : v;
    if (Array.isArray(v)) return v.map(remplacer);
    if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, remplacer(x)]));
    return v;
  };
  return { donnees: remplacer(source), ids, nouveaux };
}

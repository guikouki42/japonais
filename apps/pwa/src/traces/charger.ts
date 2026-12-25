let promesse: Promise<Record<string, string>> | null = null;

/** Tracés de KanjiVG : un morceau de l'application (aucun appel réseau dans le code), chargé à la première ouverture de l'onglet et gardé hors ligne. */
export function chargerTraces(): Promise<Record<string, string>> {
  promesse ??= import("./kanji.json").then((m) => m.default.traces as Record<string, string>).catch(() => {
    promesse = null;
    throw new Error("L'ordre des traits n'a pas pu être chargé. Ferme puis rouvre l'application.");
  });
  return promesse;
}

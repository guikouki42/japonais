/** Normalisation des textes saisis ou comparés (§6.8) : NFKC, minuscules, sans ponctuation ni espaces superflus. */
export function normaliserTexte(s: string): string {
  return s
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\p{P}\p{S}]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Retire les parenthèses et leur contenu : « souris (informatique) » → « souris ». */
export function sansParentheses(s: string): string {
  return s.normalize("NFKC").replace(/\([^)]*\)/g, " ").replace(/\s+/g, " ").trim();
}

/** Découpe une liste de gloses « a, b ; c (d, e) » sans couper à l'intérieur des parenthèses. */
export function decouperGloses(s: string): string[] {
  const sortie: string[] = [];
  let profondeur = 0;
  let courant = "";
  for (const c of s) {
    if (c === "(" || c === "（") profondeur++;
    if (c === ")" || c === "）") profondeur = Math.max(0, profondeur - 1);
    if (profondeur === 0 && (c === "," || c === ";" || c === "、")) {
      if (courant.trim()) sortie.push(courant.trim());
      courant = "";
    } else courant += c;
  }
  if (courant.trim()) sortie.push(courant.trim());
  return sortie;
}

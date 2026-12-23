/**
 * Conversion rōmaji → hiragana (T-KANA-01). Code maison : la saisie reste en rōmaji dans le champ et l'aperçu est recalculé
 * depuis le début à chaque frappe, donc aucune ambiguïté de saisie partielle.
 * Règles : « nn » devant une voyelle = ん + n (konnichi → こんにち) ; « n' » = ん ; « - » = ー ; m devant b/p/m = ん.
 */
const RANGEES: Record<string, string> = {
  "": "あいうえお", k: "かきくけこ", g: "がぎぐげご", s: "さしすせそ", z: "ざじずぜぞ", t: "たちつてと", d: "だぢづでど",
  n: "なにぬねの", h: "はひふへほ", b: "ばびぶべぼ", p: "ぱぴぷぺぽ", m: "まみむめも", r: "らりるれろ",
};
const VOYELLES = "aiueo";
const TABLE = new Map<string, string>();
for (const [c, k] of Object.entries(RANGEES)) [...k].forEach((x, i) => TABLE.set(c + VOYELLES[i], x));
const ajouter = (o: Record<string, string>) => { for (const [r, k] of Object.entries(o)) TABLE.set(r, k); };
for (const [c, base] of Object.entries({ ky: "き", gy: "ぎ", sy: "し", zy: "じ", jy: "じ", ty: "ち", cy: "ち", dy: "ぢ", ny: "に", hy: "ひ", by: "び", py: "ぴ", my: "み", ry: "り" }))
  ajouter({ [`${c}a`]: `${base}ゃ`, [`${c}u`]: `${base}ゅ`, [`${c}o`]: `${base}ょ`, [`${c}e`]: `${base}ぇ`, [`${c}i`]: `${base}ぃ` });
for (const [c, base] of Object.entries({ sh: "し", ch: "ち", j: "じ" }))
  ajouter({ [`${c}a`]: `${base}ゃ`, [`${c}i`]: base, [`${c}u`]: `${base}ゅ`, [`${c}e`]: `${base}ぇ`, [`${c}o`]: `${base}ょ` });
for (const [c, base] of Object.entries({ f: "ふ", v: "ゔ" }))
  ajouter({ [`${c}a`]: `${base}ぁ`, [`${c}i`]: `${base}ぃ`, [`${c}u`]: base, [`${c}e`]: `${base}ぇ`, [`${c}o`]: `${base}ぉ` });
ajouter({
  tsu: "つ", tsa: "つぁ", tsi: "つぃ", tse: "つぇ", tso: "つぉ", fyu: "ふゅ", ya: "や", yu: "ゆ", yo: "よ", ye: "いぇ",
  wa: "わ", wo: "を", wi: "うぃ", we: "うぇ", thi: "てぃ", thu: "てゅ", dhi: "でぃ", dhu: "でゅ", twu: "とぅ", dwu: "どぅ",
  kwa: "くぁ", gwa: "ぐぁ",
});
for (const p of ["x", "l"]) ajouter({
  [`${p}a`]: "ぁ", [`${p}i`]: "ぃ", [`${p}u`]: "ぅ", [`${p}e`]: "ぇ", [`${p}o`]: "ぉ", [`${p}ya`]: "ゃ", [`${p}yu`]: "ゅ", [`${p}yo`]: "ょ",
  [`${p}tsu`]: "っ", [`${p}tu`]: "っ", [`${p}wa`]: "ゎ",
});

export const katakanaVersHiragana = (s: string): string => s.replace(/[\u30a1-\u30f6]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));

/** Les syllabes inconnues restent en lettres latines : voir `saisieInvalide`. */
export function romajiVersKana(saisie: string): string {
  const s = katakanaVersHiragana(saisie.normalize("NFKC").toLowerCase().replace(/[’‘`]/g, "'").replace(/[‐‑–—−]/g, "-").replace(/\s+/g, ""));
  let r = "";
  let i = 0;
  while (i < s.length) {
    const c = s[i]!;
    const suivant = s[i + 1] ?? "";
    if (c === "-") { r += "ー"; i++; continue; }
    if (c === "n") {
      if (suivant === "'") { r += "ん"; i += 2; continue; }
      if (suivant === "n") { r += "ん"; i += /[aiueoy]/.test(s[i + 2] ?? "") ? 1 : 2; continue; }
      if (!/[aiueoy]/.test(suivant)) { r += "ん"; i++; continue; }
    }
    if (c === "m" && /[bpm]/.test(suivant)) { r += "ん"; i++; continue; }
    if (/[bcdfghjkpqrstvwz]/.test(c) && (suivant === c || (c === "t" && s.startsWith("ch", i + 1)))) { r += "っ"; i++; continue; }
    let trouve = false;
    for (let l = Math.min(4, s.length - i); l > 0; l--) {
      const k = TABLE.get(s.slice(i, i + l));
      if (k) { r += k; i += l; trouve = true; break; }
    }
    if (!trouve) { r += c; i++; }
  }
  return r;
}

/** Message si la saisie n'est pas une lecture complète : on ne compte pas une faute de frappe comme une erreur de japonais. */
export function saisieInvalide(kana: string): string | null {
  if (!kana) return "Écris une réponse, ou choisis « Je ne sais pas ».";
  if (/\p{Script=Han}/u.test(kana)) return "Écris la lecture, pas les kanji.";
  const reste = kana.match(/[a-z']+/);
  return reste ? `« ${reste[0]} » n'est pas une syllabe complète.` : null;
}

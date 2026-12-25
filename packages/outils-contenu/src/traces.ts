/** Ordre des traits : extrait compact de KanjiVG (CC BY-SA 3.0, Ulrich Apel, https://kanjivg.tagaini.net). */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

/** 2 965 kanji courants (JIS X 0208, premier niveau) : critère public, indépendant des paquets de l'utilisateur. */
export function kanjiJisNiveau1(): string[] {
  const d = new TextDecoder("euc-jp");
  const l: string[] = [];
  for (let r = 0xb0; r <= 0xcf; r++) for (let c = 0xa1; c <= 0xfe; c++) { const s = d.decode(Uint8Array.of(r, c)); if (/^\p{Script=Han}$/u.test(s)) l.push(s); }
  return l;
}

/** Une décimale suffit (dessin de 109 unités). « -0 » est gardé : le signe sert aussi de séparateur. */
export const arrondirTrace = (d: string): string =>
  d.replace(/-?\d*\.?\d+/g, (n) => { const x = Math.round(Math.abs(Number(n)) * 10) / 10; return (n.startsWith("-") ? "-" : "") + String(x); }).replace(/\s+/g, " ").trim();

export function extraireTraits(svg: string): string[] {
  return [...svg.matchAll(/<path\b[^>]*\sd="([^"]+)"/g)].map((m) => arrondirTrace(m[1]!));
}

export function construireTraces(dossier: string, kanji: Iterable<string>): { traces: Record<string, string>; manquants: string[] } {
  const traces: Record<string, string> = {};
  const manquants: string[] = [];
  for (const k of [...new Set(kanji)].sort()) {
    const f = join(dossier, "kanji", `${k.codePointAt(0)!.toString(16).padStart(5, "0")}.svg`);
    const t = existsSync(f) ? extraireTraits(readFileSync(f, "utf8")) : [];
    if (t.length) traces[k] = t.join("|"); else manquants.push(k);
  }
  return { traces, manquants };
}

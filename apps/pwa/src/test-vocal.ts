/** Protocole de test de la voix (page temporaire dans Réglages). Aucune donnée d'apprentissage n'est touchée. */
export type Avis = "correct" | "bizarre" | "faux";
export interface LigneTest { id: string; titre: string; texte: string; attendu: string }
export interface ResultatTest { avis: Record<string, Avis>; remarque: string }

export const LIGNES: readonly LigneTest[] = [
  { id: "courte", titre: "Phrase courte", texte: "薬を飲みました。", attendu: "くすりをのみました" },
  { id: "longue", titre: "Phrase longue", texte: "昨日は友達と映画を見に行って、そのあと駅の近くで晩ご飯を食べました。", attendu: "Une pause après 行って" },
  { id: "question", titre: "Question", texte: "明日、時間ある？", attendu: "La voix monte à la fin" },
  { id: "lectures", titre: "Lectures multiples", texte: "日本人は一人です。今日は一日中、家にいた。", attendu: "ひとり, puis いちにちじゅう" },
  { id: "homographes", titre: "Même écriture", texte: "このカレーは辛い。毎日が辛い。", attendu: "からい, puis つらい" },
  { id: "prix", titre: "Prix", texte: "三千八百四十円です。", attendu: "さんぜんはっぴゃくよんじゅうえん" },
  { id: "date", titre: "Dates", texte: "四月八日、九月二十日", attendu: "しがつようか, くがつはつか" },
  { id: "heure", titre: "Heures", texte: "四時九分、七時十分", attendu: "よじきゅうふん, しちじじゅっぷん (じっぷん aussi)" },
  { id: "compteurs", titre: "Compteurs", texte: "三本、六匹、八個、十本", attendu: "さんぼん, ろっぴき, はっこ, じゅっぽん (じっぽん aussi)" },
  { id: "familier", titre: "Parler familier", texte: "もう帰っちゃった。何してんの？", attendu: "Naturel et compréhensible" },
  { id: "prix-kana", titre: "Prix, en hiragana", texte: "さんぜんはっぴゃくよんじゅうえんです。", attendu: "Aussi clair que la ligne en kanji ?" },
  { id: "date-kana", titre: "Dates, en hiragana", texte: "しがつようか、くがつはつか", attendu: "Aussi clair que la ligne en kanji ?" },
  { id: "heure-kana", titre: "Heures, en hiragana", texte: "よじきゅうふん、しちじじゅっぷん", attendu: "Aussi clair que la ligne en kanji ?" },
  { id: "compteurs-kana", titre: "Compteurs, en hiragana", texte: "さんぼん、ろっぴき、はっこ、じゅっぽん", attendu: "Aussi clair que la ligne en kanji ?" },
  { id: "avion", titre: "Mode avion", texte: "薬を飲みました。", attendu: "Active le mode avion, puis écoute" },
  { id: "verrou", titre: "Écran verrouillé", texte: "昨日は友達と映画を見に行って、そのあと駅の近くで晩ご飯を食べました。", attendu: "Écoute et verrouille aussitôt. Correct = la voix continue" },
];

const CLE = "japonais.test-vocal";
const VIDE: ResultatTest = { avis: {}, remarque: "" };
const AVIS: readonly string[] = ["correct", "bizarre", "faux"];

export function lireResultat(): ResultatTest {
  try {
    const x = JSON.parse(localStorage.getItem(CLE) ?? "null") as Partial<ResultatTest> | null;
    const avis = Object.fromEntries(LIGNES.flatMap((l) => { const a = x?.avis?.[l.id]; return a && AVIS.includes(a) ? [[l.id, a]] : []; }));
    return { avis, remarque: typeof x?.remarque === "string" ? x.remarque : "" };
  } catch { return VIDE; }
}

export function garderResultat(r: ResultatTest): void {
  try { localStorage.setItem(CLE, JSON.stringify(r)); } catch { /* stockage refusé : le résultat reste affiché */ }
}

export function resultatEnTexte(r: ResultatTest, voix: string, appareil: string): string {
  return [
    `Test vocal · voix : ${voix} · ${appareil}`,
    ...LIGNES.map((l, i) => `${i + 1}. ${l.titre} : ${r.avis[l.id] ?? "non testé"}`),
    ...(r.remarque.trim() ? [`Remarque : ${r.remarque.trim()}`] : []),
  ].join("\n");
}

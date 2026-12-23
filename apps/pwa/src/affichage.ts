/**
 * Taille et police du texte. Réglage propre à chaque appareil (un PC et un iPhone n'ont ni la même taille d'écran ni les mêmes
 * polices) : il reste donc dans localStorage et ne part pas dans la sauvegarde.
 */
export const TAILLES_TEXTE = { petit: ["Petit", 90], normal: ["Normal", 100], grand: ["Grand", 115], tres_grand: ["Très grand", 130] } as const;
export const TAILLES_JAPONAIS = { normal: ["Normal", 1], grand: ["Plus grand", 1.2], tres_grand: ["Beaucoup plus grand", 1.45] } as const;

const GOTHIQUE = '"Noto Sans JP app", "Hiragino Sans", "Hiragino Kaku Gothic ProN", "Yu Gothic", Meiryo, "Noto Sans JP", "Noto Sans CJK JP", sans-serif';
export const POLICES = {
  gothique: { titre: "Gothique (écran)", aide: "Traits réguliers, la plus lisible sur un écran.", familles: "" },
  scolaire: { titre: "Manuel scolaire", aide: "Proche de l'écriture à la main : compare さ, き et 令.", familles: '"Klee One"' },
  mincho: { titre: "Mincho (livres)", aide: "Celle des romans et des journaux.", familles: '"Hiragino Mincho ProN", "Yu Mincho", "Noto Serif JP", "Noto Serif CJK JP"' },
  arrondie: { titre: "Arrondie", aide: "Fréquente sur les panneaux.", familles: '"Hiragino Maru Gothic ProN", "Hiragino Maru Gothic Pro", "HGMaruGothicMPRO"' },
} as const;

export const THEMES = { auto: "Automatique (comme l'appareil)", clair: "Clair", sombre: "Sombre" } as const;

export interface Affichage { theme: keyof typeof THEMES; texte: keyof typeof TAILLES_TEXTE; japonais: keyof typeof TAILLES_JAPONAIS; police: keyof typeof POLICES }
export const AFFICHAGE_DEFAUT: Affichage = { theme: "auto", texte: "normal", japonais: "normal", police: "gothique" };
const CLE = "japonais.affichage";

/** Toute valeur absente ou inconnue revient au réglage par défaut. */
export function lireAffichage(brut: string | null): Affichage {
  let o: Partial<Record<keyof Affichage, unknown>> = {};
  try { const x: unknown = JSON.parse(brut ?? "{}"); if (x && typeof x === "object") o = x; } catch { /* réglage illisible */ }
  const choisir = <K extends string>(v: unknown, table: Record<K, unknown>, defaut: K): K => (typeof v === "string" && Object.hasOwn(table, v) ? (v as K) : defaut);
  return {
    theme: choisir(o.theme, THEMES, AFFICHAGE_DEFAUT.theme),
    texte: choisir(o.texte, TAILLES_TEXTE, AFFICHAGE_DEFAUT.texte),
    japonais: choisir(o.japonais, TAILLES_JAPONAIS, AFFICHAGE_DEFAUT.japonais),
    police: choisir(o.police, POLICES, AFFICHAGE_DEFAUT.police),
  };
}

export const pileDePolices = (p: keyof typeof POLICES): string => [POLICES[p].familles, GOTHIQUE].filter(Boolean).join(", ");

export function affichageEnregistre(): Affichage {
  try { return lireAffichage(localStorage.getItem(CLE)); } catch { return AFFICHAGE_DEFAUT; }
}

/** Couleur de la barre d'état du téléphone : celle du fond réellement affiché. */
function accorderBarre(): void {
  const fond = getComputedStyle(document.body).backgroundColor;
  for (const m of document.querySelectorAll('meta[name="theme-color"]')) m.setAttribute("content", fond);
}

export function appliquerAffichage(a: Affichage): void {
  if (a.theme === "auto") delete document.documentElement.dataset["theme"]; else document.documentElement.dataset["theme"] = a.theme;
  const s = document.documentElement.style;
  s.fontSize = `${TAILLES_TEXTE[a.texte][1]}%`;
  s.setProperty("--ja", String(TAILLES_JAPONAIS[a.japonais][1]));
  s.setProperty("--police-ja", pileDePolices(a.police));
  requestAnimationFrame(accorderBarre);
}

export function suivreThemeSysteme(): void {
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => requestAnimationFrame(accorderBarre));
}

export function enregistrerAffichage(a: Affichage): void {
  appliquerAffichage(a);
  try { localStorage.setItem(CLE, JSON.stringify(a)); } catch { /* le réglage vaudra pour cette session seulement */ }
}

/** Une police absente de l'appareil serait remplacée en silence : on compare le dessin réel à celui de la gothique. */
export function policeDisponible(p: keyof typeof POLICES): boolean {
  if (p === "gothique" || p === "scolaire") return true; // la seconde est fournie avec l'application
  const dessiner = (police: string): string => {
    const c = document.createElement("canvas");
    c.width = 160; c.height = 50;
    const x = c.getContext("2d");
    if (!x) return "";
    x.font = `36px ${police}`;
    x.fillText("さ永令き", 2, 40);
    return c.toDataURL();
  };
  return dessiner(pileDePolices(p)) !== dessiner(pileDePolices("gothique"));
}

import { describe, expect, it } from "vitest";
import { ServiceAudio } from "./service-audio";

const faux = (langues: string[], apple = true, locale = true) => {
  const appels: string[] = [];
  const synthese = { getVoices: () => langues.map((lang) => ({ lang, name: `voix ${lang}`, localService: locale })), speak: (u: { text: string; lang: string }) => appels.push(`${u.text}/${u.lang}`), cancel: () => appels.push("cancel") };
  return { appels, audio: new ServiceAudio(synthese as never, apple, (text) => ({ text }) as never) };
};

describe("ServiceAudio", () => {
  it("T-AUD-01 : parle dans l'appel même (aucune attente)", () => {
    const { audio, appels } = faux(["fr-FR", "ja-JP"]);
    audio.lire("たべる");
    expect(appels).toEqual(["cancel", "たべる/ja-JP"]);
  });
  it("T-AUD-02 : liste de voix encore vide : bouton gardé, repli ja-JP", () => {
    const { audio, appels } = faux([]);
    expect(audio.etat()).toEqual({ disponible: true, voix: null });
    audio.lire("あ");
    expect(appels).toContain("あ/ja-JP");
  });
  it("T-SEC-04 : une voix distante n'est jamais utilisée ; hors Safari, rien n'est lu sans voix locale choisie", () => {
    const distante = faux(["ja-JP"], false, false);
    expect(distante.audio.etat()).toMatchObject({ disponible: false, raison: expect.stringContaining("Internet") });
    let erreur = "";
    distante.audio.lire("あ", (m) => { erreur = m; });
    const vide = faux([], false);
    vide.audio.lire("あ");
    expect([distante.appels, vide.appels]).toEqual([[], []]);
    expect(erreur).not.toBe("");
  });
  it("T-AUD-05 : aucune voix japonaise : masqué, avec la raison ; accepte aussi ja_JP", () => {
    expect(faux(["fr-FR"]).audio.etat().disponible).toBe(false);
    expect(faux(["ja_JP"]).audio.etat().disponible).toBe(true);
    expect(new ServiceAudio(undefined).etat().disponible).toBe(false);
  });
});

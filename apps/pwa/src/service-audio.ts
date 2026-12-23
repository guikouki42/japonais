/**
 * Synthèse vocale (§12.10). `lire` doit être appelée directement dans le gestionnaire du tap : jamais après une attente,
 * jamais automatiquement (iOS refuse sinon).
 * Confidentialité : seules les voix installées sur l'appareil (`localService`) sont utilisées. Certaines voix de Chrome et d'Edge
 * envoient le texte à un serveur, et la CSP ne peut pas l'empêcher.
 */
export type EtatAudio =
  | { disponible: true; voix: string | null }
  | { disponible: false; raison: string };

type Synthese = Pick<SpeechSynthesis, "getVoices" | "speak" | "cancel">;

export class ServiceAudio {
  constructor(
    private readonly synthese: Synthese | undefined = globalThis.speechSynthesis,
    /** Safari n'a que des voix locales : on peut y parler avant que la liste soit chargée. */
    private readonly apple: boolean = globalThis.navigator?.vendor?.startsWith("Apple") ?? false,
    private readonly creer: (t: string) => SpeechSynthesisUtterance = (t) => new SpeechSynthesisUtterance(t),
  ) {}

  private voixJaponaises(): SpeechSynthesisVoice[] {
    return (this.synthese?.getVoices() ?? []).filter((v) => v.lang.replace("_", "-").toLowerCase().startsWith("ja"));
  }
  private voixJaponaise(): SpeechSynthesisVoice | undefined {
    return this.voixJaponaises().find((v) => v.localService);
  }

  etat(): EtatAudio {
    if (!this.synthese) return { disponible: false, raison: "La lecture à voix haute n'existe pas sur cet appareil." };
    const v = this.voixJaponaise();
    if (v) return { disponible: true, voix: v.name };
    // Liste vide : iOS ne l'a peut-être pas encore chargée. On laisse le bouton et on demande « ja-JP » sans voix précise.
    if (this.synthese.getVoices().length === 0) return { disponible: true, voix: null };
    if (this.voixJaponaises().length > 0) return { disponible: false, raison: "La seule voix japonaise de ce navigateur envoie le texte sur Internet : elle n'est pas utilisée. Installe une voix japonaise sur l'appareil." };
    return { disponible: false, raison: "Aucune voix japonaise sur cet appareil : le bouton « Écouter » est masqué." };
  }

  lire(texte: string, surErreur: (m: string) => void = () => undefined): void {
    if (!this.synthese) return;
    const v = this.voixJaponaise();
    if (!v && !this.apple) { surErreur("aucune voix japonaise installée sur l'appareil"); return; }
    const u = this.creer(texte);
    u.lang = "ja-JP";
    if (v) u.voice = v;
    u.rate = 0.9;
    u.onerror = (e) => { if (e.error !== "canceled" && e.error !== "interrupted") surErreur(e.error); };
    this.synthese.cancel();
    this.synthese.speak(u);
  }
}

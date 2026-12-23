/**
 * Synthèse vocale (§12.10). `lire` doit être appelée directement dans le gestionnaire du tap : jamais après une attente,
 * jamais automatiquement (iOS refuse sinon).
 */
export type EtatAudio =
  | { disponible: true; voix: string | null }
  | { disponible: false; raison: string };

type Synthese = Pick<SpeechSynthesis, "getVoices" | "speak" | "cancel">;

export class ServiceAudio {
  constructor(
    private readonly synthese: Synthese | undefined = globalThis.speechSynthesis,
    private readonly creer: (t: string) => SpeechSynthesisUtterance = (t) => new SpeechSynthesisUtterance(t),
  ) {}

  private voixJaponaise(): SpeechSynthesisVoice | undefined {
    return this.synthese?.getVoices().find((v) => v.lang.replace("_", "-").toLowerCase().startsWith("ja"));
  }

  etat(): EtatAudio {
    if (!this.synthese) return { disponible: false, raison: "La lecture à voix haute n'existe pas sur cet appareil." };
    const v = this.voixJaponaise();
    if (v) return { disponible: true, voix: v.name };
    // Liste vide : iOS ne l'a peut-être pas encore chargée. On laisse le bouton et on demande « ja-JP » sans voix précise.
    if (this.synthese.getVoices().length === 0) return { disponible: true, voix: null };
    return { disponible: false, raison: "Aucune voix japonaise sur cet appareil : le bouton « Écouter » est masqué." };
  }

  lire(texte: string, surErreur: (m: string) => void = () => undefined): void {
    if (!this.synthese) return;
    const u = this.creer(texte);
    u.lang = "ja-JP";
    const v = this.voixJaponaise();
    if (v) u.voice = v;
    u.rate = 0.9;
    u.onerror = (e) => { if (e.error !== "canceled" && e.error !== "interrupted") surErreur(e.error); };
    this.synthese.cancel();
    this.synthese.speak(u);
  }
}

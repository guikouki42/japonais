import { useState } from "preact/hooks";
import { ReglageAffichage } from "./ReglageAffichage";
import { EcranDiagnostic } from "./EcranDiagnostic";
import { TestVocal } from "./TestVocal";
import { CLE_SAUVEGARDE, decalageLocal, fichierJson, lireJson, messageErreur, partagerOuTelecharger, type PropsEcran } from "./outils";

export function EcranReglages({ base }: PropsEcran) {
  const [fichier, setFichier] = useState<{ f: File; nombre: number } | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; texte: string } | null>(null);
  const [etape, setEtape] = useState(0);
  const tenter = async (travail: () => Promise<string>) => {
    setMessage(null);
    try { setMessage({ ok: true, texte: await travail() }); } catch (e) { setMessage({ ok: false, texte: messageErreur(e) }); }
  };

  return (
    <>
      <ReglageAffichage />
      <section>
        <h2>Sauvegarde</h2>
        <p>Ta progression n'existe que sur cet appareil. La sauvegarde ne contient pas les paquets : garde aussi leurs fichiers. Le fichier n'est pas chiffré : range-le dans un endroit privé.</p>
        {/* Deux taps : iOS n'ouvre la feuille de partage que si le fichier est déjà prêt au moment du tap. */}
        {!fichier
          ? <button class="principal" onClick={() => void tenter(async () => { const x = await base.exporter(); setFichier({ f: fichierJson(x, "japonais-sauvegarde"), nombre: x.nombre }); return `Sauvegarde prête (${x.nombre} événements). Il reste à l'enregistrer.`; })}>Préparer une sauvegarde</button>
          : <button class="principal" onClick={() => { const { f } = fichier; void tenter(async () => { 
              const r = await partagerOuTelecharger(f);
              if (!r.ok) return r.message; // le fichier reste prêt : on peut réessayer
              await base.enregistrer({ type: "reglage", charge: { cle: CLE_SAUVEGARDE, valeur: Date.now() } }, decalageLocal());
              setFichier(null);
              return r.message;
            }); }}>Enregistrer la sauvegarde</button>}
        <label class="bouton">
          Restaurer une sauvegarde
          <input type="file" accept=".json,application/json" onChange={(e) => {
            const f = e.currentTarget.files?.[0];
            e.currentTarget.value = "";
            if (f) void tenter(async () => {
              const r = await base.importer(await lireJson(f));
              return `${r.ajoutes} événement(s) ajouté(s), ${r.ignores} déjà présent(s)${r.ecartes ? `, ${r.ecartes} écarté(s) car datés dans le futur` : ""}.`;
            });
          }} />
        </label>
        {message && <p class={message.ok ? "succes" : "alerte"} role={message.ok ? "status" : "alert"}>{message.texte}</p>}
      </section>

      <TestVocal />
      <EcranDiagnostic />
      <p><button onClick={() => void tenter(async () => {
        const r = await base.verifierIntegrite();
        if (r.ok) return "Base vérifiée : tout est cohérent.";
        throw new Error(`Problème : ${r.evenements_invalides.length} événement(s) illisible(s)${r.etats_divergents ? ", états à recalculer" : ""}. Fais une sauvegarde et envoie ce message.`);
      })}>Vérifier la base</button></p>

      <section>
        <h2>Sources et licences</h2>
        <p>Les paquets de vocabulaire utilisent les fichiers <a href="https://www.edrdg.org/wiki/index.php/JMdict-EDICT_Dictionary_Project" target="_blank" rel="noreferrer">JMdict</a>, propriété de l'<a href="https://www.edrdg.org/" target="_blank" rel="noreferrer">Electronic Dictionary Research and Development Group</a>, conformément à sa <a href="https://www.edrdg.org/edrdg/licence.html" target="_blank" rel="noreferrer">licence</a> (CC BY-SA 4.0). Les traductions françaises de JMdict appartiennent à leurs auteurs.</p>
        <p>Niveaux JLPT : listes de <a href="https://www.tanos.co.uk/jlpt/" target="_blank" rel="noreferrer">Jonathan Waller</a> (CC BY), via <a href="https://github.com/evanclan/OpenJLPT" target="_blank" rel="noreferrer">OpenJLPT</a> (CC BY-SA 4.0). Ces niveaux ne sont pas officiels.</p>
        <p>Ordre des traits : <a href="https://kanjivg.tagaini.net/" target="_blank" rel="noreferrer">KanjiVG</a>, Ulrich Apel (<a href="https://creativecommons.org/licenses/by-sa/3.0/" target="_blank" rel="noreferrer">CC BY-SA 3.0</a>). Extrait allégé, sous la même licence.</p>
      </section>

      <section>
        <h2>Remise à zéro</h2>
        {etape === 0 && <button class="lien" onClick={() => setEtape(1)}>Effacer ma progression…</button>}
        {etape === 1 && <p>Toutes tes réponses seront effacées. Les paquets restent installés. As-tu fait une sauvegarde ? <button onClick={() => setEtape(2)}>Continuer</button> <button onClick={() => setEtape(0)}>Annuler</button></p>}
        {etape === 2 && <p>Dernière étape : c'est définitif sans sauvegarde. <button class="danger" onClick={() => { setEtape(0); void tenter(async () => { await base.reinitialiser(); return "Progression effacée."; }); }}>Tout effacer</button> <button onClick={() => setEtape(0)}>Annuler</button></p>}
      </section>
    </>
  );
}

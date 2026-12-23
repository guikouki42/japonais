import { useEffect, useState } from "preact/hooks";
import { demanderStockagePersistant, estInstallee } from "./collecte-diagnostic";
import { lireJson, messageErreur, type PropsEcran } from "./outils";

type Installe = Awaited<ReturnType<PropsEcran["base"]["paquetsInstalles"]>>[number];

export function EcranPaquets({ base }: PropsEcran) {
  const [liste, setListe] = useState<Installe[] | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; texte: string } | null>(null);
  const [enCours, setEnCours] = useState(false);
  const [aRetirer, setARetirer] = useState("");
  const charger = () => base.paquetsInstalles().then(setListe, (e) => setMessage({ ok: false, texte: messageErreur(e) }));
  useEffect(() => { void charger(); }, []);

  const executer = async (travail: () => Promise<string>) => {
    setEnCours(true); setMessage(null);
    try { setMessage({ ok: true, texte: await travail() }); } catch (e) { setMessage({ ok: false, texte: messageErreur(e) }); }
    setEnCours(false); setARetirer("");
    await charger();
  };

  const installer = (fichiers: File[]) => executer(async () => {
    const lot: unknown[] = [];
    for (const f of fichiers) {
      const contenu = await lireJson(f);
      if ((contenu as { format?: string } | null)?.format === "japonais-export") throw new Error(`« ${f.name} » est une sauvegarde : restaure-la dans l'onglet Réglages.`);
      lot.push(contenu);
    }
    const r = await base.installerPaquets(lot);
    await demanderStockagePersistant();
    return [r.installes.length ? `Installé : ${r.installes.join(", ")}.` : "", r.inchanges.length ? `Déjà à jour : ${r.inchanges.join(", ")}.` : ""].filter(Boolean).join(" ");
  });

  return (
    <section>
      <h2>Paquets de cours</h2>
      {!estInstallee() && <p class="alerte">Tu es dans le navigateur. Sur iPhone, ouvre plutôt l'application depuis l'écran d'accueil : ses données sont séparées de celles de Safari.</p>}
      <label class={`bouton principal ${enCours ? "inactif" : ""}`}>
        {enCours ? "Installation…" : "Choisir un ou plusieurs fichiers"}
        <input type="file" accept=".json,application/json" multiple disabled={enCours} onChange={(e) => {
          const f = [...(e.currentTarget.files ?? [])];
          e.currentTarget.value = "";
          if (f.length) void installer(f);
        }} />
      </label>
      {message && <p class={message.ok ? "succes" : "alerte"} role={message.ok ? "status" : "alert"}>{message.texte}</p>}
      {liste?.length === 0 && <p>Aucun paquet installé.</p>}
      <ul class="liste">
        {liste?.map((p) => (
          <li key={p.id} class="bloc">
            <strong>{p.id}</strong> <span class="discret">version {p.version} · {p.nb_notions} notions{p.prive ? " · privé" : ""}</span>
            {aRetirer === p.id
              ? <p>Retirer ce paquet ? Ta progression est conservée. <button class="danger" disabled={enCours} onClick={() => void executer(async () => { await base.desinstaller(p.id); return `Retiré : ${p.id}.`; })}>Retirer</button> <button onClick={() => setARetirer("")}>Annuler</button></p>
              : <div><button class="lien" onClick={() => setARetirer(p.id)}>Retirer…</button></div>}
          </li>
        ))}
      </ul>
    </section>
  );
}

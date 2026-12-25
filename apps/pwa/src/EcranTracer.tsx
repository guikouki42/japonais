import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { kanjiDe, kanjiEtudies, texteGloses, type KanjiEtudie } from "@japonais/domaine";
import type { Lexeme } from "@japonais/schemas";
import { ecriture } from "./commun";
import { chargerEtude, type DonneesEtude } from "./donnees-etude";
import { decalageLocal, messageErreur, type PropsEcran } from "./outils";
import { chargerTraces } from "./traces/charger";

const PAR_PAGE = 60;

/** Entraînement au tracé, à côté des révisions : rien n'est noté ni enregistré. */
export function EcranTracer({ base }: PropsEcran) {
  const [d, setD] = useState<DonneesEtude | null>(null);
  const [traces, setTraces] = useState<Record<string, string> | null>(null);
  const [erreur, setErreur] = useState("");
  const [serie, setSerie] = useState<{ kanji: string[]; i: number } | null>(null);
  const [libre, setLibre] = useState("");
  const [nb, setNb] = useState(PAR_PAGE);
  const charger = () => { setErreur(""); void Promise.all([chargerEtude(base), chargerTraces()]).then(([x, t]) => { setD(x); setTraces(t); }, (e) => setErreur(messageErreur(e))); };
  useEffect(charger, []);
  const liste = useMemo(() => (d && traces ? kanjiEtudies(d.lexemes, d.etats, Date.now(), decalageLocal()).filter((k) => traces[k.kanji]) : []), [d, traces]);
  if (erreur) return <section><p class="alerte" role="alert">{erreur}</p><button onClick={charger}>Réessayer</button></section>;
  if (!d || !traces) return <p>Chargement…</p>;

  const ouvrir = (kanji: string[]) => { if (kanji.length) { setSerie({ kanji, i: 0 }); scrollTo(0, 0); } };
  if (serie) {
    const k = serie.kanji[serie.i]!;
    return <Trace key={`${k}${serie.i}`} kanji={k} traits={traces[k]!.split("|")} mots={liste.find((x) => x.kanji === k)?.mots ?? motsAvec(d, k)}
      position={serie.kanji.length > 1 ? `${serie.i + 1} / ${serie.kanji.length}` : ""} dernier={serie.i === serie.kanji.length - 1}
      surFin={() => { setSerie(null); scrollTo(0, 0); }} surSuivant={() => setSerie({ ...serie, i: serie.i + 1 })} />;
  }

  const jour = liste.filter((k) => k.aujourdhui), avant = liste.filter((k) => !k.aujourdhui);
  const demandes = kanjiDe(libre), connus = demandes.filter((k) => traces[k]);
  const grille = (l: KanjiEtudie[]) => <div class="grille-kanji">{l.map((k) => <button key={k.kanji} lang="ja" aria-label={`Tracer ${k.kanji}`} onClick={() => ouvrir([k.kanji])}>{k.kanji}</button>)}</div>;
  return (
    <section>
      <h2>Tracer les kanji</h2>
      <p class="discret">Regarde l'ordre des traits, puis repasse au doigt. Rien n'est noté.</p>
      {liste.length === 0 && <p>Les kanji de tes mots apparaîtront ici après ta première séance.</p>}
      {jour.length > 0 && <>
        <h2>Aujourd'hui ({jour.length})</h2>
        <button class="principal" onClick={() => ouvrir(jour.map((k) => k.kanji))}>{jour.length > 1 ? `Tracer les ${jour.length} à la suite` : "Commencer"}</button>
        {grille(jour)}
      </>}
      {avant.length > 0 && <>
        <h2>Déjà étudiés ({avant.length})</h2>
        {grille(avant.slice(0, nb))}
        {avant.length > nb && <button class="large" onClick={() => setNb(nb + PAR_PAGE)}>En voir plus</button>}
      </>}
      <h2>Un autre kanji</h2>
      <form onSubmit={(e) => { e.preventDefault(); ouvrir(connus); }}>
        <label>Tape ou colle un mot
          <input class="recherche" type="text" lang="ja" value={libre} onInput={(e) => setLibre(e.currentTarget.value)} placeholder="江戸橋" autocomplete="off" autocorrect="off" autocapitalize="none" spellcheck={false} /></label>
        {demandes.length > connus.length && <p class="discret">Tracé absent : <span lang="ja">{demandes.filter((k) => !traces[k]).join("、")}</span></p>}
        <button type="submit" disabled={connus.length === 0}>Tracer</button>
      </form>
    </section>
  );
}

/** Pour un kanji choisi librement : les mots les plus courants d'abord (N5, puis N4…). */
const motsAvec = (d: DonneesEtude, k: string): Lexeme[] => {
  const rang = (m: Lexeme) => 5 - Number(/[1-5]/.exec(m.niveau?.jlpt ?? "")?.[0] ?? 0);
  return [...d.lexemes.values()].filter((m) => m.graphies[0]!.texte.includes(k)).sort((a, b) => rang(a) - rang(b)).slice(0, 2);
};

type Point = [number, number];
const COTE = 109; // unités du dessin KanjiVG
const depart = (trait: string): Point => { const m = /^M\s*(-?[\d.]+)[,\s]*(-?[\d.]+)/.exec(trait); return m ? [Number(m[1]), Number(m[2])] : [0, 0]; };
const ligne = (t: Point[]) => (t.length === 1 ? `M${t[0]!.join(",")}l0.1,0` : `M${t.map((p) => p.join(",")).join("L")}`);

function Trace({ kanji, traits, mots, position, dernier, surFin, surSuivant }: { kanji: string; traits: string[]; mots: Lexeme[]; position: string; dernier: boolean; surFin: () => void; surSuivant: () => void }) {
  const [modele, setModele] = useState(true);
  const [lecture, setLecture] = useState(1); // numéro de l'animation en cours ; 0 : aucune
  const [miens, setMiens] = useState<Point[][]>([]);
  const encours = useRef<{ id: number; points: Point[] } | null>(null);
  const [vif, setVif] = useState("");
  const zone = useRef<SVGSVGElement>(null);
  const n = traits.length, fait = miens.length;

  // iOS : sans cela, un trait vertical ferait défiler la page.
  useEffect(() => {
    const z = zone.current;
    const f = (e: Event) => e.preventDefault();
    z?.addEventListener("touchmove", f, { passive: false });
    return () => z?.removeEventListener("touchmove", f);
  }, []);
  useEffect(() => {
    if (!lecture) return undefined;
    const t = setTimeout(() => setLecture(0), n * 700 + 300);
    return () => clearTimeout(t);
  }, [lecture, n]);

  const point = (e: PointerEvent): Point => {
    const r = zone.current!.getBoundingClientRect();
    const f = (v: number) => Math.round(Math.max(0, Math.min(COTE, v)) * 10) / 10;
    return [f(((e.clientX - r.left) / r.width) * COTE), f(((e.clientY - r.top) / r.height) * COTE)];
  };
  const finir = (e: PointerEvent, garder: boolean) => {
    const c = encours.current;
    if (!c || c.id !== e.pointerId) return;
    encours.current = null;
    setVif("");
    if (garder) setMiens((l) => [...l, c.points]);
  };
  const fini = fait >= n;
  const montrer = modele || (fini && !vif);
  const suivant = !lecture && modele && fait < n ? depart(traits[fait]!) : null;
  const etat = lecture ? `${n} trait${n > 1 ? "s" : ""}` : fait === 0 ? "À toi" : fait > n ? `${fait} traits : le modèle en a ${n}` : fini ? `${n} sur ${n}. Compare avec le modèle.` : `Trait ${fait} sur ${n}`;
  return (
    <section class="tracer">
      <div class="barre-tracer"><button class="lien" onClick={surFin}>Retour</button><span class="discret">{position}</span></div>
      <p class="mots-kanji">{mots.slice(0, 2).map((m) => { const e = ecriture(m); return <span key={m.id}><span lang="ja">{e.graphie}{e.lecture !== e.graphie ? `（${e.lecture}）` : ""}</span> <span class="discret">{texteGloses(m).split(" ; ")[0]}</span></span>; })}</p>
      <svg ref={zone} class="ardoise" viewBox={`0 0 ${COTE} ${COTE}`} role="img" aria-label={`Zone de tracé du kanji ${kanji}, ${n} traits`}
        onPointerDown={(e) => { if (encours.current || e.button > 0) return; e.preventDefault(); try { zone.current!.setPointerCapture(e.pointerId); } catch { /* pointeur déjà relâché */ } setLecture(0); const p = [point(e)]; encours.current = { id: e.pointerId, points: p }; setVif(ligne(p)); }}
        onPointerMove={(e) => { const c = encours.current; if (!c || c.id !== e.pointerId) return; for (const x of e.getCoalescedEvents?.().length ? e.getCoalescedEvents() : [e]) c.points.push(point(x)); setVif(ligne(c.points)); }}
        onPointerUp={(e) => finir(e, true)} onPointerCancel={(e) => finir(e, false)}>
        <path class="reperes" d={`M${COTE / 2},0V${COTE}M0,${COTE / 2}H${COTE}`} />
        {montrer && traits.map((t, i) => <path key={i} class="modele" d={t} />)}
        {lecture > 0 && <g key={lecture} class="animation">{traits.map((t, i) => <path key={i} d={t} pathLength={1} style={{ animationDelay: `${i * 0.7}s` }} />)}</g>}
        {miens.map((t, i) => <path key={i} class="mien" d={ligne(t)} />)}
        {vif && <path class="mien" d={vif} />}
        {suivant && !vif && <g class="depart"><circle cx={suivant[0]} cy={suivant[1]} r="4.6" /><text x={suivant[0]} y={suivant[1]} dy="2.2" text-anchor="middle">{fait + 1}</text></g>}
      </svg>
      <p class="etat-trace" role="status">{etat}</p>
      <div class="outils-tracer">
        <button onClick={() => { setMiens([]); setLecture((x) => x + 1); }}>Voir l'ordre</button>
        <button disabled={fait === 0} onClick={() => setMiens((l) => l.slice(0, -1))}>Annuler</button>
        <button disabled={fait === 0} onClick={() => setMiens([])}>Effacer</button>
      </div>
      <label class="case"><input type="checkbox" checked={modele} onChange={(e) => { setModele(e.currentTarget.checked); setMiens([]); setLecture(0); }} /> <span>Montrer le modèle <small class="discret">Sans lui, tu traces de mémoire et il apparaît à la fin.</small></span></label>
      <button class={fini ? "principal" : "large"} onClick={dernier ? surFin : surSuivant}>{dernier ? "Terminer" : "Kanji suivant"}</button>
    </section>
  );
}

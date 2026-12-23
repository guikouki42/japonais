import { useMemo, useState } from "preact/hooks";
import { affichageEnregistre, enregistrerAffichage, pileDePolices, policeDisponible, POLICES, TAILLES_JAPONAIS, TAILLES_TEXTE, type Affichage } from "./affichage";

export function ReglageAffichage() {
  const [a, setA] = useState<Affichage>(affichageEnregistre);
  const polices = useMemo(() => (Object.keys(POLICES) as (keyof typeof POLICES)[]).filter(policeDisponible), []);
  const changer = (c: Partial<Affichage>) => { const n = { ...a, ...c }; setA(n); enregistrerAffichage(n); };
  return (
    <section>
      <h2>Affichage</h2>
      <div class="bloc apercu-affichage" aria-label="Aperçu">
        <p class="recto ja" lang="ja">桜さき</p>
        <p class="lecture" lang="ja">さくらさき</p>
        <p>Exemple de texte en français.</p>
      </div>
      <label class="champ">Taille du texte
        <select value={a.texte} onChange={(e) => changer({ texte: e.currentTarget.value as Affichage["texte"] })}>
          {Object.entries(TAILLES_TEXTE).map(([k, [t]]) => <option key={k} value={k}>{t}</option>)}
        </select></label>
      <label class="champ">Taille du japonais
        <select value={a.japonais} onChange={(e) => changer({ japonais: e.currentTarget.value as Affichage["japonais"] })}>
          {Object.entries(TAILLES_JAPONAIS).map(([k, [t]]) => <option key={k} value={k}>{t}</option>)}
        </select></label>
      <fieldset class="polices">
        <legend>Police du japonais</legend>
        {polices.map((p) => (
          <label key={p}>
            <input type="radio" name="police" checked={a.police === p} onChange={() => changer({ police: p })} />
            <span><span class="echantillon" lang="ja" style={{ fontFamily: pileDePolices(p) }}>さき令</span> {POLICES[p].titre}<small class="discret">{POLICES[p].aide}</small></span>
          </label>
        ))}
      </fieldset>
      <p class="discret">Réglage propre à cet appareil. Police « Manuel scolaire » : Klee One, <a href="./licences/KleeOne-OFL.txt" target="_blank" rel="noreferrer">licence OFL</a>.</p>
    </section>
  );
}

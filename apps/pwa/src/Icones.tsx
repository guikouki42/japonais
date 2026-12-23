/** Icônes Lucide (licence ISC, https://lucide.dev), recopiées une à une : aucune bibliothèque ajoutée. */
const TRACES = {
  fermer: ["M18 6 6 18", "m6 6 12 12"],
  juste: ["M20 6 9 17l-5-5"],
  ecouter: ["M11 5 6 9H2v6h4l5 4z", "M15.54 8.46a5 5 0 0 1 0 7.07", "M19.07 4.93a10 10 0 0 1 0 14.14"],
} as const;

export function Icone({ nom }: { nom: keyof typeof TRACES }) {
  return (
    <svg class="icone" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      {TRACES[nom].map((d) => <path key={d} d={d} />)}
    </svg>
  );
}

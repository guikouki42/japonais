# Notes de décision

Référence : document « Synthèse d'architecture V1 » (§8.2 : pas de dépendance ajoutée sans note).

## J0 : dépendances

| Dépendance | Rôle | Pourquoi |
|---|---|---|
| TypeScript | langage | contrat de données strict |
| Vite | construction | standard, rapide |
| Preact + @preact/preset-vite | interface | D6, léger (provisoire) |
| vite-plugin-pwa (Workbox) | manifeste et service worker | évite d'écrire le service worker à la main |
| Vitest | tests | même chaîne que Vite |
| zod (jalon 1) | schémas de contenu | une seule source pour les types et la validation ; refuse les champs inconnus |
| tsx (jalon 1, outils) | exécuter les outils de contenu en TypeScript | évite une étape de compilation pour les commandes |
| @types/node (jalon 1, outils) | types Node pour les outils | outils seulement, jamais livrés dans l'appli |

Choix techniques :
- Mise à jour du service worker en mode « prompt » : jamais de rechargement en pleine séance (T-DEV-03).
- Le site déployé ne contient que le code (D11). Les paquets de cours privés sont dans `paquets-prives/` (ignoré par git) et s'installent par import de fichier (jalon 3).
- Audit npm : des alertes subsistent sur des outils de construction (non livrés dans l'appli). À revoir au jalon 4.

## Écart connu avec la spécification
- Aucun à ce jour.

## Jalon 2 — étude simple vs FSRS (2026-12-23)

`ts-fsrs` 5.4.2 (MIT) est une **devDependency** utilisée seulement par `packages/outils-contenu/src/fsrs-etude.ts` ; elle n'entre pas dans l'application ni dans le domaine.
Simulation (300 cartes, 120 jours, 10 nouvelles/jour, 3 graines, FSRS sans fuzz) : rappel moyen simple 0,808–0,820 contre FSRS 0,805–0,809 ; révisions simple 6 912–7 364 contre FSRS 7 681–8 050.
Lecture honnête : **aucune différence démontrable** ici, car l'apprenant simulé est une hypothèse (oubli exponentiel) qui ne favorise aucun des deux. Cette étude ne tranche pas.
Recommandation : garder le planificateur simple en V1 ; comparer sur le **journal réel** après quelques semaines (le journal contient déjà tout le nécessaire, dont `recall_predit`). Décision finale : l'utilisateur.

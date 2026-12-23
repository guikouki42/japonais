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

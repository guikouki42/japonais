# Japonais (PWA d'apprentissage)

Squelette du jalon 0. Spécification : document « Synthèse d'architecture V1 » (et ses errata).

## Organisation
- `packages/schemas` : types et validation de structure du contenu (jalon 1)
- `packages/domaine` : règles pédagogiques pures (jalon 2)
- `packages/donnees` : IndexedDB, journal, paquets (jalon 3)
- `packages/outils-contenu` : outils en ligne de commande (valider, construire, convertir le prototype, nouvel-id)
- `contenu/` : paquets versionnés (source, identifiants, paquet construit)
- `apps/pwa` : l'application (Preact)
- `tests/` : tests d'architecture ; `docs/` : décisions et scénarios iPhone

## Commandes (Windows : PowerShell)
```
npm install
npm run verifier     # types + tests + construction
npm run dev          # aperçu local sur l'ordinateur
```
Prérequis : Node.js 22 ou plus récent.

## Déploiement
Voir `docs/mise-en-ligne.md`.

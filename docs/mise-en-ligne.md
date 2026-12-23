# Mettre le squelette en ligne (GitHub Pages) et l'ouvrir sur l'iPhone

À faire une seule fois. Le site ne contient que le code : aucun contenu de cours.

## 1. Installer les outils (Windows)
1. Node.js 22 LTS : https://nodejs.org (installateur « LTS »).
2. Git pour Windows : https://git-scm.com/download/win (options par défaut).
3. Un compte GitHub gratuit : https://github.com/signup

Vérifier dans PowerShell : `node -v` (affiche v22 ou plus) et `git --version`.

## 2. Vérifier le projet sur ton ordinateur
Dans le dossier du projet (celui qui contient `package.json`) :
```
npm install
npm run verifier
```
Les trois étapes (types, tests, construction) doivent réussir.

## 3. Créer le dépôt GitHub
1. Sur github.com : « New repository », nom `japonais`, **Public** (GitHub Pages gratuit exige un dépôt public ; il ne contient que du code), ne rien cocher d'autre.
2. Dans PowerShell, dans le dossier du projet :
```
git init -b main
git add .
git commit -m "Jalon 0 : squelette"
git remote add origin https://github.com/TON-COMPTE/japonais.git
git push -u origin main
```
(GitHub te demandera de te connecter dans le navigateur au premier envoi.)

## 4. Activer Pages
Dépôt → Settings → Pages → « Source » : **GitHub Actions**. Puis onglet Actions : le déploiement se lance (ou « Run workflow »).
Adresse finale : `https://TON-COMPTE.github.io/japonais/`

## 5. Sur l'iPhone
Suivre `docs/tests-iphone.md`, scénario T-DEV-00.

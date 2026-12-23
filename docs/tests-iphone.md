# Scénarios de test sur iPhone (sans Mac)

Pas d'inspecteur Safari à distance. Chaque scénario : suivre les étapes, noter RÉUSSI / ÉCHEC, et joindre une capture d'écran en cas d'échec (plus le texte de « Copier le diagnostic »).

Appareil : iPhone 13, iOS : ______ (à noter)

## T-DEV-00 : aperçu et installation (jalon 0)
1. Ouvrir l'adresse du site dans **Safari** (pas dans une autre application).
2. La page « 日本語 » et l'écran Diagnostic s'affichent.
3. Bouton Partager → « Sur l'écran d'accueil » → Ajouter.
4. Lancer l'icône depuis l'écran d'accueil : plein écran, sans barre d'adresse.
5. Dans Diagnostic : « Installée sur l'écran d'accueil » = oui.
6. Toucher « Demander le stockage persistant » et noter la réponse : ______
7. Noter les voix japonaises listées : ______

## T-DEV-07 : écran Diagnostic
Vérifier que s'affichent : version, mode installé, stockage persistant, quota, voix japonaises, erreurs récentes. Le bouton « Copier le diagnostic » colle un texte lisible dans Notes.

## Jalon 4 : première utilisation
1. Réglages → la version a changé ; onglet Paquets → choisir les deux fichiers (P0 et paquet privé) dans Fichiers : « Installé ».
2. Étudier → Commencer → Montrer la réponse → **Écouter** : on entend le mot (T-AUD-01). Refaire avec l'interrupteur silencieux (T-AUD-04), puis après une mise en veille (T-AUD-03).
3. Répondre à 3 cartes, fermer complètement l'application, la rouvrir : les 3 réponses sont comptées.
4. Mode avion, application fermée puis rouverte : une séance fonctionne (T-PWA-02).
5. Réglages → Préparer une sauvegarde → Enregistrer → « Enregistrer dans Fichiers » : le fichier existe.
6. Restaurer ce fichier : « 0 ajouté, N déjà présents ».

## Jalon 5 : exercices
1. Séance « Étude » : découverte, QCM, phrase à trou. Les boutons sont faciles à toucher, rien n'est caché par la barre du bas.
2. Exercice de saisie (à partir du 2e jour) : le clavier n'agrandit pas la page (T-DEV-05), aucune suggestion japonaise gênante (T-KANA-02), « Vérifier » reste visible.
3. « OK » du clavier valide la réponse.
4. Séance « Trajet » : aucun clavier.

## Jalon 6 : suivi
1. Suivi : chercher « taberu », ouvrir la fiche, signaler un problème, enregistrer une note.
2. Écrire un texte libre avec le clavier japonais : le texte est gardé après fermeture.
3. Réglages → sauvegarde : annuler le partage ne doit pas faire disparaître le rappel.

## À venir
T-DEV-02 (stockage après plusieurs jours) et T-DEV-04 à T-DEV-06 : jalons 5 à 7.

## Résultats

### 2026-12-23 : iPhone 13, dernière version d'iOS (numéro exact à noter), Safari puis application installée
| Test | Résultat | Détail |
|---|---|---|
| T-DEV-00 aperçu et installation | RÉUSSI | Page ouverte dans Safari, ajoutée à l'écran d'accueil, lancée en plein écran. Diagnostic : installée = oui, aucune erreur. |
| T-DEV-07 écran Diagnostic | RÉUSSI | Les cinq informations s'affichent ; le bouton « Copier le diagnostic » fonctionne. |
| Stockage persistant | `true` après l'appui sur le bouton | Mesuré une seule fois. Reste à confirmer après plusieurs jours sans ouverture (T-DEV-02, [H]). |
| Voix japonaises | Kyoko (ja-JP) présente | La présence dans la liste ne prouve pas que la lecture se déclenche : à tester avec T-AUD-01 au jalon 4. |
| Début de T-DEV-01 (mode avion) | RÉUSSI sous réserve | Page affichée en mode avion (cache : 31 641 octets). À confirmer en fermant complètement l'appli avant de la rouvrir. |

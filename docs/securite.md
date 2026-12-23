# Sécurité et confidentialité

Audit du 2026-12-23. Application sans compte ni serveur : les risques viennent des fichiers importés, de la chaîne de publication, du compte GitHub et de l'appareil lui-même.

## Modèle de menace

| Risque | Scénario | Exposé | Probabilité / gravité | Protection en place | Reste |
|---|---|---|---|---|---|
| Fichier piégé | Un paquet ou une sauvegarde contient du code ou des clés dangereuses | Progression, notes | Faible / moyenne | Contrôle des clés, de la profondeur et de la taille (`packages/donnees/src/garde.ts`, l. 11) ; schémas stricts ; tout ou rien ; affichage en texte | Un fichier valide peut contenir un cours faux |
| Injection (XSS) | Du texte importé s'exécute | Tout | Très faible / élevée | Aucun point d'injection dans le code (test T-SEC-05) ; CSP (`apps/pwa/index.html`, l. 6) | Aucun connu |
| Fuite réseau | L'application envoie des données | Notes, textes, réponses | Très faible / élevée | Aucun appel réseau dans le code ; CSP `connect-src 'self'` | La CSP ne bloque pas l'ouverture visible d'une autre page |
| Voix en ligne | Chrome ou Edge lit le japonais sur un serveur | Mots et phrases écoutés | **Était réelle sur PC** / faible | Voix locales seulement (`apps/pwa/src/service-audio.ts`, l. 25) | Safari : toutes les voix sont supposées locales, non vérifié par Apple |
| Compte GitHub volé | Le voleur publie une version piégée | Tout, au prochain lancement | Faible / **critique** | Aucune dans le code | Double authentification (à faire par le propriétaire) |
| Dépendance piégée | Une bibliothèque de construction modifie le site | Tout | Très faible / critique | Versions et empreintes figées, scripts d'installation désactivés, actions épinglées, construction sans droit de publication | Une bibliothèque piégée pourrait encore modifier le site construit ; mettre à jour lentement |
| Autre site du même compte | Un autre site sous `guikouki42.github.io` lit la base | Tout | Nulle tant qu'il n'y en a pas / élevée | Aucune possible | Ne pas publier d'autre site sur ce compte |
| Appareil déverrouillé | Quelqu'un ouvre l'application | Progression, notes | Faible / faible | Verrouillage de l'iPhone | Base et sauvegardes non chiffrées |
| Extension de navigateur | Une extension lit la page | Tout | Faible / moyenne | Aucune possible | Préférer l'iPhone ou un profil sans extension |

Risques théoriques écartés : injection SQL, CSRF, SSRF, vol de session (ni serveur, ni compte, ni cookie).

## Tests

- Automatiques : T-SEC-01 (dépôt), 02 (dates futures), 03 (fichiers malveillants), 04 (voix distante), 05 (page et code), `npm run controle-site` avant chaque publication.
- Dans un navigateur, le 2026-12-23 : fetch, beacon, WebSocket, image, script, style, prefetch et preconnect vers un faux serveur : rien ne sort. Cadre et formulaire : connexion vide, sans donnée. Changement de page et nouvel onglet : non bloqués.
- À la main, sur iPhone : séance complète, son, sauvegarde, mode avion.

## Choix

- `style-src 'self'` suffit : Preact règle les styles par le DOM, sans style en ligne.
- Pas de chiffrement maison. Pour protéger une sauvegarde : dossier privé, ou archive chiffrée par un outil connu.
- La CSP est retirée par Vite en développement seulement.

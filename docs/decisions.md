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
Lecture honnête : **aucune différence démontrable** ici, car l'apprenant simulé est une hypothèse (oubli exponentiel) dont on ignore quel algorithme elle avantage. Cette étude ne tranche pas.
Recommandation : garder le planificateur simple en V1 ; comparer sur le **journal réel** après quelques semaines (le journal contient déjà tout le nécessaire, dont `recall_predit`). Décision finale : l'utilisateur.

## Jalon 4 — corrections et choix (2026-12-23)

- **Bug J2 corrigé** : `jugerReponse` acceptait n'importe quel mot connu comme « synonyme valide » ; seuls les mots de même glose le sont.
- **Bug J3 corrigé** : la remise à zéro attribue un nouvel identifiant d'appareil. Sans cela, réimporter une ancienne sauvegarde mélangeait deux suites de numéros et faussait les dates.
- La lenteur est jugée par rapport à la médiane de la **carte** (et non de la facette, comme l'écrivait le §7) : l'état d'une carte ne dépend ainsi que de ses propres événements. [Provisoire]
- Une auto-évaluation donnée après un indice (lecture affichée) est plafonnée à « difficile ».
- Le quota de nouveautés compte des **cartes** (10 par jour) ; les facettes débloquées passent avant les mots nouveaux. « Je connais déjà » ne consomme pas le quota. [Provisoire]
- Dans une séance, une carte en apprentissage revient en fin de file sans attendre le délai de 1 ou 10 minutes. [Provisoire]

## Sécurité (audit du 2026-12-23)

- Site construit contrôlé avant publication (`npm run controle-site`) : aucun identifiant de notion admis. Un test refuse aussi tout paquet privé suivi par Git.
- Construction et publication séparées : le code tiers (npm) n'a aucun droit de publication. Actions épinglées par empreinte ; `npm ci --ignore-scripts`.
- Dates : horloge très en avance puis corrigée = nouvelle suite d'événements ; à l'import, les événements datés de plus de 24 h dans le futur sont écartés et comptés.
- CSP limitée aux fichiers du site (zod en mode `jitless`, donc sans `unsafe-eval`). Import limité à 20 Mo par fichier.
- `overrides` npm : versions corrigées de `glob` et `node-html-parser`, outils de construction seulement. À retirer quand les paquets parents seront à jour.

## Jalon 5 — séances et exercices (2026-12-23)

- **Rōmaji → kana : code maison** (`kana.ts`, sans dépendance), 128 cas de référence et comparaison ponctuelle avec WanaKana 5.3.1 sur 1060 lectures. Le champ garde le rōmaji et l'aperçu est recalculé à chaque frappe : pas de conversion dans le champ, donc pas de curseur qui saute sur iOS.
- `comprendre` montre la lecture dès la question (§3.2) ; le jalon 4 la cachait à tort derrière un « indice ». Lire les kanji = facette `decoder`, réglage « S'entraîner aussi à lire les kanji » (inactif par défaut).
- Grammaire : quota séparé de 2 points par jour [Provisoire], un seul exercice (phrase à trou).
- Toute correction automatique peut être contestée ; une réponse contestée n'a aucun effet sur les révisions.
- Un trou visant une notion de grammaire crédite `reconnaitre_forme`, même si le trou est de type « mot » (13 phrases du paquet privé). Aucun paquet actuel ne contient de trou visant un mot : `qcm_trou` est prêt mais inutilisé.
- Un même mot présent dans deux paquets n'est ni un synonyme ni une deuxième nouveauté.
- `VERSION_ETATS` : quand le calcul des états change, la base les reconstruit une seule fois à l'ouverture.

## Jalon 6 — suivi (2026-12-23)

- **Écart corrigé** : la performance récente ne compte plus que les réponses corrigées (§3.3) ; les auto-évaluations sont affichées à part.
- `recall_predit` est maintenant enregistré à chaque révision (calibration, §8.3). Les réponses antérieures n'en ont pas, mais il se recalcule en rejouant le journal. La rétention estimée reste masquée.
- Objectif « atteint (estimation) » : toutes les notions vues, nombre de réponses corrigées requis, et taux requis sur les 10 dernières [Provisoire].
- Clôture d'un signalement et date de la dernière sauvegarde : événements `reglage`, sans nouveau type d'événement.
- Sauvegarde annulée dans la feuille de partage = non comptée ; le rappel reste.

## Affichage (2026-12-23, demande de l'utilisateur)

- Taille du texte, taille du japonais et police du japonais, réglées **par appareil** (localStorage, hors sauvegarde).
- Klee One (SIL OFL 1.1, Fontworks) réduite aux kana, aux kanji JIS de niveau 1 et aux kanji d'usage courant ; licence jointe au site. Les autres polices sont celles de l'appareil ; une police absente n'est pas proposée.

## Dictionnaire (2026-12-23)

- JMdict (jmdict-simplified « all », dictionnaire du 2026-12-21) : `contenu enrichir` vérifie un paquet existant sans changer ses identifiants ; `contenu importer-jlpt` construit le paquet `vocabulaire-jlpt`. Mise à jour = relancer les deux commandes avec un fichier récent et une version supérieure.
- « Vérifié » = forme et lecture présentes dans JMdict. Le français d'un mot existant n'est vérifié que si **toutes** ses gloses figurent dans l'entrée retenue.
- Les paquets contenant le français de JMdict sont **privés** (droits des compilateurs) ; le site ne contient que l'attribution.
- Ambiguïté de `evoquer` limitée aux mots **étudiés** : sinon 8 000 mots installés rendraient presque toutes les cartes auto-évaluées.
- Le sens anglais vient de JMdict et non de la liste JLPT (erreur constatée sur 臭い).

## Avis externes et arbitrages (2026-12-23)

Deux avis d'IA externes. Quatre points opposés, **tranchés par l'utilisateur** :

1. Ordre : comprendre → **lire les kanji → dire** (remplace §12.9 et D10 : la lecture des kanji est active par défaut).
2. **5** nouvelles cartes de vocabulaire par jour au départ, avec frein automatique (0 au-delà de 40 révisions en attente, moitié sous 80 % de réussite sur 7 jours) [Provisoire].
3. Contexte : expressions courtes, puis 300 à 500 phrases liées à la grammaire.
4. Après un oubli : reprise à 1 jour, inchangée jusqu'aux données réelles.

Écarté car déjà vrai : la « tolérance aux fautes de frappe » n'existe pas, une voyelle longue ou un っ manquant est une erreur.
Au moins 40 % du quota reste réservé aux mots inédits [Provisoire].

## Design « Japanese Editorial » (2026-12-23)

Proposition validée par l'utilisateur. Étape 1 : jetons communs et écran d'exercice, qui sert de référence. À suivre : accueil, suivi, navigation et bibliothèque.

- Jetons dans `style.css` (`light-dark()`), thème automatique, clair ou sombre par appareil.
- Écarts acceptés : texte secondaire clair `#5f5f58` (la valeur demandée n'atteignait que 4,0:1) ; erreur en prune, distincte du vermillon, toujours avec un signe et un mot.
- Un seul bouton vermillon par écran. Les choix d'un QCM disparaissent après la réponse, au profit de la correction.
- Inter et Noto Sans JP (réduite aux caractères utiles, 640 Ko) sont fournies avec le site et disponibles hors ligne. Icônes Lucide recopiées, sans bibliothèque.

## Fiabilité du contenu (2026-12-23)

Décisions validées par l'utilisateur après l'audit des 41 fiches et trois avis externes :

1. Contenu corrigé sans changer d'identifiant : 8 fiches (dont la règle fausse sur もらう), 10 exercices, 37 titres. Paquets `prive-cours` 1.2.0 et `p0-entre-amis` 0.1.1.
2. Réglage « N'introduire que les contenus vérifiés » **supprimé** (`statut_minimal` est ignoré s'il reste dans un journal). « Vérifié » dit seulement « présent dans un dictionnaire ». Les mots ne portent plus d'étiquette ; la source est au bas des fiches. Seule une règle de grammaire écrite par une IA garde une mention, en tête (T-STAT-01, nouvelle définition).
3. Page « Test de la voix » dans Réglages, **temporaire** : à retirer après le test sur iPhone.
4. Après la semaine d'usage : l'écoute d'abord, puis l'expression.
5. Principe pour la future séance en minutes : 5 minutes de contexte protégées, sauf juste après une absence.
6. Phrases libres : avis d'un ami japonais d'abord ; IA extérieure au cas par cas, par copie manuelle, jamais automatiquement.

## Mots personnels et tracé des kanji (2026-12-25)

Demandés par l'utilisateur pendant la semaine d'essai.

- **Mots ajoutés** : réglages `mot_perso:<id>` dans le journal, donc inclus dans la sauvegarde ; aucun paquet modifié. L'identifiant est déduit de l'écriture et de la lecture : le même mot ajouté sur deux appareils reste un seul mot. Même écriture et même lecture = création refusée ; un seul des deux = l'utilisateur compare. Si un paquet apporte plus tard ce mot, `cleMot` évite de l'introduire deux fois.
- **Tracer** : onglet à part, sur les kanji des mots étudiés, sans note, sans événement, sans carte. Revient sur « rien pour l'instant » (contre-analyse du 23), à la demande de l'utilisateur. Pas de correction automatique du tracé.
- Données : KanjiVG (CC BY-SA 3.0), révision 9b39713, 3 864 kanji choisis sur des critères publics (JIS niveau 1, mots courants de JMdict, listes OpenJLPT). Commande : `contenu traces`. L'extrait `apps/pwa/src/traces/kanji.json` garde la même licence.

# Guide du contenu

## Où est quoi
- `contenu/paquets/<paquet>/source.json` : la source lisible (clés symboliques `w:manger`, `g:neutre`…).
- `contenu/paquets/<paquet>/ids.json` : correspondance clé → identifiant réel (ne jamais éditer à la main).
- `contenu/paquets/<paquet>/<paquet>-X.Y.Z.json` : le paquet construit (c'est lui qui s'installe).
- `contenu/registre-ids.txt` : tous les identifiants déjà attribués (jamais réutilisés).
- `paquets-prives/` : paquets privés (ignorés par git, jamais publiés). Voir D11.

## Commandes (à lancer à la racine du projet)
```
npm run contenu -- construire <source.json> <sortie.json> --ids <ids.json> --registre contenu/registre-ids.txt
npm run contenu -- valider <paquet.json> [--dep autre.json] [--precedente ancienne.json]
npm run contenu -- statistiques <paquet.json>
npm run contenu -- nouvel-id <w|x|g|s> [nombre]
npm run contenu -- convertir-prototype <flashcards-japonais.html> <sortie.json> --attendu 1043
```
Sous Windows PowerShell, remplacer `npm` par `npm.cmd` si PowerShell refuse les scripts.

## Statuts
| Statut | Sens |
|---|---|
| `verifie` | contrôlé à partir d'une source fiable citée, ou relu |
| `a_verifier` | plausible, fiabilité non confirmée |
| `brouillon` | généré ou incomplet |

Le statut et l'origine (`cours_utilisateur`, `dictionnaire`, `liste_publique`, `humain`, `ia`) sont deux informations distinctes. Un contenu d'origine `ia` ne peut pas être `verifie` sans enregistrement de vérification (méthode, référence, date) : le validateur le refuse (T-CNT-04). Les statuts ne sont jamais promus automatiquement.

## Gloses
- Une glose par sens, courte ; plusieurs gloses séparées par une virgule ou un point-virgule dans la source de conversion.
- Une parenthèse précise, elle ne révèle pas la réponse (`porte (ドア)` est signalé).
- Deux mots qui partagent une glose rendent la carte « évoquer » ambiguë : renseigner `desambiguisation` dans l'étude, sinon la carte n'est qu'en auto-évaluation (T-CNT-05).

## Trous des phrases
`segment` doit être une sous-chaîne exacte de la phrase ; `occurrence` est obligatoire si elle apparaît plusieurs fois ; au moins 2 distracteurs distincts, **faux dans la phrase** (le validateur ne peut pas le vérifier : à relire).

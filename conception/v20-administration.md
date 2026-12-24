# v20.4 — Les données et l'instance : voir ce qui attend, vérifier avant d'écrire

**État : fait (branche `administration/v20.4`).** Migrations 195 à 197. Le module IA n'est pas concerné ; aucune nouvelle action destructive.

## 1. Constats

| Constat | Où |
|---|---|
| Rien ne dit d'un coup d'œil si les données sont à l'abri : sauvegarde, journal, fichiers et conservation sont sur six pages | Réglages → Données |
| Une sauvegarde envoyée n'est jamais relue : on apprend qu'elle est illisible le jour où il faut la restaurer | Sauvegardes, Instance → Santé |
| L'essai à blanc d'un import ne montre qu'une ligne, et les colonnes mal reconnues ne se corrigent pas | Importer |
| Aucune trace des imports passés, ni des lignes refusées | Importer |
| Un fichier de configuration s'applique sans dire ce qu'il change ; une durée de conservation s'enregistre avant d'en voir l'effet | Sauvegardes, Fermeture et satisfaction |
| Le journal montre des noms techniques et du JSON | Journal, Instance → Journal |
| Quinze cartes à la suite, tout ouvert | Instance → Santé |

## 2. Ce que font les autres

| Outil | Ce qu'on reprend |
|---|---|
| Freshservice | L'import en étapes : fichier, colonnes, aperçu, résultat |
| Zendesk | L'historique des imports, avec les lignes refusées |
| Jira SM | Le journal lu en phrases, avec des vues prêtes |
| GLPI | L'état du système qui dit ce qui est à corriger |

## 3. Lots

1. **État des données** (`/reglages/etat-donnees`) et, pour le propriétaire, la même liste sur la vue d'ensemble de l'instance : ce qui attend, le plus urgent d'abord, et l'étape qui le règle.
2. **Sauvegarde vérifiée**. La dernière archive envoyée est rapportée, déchiffrée et lue jusqu'à la dernière ligne, à la demande ou une fois par mois si la case est cochée. Rien n'est restauré.
3. **Import en étapes** : origine, fichier, colonnes, aperçu ligne par ligne, puis écriture. Un historique, sans rien garder du contenu du fichier.
4. **Aperçus** avant d'enregistrer : fichier de configuration, durée de conservation.
5. **Journal lisible** : phrases, quatre vues rapides, lien vers ce dont parle la ligne.
6. **Mise en route** : la raison de chaque étape, une seule ouverte, « Pas pour nous ».
7. **Santé de l'instance** en quatre parties, dans l'adresse (`?partie=`).

## 4. Ce qui ne change pas

Les adresses des pages, les droits (fondateurs, propriétaire de l'instance), les confirmations des actions définitives, le format des archives. La vérification ne remplace pas l'essai de restauration.

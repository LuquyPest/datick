# v19.3 — Base de connaissances

## Constats (v19.2, code et captures)

- La base sait beaucoup de choses mais ne les réunit pas : rien ne signale un lien mort, une image disparue, une équipe supprimée, un article mal noté ou une traduction en retard.
- Un article publié se corrige en direct : un travail en cours n'existe que dans le navigateur de la personne qui écrit.
- L'aperçu remplace le texte au lieu d'être à côté. Aucun modèle.
- Les versions donnent une date, mais pas la personne qui a écrit ni la raison. Le nom gardé était celui de la personne qui a créé l'article.
- Les avis et les recherches sans résultat s'accumulent : on ne peut qu'effacer toute la liste.
- L'espace membre ne remonte rien : ni lecture, ni avis, ni recherche vaine. Les mots-clés ne servent qu'à la FAQ en MP et à l'équipe.

## Ce que font les autres outils

| Outil | À retenir |
|---|---|
| Zendesk Guide | Brouillon à côté du texte publié, relecture périodique, rapport des recherches sans résultat |
| Freshservice | Un article a un responsable, une date de relecture, des avis à traiter et des mots-clés lus par la recherche |
| Jira SM (Confluence) | Modèles d'articles, versions signées et commentées |
| GLPI | Historique des révisions et comparaison (déjà dans Datick) |

## Ce qui est construit

1. **À regarder** au-dessus de la liste, une carte par sujet ; **À traiter** détaille, un sujet à la fois si on veut.
2. **Brouillon d'un article publié**, gardé par l'espace, repris par une autre personne, sans rien écraser.
3. **Éditeur** : l'article vu par le lecteur à côté du texte, et des conseils avant de publier.
4. **Huit modèles.**
5. **Versions** signées, datées, avec leur note ; chacune dit ce qu'elle a changé.
6. **Lecteurs** : chaque avis et chaque recherche se traite ; une recherche rejoint les mots-clés d'un article en deux clics.
7. **Espace membre** : lectures, avis, recherches, et résultats trouvés par les mots-clés.

## Choix

- Les conseils n'empêchent jamais de publier.
- « Jugé peu utile » demande trois avis : une seule personne mécontente n'est pas un verdict.
- Les lecteurs restent anonymes, y compris dans l'espace membre : un nombre et un commentaire, rien d'autre.
- Les mots-clés ne sont jamais envoyés aux lecteurs : le serveur répond seulement avec les articles trouvés.
- Le brouillon n'est lu que par les personnes qui peuvent écrire.
- La recherche par le sens et le reste de l'IA n'ont pas été touchés.
- Les versions d'avant n'ont pas d'auteur : rien n'est inventé.

## Base

Migration 175, colonnes et table ajoutées seulement : `faq_entries` (brouillon, auteur, date et note du texte), `faq_revisions` (auteur, date, note), `faq_feedback` et `kb_searches` (traité, par qui), `faq_reads` (un nombre par article et par jour).

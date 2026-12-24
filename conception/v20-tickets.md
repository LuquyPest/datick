# v20 — Le travail quotidien sur les tickets

**État : construit, en deux lots, 23 décembre 2026.** Le style de la fiche ticket est validé, il ne change pas : seule l'ergonomie bouge. Ni « mode concentration », ni traduction automatique (refusés). Le module IA n'est pas concerné.

## 1. Ce qui ne va pas aujourd'hui

Constaté dans le code de la v18.4 et sur des captures.

| Constat | Où |
|---|---|
| Rien ne dit que le demandeur attend une réponse : « 5 h sans réponse » compte depuis le dernier message, même quand c'est le nôtre | Liste des tickets |
| Aucune vue « à répondre » ; dix vues toujours affichées, sur deux lignes | Liste, Kanban |
| Une vue enregistrée ne se renomme pas et ne se corrige pas ; ses boutons n'apparaissent qu'au survol | Liste, Kanban |
| L'aperçu demande un réglage du profil, ou un survol d'une seconde et demie à la souris | Liste |
| Une seule longue liste, sans dire ce qui est attendu de moi | Ma file |
| Les cartes ne disent pas pourquoi un ticket presse ; l'aperçu est inutilisable sur téléphone | Boîte d'équipe |
| Plusieurs menus ouverts en même temps, la barre déborde sur téléphone, et rien ne montre ce qui va changer | Actions groupées |
| Une réponse envoyée à plusieurs tickets part avec `{{username}}` écrit tel quel, et les actions de la macro sont ignorées | Actions groupées |
| Un modèle ne se modifie pas : il faut le supprimer (sans confirmation) et le refaire ; aucune page pour les gérer, aucun essai | Modèles et macros |
| Un message programmé ne se voit pas sur son ticket, et ne se programme pas depuis la réponse ; ses variables ne sont pas remplies | Messages programmés |
| Aucun historique du ticket (qui a changé quoi) sans la permission du journal entier | Fiche |
| Rien ne dit la prochaine action | Fiche |

Déjà complets, laissés tels quels : le Kanban (v17), le planning (v16), la recherche dans les messages (v12).

## 2. Ce que font les autres

| Outil | Ce qu'on reprend |
|---|---|
| Zendesk | La vue des tickets qui attendent une réponse ; l'aperçu d'une macro avant de l'appliquer ; l'envoi des macros en nombre |
| Freshservice | L'onglet d'activité de la fiche, filtrable ; l'aperçu à côté de la liste |
| Jira SM | Des files rangées par ce qui est attendu |
| GLPI | L'historique champ par champ : avant, après, par qui |

## 3. Les lots

1. **Trouver quoi faire.** Le filtre et la vue « À répondre » ; Ma file rangée en trois groupes (délai dépassé ou proche, attend une réponse, le reste) avec la prochaine action ; l'aperçu à côté de la liste, au clavier et sur téléphone ; les vues principales puis « Plus de vues », et un menu pour renommer ou mettre à jour une vue ; les raisons sur les cartes de la Boîte d'équipe ; les actions groupées avec un aperçu calculé par le serveur (ce qui change, ce qui est laissé de côté et pourquoi), l'équipe et la mise en attente en plus.
2. **Répondre et suivre.** Une page « Modèles de réponse » (liste, départs prêts, écriture, essai sur un vrai ticket sans rien envoyer) ; le même essai depuis la réponse ; les variables remplies partout, sans livrer un champ réservé ; « Envoyer plus tard » depuis la réponse et les messages programmés visibles sur le ticket ; la prochaine action en tête de fiche ; un onglet « Historique ».

## 4. Choix faits

- **« Attend une réponse »** : le dernier message est du demandeur, le ticket est ouvert et n'est pas mis en attente jusqu'à une date. C'est la définition de Ma file, reprise partout.
- L'aperçu d'une action groupée ne réserve rien : le serveur vérifie de nouveau chaque ticket au moment d'appliquer.
- L'historique du ticket se lit avec le ticket. Il ne montre que des détails sans risque : ni extrait de message, ni numéro d'un ticket invisible pour le lecteur, ni nom d'un champ réservé.
- La colonne de droite de la fiche garde ses groupes ouverts comme aujourd'hui : elle a été validée, et chacun les replie déjà pour lui.
- Un message programmé pose la même question qu'une réponse quand il contient un secret.
- Aucune migration : les numéros 186 à 189 restent libres.

## 5. Ce qui ne change pas

Aucune fonction retirée, aucune adresse changée, les droits restent les mêmes et sont vérifiés par le serveur.

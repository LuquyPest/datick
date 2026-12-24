# v21.0 — Accueil et suivi personnel

Même méthode que la v18 : un endroit par sujet, une vue qui dit ce qui attend, une chose ouverte à la fois. Aucun chiffre visible aujourd'hui ne disparaît, les droits de chacun ne changent pas.

## 1. Constats (code et captures de la v20.4)

| Constat | Où |
|---|---|
| « À faire maintenant » est suivi de neuf blocs dépliés (cartes, courbes, camembert, classements, derniers tickets) : l'accueil parle de l'espace plus que de la journée | Accueil |
| Rien ne dit ce qui est prévu plus tard dans la journée ni ce que les autres ont changé sur mes tickets | Accueil |
| « En attente depuis plus de 4 h » est un bloc à part, loin des autres choses à faire | Accueil |
| Mes chiffres sont à quatre endroits, avec des périodes et des moyennes différentes : 7/30/90 jours, mois en cours, depuis le début | Accueil, Mon activité, Mes stats, Profil |
| Mon activité compare à l'équipe, jamais à la période d'avant | Mon activité |
| L'objectif du mois est le même pour tous et n'apparaît que sur l'accueil | Accueil |
| Tags, compétences, visibilité et équipe d'escalade sont enregistrés sans valeur attendue : le dernier qui écrit efface l'autre, et deux escalades au même moment sont inscrites deux fois | Ticket |

## 2. Ce que font les autres

| Outil | Ce qu'on reprend |
|---|---|
| Zendesk | L'accueil de l'agent : ses tickets et ce qui vient d'y changer, avant les chiffres |
| Freshservice | La journée de l'agent : tâches, validations, créneaux et absents au même endroit |
| Jira SM | Les files d'abord, les rapports sur demande |
| GLPI | La vue personnelle séparée de la vue globale |

## 3. Ce qui est construit

1. **Accueil** : À faire maintenant (avec « Sans nouveau message depuis 4 h »), Prévu aujourd'hui, Ce qui a bougé, l'objectif du mois, puis les chiffres de l'espace : quatre affichés, cinq sujets repliés, un seul ouvert, gardé dans l'adresse (`?chiffres=`).
2. **Mon activité** (`/activite`) : une période (7, 30, 90 jours, ce mois-ci, le mois dernier, depuis le début), la précédente et l'équipe à côté ; évolution, jour par jour, avis, derniers tickets. `/staff` y mène un membre du support, et mène toujours un fondateur aux statistiques de l'équipe.
3. **Objectif du mois** : celui de l'espace, ou le sien (migration 200).
4. **Ticket** : valeur attendue pour les tags, les compétences, la visibilité et l'escalade (409, la fiche relit la valeur) ; les tags changés par un collègue arrivent en direct.

## 4. Choix

- « À faire maintenant » ne garde que ce dont l'heure est venue ; le reste de la journée est dans « Prévu aujourd'hui ». Rien n'est dit deux fois.
- La fin de la journée est celle de la personne : la page l'envoie au serveur, qui la borne à 26 heures.
- « Ce qui a bougé » reprend les actions de l'onglet Historique, sans le texte d'aucun message. Un ticket que l'on ne voit plus n'y est ni nommé ni compté.
- Les mois sont ceux des statistiques de l'équipe ; un test compare les deux.
- L'objectif personnel n'est lu que par son auteur.
- `GET /api/staff/me/activity?days=` et les appels sans `expected` répondent comme avant.
- Les champs personnalisés avaient déjà leur valeur attendue (v12.3) : la ROADMAP était en retard. Reste au dernier qui écrit : la matrice des priorités.

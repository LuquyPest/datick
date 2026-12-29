# v23.4 — Tâches et contrats

Même méthode que la v18 : un endroit par sujet, une vue qui dit ce qui attend, un aperçu avant d'écrire. Aucune adresse retirée, les droits de chacun ne changent pas.

## 1. Constats (code et captures de la v22.5)

| Constat | Vérifié |
|---|---|
| Une tâche ne peut pas en attendre une autre ; l'ordre d'un modèle n'est qu'un ordre d'affichage | Vrai |
| Un modèle garde l'équipe mais pas la personne, et s'applique sans rien montrer | Vrai |
| Une fois ajoutée, une tâche ne se modifie pas à l'écran (ni date, ni personne, ni durée) | Vrai, l'API le permettait |
| Aucune page ne réunit les tâches ; « tâches en retard » de l'accueil menait au planning | Vrai |
| Pas de page de tous les contrats | Faux en partie : une liste existait depuis la v19.4 dans Parc → Licences et contrats, seulement quand le parc est allumé, et ses lignes menaient à l'organisation |
| La consommation d'un contrat est un total : ni mois, ni tickets, ni historique | Vrai |
| Le seul renouvellement est automatique ; à la main, il faut tout ressaisir | Vrai |
| Deux personnes qui modifient le même contrat se recouvrent sans le savoir | Vrai |

## 2. Ce que font les autres

| Outil | Ce qu'on reprend |
|---|---|
| Freshservice | Les tâches qui se suivent dans un modèle, avec la suivante prévenue ; les contrats à renouveler en tête de liste |
| Jira SM | La vue des tâches bloquées, avec ce qui bloque |
| Zendesk | Les vues avec leur nombre, dans l'adresse |
| GLPI | Le contrat relié à ses tickets, l'alerte avant la fin réglée contrat par contrat |

## 3. Ce qui est construit

1. **Enchaînement** (`utils/tasks.js`, migration 239) : `after_id` et `after_days` sur la tâche. Une boucle est refusée par le serveur, sous verrou du ticket. Quand la tâche attendue est faite, sans objet ou supprimée, la suivante se libère, son échéance se calcule, sa personne est prévenue une fois (`ready_told_at`).
2. **Modèles** : personne, équipe, enchaînement ; aperçu (`GET /api/tickets/:id/tasks/preview`) avec les personnes parties ou qui ne voient pas le ticket. Si les tâches ou le modèle changent entre l'aperçu et le geste, rien n'est ajouté (409).
3. **Page des tâches** (`/taches`, `GET /api/tasks`, `utils/taskBoard.js`) : six vues, filtres dans l'adresse, gestes sur la ligne et sur plusieurs lignes.
4. **Page des contrats** (`/contrats`, `GET /api/contracts`) : vues par état et par alerte ; l'ancienne adresse du parc y mène, avec son filtre.
5. **Fiche d'un contrat** (`/contrats/:id`) : reste, mois par mois, tickets, estimation d'épuisement, historique (`contract_events`, migration 240).
6. **Renouvellement** avec aperçu, unique même si deux personnes ou la tâche du matin le font au même moment.

## 4. Choix

- Une tâche « sans objet » libère la suivante, comme une tâche faite : sinon un modèle en partie inutile resterait bloqué.
- Une tâche bloquée ne se termine pas, mais elle peut être mise sans objet ou libérée.
- La page ne liste que les tickets ouverts que la personne peut voir ; les nombres aussi.
- L'attente « les tâches sont finies » des règles automatiques ne change pas : elle compte toujours une tâche sans objet comme non finie.
- Sur la fiche d'un contrat, les tickets que le lecteur ne voit pas sont comptés, jamais nommés.
- Les notes internes et l'historique d'un contrat sont montrés à qui peut le modifier ; dans l'historique, une note est dite « changée », sans son texte.
- L'estimation d'épuisement n'apparaît qu'après une semaine de contrat, et seulement si elle tombe avant la fin.
- Ni prix, ni facture, ni devis.

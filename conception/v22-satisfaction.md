# v22.2 — Satisfaction

Même méthode que la v18 : un endroit par sujet, une vue qui dit ce qui attend, une chose ouverte à la fois. Aucun chiffre visible aujourd'hui ne disparaît, les droits de chacun ne changent pas.

## 1. Constats (code et captures de la v21.5)

| Constat | Où |
|---|---|
| L'enquête se règle dans un bloc de « Fermeture et satisfaction », sans aperçu : on ne sait pas ce que le client reçoit | Réglages |
| Pas d'essai : il faut fermer un vrai ticket pour voir le message et la page | — |
| Les réponses se lisent à trois endroits : la note dans le ticket, les commentaires dans Analytiques → Qualité, les questions dans Analytiques → Enquête. Aucune liste, aucun filtre | Ticket, Analytiques |
| Une note basse prévient les responsables une fois, puis rien ne dit si quelqu'un s'en occupe | Notification, ticket |
| Une réponse est rangée par le rang de sa question (`q1`, `q2`) : changer une question donne un autre sens aux réponses déjà reçues, et un client dont le lien est parti la veille répond à la nouvelle | `utils/surveys.js` |
| Une note donnée par la page ne prévient personne et ne compte pas dans les chiffres de la personne, contrairement à la même note sur Discord | `utils/surveys.js` |
| Deux personnes qui règlent l'enquête : la dernière efface l'autre | Réglages |

## 2. Ce que font les autres

| Outil | Ce qu'on reprend |
|---|---|
| Zendesk | Les mauvaises notes ont une vue à elles, et la raison est demandée |
| Freshservice | L'enquête se compose à côté de son aperçu, et s'envoie en essai |
| Jira SM | La note et son commentaire se lisent depuis le rapport, avec le lien vers la demande |
| GLPI | Un délai avant l'envoi, un outil externe possible ; le taux de réponse à côté de la note |

## 3. Ce qui est construit

1. **Vue d'ensemble** (`/satisfaction`) : les notes basses sans personne d'abord, puis les chiffres de la période comparés à la précédente. Chaque nombre de notes mène aux réponses.
2. **Réponses** (`/satisfaction/reponses`) : la liste commune, filtres dans l'adresse, export selon les droits.
3. **Notes basses** (`/satisfaction/a-traiter`) : à traiter, confiée, client recontacté, traitée ; note de suivi, historique, message au client depuis la fiche.
4. **Enquête** (`/satisfaction/enquete`) : quand, questions, modèles, versions ; aperçu ordinateur et téléphone ; essai sur soi. Réglages → Fermeture et satisfaction y mène.
5. **Serveur** : migrations 224 (versions, suivi) ; une enquête envoyée porte sa version ; valeur attendue et 409 pour l'enquête et le suivi.

## 4. Choix

- Les Analytiques gardent leurs chiffres : on y gagne un lien, rien n'en part.
- Les chiffres restent ouverts à toute l'équipe, comme dans les rapports. Les réponses et les commentaires demandent « voir les tickets » et ne montrent que les tickets visibles. Agir demande « répondre ».
- L'export suit les rapports : fondateurs et « Journal d'audit ». Les autres lisent par 50.
- « Client recontacté » vient du message de suivi qui existait déjà sur le ticket : une seule action, deux endroits d'où la faire.
- L'essai vit une heure dans Redis. Aucune ligne en base, donc rien à exclure des chiffres.
- Les réponses d'avant l'historique sont lues avec la question gardée dans la réponse elle-même.
- La note de suivi part avec l'anonymisation et figure dans l'export des données d'une personne. Le journal dit qu'elle a été écrite, jamais son texte.

# v20.3 — Les branchements, au même endroit

**État : en construction (branche `integrations/v20.3`).** Migration 194. Le module IA n'est pas concerné ; aucun nouvel outil n'est branché.

## 1. Constats

| Constat | Où |
|---|---|
| Neuf pages, aucune ne dit ce qui est branché ni ce qui est en panne | Réglages → Autres outils |
| Tout est ouvert à la fois : cinq messageries sur une page, une quarantaine et une file d'envoi au milieu des réglages e-mail | E-mail, Messageries et SMS, Jira/GitHub/CRM |
| Pas d'ordre dans les étapes : l'adresse à coller chez Meta apparaît après l'enregistrement, sans le dire | Messageries et SMS, Téléphonie |
| Pas d'essai pour les messageries ni la téléphonie ; l'essai d'une source de supervision ouvre un vrai ticket | Messageries, Téléphonie, Supervision |
| Un seul message d'erreur, celui de la dernière panne, brut ; rien ne dit comment réparer | Partout |
| L'historique n'existe que pour l'envoi d'e-mails et les webhooks | E-mail, Webhooks |

## 2. Ce que font les autres

| Outil | Ce qu'on reprend |
|---|---|
| Freshservice | L'état de chaque branchement dans la liste, et son dernier échange |
| Zendesk | Le journal d'une intégration, avec le résultat de chaque appel |
| Jira SM | Un branchement en étapes, l'essai avant la mise en service |
| GLPI | Un essai du collecteur qui lit sans rien créer |

## 3. Lots

1. **Vue d'ensemble** (`/reglages/branchements`). Chaque branchement, son état réel, son dernier échange, les échecs de la semaine ; en tête, ce qui est en panne et ce qu'il faut faire. En bas, ce qui peut encore être branché.
2. **Journal des échanges** (`/reglages/echanges`). Une table, `integration_exchanges`, pour ce qui n'était noté nulle part ; la file d'envoi, les livraisons des webhooks et les appels y sont lus là où ils sont. Jamais un texte, une adresse, un numéro ni un secret : un type, un résultat, une raison choisie dans une liste, le ticket. 30 jours.
3. **Branchement guidé**. Chaque page devient une liste ; un seul branchement ouvert, une seule étape ouverte : préparer, donner les clés, vérifier, mettre en service, donner l'adresse.
4. **Essais sans effet**. Messageries et téléphonie : les clés et le numéro sont lus, rien n'est envoyé. Supervision : une alerte collée dit quel ticket elle ouvrirait. Slack et Teams : l'aperçu du message. Extension : le manifeste vérifié avant l'installation.

## 4. Ce qui ne change pas

Les adresses des pages, les routes, les droits (fondateurs), les clés enregistrées. L'historique des pages existantes reste où il est. Une étape vérifiée ne bloque pas les autres : on peut toujours activer directement.

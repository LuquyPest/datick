# v23.1 — Discord pour les membres

**État : fait (branche `lots/v23.1`).** Aucune migration (233 et 234 restent libres).

## 1. Constats

| Constat | Où | Vérifié |
|---|---|---|
| « Mes tickets » donne une liste sans aucune action | `utils/memberTickets.js` | oui |
| 25 tickets au plus, sans dire qu'il en manque ; les tickets fermés n'y sont jamais | `utils/memberTickets.js` | oui |
| Le menu qui range un message privé s'arrête à 24 tickets, sans le dire : le 25ᵉ est hors d'atteinte | `events/messageCreate.js` | trouvé en route |
| Répondre à un message de l'équipe ouvre toujours ce menu, même quand le ticket est évident | `events/messageCreate.js` | trouvé en route |
| Un participant n'a aucun bouton sous les messages de l'équipe, sinon le lien web | `utils/components.js` | trouvé en route |
| Deux notes données au même moment : la seconde affiche une erreur. Deux « Rouvrir » : l'événement est écrit deux fois | `events/interactionCreate.js` | trouvé en route |
| Fermer, rouvrir, confirmer, noter existent déjà, mais seulement sous le message d'origine | `events/interactionCreate.js` | oui : réutilisés, pas refaits |

## 2. Ce que font les autres

| Outil | Ce qu'on reprend |
|---|---|
| Freshservice (Slack, Teams) | « Mes demandes » dans la conversation, avec la fiche et la réponse sur place |
| Zendesk (messagerie) | Un échange par demande : la réponse part toujours dans celle qu'on lit |
| Jira SM (portail, chat) | Les demandes ouvertes d'abord, puis les fermées ; un statut en mots clairs |
| GLPI | Rien de comparable |

## 3. Lots

1. **La liste** : huit tickets par page, les ouverts puis ceux fermés depuis moins de 30 jours, le nombre de chacun, un menu pour en choisir un.
2. **La fiche** : où ça en est, les cinq derniers messages, et seulement ce que la personne peut faire maintenant.
3. **Écrire** : une fenêtre par ticket (texte et cinq fichiers), depuis la fiche ou sous chaque message de l'équipe.
4. **Le menu des messages privés** par pages, au-delà de 24 tickets.

## 4. Choix

- **Ce qui s'affiche vient de l'espace membre** (`utils/memberPortal.js`, `memberTicket`) : mêmes messages, mêmes noms, même accès. Aucune seconde règle à tenir.
- La fiche marche même quand l'espace membre web est coupé : les messages privés n'en ont jamais dépendu. Le lien web, lui, disparaît.
- **À qui va un message** : la fenêtre porte le numéro, le sujet et l'espace du ticket ; la confirmation les redit. Un message privé écrit sans bouton passe toujours par le menu.
- Chaque clic relit le ticket et les droits. Un ancien bouton dit pourquoi il ne fait rien.
- Une fenêtre reçue deux fois n'écrit qu'une fois. Un message refusé est rendu à la personne.
- Écrire par la fenêtre compte dans la même limite que les messages privés.
- Un membre bloqué lit encore ses tickets, comme dans l'espace membre ; il n'écrit plus et ne rouvre plus. Il peut toujours fermer, comme avant.
- La note n'est proposée que si l'enquête a été envoyée et attend une réponse.
- Un fichier envoyé sur Discord est nommé, sans lien : son adresse cesse de marcher au bout d'un moment.
- `/mestickets` et tous les anciens boutons gardent leur nom.

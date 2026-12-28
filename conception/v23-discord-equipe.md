# v23.0 — Discord pour l'équipe

**État : fait (branche `lots/v23.0`).** Migrations 231 (`tickets.card_message_id`) et 232 (`guild_config.ticket_buttons`), deux colonnes ajoutées.

## 1. Constats

| Constat | Où | Vérifié |
|---|---|---|
| Le message d'ouverture n'a que « Fermer » et « Transcript » ; le reste passe par 19 commandes à retenir | `utils/components.js` | oui |
| Rien dans le salon ne dit le statut, l'attribution ni le délai ; la priorité affichée à l'ouverture reste « Normale » pour toujours | `utils/ticketManager.js` | oui |
| `/priority` et `/claim` n'ont pas la protection « quelqu'un l'a changé entre-temps » du dashboard | `commands/` | oui |
| Textes français en dur : `/oldtickets`, santé du serveur, rapport hebdomadaire, fichiers reçus par e-mail | `utils/` | oui |
| « Ouvrir le ticket » en dur | note basse et rappels : oui ; notifications : la phrase est « Ouvrir dans le dashboard », en dur aussi | en partie |
| `/oldtickets` affiche « Nombre de transcripts : undefined » | `utils/embeds.js` | trouvé en route |
| Aussi en dur : attributions et urgence annoncées depuis le dashboard, réponses de l'équipe, alerte anti-spam, informations du membre | routes et `events/` | trouvé en route |

## 2. Ce que font les autres

| Outil | Ce qu'on reprend |
|---|---|
| Freshservice (Slack, Teams) | Une carte du ticket dans la conversation, remise à jour, avec les actions dessous |
| Zendesk (Slack) | Une note ou une réponse dans une fenêtre, sans quitter la conversation |
| Jira SM (chat) | Les seuls changements de statut permis ; la raison des autres |
| GLPI | Rien de comparable |

## 3. Lots

1. **Les actions d'un ticket** (`utils/ticketActions.js`) : priorité, statut, équipe, personnes, note et modèle sortent des routes du dashboard, qui les appellent. Discord appelle les mêmes.
2. **La carte et la barre** (`utils/ticketCard.js`, `utils/ticketBar.js`).
3. **Le réglage** : les boutons montrés, avec l'aperçu, dans Réglages → Salons et catégories.
4. **Les textes** dans les six langues.

## 4. Choix

- **La carte est le message d'ouverture**, épinglé : pas un message de plus à chaque changement. Les anciens messages gardent leurs deux boutons, avec les mêmes identifiants.
- **Un seul point d'accroche** : les événements envoyés au dashboard (`utils/sse.js`). Tout ce qui change l'écran change la carte, règles automatiques comprises.
- **Regroupé** : les changements des trois secondes qui suivent le premier font une seule mise à jour, jamais plus d'une à la fois par ticket, aucune si rien ne change à l'affichage. L'attente est dans Redis : un redémarrage ou un second serveur la reprend.
- Le délai change de couleur sans que personne n'agisse : l'heure du prochain passage est notée, et relue chaque minute.
- **Un choix ouvert à la fois** : en ouvrir un second ferme le premier. Un ancien choix répond qu'il n'est plus valable.
- « Prendre » compare avec ce que la carte montrait : si une autre personne a pris le ticket entre-temps, on le dit avant d'ajouter.
- « Laisser » demande un second clic : un double clic ne prend pas puis laisse.
- Un modèle est montré rempli, avec ce que ses actions feront, avant de partir. Un secret, ou un message arrivé entre-temps, est signalé comme dans le dashboard.
- Discord ne sait pas griser un choix d'une liste : les statuts refusés sont écrits au-dessus, avec leur raison.
- La carte ne montre aucun champ personnalisé ni aucune note : statut, priorité, personnes, équipe, délai.
- Par défaut, tous les boutons sont là. « Plus » garde ce qui est retiré de la barre.
- `/priority`, `/claim`… gardent leur nom et leur message.

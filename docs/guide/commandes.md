# Commandes Discord

Les commandes sont réservées au staff, sur un serveur actif. Elles appliquent les mêmes règles que le dashboard : le compte doit être *support* ou *fondateur*, un *support* doit avoir la permission de grade indiquée, et dans le salon d'un ticket restreint, seuls ceux qui peuvent le voir peuvent agir. Les fondateurs ont tous les droits.

Discord affiche les descriptions, options et choix des commandes **dans la langue de l'application Discord de chacun** : français, anglais, espagnol, allemand, italien ou portugais (anglais pour toute autre langue). Le nom des commandes reste le même partout (`/reply`, `/claim`…) 

Les **réponses du bot au staff** (commandes, boutons, `/setup`) et ses messages dans les salons de tickets et de journal suivent **Réglages → Nom, langue et messages → Langue du bot pour le staff** : français (par défaut), anglais, espagnol, allemand, italien, portugais, ou **automatique** — la langue Discord de chacun pour ce que lui seul voit, celle du serveur pour ce que tout le monde voit. Elle est indépendante de la langue des messages aux membres. Les messages d'erreur détaillés venant du dashboard (déplacement, fusion…) restent en français.

## Configurer le serveur : `/setup`

Pour les **fondateurs** (et le propriétaire de l'instance), visible des membres qui ont *Gérer le serveur*. Un assistant en trois étapes, en message visible de toi seul :

1. **Rôles du staff** : rôles support et, au choix, chef support ;
2. **Catégories** : une par statut (*Ouvert*, *En attente*, *En cours*), existantes ou **créées par le bot**, masquées à tout le monde sauf au staff ;
3. **Panel** : un message avec un bouton « Ouvrir un ticket » dans le salon choisi, ou rien.

Les réglages passent par les mêmes contrôles que le dashboard et apparaissent dans **Réglages → Historique des modifications** (source « Assistant /setup »). La suite — sujets, messages, grades, FAQ — se règle sur le dashboard.

## Dans un ticket

| Commande | Permission | Effet |
|---|---|---|
| `/reply` | `reply_ticket` | Répond au membre avec ton pseudo (texte et/ou fichier) |
| `/areply` | `reply_ticket` | Répond anonymement, affiché « Support » |
| `/template` | `reply_ticket` | Envoie un modèle de réponse (autocomplétion, modèles du sujet en tête) ; applique ses actions si c'est une macro |
| `/note` | `reply_ticket` | Ajoute une note interne, jamais envoyée au membre |
| `/claim` · `/unclaim` | `claim_ticket` | S'ajoute aux personnes attribuées, ou s'en retire |
| `/priority` | `reply_ticket` | Faible, Normal ou Urgent |
| `/moveticket` | `reply_ticket` | Change le statut : Ouvert, En attente, En cours (le salon change de catégorie) |
| `/rename` | `reply_ticket` | Change le titre — le salon porte toujours le même nom |
| `/adduser` · `/removeuser` | `manage_participants` | Ajoute ou retire un participant, prévenu en MP |
| `/vocal` | `reply_ticket` | Ouvre (ou ferme) le salon vocal temporaire du ticket |
| `/merge` | `close_ticket` + `reply_ticket` | Fusionne le ticket dans un autre ticket ouvert du même membre |
| `/decouper` | `close_ticket` + `reply_ticket` | Fait un nouveau ticket du même membre avec ses derniers messages (`sujet`, `messages` : 1 à 20), comme **Découper** sur le dashboard |

Boutons du salon : **Transcript** demande `view_transcripts`, **Fermer** demande `close_ticket`.

### La carte du ticket et ses boutons

Le message d'ouverture, épinglé dans le salon ou le fil, porte une carte : statut, priorité, personnes et équipe, délai en cours. Elle suit le ticket quel que soit l'endroit où il change (Discord, dashboard, règle, API) : les changements rapprochés sont regroupés en une seule mise à jour, quelques secondes plus tard.

Sous la carte, les mêmes actions que dans le dashboard, avec les mêmes grades, le même workflow et les mêmes champs obligatoires :

| Bouton | Ce qu'il fait | Permission |
|---|---|---|
| **Prendre / Laisser** | S'attribuer le ticket, ou le rendre | `claim_ticket` |
| **Répondre avec un modèle** | Choisir un modèle, voir le texte tel qu'il partira et les actions qui suivent, le modifier, l'envoyer | `reply_ticket` |
| **Statut** | Les statuts permis par le workflow ; ceux qui ne le sont pas, avec la raison | `reply_ticket` |
| **Priorité** | La priorité, ou son niveau si la matrice urgence × impact est active | `reply_ticket` |
| **Attribuer** | Une personne qui peut voir le ticket, ou une équipe | `claim_ticket` |
| **En attente jusqu'à** | Demain, dans 3 jours, dans une semaine, ou une date | `reply_ticket` |
| **Note** | Une note interne, que le demandeur ne voit jamais | `reply_ticket` |
| **Plus** | Ce qui a été retiré de la barre, proposer une solution, passer au niveau suivant, changer le titre, ouvrir un salon vocal, ouvrir dans le dashboard | selon l'action |

Les choix et les réponses ne sont vus que par la personne qui agit, dans sa langue. Un seul choix est ouvert à la fois, pendant 15 minutes. Si quelqu'un d'autre a changé le ticket entre-temps, rien n'est écrasé : le bot le dit et repropose le choix. La carte ne montre ni champ personnalisé, ni note, ni message.

Le choix des boutons se fait dans **Réglages → Salons et catégories → Boutons du ticket** : *Tout*, *L'essentiel* ou *Comme avant* (Fermer et Transcript seulement), puis bouton par bouton, avec un aperçu. Les tickets déjà ouverts avant la v23 gardent leurs deux boutons, qui marchent toujours.

![Les boutons du ticket : trois choix prêts, puis un par un, avec leur aperçu](/images/boutons-ticket.png)

## Ailleurs sur le serveur

| Commande | Permission | Effet |
|---|---|---|
| `/contact` | `create_ticket` | Ouvre un ticket pour contacter un membre (message, sujet facultatif) |
| Clic droit sur un message → *Applications* → **Créer un ticket** | `create_ticket` | Transforme un message d'un salon public en ticket avec son auteur |
| `/reopen` | `close_ticket` | Rouvre le dernier ticket fermé d'un membre |
| `/oldtickets` | `view_tickets` | Historique paginé des tickets d'un membre |
| `/gettranscript` | `view_transcripts` | Lien temporaire (10 minutes) vers un transcript |
| `/blacklist` | chef support ou fondateur | Ajouter, retirer, lister les membres bloqués sur ce serveur |
| `/staffstats` | chef support ou fondateur | Statistiques détaillées par membre du staff |

::: tip Masquer le clic droit
Discord affiche « Créer un ticket » à tout le monde. Pour le réserver au staff : Paramètres du serveur → *Intégrations* → ton bot → *Créer un ticket* → rôles autorisés.
:::

## Pour les membres

| Commande | Effet |
|---|---|
| `/mestickets` (en MP avec le bot) | Ses tickets sur tous les serveurs, et la fiche de chacun — aussi par le bouton **Mes tickets** des MP |

La liste montre les tickets **ouverts**, puis ceux **fermés depuis moins de 30 jours**, huit par page. **Choisir un ticket** ouvre sa fiche : où il en est, les cinq derniers messages, et ce que la personne peut faire maintenant.

| Sur la fiche | Qui, quand |
|---|---|
| **Répondre ou joindre un fichier** (une fenêtre, cinq fichiers au plus) | Le demandeur et les participants, ticket ouvert |
| **C'est résolu** / **Pas encore** | Les mêmes, quand une solution est proposée |
| **Fermer mon ticket** | Le demandeur |
| **Rouvrir mon ticket** | Le demandeur, dans le délai réglé après la fermeture |
| **Noter** de 1 à 5 étoiles | Le demandeur, quand l'enquête a été envoyée et attend sa réponse |
| **Voir sur le web** | Si l'espace membre est ouvert |

La fiche ne montre jamais une note interne, un champ réservé ni le nom derrière une réponse anonyme. Chaque clic relit le ticket : un ancien bouton dit pourquoi il ne fait plus rien. Un membre bloqué lit ses tickets, sans pouvoir y écrire.

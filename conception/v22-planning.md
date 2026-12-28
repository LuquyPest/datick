# v22.3 — Planning

Même méthode que la v18 : un endroit par sujet, une vue qui dit ce qui attend, une chose ouverte à la fois. Aucune adresse ne change, les droits de chacun non plus.

## 1. Constats (code et captures de la v21.5.1)

| Constat | Où |
|---|---|
| Rien ne dit qu'un créneau est sans personne, donné à un absent ou en double : il faut le voir soi-même, semaine par semaine | Planning |
| Le jour, la semaine et le mois montrent les heures, jamais qui fait quoi : sept personnes le même jour se superposent | Planning |
| Un créneau répété se change en entier ou pas du tout. Ouvert depuis une semaine plus tardive, il emportait le début de la répétition | Planning commun |
| Un planning de garde se remplit créneau par créneau | Planning commun |
| Les plannings communs se règlent dans une fenêtre, sans fiche ni historique | Planning |
| Une personne découvre son créneau en ouvrant la page | Planning |
| Deux personnes sur le même créneau : la dernière efface l'autre | Planning commun |

## 2. Ce que font les autres

| Outil | Ce qu'on reprend |
|---|---|
| Freshservice | Les trous d'une rotation d'astreinte montrés avant qu'ils arrivent |
| Zendesk | Une ligne par personne, un modèle de semaine posé sur une période |
| Jira SM | Une seule occurrence remplacée sans toucher à la répétition |
| GLPI | Les absences et les heures d'ouverture prises en compte au même endroit |

## 3. Ce qui est construit

1. **À régler** (`utils/planningCare.js`), sur 14 jours : à pourvoir, personne partie, personne absente, deux créneaux en même temps, compétence manquante, heures sans personne, trop d'heures. Chaque ligne s'ouvre sur les personnes disponibles, la moins chargée d'abord ; un clic donne le créneau. La règle de chaque calcul est écrite sous la liste.
2. **Par personne** (`?vue=personnes`) : une ligne par personne et une pour ce qui est à pourvoir ; une carte par personne sur un téléphone.
3. **Une seule fois, à partir d'ici, toute la répétition** : chaque occurrence a son numéro ; une ligne de `planning_slot_exceptions` la saute ou la change.
4. **Semaines types** (`utils/planningWeeks.js`) : écrites à la main, depuis un départ ou depuis une semaine déjà faite ; posées sur une période après un aperçu.
5. **La fiche d'un planning commun** (`/planning/communs/:id`) : à venir, répétitions, semaines types, historique ; membres et réglages à droite.
6. **Notifications** (`utils/slotNotify.js`) : donné, déplacé, retiré ; un message par personne et par geste.

Migrations 226 (fuseau, version et lot d'un créneau ; heures à couvrir et heures par semaine d'un planning ; exceptions ; historique) et 227 (semaines types). Colonnes et tables ajoutées seulement.

## 4. Choix

- Les heures à couvrir se choisissent planning par planning, « Aucune » au départ : aucun planning existant ne se remplit d'alertes.
- Les heures par semaine : 40 au départ, 0 pour ne rien surveiller. Une semaine va du lundi au dimanche et compte les créneaux qui y commencent.
- Deux créneaux en même temps ne sont dits qu'à qui voit les deux plannings. L'absence est dite, jamais son motif.
- Les membres écrivent et posent les semaines types, comme les créneaux ; les fondateurs seuls règlent le planning.
- L'aperçu porte une empreinte : si le planning a changé entre-temps, rien n'est écrit et le nouvel aperçu s'affiche.
- Retirer une semaine posée laisse les créneaux changés depuis.
- Un créneau garde son heure à l'horloge au changement d'heure s'il a un fuseau ; ceux d'avant la v22.3 le prennent à leur première modification.
- Pas d'e-mail pour les créneaux : dashboard, navigateur et message privé Discord.
- Les appels sans `version`, `scope` ni `occurrence` répondent comme avant.

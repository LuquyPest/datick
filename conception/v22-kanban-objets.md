# v22.4 — Kanban et objets personnalisés

Même méthode que la v18 : un endroit par sujet, une vue qui dit ce qui attend, une chose ouverte à la fois. Aucune adresse ne change, les droits de chacun non plus.

## 1. Constats (code et captures de la v21.5.1)

| Constat | Où |
|---|---|
| Une seule lecture à la fois : par statut ou par personne, jamais « qui a quoi, et où ça en est » | Kanban |
| Les cartes disent toujours la même chose ; l'équipe, l'organisation et les tags n'y sont pas | Kanban |
| Rien ne dit qu'un ticket dort dans sa colonne, alors que la date existe | Kanban |
| Une vue enregistrée garde les filtres, pas le regroupement | Kanban |
| Changer de personne n'attend pas de valeur : deux gestes au même moment se recouvrent | Kanban |
| Un type d'objet s'écrit sans voir la fiche qu'il donne, et rien n'est proposé au départ | Réglages → Objets |
| Une date qui passe ou un champ obligatoire vide ne se voit nulle part | Objets |
| L'import CSV écrit tout de suite et dit les erreurs après | Objets |
| L'historique dit qu'un contact a changé, sans dire lequel | Objets |
| Depuis un ticket, on relie un objet existant, on n'en crée pas | Ticket, Liens |

## 2. Ce que font les autres

| Outil | Ce qu'on reprend |
|---|---|
| Jira SM | Les couloirs par personne ou priorité, repliables ; les colonnes repliées en bandeau ; les jours passés dans la colonne |
| Freshservice | Des types d'actifs prêts à l'emploi ; l'import en trois étapes avec les colonnes reconnues |
| Zendesk | Les objets créés et reliés depuis le ticket ; une vue partagée avec sa présentation |
| GLPI | Les alertes d'échéance réglées par sorte d'objet |

## 3. Ce qui est construit

1. **Lignes du Kanban** (`?rows=` de `web/routes/tickets/board.js`, `pages/kanban/`) : personne, équipe, priorité, organisation. Chaque case a son total et ses dix premières cartes ; la suite se demande case par case. 30 lignes, puis d'autres à la demande.
2. **Cartes au choix, colonnes et lignes repliables, durée dans la colonne.** Tout est dans l'adresse (`groupe`, `lignes`, `cartes`, `repli`, `plis`) et dans les vues enregistrées (`board`).
3. **Déplacer change une ou deux valeurs**, à la souris ou au clavier, chacune avec la valeur vue. Les personnes d'un ticket ont maintenant la leur (`expected` sur `/assignees`).
4. **Types prêts et aperçu de la fiche** (`/reglages/objets/:id`, `pages/ObjectTypePage.jsx`, `pages/objets/readyTypes.js`).
5. **À traiter** (`/objets?vue=a-traiter`, `utils/objects.js`) : dates surveillées et champs obligatoires vides, réglés sur place.
6. **Import en trois étapes** (`components/CsvImport.jsx`, partagé avec le parc) : la même fonction prévoit et écrit.
7. **Historique en noms**, tickets reliés et détachés compris ; **objet créé depuis le ticket**.

Aucune migration : le nombre de jours surveillés est dans la définition du champ, la présentation d'une vue dans ses filtres.

## 4. Choix

- Une ligne d'organisation ne se change pas en glissant : aucune route ne change l'organisation d'un ticket, et en ajouter une aurait changé les droits. Le tableau le dit.
- Avec des lignes, les tickets fermés n'ont pas de colonne ; « Fermer le ticket » reste dans le menu de la carte.
- Quand un geste change deux valeurs, l'ordre est fixe : la personne, le statut, l'équipe, la priorité. Si la seconde est refusée, la première reste et le tableau le dit.
- Une priorité n'a pas de date de changement : la durée ne s'affiche pas plutôt que d'être fausse.
- Une date n'est surveillée que si quelqu'un l'a demandé, champ par champ : aucun espace existant ne se remplit d'alertes. Un champ obligatoire vide est toujours signalé.
- Ce que le lecteur ne voit pas (objet d'un type réservé, ticket confidentiel) n'est jamais nommé dans l'historique : « modifié », ou rien pour un ticket.
- Un import d'objets ne se défait pas : l'aperçu passe avant. Le parc garde son retour en arrière.
- Les appels sans `rows`, `expected`, `mapping` ni aperçu répondent comme avant.
- Ni prix, ni échéancier de paiement, ni relance : les objets restent un répertoire lié aux tickets.

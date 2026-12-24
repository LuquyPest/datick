# v20.2 — Équipe et accès

Même méthode que la v18 : un endroit par sujet, une vue qui dit ce qui attend une action, un départ guidé, une chose ouverte à la fois, un aperçu avant d'agir, un historique. Les droits effectifs de personne ne changent.

## 1. Constats (code et captures de la v18.4)

| Constat | Où |
|---|---|
| Rien ne dit d'un coup qui attend d'entrer, qui est entré sans aucun droit, quelle invitation a expiré, qui n'a pas de double authentification | Équipe |
| Un grade se donne et se retire aussitôt, sans dire ce que ça ouvre ni combien de tickets la personne verra | Fiche d'une personne |
| « Pourquoi ne voit-elle pas ce ticket ? » demande de recouper grades, hiérarchie, tags et confidentialité à la main | Fiche d'une personne |
| Un groupe d'accès par tag change à chaque clic : retirer la dernière personne cache des tickets à toute l'équipe sans prévenir | Accès par tag |
| Toutes les équipes sont ouvertes en même temps | Équipe → Équipes |
| Les modèles de grade n'apparaissent qu'après « Nouveau grade » ; un espace neuf part d'une liste vide | Grades |
| Les tickets d'un invité se donnent par numéros, un accès expiré se ressaisit en entier | Accès invités |
| Les changements de droits sont dans le journal, noyés parmi le reste, sans dire ce qui a été ajouté ou retiré | Journal |

## 2. Ce que font les autres

| Outil | Ce qu'on reprend |
|---|---|
| Jira | L'« assistant de permission » : une personne, une demande, et la condition qui bloque |
| Zendesk | Les rôles prêts à l'emploi au départ |
| Freshservice | L'état des invitations avec le renvoi |
| GLPI | Les habilitations d'une personne avec leur origine |

## 3. Ce qui est construit

1. **Vue d'ensemble** (`/reglages/equipe?tab=ensemble`), onglets **Absences** et **Historique**.
2. **Fiche d'une personne** : grades et sortie de l'équipe montrés avant d'être appliqués, droits en bref, « Voit-elle ce ticket ? », historique de la personne.
3. **Accès par tag** : liste avec l'état de chaque groupe, une page par groupe (`/reglages/roles/:id`) avec « Qui verra quoi ».
4. **Grades** : modèles prêts dans la liste, créés d'un coup dans un espace neuf.
5. **Équipes** : une ouverte à la fois, résumée quand elle est fermée ; ce qui est écrit est gardé en changeant d'équipe.
6. **Accès invités** : recherche de tickets, ce que verra la personne, accès refait.

## 4. Choix

- Les aperçus sont calculés par `utils/teamCare.js` sur une copie des droits en mémoire ; un test compare chaque réponse au contrôle réel du serveur (`canUserSeeTicket`).
- Double authentification, groupes et accès invités : fondateurs seulement, comme leurs réglages. L'historique demande `view_audit`, comme le journal. Un ticket que l'on ne voit pas soi-même reste introuvable.
- L'aperçu compte les tickets ouverts seulement.
- La page Équipe s'ouvre toujours sur les personnes : l'adresse et les filtres existants ne changent pas ; l'onglet Vue d'ensemble porte le nombre de sujets à regarder.
- Aucune migration.

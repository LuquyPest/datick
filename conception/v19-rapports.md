# v19 — Rapports : une galerie, un rapport à la fois, des envois qu'on suit

**État : construit (v19.1), à publier.** Suite de [v19-sla](./v19-sla.md). Le module IA n'est pas concerné.

## 1. Ce qui ne va pas aujourd'hui

| Constat | Où |
|---|---|
| La page s'ouvre sur un graphique : rien ne dit quels rapports existent ni à quelle question chacun répond | Analytiques |
| « Rapports par groupe » empile cinq sujets : le rapport mensuel, le tableau, l'enquête, les envois programmés et les méthodes de calcul | `?tab=reports` |
| Un envoi programmé s'écrit sur une ligne de huit champs, sans voir ce qui partira ; il ne se corrige pas, il se supprime et se réécrit | Rapports programmés |
| Seuls le lundi et le 1er du mois sont proposés, alors que le serveur sait faire les autres jours | Rapports programmés |
| Un envoi qui échoue ne se voit nulle part, et une adresse refusée prive les suivantes | `last_error`, jamais montré |
| Le rapport hebdomadaire ne peut pas être lu avant de partir ; le mensuel, seulement en PDF | — |
| Un tableau du constructeur ne se garde qu'en marque-page | Constructeur |

## 2. Ce que font les autres

| Outil | Ce qu'on reprend |
|---|---|
| Freshservice | Une liste de rapports par thème, et l'envoi programmé depuis le rapport lui-même |
| Zendesk Explore | Des tableaux prêts, une copie à soi, le partage avec l'équipe |
| Jira SM | Un rapport par question, une courte phrase pour chacun |
| GLPI | Des regroupements libres, et l'export dans plusieurs formats |

## 3. Le lot (v19.1)

1. **Galerie** : ce qui n'est pas parti, les rapports enregistrés, ceux de Datick par question, les tableaux déjà écrits. Une recherche pour tout.
2. **Un rapport ouvert à la fois**, avec sa phrase. L'enquête, le rapport hebdomadaire et le mensuel ont leur page.
3. **Rapports enregistrés** : un tableau du constructeur gardé sous un nom, pour soi ou partagé avec le staff. Seuls les choix sont gardés ; les chiffres sont ceux de qui l'ouvre.
4. **Une page par envoi programmé** : contenu, envoi, destinataires, une partie ouverte à la fois ; à droite, l'e-mail tel qu'il partirait, sa pièce jointe et les trois prochaines dates. Essai à soi, envoi à la main, pause, quatre départs prêts.
5. **Contenu au choix** : le tableau par groupe, un tableau du constructeur, ou le rapport mensuel.
6. **Historique des envois**, automatiques ou non : à qui, le résultat, et la raison en clair. Y compris les rapports hebdomadaire, mensuel et d'organisation.

## 4. Choix

- Chaque adresse `?tab=` ouvre le même rapport qu'avant. `/analytics` seul ouvre la galerie ; avec une période, le volume, comme avant.
- Droits inchangés : les envois sont aux fondateurs et à la permission « Journal » ; celle-ci n'écrit qu'à sa propre adresse. Partager un rapport enregistré demande le même droit.
- Le rapport mensuel compte tous les tickets : si son auteur perd le droit de le lire, il ne part plus.
- La raison d'un échec est un code, jamais le message du serveur d'e-mail.
- Un échec n'est pas renvoyé tout seul : on le voit, on corrige, on envoie à la main.
- Les salons des rapports hebdomadaire et mensuel restent réglés dans Réglages → Salons, avec un lien.

## 5. Données

Migrations 171 (`saved_reports`) et 172 (`scheduled_reports.content`, `scheduled_reports.options`, `report_sendings`). L'historique est gardé un an.

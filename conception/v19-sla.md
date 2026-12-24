# v19 — SLA et horaires, au même endroit

**État : construit (v19.0), à publier.** Première des parties annoncées au §5 de [v18](./v18.md). Le module IA n'est pas concerné.

## 1. Ce qui ne va pas aujourd'hui

Constaté sur des captures de la v18.4 et dans le code.

| Constat | Où |
|---|---|
| Une seule page ouvre tout à la fois : chaque calendrier déplié (sept jours, tous les jours fériés), puis le tableau des délais, puis les objectifs à critères | Réglages → Horaires |
| Les délais sont réglés à quatre endroits, sans vue commune | Horaires (objectifs), Équipe (OLA), Sujets et priorités (par sujet), Statuts et workflow (par statut) |
| Rien ne dit, avant le retard, quels tickets vont dépasser, ni quel réglage manque (un ticket sans objectif, un calendrier sans jour férié à venir, un objectif jamais choisi) | — |
| On ne peut pas savoir quel objectif un ticket prendra, ni pourquoi, avant d'enregistrer | Objectifs SLA |
| Un horaire s'écrit sans voir ce qu'il donne | Horaires |
| Un dépassement se lit ticket par ticket ; une escalade, dans le journal général pendant 30 jours | Fiche du ticket |
| Page blanche au départ : aucun modèle | Horaires |
| « Objectif interne », « OLA », « délai interne » pour la même chose ; « manqué » et « dépassé » aussi | Équipe, fiche du ticket, analytiques |

## 2. Ce que font les autres

| Outil | Ce qu'on reprend |
|---|---|
| Freshservice | Un tableau par priorité, l'escalade écrite avec l'objectif, les horaires avec leurs jours fériés |
| Zendesk | L'ordre des politiques et leur choix par conditions ; un délai de groupe à côté de l'objectif du client |
| Jira SM | Un objectif lié à un calendrier, et la date d'échéance calculée devant soi |
| GLPI | SLA et OLA au même endroit, avec leurs niveaux d'escalade |

Aucun des quatre ne dit, sur un ticket imaginé, quel objectif serait choisi et pourquoi pas les autres : c'est l'essai de Datick.

## 3. Le lot (v19.0)

« SLA et horaires » devient une famille des réglages, avec ses onglets, comme les automatisations.

1. **Vue d'ensemble** : bientôt dépassés, dépassés, tenus sur 30 jours, support ouvert ou non ; ce qui est à régler, avec le lien qui y mène ; les tickets à regarder ; chaque objectif, équipe et statut avec ses résultats.
2. **Objectifs** : le tableau par priorité, les objectifs à critères, les délais internes des équipes, et la lecture des délais par statut et par sujet, qui restent réglés avec le statut et le sujet.
3. **Une page par objectif** : tickets concernés, délais, heures comptées, puis l'escalade lue le long du délai. Une seule partie ouverte à droite, l'essai dessous avec ce qui est écrit. Même page pour le délai interne d'une équipe.
4. **Modèles** : trois tableaux, cinq objectifs, le délai interne, quatre horaires.
5. **Horaires** : la liste dit où chaque calendrier sert ; sa page montre le mois et le jour où tombe un délai.
6. **Essai** : un vrai ticket, ou un ticket imaginé.
7. **Historique** : chaque dépassement et chaque escalade, la justification sur place, l'export CSV.

## 4. Choix

- L'historique des escalades a sa table (migration 170), reprise de ce que le journal des automatisations gardait encore. Elle suit le ticket : effacé avec lui.
- Le délai par statut et par sujet n'est pas déplacé : la vue le montre et mène à son réglage. Un seul endroit pour chaque sujet.
- Le délai interne quitte le formulaire de l'équipe, qui en garde le résumé et le lien.
- L'essai et l'aperçu sont calculés par le serveur, avec le code qui pose les échéances : ils ne peuvent pas dire autre chose que lui.

## 5. Ce qui ne change pas

Aucune fonction retirée, aucune adresse changée (`/reglages/horaires` et `/settings?tab=horaires` mènent aux horaires), les droits restent les mêmes : ces pages sont réservées aux fondateurs, comme avant. Une table ajoutée, rien d'autre. Six langues, clavier, WCAG 2.2 AA, téléphone.

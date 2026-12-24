# v19 — Incidents, problèmes, changements, comité et mises en production

**État : construit (v19.5).** Le module IA n'est pas concerné. Les adresses existantes ne changent pas ; une seule est ajoutée, `/services`.

## 1. Ce qui ne va pas aujourd'hui

Constaté sur des captures de la v18.4 et dans le code.

| Constat | Où |
|---|---|
| Cinq pages séparées, aucune qui dise ce qui se passe maintenant ni ce qui attend quelqu'un | Menu Services |
| Un incident sans nouvelle, un problème sans cause, un créneau dépassé ne se voient qu'en ouvrant chaque fiche | Toutes les listes |
| La fiche montre des étapes, mais pas quoi faire ensuite ; un problème et une réunion n'ont même pas d'étapes | Fiches |
| Ce qui bloque une mise en production ne s'apprend qu'au refus du bouton | Fiche d'une mise en production |
| Incident et problème ne se relient que par la revue, après la résolution ; aucun lien entre incident et changement ; un problème ne montre pas le changement qui le corrige | Fiches |
| Les formulaires de création sont vides | Les quatre formulaires |
| « Diffuser » envoie tout de suite, sans relecture, à tous les demandeurs et abonnés | Fiche d'un incident |
| « Activité » donne une étiquette par ligne, sans dire ce qui a changé, fiche par fiche | Onglets Activité |

## 2. Ce que font les autres

| Outil | Ce qu'on reprend |
|---|---|
| Freshservice | Les liens incident → problème → changement → mise en production, créés depuis la fiche |
| Zendesk | Un incident relié à son problème, résolus ensemble |
| Jira Service Management | L'incident majeur avec son pilote, et la relecture avant de publier sur la page de statut |
| GLPI | Des gabarits de changement et de problème, avec leurs tâches |

## 3. Ce qui est construit

1. **Vue d'ensemble** (`/services`) : ce qui se passe maintenant, ce qui attend une action (tout, pour moi, par type), les sept prochains jours. Rien n'est stocké : chaque ligne est lue dans les fiches (`utils/serviceOverview.js`) et ouvre la page où l'action se fait. Deux délais d'alerte se règlent sur place.
2. **La fiche comme un parcours** : les étapes, puis la prochaine action, pourquoi, et son bouton. Le serveur la calcule (`utils/serviceNext.js`), la même règle sert à la vue d'ensemble. Une mise en production dit ce qui la bloque avec la règle qui refuse le bouton.
3. **Des modèles de départ** : incident majeur, panne d'un prestataire, service ralenti ; analyse des causes, panne qui revient ; changement standard, important, correctif urgent ; nouvelle version, correctif. L'espace garde les siens depuis une fiche. Un modèle ne contient ni personne, ni date, ni ticket, et n'écrit jamais une cause.
4. **Un aperçu avant d'envoyer** : ouvrir, mettre à jour ou résoudre un incident passe par le texte exact que recevront les membres et les abonnés, avec leur nombre. L'aperçu et l'envoi partagent le même code.
5. **Les fiches reliées** : la chaîne entière à côté de chaque fiche, dans les deux sens, et de quoi créer la suivante.
6. **Un historique commun** : par fiche, avec les fiches reliées, ou pour tout l'espace.

## 4. Choix

- Droits inchangés, vérifiés par le serveur : chacun ne voit que ce que montrent déjà les pages. Un ticket restreint n'est que compté ; le problème d'une revue en brouillon reste caché.
- L'historique ne montre ni ticket ni demandeur : ils restent sur la fiche.
- Les cinq entrées du menu restent ; « Vue d'ensemble » s'ajoute en tête du groupe Services.
- Migrations : `incident_links`, deux délais dans `guild_config`, `service_templates`. Ajouts seulement.

# v22.0 — Réglages : enregistrer sans écraser, une partie à la fois

**État : fait (branche `lots/v22.0`).** Aucune migration.

## 1. Constats

| Constat | Où |
|---|---|
| « Sauvegarder » envoie tous les réglages de l'espace (75 pour deux changés) : la deuxième personne efface sans le savoir ce que la première vient de changer | Toutes les pages de réglages |
| Les couleurs imposées aux messages ne sont jamais envoyées : la page dit « enregistré », rien n'est gardé | Nom, langue et messages |
| Une fonction coupée s'affiche « activée », et le prochain enregistrement la rallume | Notes internes, classement |
| Un salon supprimé sur Discord ressemble à « Désactivé » | Salons et catégories |
| Rien ne dit ce qui va changer avant d'enregistrer | Toutes |
| De longs formulaires : il faut tout lire pour savoir ce qui est réglé | Huit pages |
| Des réglages absents de l'historique et de l'export de leur page | Salons, statuts, connexion |

## 2. Ce que font les autres

| Outil | Ce qu'on reprend |
|---|---|
| Jira SM | L'historique d'un réglage, avec avant et après |
| Zendesk | Les réglages rangés en parties, avec leur état |
| Freshservice | Un événement de notification à la fois, avec ses destinataires |
| GLPI | L'enregistrement partie par partie |

Aucun ne montre les deux valeurs quand deux personnes changent la même chose : le dernier l'emporte.

## 3. Lots

1. **Enregistrer** : seul ce qui a changé part, avec la valeur affichée. Changée entre-temps : rien n'est écrit, la page montre les deux valeurs.
2. **Relire** : avant d'enregistrer, chaque changement en mots, avant et après, annulable ligne par ligne.
3. **Huit pages en parties** : une ouverte à la fois (gardée dans l'adresse, `?partie=`), son état résumé sur sa ligne.
4. **À regarder** : ce qui est cassé ou risqué, en haut de sa page et sur l'accueil des Réglages.

## 4. Choix

- **Une valeur attendue par réglage** (`expected`), pas une version de la page : deux personnes qui changent deux choses différentes ne se gênent pas. Sans `expected` (clé API, ancienne page, restauration), rien ne change.
- Un seul enregistrement à la fois par espace, par un verrou Redis de 10 secondes au plus : un arrêt ne laisse rien de bloqué.
- Une valeur par défaut affichée mais jamais enregistrée n'est pas un changement.
- Un secret n'est jamais renvoyé : son conflit dit seulement qu'il a changé.
- **Notifications** : leur liste s'enregistre d'un bloc, donc le choix se fait entre les deux listes. Elles entrent dans l'historique des réglages et se restaurent de là.
- « À regarder » ne dit que ce qui se vérifie : un salon n'est dit supprimé que si le bot voit le serveur.

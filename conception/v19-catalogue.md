# v19.2 — Catalogue de services et formulaires

## Constats (v18.4, code et captures)

- La liste des services ne dit ni ce que chacun reçoit, ni ce qui ne marche plus : une équipe supprimée ou un formulaire fermé faute d'e-mail ne se voient pas.
- Enregistrer un service proposé le change aussitôt pour les demandeurs : ni brouillon, ni retour en arrière.
- La page d'un service montre tout à la fois : une trentaine de champs sans étiquette visible, et tous les champs du formulaire ouverts.
- Aucun modèle : on part d'une page blanche.
- L'accord d'une personne de l'équipe, les tâches et l'objectif SLA demandent chacun une règle à part. Les réponses du formulaire ne remplissent pas les champs personnalisés du ticket.
- Formulaires, champs, tickets récurrents et modèles de tâches sont dans deux familles et derrière des onglets internes.
- Le demandeur ne sait ni le délai habituel, ni qu'un accord est attendu.

## Ce que font les autres outils

| Outil | À retenir |
|---|---|
| Freshservice | Un service a un délai affiché, un accord, des tâches et un état brouillon ou publié |
| Jira Service Management | Le formulaire est vu à côté comme le client ; une demande suit les étapes d'accord, puis de travail |
| Zendesk | Les formulaires remplissent les champs du ticket |
| GLPI (formulaires) | Une demande ouvre plusieurs tickets sous condition (déjà dans Datick depuis la v14) |

Datick garde ce qu'il a de plus (adresse ouverte à tous, tickets enfants, conditions) et ajoute ce qui manque, au même endroit.

## Ce qui est construit

1. **Une famille « Catalogue et formulaires »** avec ses onglets : catalogue, demandes reçues, modèles, tickets récurrents, modèles de tâches, formulaires d'ouverture, champs personnalisés. Les adresses d'avant mènent toujours à la bonne page.
2. **Vue d'ensemble** : ce qui attend une action d'abord (à corriger, à prendre, accords, brouillons), puis les services avec leur usage ; la même chose vue par un demandeur, où se règle l'ordre.
3. **Un service lu comme un parcours** : côté demandeur (ce qu'il voit, qui peut le demander, ce qu'on lui demande), côté équipe (accord, ticket, tâches, délai). Une seule partie ouverte. À côté, l'aperçu et l'essai qui n'ouvre rien.
4. **Brouillon, publication, 20 versions**, avec ce qui a changé de l'une à l'autre.
5. **Quatorze modèles** : huit services, trois listes de tâches, trois tickets récurrents.
6. **Côté demandeur** : le délai annoncé et l'accord attendu, avant le formulaire et sur sa demande.

## Choix

- Un seul accord par demande, comme avant : le responsable de l'organisation ou une personne de l'équipe. Refusé, il ferme la demande. Annulé par l'équipe, il laisse la demande suivre son cours, tâches comprises.
- Les tâches attendent l'accord : rien n'est commencé pour rien.
- Le délai annoncé est une indication. Le suivi reste celui de l'objectif SLA, pour ne pas avoir deux compteurs.
- Un ticket récurrent n'est pas une demande : il ne compte pas dans l'usage d'un service.
- Le nombre de demandes suit les droits sur les tickets : qui ne les voit pas n'en lit pas le nombre.
- La personne qui donne l'accord reste hors de l'export de configuration, comme les autres personnes.

## Base

Migration 174, colonnes et table ajoutées seulement : `catalog_services` (accord, tâches, objectif, délai, brouillon, publication), `catalog_service_versions`, `ticket_approvals.task_template_id`, un index sur les demandes d'un service.

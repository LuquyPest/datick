# v21.3 — Appels, transcripts, connexions et messages à l'équipe

**État : fait (branche `suivi/v21.3`).** Migrations 206 (index des appels par numéro) et 207 (`newsletters`, `newsletter_recipients`), qui ne font qu'ajouter.

## 1. Constats

| Constat | Où |
|---|---|
| Une liste sans tri ni filtre dans l'adresse ; pas de fiche, donc pas les appels précédents du même numéro | Appels |
| Un tableau à part, sans tri ni filtre ; 20 lignes par page | Transcripts |
| La page affiche toujours « Aucun log trouvé » : elle attend une forme que le serveur ne renvoie pas | Connexions |
| Rien ne distingue une connexion ordinaire d'échecs répétés | Connexions |
| Le message part à toute l'équipe au premier clic ; seul un total reste, jusqu'au changement de page | Newsletter |
| Un message long échoue chez tout le monde : le titre ajouté dépasse la limite de Discord | Newsletter |
| Un redémarrage pendant l'envoi perd la suite, sans dire qui a été servi | Newsletter |

## 2. Ce que font les autres

| Outil | Ce qu'on reprend |
|---|---|
| Freshservice | La fiche d'un appel, avec le ticket et les appels précédents |
| Zendesk | Le nombre de destinataires et l'essai avant l'envoi |
| Jira SM | Les filtres dans l'adresse, donc partageables |
| GLPI | La file d'envoi : qui, quand, l'erreur, et la reprise |

## 3. Lots

1. **Appels** : liste commune (`DataList`, filtres et tri faits par le serveur), en tête les manqués sans ticket, une fiche à `/appels/:id`.
2. **Transcripts** : liste commune, filtres par auteur, période et ticket.
3. **Connexions** : la page lit enfin les lignes reçues ; chacune dit ce qui est inhabituel (`utils/signins.js`, partagé avec l'état de sécurité du compte).
4. **Messages à l'équipe** : écrire avec aperçu et destinataires nommés, essai à soi, confirmation, programmation, historique, reprise des seuls échecs (`utils/newsletters.js`, tâche `newsletters` chaque minute).

## 4. Choix

- **Jamais deux fois** : chaque personne a sa ligne, prise en base avant l'envoi. Celle qu'un arrêt a coupée devient « incertaine » et n'est jamais reprise d'office : mieux vaut un message manqué et dit qu'un doublon.
- L'adresse `POST /api/newsletter/send` répond comme avant ; le délai d'une minute vaut aussi pour la reprise.
- La liste des destinataires d'un message programmé est faite au départ, pas à l'écriture.
- **Adresses IP** : l'API les donnait déjà aux mêmes personnes. La colonne est masquée au départ et se demande dans « Colonnes ».
- **Export des appels** : noms et numéros ensemble, donc « gérer les paramètres », comme les contacts. Les autres listes s'exportent avec le droit de les voir.
- Deux numéros masqués ne sont jamais présentés comme la même personne.
- L'ancien bouton « Ticket… » de la liste des appels est dans la fiche, avec le reste.

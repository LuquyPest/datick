# v22.5 — Les pages vues par les clients

Dix pages s'ouvrent par un lien : validation, signature, solution proposée, suivi, enquête, secret, accès invité, invitation, formulaire public, mot de passe. Aucune adresse ne change, aucune donnée de plus n'est montrée.

## 1. Constats (code et captures de la v21.5)

| Constat | Où |
|---|---|
| Dix présentations différentes. Le nom de l'espace n'est qu'un mot dans une phrase, son logo et sa couleur ne servent que sur le formulaire et le suivi | `pages/*.jsx` |
| La page montre un bouton, sans dire ce qu'il entraîne ni ce qui arrive ensuite | Validation, solution, secret |
| « Ce lien a expiré ou a déjà servi » pour cinq situations, sans dire quoi faire | Toutes |
| Un geste définitif part au premier clic | Validation, solution, secret |
| Une coupure pendant l'envoi : la page dit que le lien a expiré, alors que la réponse a compté. Un secret ouvert au même moment est perdu. Un formulaire renvoyé ouvre deux tickets | Toutes |
| L'accès invité est en français pour tout le monde ; les autres suivent deux langues différentes | Accès invité |
| Sur certaines teintes moyennes, ni le blanc ni le gris foncé n'atteignent 4,5:1 | `utils/color.js` |
| L'équipe ne sait pas ce que le client voit sans envoyer un vrai lien | — |

## 2. Ce que font les autres

| Outil | Ce qu'on reprend |
|---|---|
| Zendesk | Les pages publiques portent l'apparence de la marque, choisie une fois |
| Jira SM | Une validation rappelle la demande et ce que l'accord déclenche |
| Freshservice | La confirmation avant la réponse par e-mail à une validation |
| GLPI | Un lien fermé dit s'il est expiré ou déjà utilisé |

## 3. Ce qui est construit

1. **Une présentation commune** (`components/ClientPage.jsx`) : apparence de l'espace ou de l'organisation du destinataire, langue du visiteur (choix au pied de la page), et trois phrases : ce qu'on te demande, ce que ça entraîne, ce qui se passe ensuite.
2. **Un lien fermé** dit pourquoi (expiré, déjà utilisé, annulé, remplacé) et quoi faire. Un lien inconnu reçoit toujours la même réponse, sans raison.
3. **Une étape avant un geste définitif**, et « Revenir » garde ce qui est écrit.
4. **Rien perdu, rien en double** : la page donne une marque à chaque geste. Renvoyé après une coupure avec la même marque, il est reconnu.
5. **Réglages → Espace client → Pages vues par les clients** : les dix pages, dans chaque situation, sur ordinateur et téléphone. Les vraies pages avec un exemple : rien ne part.
6. **Serveur** : migration 230, table `closed_links` (empreinte du lien, raison, empreinte de la marque), effacée après 90 jours.

## 4. Choix

- La raison d'un lien fermé n'est donnée qu'à qui tient ce lien. Ni la réponse donnée ni le ticket n'en font partie.
- Une valeur secrète ouverte reste deux minutes dans Redis, chiffrée, pour la page qui l'a ouverte seulement.
- La case « je valide » est la confirmation d'une signature : pas de seconde question. Le refus, lui, la demande.
- L'enquête et l'invitation n'ont pas d'étape de plus : rien n'y est grave, et la page dit que la réponse ne part qu'une fois.
- Le mot de passe garde les couleurs de Datick : le compte n'appartient à aucun espace.
- L'invitation renvoyée après une coupure mène à la connexion : la session n'est pas ouverte une seconde fois.
- Les limites d'essais et la politique de sécurité de contenu ne changent pas.
- Un lien fermé ou inconnu porte le nom de l'instance, pas celui de l'espace : rien n'indique à qui il appartenait.
- L'aperçu montre la page dans la langue du navigateur, comme les aperçus déjà en place (catalogue, accueil client) ; les textes d'exemple la suivent.

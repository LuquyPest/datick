# v21.1 — Recherche

Un moteur, trois entrées : la page, la palette et les champs où l'on choisit un ticket.

## 1. Constats (code et captures de la v20.4)

| Constat | Où |
|---|---|
| La page ne cherche que dans les tickets et leurs messages, avec un seul filtre ; la palette en trouve davantage | Recherche, palette |
| Rien dans l'adresse : ouvrir un résultat puis revenir vide la page, une recherche ne s'envoie pas | Recherche |
| Aucun compte par type, aucune façon de voir la suite dans la palette (cinq lignes au plus) | Palette |
| Les contacts ne se cherchent que depuis leur propre liste ; un numéro de commande saisi dans un champ ne se cherche nulle part ailleurs que par `champ:` | Recherche |
| Un article lisible par toute l'équipe n'est trouvé que par ceux qui gèrent la base | Palette |
| « panne écran » ne trouve pas « Écran en panne » | Palette |

## 2. Ce que font les autres

| Outil | Ce qu'on reprend |
|---|---|
| Zendesk | Un onglet par type avec son compte, les filtres à côté |
| Freshservice | Les recherches récentes sous le champ |
| Jira SM | La recherche entière dans l'adresse |
| GLPI | Le parc et les personnes dans la même recherche que les tickets |

## 3. Ce qui est construit

1. **Moteur** (`utils/globalSearch.js`) : une recherche par type (tickets, messages, contacts, articles, organisations, parc, objets), les droits du lecteur d'abord. `GET /api/search/results` pour la page et la palette ; `GET /api/search` garde sa réponse pour les champs de choix.
2. **Page** : groupes et comptes, un type page par page, filtres, adresse, clavier, faute de frappe dite.
3. **Recherches récentes** (migration 201) : dix par personne, effaçables, oubliées après 90 jours.
4. **Palette** : mêmes résultats sans les messages, et un lien vers la page.

## 4. Choix

- Chaque type suit les droits de sa page. Un type sans droit ou d'un module coupé est absent de la réponse, pas à zéro. Les mots proposés pour une faute de frappe viennent seulement de ce que la personne peut lire.
- Une organisation se cherche par son nom seul : le reste de sa fiche est à ceux qui la gèrent.
- Les comptes s'arrêtent à 1 000 : une seule lecture donne l'ordre, le compte et la page.
- Les messages ont leur propre requête : le reste s'affiche sans les attendre.
- Mesuré sur 100 000 tickets et 400 000 messages, avec les droits d'un membre du support (médianes) : tout sauf les messages en 0,22 à 0,25 s ; messages en quelques millisecondes pour un mot rare, 1,8 s pour le mot le plus courant, qui est dans presque tous. `VOLUME=100k npm run test:load` refait la mesure.
- Dans un très grand espace, si lire tous les sujets dure trop longtemps, la recherche des tickets reprend par l'index : le début des mots, comme dans les messages.
- Pas de nouveau moteur de recherche : index existants (texte des messages, valeurs de champ), limites et durée maximale.

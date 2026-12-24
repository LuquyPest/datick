# v19.4 — Le parc : ce qui attend, la vie d'un élément, un vrai départ

**État : les deux lots sont écrits (v19.4.0).** Hors sujet : aucune prise en main ni commande à distance, pas de module IA, pas d'ERP.

## 1. Ce qui existe déjà

Liste triée et filtrée par le serveur, fiche à onglets, remise et retour, prêts, relations avec carte, garanties, support, licences et sièges, contrats (par organisation), consommables, sources Intune et agent GLPI, types et champs, CSV, étiquettes à QR code, actions en lot, API v3. Les objets personnalisés n'ont pas de lien avec le parc : ils ont leur propre page, et gardent leur place.

## 2. Ce qui ne va pas

| Constat | Où |
|---|---|
| Rien ne dit ce qui attend : il faut connaître le bon filtre, un à la fois. Les prêts en retard, les stocks bas, les contrats et les sources en panne sont chacun ailleurs | Parc |
| Un élément en service que personne n'a n'est signalé nulle part ; un même numéro de série sur deux éléments bloque une source sans qu'on voie lesquels | Parc |
| La réparation n'est qu'un statut : ni panne, ni réparateur, ni date de retour, ni coût | Fiche |
| « Retiré » ne dit ni quand, ni pourquoi, et laisse ses licences occupées et son propriétaire | Fiche |
| L'aperçu de la fiche ne montre ni les tickets, ni les liens, ni l'historique : un onglet pour chaque réponse | Fiche |
| L'historique ne dit que la nouvelle valeur ; un champ du type est « modifié », sans dire lequel | Fiche |
| Un parc vide demande de créer un type à la main, champ par champ | Types |
| L'import écrit tout de suite. Une colonne mal nommée est ignorée sans le dire ; une date « 31/12/2027 » est refusée ; ni garantie, ni licence, ni coût | CSV |
| Une source Intune crée des centaines d'éléments sans aperçu, et ne garde que sa dernière lecture | Sources |
| Aucune vue des licences ensemble, ni des contrats de toutes les organisations | Parc |

## 3. Ce que font les autres

| Outil | Ce qu'on reprend |
|---|---|
| Freshservice | Les états du cycle de vie, et l'import en trois temps : fichier, colonnes, aperçu |
| Zendesk | La fiche d'un matériel avec ses tickets et la personne, sans changer de page |
| Jira SM | La vue d'ensemble de ce qui manque ou périme, et les modèles de types prêts à l'emploi |
| GLPI | Le suivi financier et de réparation d'un élément, l'historique « avant → après » |

## 4. Les lots

1. **Ce qui attend, et la vie d'un élément.** Un bandeau sur la liste et une vue « À traiter » : treize sujets (les sources en panne pour qui les règle seulement), chacun avec le geste qui le règle sur place ; une ligne se met de côté, un mois ou tant que rien ne change. Réparation (panne, réparateur, retour prévu, coût) et sortie du parc (motif, date, licences libérées), sur la fiche et en lot. La fiche répond d'un coup : qui l'a, ses tickets, ses échéances, ses liens, sa vie. L'historique dit avant et après.
2. **Un départ guidé, un import sûr.** Dix types prêts, un import avec aperçu ligne par ligne avant d'écrire, l'historique des imports, l'aperçu et l'historique des sources, une vue « Licences et contrats ».

## 5. Ce qui ne change pas

Les adresses (`/parc` reste la liste), les droits (écrire : « Répondre » ; types et sources : « Paramètres »), l'API v3. Colonnes et tables ajoutées seulement (migrations 178 et 179).

## 6. Choix

- À l'import, une case vide ou une colonne absente ne change rien : avant, elle effaçait le numéro de série, le lieu et les champs.
- L'import relit les titres français de l'export : les titres restent en français quelle que soit la langue.
- « Sans propriétaire » : en service, sans personne ni organisation, et ne faisant partie de rien. Un type peut exiger une personne (portable), ou n'en attendre aucune (serveur).
- Une ligne mise de côté revient quand la valeur change (nouvelle date, siège de plus) : on écarte un constat, pas un élément.
- L'historique donne l'avant et l'après, sauf pour les champs de texte libre et les notes : seul leur nom est écrit, pour ne pas garder un nom effacé ailleurs.
- Défaire un import supprime seulement ce qu'il a créé et que personne n'a touché depuis.

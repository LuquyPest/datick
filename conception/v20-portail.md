# v20.1 — Espace client, contacts et organisations

Méthode de la v18 : un seul endroit par sujet, une vue d'ensemble qui dit ce qui attend une action, un départ guidé, une chose ouverte à la fois, un aperçu à côté, un historique. Le catalogue et les formulaires sont traités à part. Pas de CRM.

## 1. Constats (captures de la v18.4 et code)

| Constat | Où |
|---|---|
| L'espace client se règle en trois endroits : l'accès et l'apparence dans « Fonctions facultatives », l'accueil sur sa page, le reste dans l'onglet Portail d'une organisation | Réglages, Organisations |
| L'apparence se règle sans voir le résultat ; tous les champs sont ouverts à la fois | Fonctions facultatives, onglet Portail |
| Rien ne dit ce qu'un client précis voit, ni pourquoi | Fiche contact |
| Une même personne en double, une organisation sans responsable, un accès « responsables » sans aucun responsable : il faut tomber dessus | Contacts, Organisations |
| La fusion se fait à l'aveugle : on ne voit pas l'autre fiche avant | Fiche contact |
| La fiche d'une organisation montre des notes et des champs ; ni tickets, ni contrat, ni satisfaction sans changer d'onglet | Organisations |
| Rattacher un contact, nommer un responsable : seulement depuis la fiche de chaque contact | Organisations |
| Côté client, la liste donne un statut et une date d'ouverture, pas la dernière nouvelle ; « Mon organisation » ouvre tout à la fois et dit « Reçu » pour tout ticket ouvert | Espace client |

## 2. Ce que font les autres

| Outil | Ce qu'on reprend |
|---|---|
| Zendesk | La comparaison des deux fiches avant de fusionner ; l'organisation rattachée par domaine |
| Freshservice | L'apparence du portail réglée avec l'aperçu à côté |
| Jira SM | Les demandes de l'organisation filtrées par état et par personne |
| GLPI | La fiche d'une entité avec ses chiffres, ses contrats et ses contacts |

## 3. Ce qui est construit

1. **Clients, vue d'ensemble** (`/clients`) : contacts en double, contacts d'une même société sans organisation, organisations sans responsable, accès « responsables » sans personne, contrats à surveiller. Un sujet ouvert à la fois, l'action sur place, et ce qui a été fait récemment. Deux fiches qui ne sont pas des doublons sont écartées, et peuvent être remises.
2. **Fiche contact** : tickets ouverts et doublon possible dès l'aperçu ; onglet « Espace client » : par quel moyen cette personne entre, ce qu'elle voit et pourquoi, calculé par le code même de l'espace client.
3. **Fiche organisation** : chiffres, contrat, tickets ouverts et personnes clés dès l'aperçu ; contacts rattachés et rôles réglés sur place ; combien de contacts un domaine ferait entrer, avant de l'enregistrer.
4. **Réglages → Espace client** : vue d'ensemble, accès et apparence, page d'accueil. L'apparence a son aperçu, tel que le client le voit, pour l'espace comme pour une organisation.
5. **Côté client** : la dernière nouvelle de chaque demande (qui, quand), « Nouvelle réponse », une recherche ; les dates des étapes ; « Mon organisation » par onglets, avec le vrai statut des tickets et des filtres.

## 4. Ce qui ne change pas

Aucune adresse, aucun droit, aucune fonction retirée. L'apparence quitte « Fonctions facultatives », qui garde l'interrupteur et un lien. Une table ajoutée (migration 190).

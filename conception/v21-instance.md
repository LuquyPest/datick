# v21.5 : l'instance

## Constats (code et captures de la v20.4)

- **Espaces** : un tableau de six colonnes et six icônes sans mot par ligne. Rien ne dit ce qui attend : un espace sans fondateur, un serveur Discord que le bot a quitté, une place presque pleine ne se voient qu'en ouvrant d'autres pages. Il n'y a pas de fiche : fondateurs, Discord, restauration sont des fenêtres séparées, l'usage n'est lisible que dans la vue d'ensemble.
- **Erreurs** : une ligne par occurrence. La même panne remplit la page, on ne sait pas depuis quand elle dure ni qui elle touche, et la seule façon de dire « c'est réglé » est de supprimer. Le texte est affiché tel qu'il a été reçu.
- **Connexion** : neuf formulaires les uns sous les autres. « Activé » veut seulement dire « case cochée et champs remplis » : une clé refusée par le fournisseur se découvre quand quelqu'un n'arrive plus à entrer. Seuls LDAP, SAML et les organisations ont un essai. Un seul bouton enregistre quatre fournisseurs.
- **Extensions** : on colle un manifeste et il est proposé à tous les espaces sans avoir été relu. Rien ne dit qui s'en sert.
- **Blocages** : une phrase par adresse, sans dire ce que la limite protège.
- **Santé** : découpée en v20.4. Il manque le chemin d'une base ou d'un serveur vers son espace.

## Ailleurs

- **Sentry, GlitchTip** : erreurs regroupées par empreinte, première et dernière fois, état résolu qui se rouvre seul à la prochaine occurrence.
- **GLPI** : fiche d'entité avec usage et onglets ; essai de l'annuaire depuis sa fiche.
- **Zendesk, Freshservice** : chaque moyen de connexion dit son état et sa dernière utilisation.
- **Jira SM** : le consentement (ce que l'application demande) est relu avant l'installation.

## Choix

- La liste des espaces dit d'abord ce qui attend ; tout le reste est sur la fiche. Les actions gardent leurs confirmations, aucune n'est ajoutée.
- La fiche ne montre que des nombres, des dates et des réglages. Ni sujet, ni message, ni nom de demandeur : l'instance ne donne aucun accès de plus aux tickets d'un espace.
- Une erreur traitée garde ses occurrences. Elle se rouvre si une occurrence arrive après celle que le propriétaire avait sous les yeux, même arrivée pendant qu'il cliquait.
- Le texte d'une erreur est nettoyé quand il est écrit et quand il est lu : clés, jetons, adresses e-mail, valeurs citées par une base ou un lecteur JSON.
- L'essai d'un fournisseur lit sa configuration publique, puis lui présente un code inventé : s'il refuse le code, l'identifiant et le secret sont bons ; s'il refuse l'application, ils ne le sont pas. Aucune session, aucun compte.

## Lots

1. Serveur : empreintes et état des erreurs, nettoyage, fiche et liste des espaces, état et essai des fournisseurs, lecture d'un manifeste sans l'ajouter.
2. Pages : liste et fiche d'un espace, erreurs, connexion, extensions, blocages, liens de la santé.
3. Essais, traductions, guide, note de version.

Les tables sont dans la base de l'instance (bootstrap.js) : une colonne et une table ajoutées, aucune migration d'espace.

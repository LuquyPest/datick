# Premiers pas

Le bot vient d'arriver sur ton serveur et tu es connecté au dashboard comme **fondateur**. Quelques réglages, et les membres peuvent ouvrir leurs premiers tickets.

::: tip Le plus rapide : `/setup` sur Discord
La commande `/setup` règle en trois clics les rôles du staff, les catégories (le bot peut les créer) et un panel. Le détail de chaque réglage suit ci-dessous.
:::

## Où sont les réglages

Depuis la v10, tous les réglages sont dans **Réglages** (menu de gauche, ou `g` puis `s`) : une barre latérale par catégorie (*Mon compte*, *Espace*, *Tickets*, *Discord*, *Équipe et accès*, *Intégrations*, *Données*, et *Instance* pour le propriétaire), une page par sujet, et une **recherche** (« sla », « 2fa », « s3 »…) qui mène directement à la bonne page. La palette (`⌘K` ou `Ctrl+K`) trouve aussi chaque page de réglage. Les anciennes adresses (`/settings`, `/equipe`, `/profile`…) mènent à leur nouvelle page.

Depuis la v11 : **Réglages → Mise en route** montre ce qui est réglé et ce qui reste à faire (Discord, sujets, e-mail, espace client, équipe, délais, base de connaissances, sauvegarde, sécurité) d'après l'état réel de l'espace, avec la raison de chaque étape ; **Pas pour nous** écarte celle qui ne te concerne pas, et elle se remet dans la liste d'un clic (v20.4) ; sous chaque page, **Historique de cette page** liste ses dernières modifications (qui, quand, avant, après) avec « revenir à l'état d'avant » limité à ses réglages, et **Exporter cette page** / **Importer** transportent ses réglages seuls (un import remplit la page, rien n'est enregistré avant *Enregistrer*) ; une page modifiée et non enregistrée est marquée d'un point, et la quitter demande confirmation.

### Modifier un réglage

Les pages de réglages sont rangées en **parties** : une seule s'ouvre à la fois, et la ligne des autres dit où elles en sont. L'adresse garde la partie ouverte, tu peux l'envoyer à un collègue. En haut, **ce qui mérite un coup d'œil** : un salon supprimé sur Discord, une notification qui part vers un outil non branché, un avertissement réglé après la fermeture. L'accueil des Réglages les réunit.

**Relire et enregistrer** montre chaque changement, avant et après. **Annuler** retire une ligne sans toucher aux autres. Seules ces lignes sont enregistrées.

Si quelqu'un a changé la même chose entre-temps, rien n'est enregistré : la page montre ta valeur et la valeur actuelle, avec le nom de la personne, et tu choisis. Deux personnes qui changent deux réglages différents ne se gênent pas.

## 1. Rôles d'accès et catégories

**Réglages → Connexion et sécurité** :

- **Rôles support** et **rôles chef support** : les membres Discord qui ont ces rôles obtiennent un compte sur le dashboard à leur connexion, avec le grade correspondant (*Support* ou *Chef support*, créés automatiquement). S'ils perdent le rôle, l'accès leur est retiré.

**Réglages → Salons et catégories** :

- **Catégories des statuts** : une catégorie Discord par statut (*Ouvert*, *En attente*, *En cours*). Changer le statut d'un ticket déplace son salon.
- **Format des tickets sur Discord** : un salon par ticket (par défaut, avec des fils privés au-delà de 500 salons), salons uniquement, ou fils privés uniquement.

::: warning Permissions du bot
Le bot a besoin de **Gérer les salons** et **Gérer les rôles** pour créer des salons privés et en régler l'accès. **Santé du serveur** (menu Configuration) vérifie toutes ses permissions et signale ce qui manque.
:::

## 2. Sujets de ticket

**Réglages → Sujets et priorités → Sujets de ticket** : la liste proposée au membre en boutons (« Paiement », « Compte », « Signalement »…). Pour chaque sujet, des **règles automatiques** peuvent ajouter un tag, fixer une priorité ou réserver le ticket à un grade. Une règle se déclenche par sujet ou par mots-clés du premier message.

## 3. Messages et langue

Dans **Réglages → Nom, langue et messages** :
- **Messages** : le message de bienvenue et celui de fermeture, qui s'ouvrent dans **Réglages → Messages envoyés** avec tous les autres (voir [Automatismes](./automatismes#les-messages-envoyes)) ;
- **Langue du bot** : langue des messages aux membres — français, anglais, espagnol, allemand, italien, portugais, ou automatique (celle de leur Discord) ;
- **Apparence du bot sur ce serveur** : pseudo et photo du bot, visibles sur ce serveur uniquement.

## 4. L'équipe

- **Équipe** : les comptes du dashboard, leurs grades, le mode vacances et les absences planifiées.
- **Grades** : crée des grades sur mesure (Helper, Modérateur…) et choisis leurs permissions. Voir [Équipe et permissions](./equipe).

## 5. Pour aller plus loin

| Page | Pour |
|---|---|
| **FAQ** | Répondre aux questions fréquentes avant même l'ouverture d'un ticket |
| **Champs** | Demander un n° de commande, un pseudo en jeu… à l'ouverture |
| **Formulaires** | Un questionnaire étape par étape avant la création du ticket |
| **Panels** | Publier dans un salon un message à boutons ou à liste pour ouvrir un ticket sans passer par les MP |
| **Tags** et **Accès par tag** | Classer les tickets, et réserver certains tags à une partie de l'équipe |
| **Réglages → Salons et catégories** | Garder une trace des ouvertures, fermetures et escalades dans des salons |
| **Réglages → Connexion et sécurité** | Imposer la 2FA, déconnecter après inactivité, voir la clé des sauvegardes (propriétaire) |

## 6. Tester

Envoie un message privé au bot depuis un compte qui n'est pas du staff : le ticket doit apparaître dans **Tickets** et dans la catégorie *Ouvert* de ton serveur. Réponds depuis la fiche : la réponse arrive en MP.

# v22.1 — Messages envoyés : tous au même endroit

**État : fait (branche `lots/v22.1`).** Migration 222 (`message_versions`, une table ajoutée).

## 1. Constats

| Constat | Où |
|---|---|
| Les textes sont à quatre endroits : bienvenue et fermeture (Nom, langue et messages), textes par langue (Notifications), horaires, règles | Réglages |
| Le texte de bienvenue et celui de fermeture existent deux fois : le réglage de l'espace gagne en silence sur le texte par langue | Général et Notifications |
| Un texte de bienvenue par sujet est envoyé par le bot, mais aucun écran ne permet de l'écrire | `subject_welcome_messages` |
| 23 messages réécrivables sur une soixantaine : rien ne dit que les autres existent | Notifications |
| Rien ne dit si un message part vraiment (option coupée, moyen non branché) | Partout |
| L'aperçu montre une phrase, pas le message ; il faut attendre un vrai ticket pour le voir | Notifications |
| Aucune version précédente | Notifications |

## 2. Ce que font les autres

| Outil | Ce qu'on reprend |
|---|---|
| Freshservice | Une liste des messages par moment, activés ou non |
| Zendesk | Les variables proposées à côté du texte |
| Jira SM | Un texte par langue, avec l'aperçu |
| GLPI | Le modèle séparé de ce qui le déclenche |

Aucun ne montre côte à côte ce que donne le même texte sur chaque moyen d'envoi.

## 3. Lots

1. **L'inventaire** (`utils/outgoing.js`) : chaque message, quand il part, par où, à qui, son texte actuel, personnalisé ou non, et pourquoi il ne part pas.
2. **La fiche** : textes par langue, variables à insérer, aperçu par moyen, modèles, retour au texte d'origine, versions précédentes.
3. **L'essai** : le texte de l'écran, envoyé à la seule personne qui le demande.
4. **Les anciennes pages** mènent à la fiche.

## 4. Choix

- **L'aperçu passe par le même `t()` que l'envoi** (`withDraft`) : un texte ne peut pas être montré autrement qu'il part.
- Un message n'est réécrivable que si son envoi lit vraiment ce texte. Les e-mails de compte et les titres destinés à l'équipe sont montrés, sans bouton pour les changer.
- Les réglages existants restent où ils sont et gardent la priorité : texte du sujet, texte unique, texte de la langue, texte de Datick.
- Une variable inconnue, ou un lien retiré d'un message qui ne sert qu'à le porter, bloque l'enregistrement. Un ancien texte dans ce cas continue de partir, et la liste le signale.
- `{guild}` (le nom de l'espace) marche partout ; `{id}` et `{subject}` marchent aussi dans les textes uniques de bienvenue et de fermeture.
- Deux personnes sur le même texte : rien n'est écrit, les deux textes sont montrés.
- Les réponses des horaires et des règles sont listées et s'ouvrent sur leur propre fiche : elles dépendent de leur contexte.
- Hors de la liste : les avis publiés dans le salon du staff, qui sont des journaux, et les réponses du bot à un bouton.
- Pas de traduction automatique : une langue laissée de côté est signalée.

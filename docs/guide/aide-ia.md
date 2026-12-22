---
title: Aide par IA
---

# Aide par IA

Éteinte par défaut. Quand elle est activée, l'équipe peut demander à une IA de **résumer** un ticket, de **proposer** une réponse, de **corriger** ou de **traduire** un texte. L'IA n'écrit jamais au demandeur : elle propose un texte, une personne le relit et l'envoie.

## L'activer

Deux personnes doivent dire oui.

1. Le **propriétaire de l'instance** choisit un fournisseur dans **Instance → Santé → Aide par IA**, puis clique sur **Tester la connexion**.
2. Un **fondateur** l'autorise pour son espace dans **Réglages → Aide de l'IA**. Il peut ajouter des consignes de rédaction, par exemple « Vouvoie le demandeur ».

| Fournisseur | À remplir |
|---|---|
| **Claude (Anthropic)** | Clé d'API. Modèle par défaut : `claude-opus-5-5` |
| **Service compatible OpenAI** | Adresse (`https://api.mistral.ai/v1`, `https://api.openai.com/v1`…), modèle, clé si le service en demande une |

La clé est chiffrée et n'est jamais réaffichée. Si tu changes de service ou d'adresse, il faut la saisir à nouveau.

Les demandes sont facturées par le fournisseur. Chaque espace est limité à 200 demandes par jour par défaut, réglable, et chaque personne à une demande à la fois.

### Garder les données chez toi

Un modèle local, avec Ollama par exemple, évite d'envoyer les messages à un tiers. Choisis **Service compatible OpenAI**, l'adresse `http://ollama:11434/v1` et le nom du modèle. Comme l'adresse est sur ton réseau, mets `AI_ALLOW_PRIVATE_HOSTS=true` dans `.env`, puis relance `docker compose up -d`. Le bot doit pouvoir joindre ce service depuis son réseau Docker.

## L'utiliser

Il faut la permission **Répondre**.

- **IA → Proposer une réponse** : un brouillon dans la langue du demandeur, d'après la conversation et les articles publics de la base de connaissances. Les notes internes ne sont pas utilisées.
- **IA → Corriger mon texte** : orthographe, clarté, ton. **Revenir à mon texte** annule.
- **IA → Traduire pour le demandeur** : ton texte, dans la langue de ses messages.
- **Résumé par l'IA** (colonne de droite) : ce qui est demandé, ce qui a été fait, ce qui reste. Les notes internes sont lues ; le résumé n'est vu que par toi, et tu peux le mettre en note.

L'IA peut se tromper. Relis toujours, surtout les chiffres, les dates et les promesses.

## Traduire automatiquement les messages reçus

Réglage à part, éteint par défaut : **Réglages → Aide de l'IA → Traduire automatiquement les messages reçus** (fondateurs).

Quand quelqu'un de l'équipe ouvre un ticket, les messages du demandeur écrits dans une autre langue que celle de son tableau de bord s'affichent avec leur traduction dessous. Le message d'origine reste toujours visible. Pour répondre dans la langue du demandeur, écris ta réponse puis **IA → Traduire pour le demandeur** : l'envoi reste ta décision.

- **Ce qui part** : les messages du demandeur, nettoyés comme pour le reste (sans adresse e-mail, téléphone, nom ni secret reconnu). Ni les notes internes, ni les tickets confidentiels. Un message reconnu comme étant déjà dans ta langue ne quitte pas le serveur.
- **Combien ça compte** : une demande à l'IA pour dix messages environ, dans la limite du jour. Une traduction faite sert à toute l'équipe et n'est pas refaite, sauf si le message change.
- **Où elle est gardée** : 30 jours, hors du ticket. Elle n'est ni dans la transcription, ni dans les exports, ni dans les sauvegardes, et disparaît si le ticket est anonymisé ou effacé.
- Les messages lus dans Discord ne sont pas traduits.

## La recherche par le sens

Réglage séparé, éteint par défaut lui aussi. Il aide à trouver un article de la **base de connaissances** quand la question n'emploie pas les mêmes mots : « je n'arrive plus à entrer » trouve « Réinitialiser ses identifiants ». Il complète la recherche par mots et sert à trois endroits :

- les **articles suggérés** dans un ticket ;
- **Chercher un article**, sur la page de la base de connaissances ;
- le choix des articles publics lus par **Proposer une réponse**.

Pour l'activer :

1. Le **propriétaire de l'instance** règle un service dans **Instance → Santé → Recherche par le sens**. Il faut un service compatible OpenAI et un modèle d'« embeddings », qui compare le sens des textes : `mistral-embed` chez Mistral, `text-embedding-3-small` chez OpenAI, `bge-m3` avec Ollama. Claude n'en propose pas. Le service est essayé avant d'être enregistré.
2. Un **fondateur** l'autorise dans **Réglages → Aide de l'IA → Recherche par le sens**.

Les articles sont préparés dans les dix minutes, puis suivis : un article modifié est refait, un article supprimé est oublié. **Mettre à jour maintenant** évite d'attendre.

| Envoyé au service | Jamais envoyé |
|---|---|
| Articles publiés | Articles réservés à une **équipe** ou à des **grades**, brouillons, traductions |
| Ce que le staff cherche dans la base | Tickets **confidentiels** ou anonymisés |
| Sujet et premier message d'un ticket ouvert par le staff | Secrets reconnus, adresses e-mail, numéros de téléphone, nom du demandeur |

Les articles gardés pour les membres, une organisation ou le staff sont donc envoyés. Les droits de lecture restent les mêmes : personne ne voit un article qu'il ne pouvait pas lire.

Si le service ne répond pas, ou si la limite du jour est atteinte (1000 demandes par espace, réglable), la recherche par mots continue seule. Les visiteurs, l'espace membre et le bot n'utilisent que la recherche par mots.

## Ce que l'aide à la rédaction envoie

| Envoyé | Jamais envoyé |
|---|---|
| Sujet et messages du ticket | Tickets **confidentiels** |
| Notes internes, pour le résumé seulement | [Secrets reconnus](./tickets#secrets-mots-de-passe-cles-cartes), adresses e-mail, numéros de téléphone |
| Articles publics de la base de connaissances | Nom et identifiant du demandeur, pièces jointes, champs personnalisés, fiche contact |

::: warning À savoir
- Le nettoyage retire ce qu'il reconnaît. Une adresse postale ou le nom d'une autre personne, écrits dans un message, partent avec le reste.
- Le texte que tu fais corriger ou traduire part tel que tu l'as écrit. S'il contient un secret reconnu, la demande est refusée.
- Un ticket très long n'est pas lu en entier : les messages les plus récents passent d'abord, et le résumé indique combien manquent.
- Le fournisseur apparaît dans le [registre des traitements](./tickets#le-registre-des-traitements). Vérifie son contrat et préviens tes utilisateurs.
:::

Le journal note qui a demandé quoi, sur quel ticket, à quel service et avec combien de jetons. Il ne garde aucun texte.

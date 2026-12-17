---
title: Aide par IA
---

# Aide par IA

Éteinte par défaut. Quand elle est activée, l'équipe peut demander à une IA de **résumer** un ticket, de **proposer** une réponse, de **corriger** ou de **traduire** un texte. L'IA n'agit jamais seule : elle écrit un texte, une personne le relit et l'envoie.

## L'activer

Deux personnes doivent dire oui.

1. Le **propriétaire de l'instance** choisit un fournisseur dans **Instance → Santé → Aide par IA**, puis clique sur **Tester la connexion**.
2. Un **fondateur** l'autorise pour son espace dans **Réglages → Tickets → Aide par IA**. Il peut ajouter des consignes de rédaction, par exemple « Vouvoie le demandeur ».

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

## Ce qui est envoyé au fournisseur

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

# v21.4 — Tableaux, écran mural et coûts : composer en voyant, comprendre un chiffre

**État : construit (branche `tableaux/v21.4`).** Migrations 212 et 213. Le module IA n'est pas concerné. Aucune facturation : pas de facture, de prix de vente, de marge ni de paiement.

## 1. Constats

| Constat | Où |
|---|---|
| Un nouveau tableau s'ouvre sur sept listes par bloc, toutes à la fois, sans rien voir de ce qu'il donnera | Tableaux |
| Aucun départ prêt à l'emploi ; un bloc ne se déplace pas : il faut le retirer et le refaire | Tableaux |
| Les filtres « type » et « sujet » existent sur le serveur, aucun écran ne les propose ; la période s'affiche même là où elle ne sert pas | Tableaux |
| Une liste « Pour moi / équipe / staff » ne dit pas qui verra le tableau, ni que chacun y voit ses propres chiffres | Tableaux |
| Un compteur ne mène pas aux tickets qu'il compte ; un bloc qui vise une équipe supprimée reste à zéro sans le dire | Tableaux |
| L'écran mural montre toujours la même chose : ni équipe, ni choix des blocs, ni seuils, ni rotation | `/noc` |
| Les taux sont au-dessus du rapport : on règle et on lit au même endroit | Coûts |
| Un montant ne s'explique pas : on ne sait pas quel taux a été pris, ni pourquoi | Coûts, fiche ticket |
| Du temps sans aucun taux compte zéro sans le signaler ; un montant mal écrit devient zéro sans prévenir | Coûts |
| Un taux changé change aussi les mois passés, et rien ne le dit ni ne garde l'ancien | Coûts |

## 2. Ce que font les autres

| Outil | Ce qu'on reprend |
|---|---|
| Freshservice | Des tableaux déjà composés, et l'aperçu à côté du réglage d'un bloc |
| Jira SM | Les blocs glissés sur la page, l'écran mural qui passe d'un tableau à l'autre |
| Zendesk | Un chiffre ouvre les tickets qu'il compte |
| GLPI | Le coût d'un ticket ligne par ligne : durée, taux, montant |

## 3. Lots

1. **Tableaux** (`/tableaux`). Des départs prêts à l'emploi, la liste de tous les tableaux avec ce qui est à corriger, un éditeur où l'on voit les vrais chiffres : les blocs se déplacent à la souris ou aux flèches, un seul s'ouvre à la fois. Le partage dit qui le voit. Les versions précédentes se reprennent.
2. **Écran mural** (`/noc`). Sans réglage, l'affichage d'avant. Un écran enregistré (`/noc?ecran=`) choisit ses vues — une équipe et des blocs, ou un tableau —, leur rotation, les seuils qui colorent un chiffre et la taille du texte. La rotation se met en pause.
3. **Coûts** (`/couts`). Le rapport d'un côté, les taux de l'autre (`/couts/taux`), et le détail d'un ticket (`/couts/tickets/…`) : le temps, le taux retenu et ceux qui ne l'ont pas été, le forfait, les frais. Le temps sans taux est signalé en tête. Un taux s'essaie sur les 30 derniers jours avant d'être enregistré, et chaque changement est gardé.

## 4. Choix

- Un écran mural est un tableau d'une autre sorte : mêmes règles de partage, mêmes versions, même table.
- Un tableau partagé ne transporte aucun chiffre : seulement ses réglages. Chaque lecture est refaite pour la personne qui regarde, à travers ce qu'elle a le droit de voir ; l'aperçu, les tickets derrière un compteur et l'écran mural passent par le même filtre.
- L'historique des taux se lit avec la permission des coûts, pas dans le journal de l'espace : tout le monde n'a pas à connaître un taux.
- Les taux restent appliqués à la lecture, comme avant : l'essai et la page le disent.

## 5. Ce qui ne change pas

Les adresses `/tableaux`, `/noc` et `/couts`, le CSV, les droits (`manage_costs` pour lire, fondateurs pour les taux ; auteur seul pour modifier un tableau), les tableaux enregistrés.

# v23.3 — La page de statut

La page publique existe depuis la v7. Son contenu dépend encore de la mémoire de l'équipe : rien ne s'annonce à l'avance, et l'état d'un service se change à part de l'incident.

## 1. Constats (code de la v22.5)

| Constat | Vérifié | Où |
|---|---|---|
| Pas de maintenance programmée : « Maintenance » est seulement un état choisi à la main | Oui | `utils/statusPage.js` |
| L'état d'un composant se change à la main, sans lien avec l'incident qui le touche | Oui | idem, `utils/incidents.js` |
| Ce changement ne prévient personne | Oui | idem |
| Description et ordre d'un composant : dans la base, absents de l'écran | Oui ; l'ordre n'avait pas non plus d'adresse dans l'API | `components/StatusPageSettings.jsx` |
| Trouvé en plus : les e-mails partaient un par un pendant la requête, sans reprise ; un refus passager perdait le message | Oui | `utils/statusPage.js` |
| Trouvé en plus : deux résolutions au même moment prévenaient deux fois | Oui | `web/routes/incidents.js` |

## 2. Ce que font les autres

| Outil | Ce qu'on reprend |
|---|---|
| Statuspage (Atlassian), avec Jira SM | Maintenances annoncées qui commencent et finissent seules, rappel, abonnement par composant, groupes |
| Freshstatus / Freshservice | L'incident publié porte l'état des services touchés, avec le retour à la normale |
| Zendesk | Une page lisible sans compte, dans la langue du visiteur |
| GLPI | Pas de page de statut intégrée : rien à reprendre |

## 3. Ce qui est construit

1. **Maintenances** : brouillon → annoncée → en cours → terminée, ou annulée. Début, fin, services, texte, rappel, changement lié. Prolonger, terminer plus tôt, annuler avec un mot.
2. **État tenu par un incident** : à l'ouverture (« Dégradé » proposé), dans une mise à jour, dans « Annonce », et à la résolution (« Opérationnel » proposé).
3. **Services** : ordre à la souris ou au clavier, groupes, description. Un état changé à la main peut prévenir, si on le demande.
4. **Aperçus** : la page entière, même coupée ; l'e-mail et le nombre d'abonnés avant chaque envoi.
5. **Abonnés** : chacun choisit ses services, à l'abonnement ou par le lien de ses e-mails.
6. **Envois** en file, repris après un refus passager, avec leur suivi.
7. **Écran** : ce qui attend une action d'abord, puis une partie ouverte à la fois, et l'historique.
8. **Serveur** : migrations 237 (groupes, états tenus, maintenances) et 238 (choix des abonnés, envois). Tables et colonnes ajoutées seulement.

## 4. Choix

- **L'état montré est le plus grave** de : l'état mis à la main, ceux des incidents publiés encore ouverts, « Maintenance » pendant un créneau. Rien n'est écrasé : chacun retire le sien en finissant.
- **Une seule fois** : une étape de maintenance se gagne par une seule écriture, dans la même transaction que l'état des services, l'historique et les e-mails à envoyer. Un arrêt laisse tout ou rien, et la tâche suivante reprend. Un e-mail coupé pile entre l'accord du serveur et sa note peut, lui, repartir une fois : c'est aussi la règle de la file des e-mails de support.
- **La file** : `email_outbox` sert les boîtes de support d'un espace, pas l'e-mail de l'instance. Les envois ont donc leur table, traitée par les tâches existantes (BullMQ, chaque minute).
- **Avant chaque envoi**, on revérifie : page en ligne, incident toujours publié, maintenance toujours au même point, avis de moins de 24 h. Sinon rien ne part.
- **Datick arrêté pendant toute une maintenance** : elle est close au retour, et seul l'e-mail de fin part.
- **Avis sans service précisé** : tous les abonnés le reçoivent.
- **Service supprimé** : il quitte les choix ; un abonné qui ne suivait que lui suit tout de nouveau.
- **Disponibilité sur 90 jours** : calcul inchangé. « Dégradé » et « Maintenance » comptent comme disponible.
- **Changement lié** : vu par l'équipe seulement. Si son créneau bouge, l'écran le dit ; la maintenance ne bouge pas seule, car elle a été annoncée.
- **API publique** : `maintenances` et `group` ajoutés, rien de retiré.

## 5. Hors de ce lot

- Flux RSS et webhooks pour les abonnés.
- Maintenances qui se répètent.
- Maintenances dans le bloc « État des services » de l'espace membre : il garde les services et les incidents.

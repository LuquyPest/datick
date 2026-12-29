# v23.5 — Données personnelles

Même méthode que la v18 : un endroit par sujet, une vue qui dit ce qui attend, un aperçu avant d'écrire. Aucune adresse retirée : les anciennes mènent à leur partie. La page reste réservée aux fondateurs. Ce lot aide à suivre ; il ne donne pas d'avis juridique.

## 1. Constats (code et captures de la v22.5)

| Constat | Vérifié |
|---|---|
| Rien ne suit les demandes reçues ni leur délai | Vrai : seuls existaient l'export et l'effacement d'une personne |
| Les durées de conservation sont à plusieurs endroits | Vrai : tickets fermés dans « Fermeture et satisfaction », pièces jointes dans l'e-mail, journaux dans la configuration du serveur, d'autres fixées dans le code |
| L'effacement ne montre pas ce qu'il va toucher | Faux en partie : la page donnait des nombres pour une identité, mais ne vérifiait pas qu'ils étaient encore vrais au moment du geste |
| Le registre des traitements ne se lit pas à l'écran | Vrai : seulement son nombre d'activités et son texte Markdown, sans historique ni ce qui manque |
| Deux fondateurs qui complètent le registre se recouvrent | Vrai |

## 2. Ce que font les autres

| Outil | Ce qu'on reprend |
|---|---|
| Freshservice | Une demande avec sa nature, son échéance et sa personne en charge |
| Jira SM | Des étapes à suivre dans l'ordre et un historique de ce qui a été fait |
| Zendesk | L'effacement confirmé après avoir vu ce qui part |
| GLPI | Des durées de conservation réglées au même endroit |

## 3. Ce qui est construit

1. **Registre des demandes** (`utils/privacyRequests.js`, `web/routes/privacy.js`, migration 241) : nature, reçue le, échéance d'un mois, prolongation motivée, identité vérifiée, personne en charge, étapes, réponse, preuve, historique. Ouverte à la main, depuis un ticket, depuis la fiche d'une personne, ou depuis l'espace client si l'espace l'allume.
2. **Alerte** : chaque matin, les fondateurs sont prévenus une fois avant l'échéance, puis une fois après. Une demande en retard paraît aussi dans « À régler » des réglages.
3. **Gestes** (`utils/memberData.js`) : le même export et le même effacement que la page d'une personne, sortis de la route pour être partagés. Aperçu identité par identité ; si les nombres ont changé, 409 et rien n'est effacé.
4. **Oubli** : tout effacement, d'où qu'il parte, retire aussi des demandes le nom et les textes. Les demandes terminées les perdent après 36 mois par défaut.
5. **Conservation** : les durées de l'espace, avec leur effet avant d'enregistrer ; celles de l'instance et celles fixées dans le code, en lecture seule.
6. **Registre des traitements** (migration 242) : lu sur la page, ce qui manque, ce qui a changé depuis le dernier téléchargement, historique, 409 si quelqu'un l'a complété entre-temps.
7. **Une seule page**, `/reglages/donnees-personnelles`, et quatre parties dans l'adresse.

## 4. Choix

- La personne en charge est un fondateur : eux seuls ouvrent la page.
- Une seule prolongation, refusée après l'échéance : elle se décide avant.
- « Réponse donnée » demande une identité vérifiée et un travail noté ; un refus demande un motif.
- Datick n'envoie rien à la personne. Seule une demande faite dans l'espace client peut y lire sa réponse.
- Le bouton d'export passe par la demande (POST) et inscrit « export préparé », pas « envoyé ».
- L'historique d'une demande ne contient jamais de donnée de la personne ; les alertes non plus.
- Les sauvegardes déjà faites gardent les données effacées jusqu'à leur remplacement : la page le dit.
- La durée des pièces jointes reste aussi réglable dans l'e-mail : c'est le même réglage.
- L'onglet « Mes données » apparaît quelques minutes après l'avoir allumé (liste des espaces gardée 5 minutes).
- Le texte du registre reste en français sur la page, comme dans le fichier.
- Dans l'espace d'essai, une demande ne peut pas être créée ; dans la démonstration, l'export et l'effacement sont coupés.

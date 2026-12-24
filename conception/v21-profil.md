# v21.2 — Mon profil et mes notifications

**État : fait (branche `profil/v21.2`).** Aucune migration. Aucune protection retirée : un code ou une identité redemandés le restent.

## 1. Constats

| Constat | Où |
|---|---|
| Quinze blocs à la suite, tous ouverts : activité, photo, signature, connexion, passkeys, double authentification, langue, absences, sessions | Réglages → Profil et connexion |
| Rien ne dit si le compte est bien protégé, ni combien de codes de secours il reste | Profil |
| Le mode vacances et deux réglages de notification sont au milieu du formulaire de la photo | Profil |
| Les notifications se règlent à deux endroits, et rien ne dit pourquoi l'une d'elles n'arrive pas (adresse non confirmée, navigateur non activé, heures calmes) | Profil, Notifications → Réglages |
| Pas d'essai : on attend une vraie notification pour savoir si tout marche | — |
| « Ne pas déranger » promet « aucun message privé Discord », mais une validation demandée, un rappel et une note basse en envoyaient un | `utils/approvals.js`, `ticketReminders.js`, `lowRating.js` |
| Un navigateur activé dans un espace paraît activé dans tous | Notifications du navigateur |
| Le nom de la personne n'apparaît pas dans sa carte | Profil |

## 2. Ce que font les autres

| Outil | Ce qu'on reprend |
|---|---|
| Freshservice | Les notifications par événement et par canal, sur une même page |
| Zendesk | Les appareils et la sécurité dans leur propre partie du profil |
| Jira SM | Un conseil de sécurité à la fois, avec le bouton qui le règle |
| GLPI | L'essai d'envoi depuis le réglage |

## 3. Lots

1. **Six parties, une à la fois**, chacune avec son adresse (`?partie=`) ; dans Sécurité et Notifications, un volet ouvert à la fois (`&volet=`).
2. **Sécurité du compte** (`GET /api/profile/security`) : ce qui manque, le plus urgent d'abord, et le bouton qui y mène. Des conseils : seul l'espace peut imposer.
3. **Notifications expliquées** (`GET /api/notifications/delivery`) : pour chaque événement, chaque moyen avec son état et la raison quand il n'arrive pas. La décision (`gate`, `utils/delivery.js`) est celle qui sert à l'envoi.
4. **Essai** (`POST /api/notifications/try`) : à soi seulement, par les mêmes portes ; le SMS n'est pas coché d'avance ; dix essais par dix minutes.
5. **Ne pas déranger** tient sa promesse pour les validations, rappels et notes basses : ils restent dans le centre.

## 4. Choix

- Les réglages de notification sont un seul composant, affiché dans le profil et dans Notifications → Réglages.
- Le navigateur suit le dashboard : un seul interrupteur pour les deux, comme à l'envoi.
- Les quatre cartes du mois restent en résumé ; le calendrier, les derniers tickets et les totaux sont sur « Mon activité » (v21.0), où mène un lien.
- Les anciennes adresses (`/profile`, `?2fa=required`, `?email=`, `?link=`, `?slack=`) ouvrent la bonne partie.

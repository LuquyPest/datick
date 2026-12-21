# Politique de sécurité

## Signaler une vulnérabilité

Merci de **ne pas ouvrir d'issue publique** pour une faille de sécurité.

Utilise plutôt le signalement privé de GitHub :
**Security → Report a vulnerability** sur ce dépôt.

Indique si possible :
- la partie concernée (bot Discord, API, dashboard) ;
- les étapes pour reproduire ;
- l'impact estimé.

Une réponse est apportée dès que possible, et le correctif est publié avant toute divulgation.

## Versions prises en charge

Seule la dernière version publiée ([Releases](https://github.com/LuquyPest/datick/releases), image `latest`) reçoit des correctifs de sécurité. Mets à jour avec `docker compose pull && docker compose up -d` (voir [Mises à jour](https://docs.bot.daryu.xyz/guide/mise-a-jour)).

## Exigences et mécanismes (pour les contributeurs)

Ce qui suit décrit les règles que le code doit respecter ; l'état détaillé et les écarts connus sont dans [AUDIT.md](https://github.com/LuquyPest/datick/blob/main/AUDIT.md), section 3.15.

- **Isolation** : une base MariaDB par espace ; une route n'accède qu'à `req.guildDb`. Un jeton public porte l'identifiant de son espace et n'est vérifié que dans sa base. Les clés Redis sont préfixées par l'espace. La suite d'intégration attaque toutes les routes (lues dans `web/server.js`, plus de 800) depuis un espace vers un autre rempli de témoins, et vérifie qu'aucune réponse n'en contient et que rien n'y change (ROADMAP 4.3).
- **Visibilité** : toute lecture d'un ticket, toute recherche, tout export et tout événement temps réel lié à un ticket passent par `visibilityFilter` ou `canUserSeeTicket` (`utils/gradePermissions.js`). Refus par défaut.
- **Écritures** : l'en-tête `X-Requested-With: XMLHttpRequest` est exigé (CSRF) ; les champs acceptés sont listés explicitement (pas d'affectation en masse du corps de la requête).
- **Requêtes sortantes** vers une adresse fournie par un utilisateur : uniquement par `utils/webhookEmitter.js` (`safePostJson`, `safeFetch` quand la réponse est lue, `resolveAndPin`) — adresses privées refusées, DNS épinglé.
- **Fichiers** : analysés par ClamAV quand il est branché ; servis en `Content-Disposition: attachment`, `X-Content-Type-Options: nosniff`, `Content-Security-Policy: sandbox`.
- **Secrets** : chiffrés au repos (`utils/secretBox.js`), jamais renvoyés par l'API ni écrits dans les journaux ; les tests génèrent leurs mots de passe au hasard.
- **E-mail** : un message n'entre dans un ticket existant qu'avec le jeton HMAC du ticket **et** l'adresse du demandeur (ou d'une personne en copie) ; jamais sur le seul numéro dans l'objet.
- **Identités** : un compte externe est lié par (fournisseur, sujet) ; un fournisseur d'organisation n'est cru que pour ses domaines, jamais pour une messagerie publique ; il ne rattache un compte existant par son adresse (connexion ou SCIM) que sur un domaine prouvé par DNS TXT, et jamais celui d'un fondateur d'espace ni du propriétaire de l'instance.

# Sécurité

Le projet a fait l'objet de plusieurs audits, dont un audit OWASP Top 10, tous corrigés. Une faille ? Signale-la en privé : [Signaler une faille](./signaler-une-faille).

## Comptes et sessions

| | |
|---|---|
| **Comptes** | Un compte par personne, créé à sa première connexion et désactivable ; **Profil → Sécurité** liste ses moyens de connexion |
| **Connexion** | Discord OAuth2, avec vérification de l'état (anti-CSRF du retour OAuth) ; adresse e-mail et mot de passe (voir ci-dessous) ; Google, Microsoft ou OpenID Connect ([moyens de connexion](./instance#moyens-de-connexion)) |
| **Annuaire LDAP / AD** | LDAPS ou StartTLS seulement, certificat du serveur vérifié (autorité système ou fournie) ; mot de passe vérifié par l'annuaire (liaison sous l'identité de la personne), jamais gardé ; mot de passe vide refusé (pas de liaison anonyme) ; valeurs échappées dans les filtres (RFC 4515) ; même réponse pour un identifiant inconnu et un mauvais mot de passe, 10 échecs en 15 minutes bloquent l'identifiant ; aucun compte créé à la connexion |
| **OpenID Connect** | Flux *authorization code* avec `state`, `nonce` et PKCE (S256) ; jeton d'identité reçu directement du fournisseur, émetteur, application, expiration et nonce vérifiés ; liaison automatique à un compte seulement sur une adresse e-mail **vérifiée** par le fournisseur ; aucun compte créé à la connexion |
| **Mots de passe** | Hachés avec scrypt (sel par compte), 10 caractères au moins ; 10 échecs en 15 minutes bloquent la connexion par mot de passe du compte (les adresses d'où la personne se connecte d'habitude ont leur propre compte : les essais d'un autre ne la bloquent pas) ; même réponse et même temps de calcul que l'adresse existe ou non ; 2FA du compte appliquée |
| **Sessions** | Cookie `Secure`, `HttpOnly`, `SameSite=Lax`, stockées dans Redis, régénérées à chaque changement de droits, révocables depuis le profil, qui montre l'appareil et la dernière activité de chacune |
| **Confirmation d'identité** | Mot de passe, code 2FA ou passkey demandé de nouveau avant les réglages les plus sensibles (clés d'API, rôles, sauvegarde et import de l'espace, moyens de connexion, réglages de l'instance qui touchent aux accès) ; valable 15 minutes. Un compte qui n'a ni mot de passe ni 2FA (connexion par Discord ou un fournisseur) n'est jamais bloqué |
| **2FA** | TOTP avec codes de secours, code jamais accepté deux fois, imposable aux fondateurs ou à tout le staff (**Réglages → Connexion et sécurité**), quel que soit le moyen de connexion (y compris un fournisseur d'organisation) |
| **Passkeys** | WebAuthn (v11) : connexion sans mot de passe, ou second facteur à la place du code ; origine et compteur de signature vérifiés ; une passkey qui ne vérifie pas la personne ne dispense pas du code TOTP |
| **Antivirus** | ClamAV, s'il est branché, analyse tous les fichiers : gardés, envoyés par le staff (dashboard, API) et relayés depuis Discord (v11) |
| **Nouvel appareil** | MP au titulaire du compte : appareil, adresse IP, date |
| **Connexions** (menu) | Ce qui est inhabituel est dit : échecs répétés, connexion abandonnée au code, nouvel appareil. Chacun voit les siennes ; un fondateur, celles des membres de son espace |
| **Inactivité** | Déconnexion automatique réglable, vérifiée aussi côté serveur, avec une durée **propre aux fondateurs** (v11) |
| **Limites** | 20 tentatives de connexion par 15 minutes et par adresse, 200 requêtes par minute sur l'API, anti-flood des MP |

## Se connecter sans Discord

Un compte peut aussi se connecter avec une **adresse e-mail et un mot de passe**, depuis **Profil → Sécurité** :

1. **Adresse e-mail** : saisis-la, puis ouvre le lien de confirmation reçu (valable 24 heures, une seule fois).
2. **Mot de passe** : 10 caractères au moins. Le changer ferme tes autres sessions ; changer d'adresse le retire.
3. Sur la page de connexion, **Adresse e-mail** et **Mot de passe** sous le bouton Discord. **Mot de passe oublié ?** envoie un lien valable 30 minutes ; l'utiliser ferme toutes les sessions du compte.

Ces e-mails partent par l'[e-mail de l'instance](./instance#e-mail-de-l-instance), à configurer d'abord. On ne peut retirer le mot de passe, ni délier un fournisseur, que s'il reste un autre moyen de connexion activé sur l'instance. Google, Microsoft et OpenID Connect se relient depuis la même page (**Relier**), si le propriétaire les a activés.

## Lecture hors ligne

Depuis la v15.0, un espace peut permettre à son équipe de relire ses derniers tickets sans réseau (**Réglages → Connexion et sécurité**, interdite par défaut). Chacun l'active ensuite dans son **Profil**, pour l'appareil qu'il utilise.

![Un ticket relu sans réseau sur la page « Pas de connexion »](/images/hors-ligne.png)

- **Ce qui est gardé**, dans le navigateur de l'appareil : l'objet, le demandeur et le texte des messages des 30 derniers tickets ouverts, notes internes comprises, 7 jours au plus.
- **Ce qui ne l'est jamais** : les fichiers, les tickets confidentiels ou réservés à un grade, les tickets anonymisés.
- **Quand c'est effacé** : à la déconnexion, quand un autre compte se connecte, quand la case est décochée. Si la session est fermée à distance ou si l'espace retire la permission, c'est au retour du réseau, à la prochaine ouverture du dashboard.

Ces textes ne sont pas chiffrés par Datick : ils sont protégés comme le reste de l'appareil. Ne permets cette option que si les appareils de l'équipe ont un verrouillage et un disque chiffré.

## Accès aux données

| | |
|---|---|
| **Contrôle d'accès** | Permissions de grade et visibilité vérifiées côté serveur, partout : API, temps réel, push, commandes Discord, salons |
| **Isolation** | Une base de données par serveur Discord ; rien ne déborde d'un serveur à l'autre. Vérifié à chaque version : toutes les routes du serveur web (plus de 800) sont appelées par le fondateur, le support, un membre, une clé d'API et une personne non connectée d'un espace, avec l'identifiant d'un autre espace dans l'adresse, les paramètres, le corps et les en-têtes ; aucune réponse ne doit contenir une donnée de l'autre espace, et rien ne doit y changer. Les écritures sont rejouées avec les corps valides envoyés par le reste des tests, tournés vers l'autre espace |
| **Tickets confidentiels** | Visibles des seuls fondateurs ; chaque consultation est inscrite au journal |
| **Instance** | Réservée au propriétaire de l'application Discord, vérifié à chaque requête, jamais accessible depuis la démonstration |
| **Secrets dans les tickets** | Mots de passe, clés et numéros de carte reconnus dans les messages, signalés ou masqués dès la réception ; partage par lien à usage unique ([détail](./tickets#secrets-mots-de-passe-cles-cartes)) |
| **Espace membre et invités** | Sessions séparées, sans aucun droit sur le dashboard, limitées à leurs propres tickets |
| **Allowlist IP** | Par serveur (IPv4, IPv6, plages CIDR) |
| **Journal** | Chaque action du dashboard, de Discord, de l'API et de l'instance, avec son auteur. Les filtres (personne par son nom, catégorie, ticket, dates) restent dans l'adresse de la page, et l'export CSV les suit |

### Lire le journal d'un espace

**Journal** liste ce que chacun a fait, en phrases. Quatre vues rapides vont droit au but (v20.4) : **Accès et droits**, **Suppressions**, **Exports, imports et sauvegardes**, **Ce qui a échoué**. La vue et les filtres restent dans l'adresse, et l'export CSV les suit. Une ligne mène à ce dont elle parle quand la page existe encore.

### Un journal qui montre s'il a été modifié

Chaque ligne du **journal d'activité** d'un espace est liée à la précédente par une empreinte, et la fin de la chaîne est signée avec une clé dérivée de la clé de chiffrement, qui n'est pas dans la base. Une ligne changée, supprimée ou déplacée directement dans la base ne l'empêche pas, mais **se voit** : à la vérification de chaque nuit (les fondateurs reçoivent une notification, une seule fois) ou quand tu cliques sur **Vérifier maintenant** (**Journal → Intégrité**).

- **Ce que Datick efface lui-même reste valide.** L'effacement des données d'un membre (RGPD), l'anonymisation des tickets et la durée de conservation du journal retirent vraiment les données et laissent une marque signée. Le reste de la chaîne se vérifie toujours.
- **Preuve à garder ailleurs** : un petit fichier signé, sans donnée du journal, qui fixe son état du jour. Garde-le hors du serveur ; **Comparer une preuve** dit plus tard si ce que le journal contenait alors a changé. Avec un [SIEM](./instance#journal-vers-un-siem), la fin de chaîne de chaque espace intact y est aussi envoyée chaque jour (événement `audit_anchor`).
- **Redémarrer la chaîne** (fondateurs, seulement si elle est rompue) : une nouvelle chaîne commence sur le journal tel qu'il est ; l'explication et ce qui a été trouvé y sont inscrits.
- **Restaurer une sauvegarde** garde la chaîne si elle est intacte, et en commence une nouvelle sinon.

Ses limites :

- Les lignes écrites avant la v12 sont scellées telles qu'elles étaient à la mise à jour : rien ne garantit ce qui s'est passé avant.
- Une ligne est scellée environ une seconde après l'action (une minute au plus si le serveur redémarre à ce moment). Changée avant, elle est scellée déjà changée.
- Une ligne **ajoutée** directement dans la base est en général scellée comme les autres : la chaîne protège ce qui est écrit, elle ne dit pas qui l'a écrit.
- Quelqu'un qui a **à la fois** la base et la clé de chiffrement (un administrateur du serveur) peut refaire toute la chaîne. Seuls une preuve ou un SIEM hors du serveur le montrent.
- Le journal de l'instance n'est pas chaîné.

## Application web

| | |
|---|---|
| **En-têtes** | Content-Security-Policy stricte (aucun script en ligne, aucune page dans le cadre d'un autre site : `frame-ancestors 'self'`, sauf le widget, limité aux sites déclarés), HSTS, `X-Frame-Options`, `Referrer-Policy: no-referrer`, `Permissions-Policy` |
| **CSRF** | Toute modification exige l'en-tête `X-Requested-With` |
| **Injection SQL** | Requêtes paramétrées partout, noms de colonnes dynamiques tirés de listes blanches |
| **SSRF** | Webhooks, manifestes d'extension, GitLab et Jira, serveurs des tickets par e-mail : résolution DNS, blocage des adresses privées et internes, adresse épinglée ; ports IMAP/SMTP standard uniquement |
| **Tickets par e-mail** | Une réponse n'entre dans un ticket qu'avec le jeton du sujet **et** depuis l'adresse qui l'a ouvert ; réponses automatiques ignorées ; 10 e-mails par heure et par expéditeur, 60 nouveaux tickets par heure et par serveur ; mots de passe IMAP/SMTP chiffrés |
| **Métriques** | `/metrics` absent tant que le propriétaire ne l'active pas, puis protégé par un jeton dont seule l'empreinte est gardée ; aucun nom ni sujet |
| **Adresse IP** | `X-Forwarded-For` n'est cru que venant du reverse proxy lui-même |
| **Pièces jointes** | Relais limité aux liens Discord et aux utilisateurs connectés ; celles des e-mails servies seulement au staff qui voit le ticket, en téléchargement (`nosniff`, sandbox), sous un nom aléatoire, types exécutables refusés d'après leur contenu et pas seulement leur nom |

## Données et infrastructure

| | |
|---|---|
| **Chiffrement** | Secrets 2FA, mots de passe des boîtes e-mail, secrets des services reliés et des tickets, transcripts en AES-256-GCM, sauvegardes chiffrées (AES-256 + HMAC) |
| **Secrets** | Dans le `.env` (privé), jamais en ligne de commande ni dans le dépôt |
| **Docker** | Image minimale (Alpine et Node.js seuls, sans npm ni gestionnaire de paquets JavaScript), bot en utilisateur non root, `no-new-privileges`, aucune capacité Linux ; MariaDB et Redis sur le réseau interne seulement, Redis protégé par mot de passe ; compte `botuser` limité aux bases du bot. Le service facultatif de mise à jour est le seul à accéder à Docker, et n'exécute rien de ce que le bot lui envoie ; le bot ne lit jamais les archives de sauvegarde : une restauration est faite par le service de sauvegarde, sur une demande au format vérifié |
| **Dépendances** | `npm audit` à chaque pull request, mises à jour Dependabot testées par la CI (tests, build du dashboard, du site et de l'image ; les mineures sont fusionnées seules quand tout est vert), actions GitHub épinglées par empreinte |

### Analyse automatique et inventaire des composants

- **Code** : CodeQL lit tout le code du serveur, du dashboard et des workflows une fois par semaine.
- **Image** : l'image publiée est analysée chaque semaine (Grype), car une faille peut y apparaître sans aucun changement de notre part. Une nouvelle image n'est pas publiée si elle contient une vulnérabilité élevée ou critique **qui a un correctif** ; les exceptions acceptées sont dans `.grype.yaml`, avec leur raison.
- **Inventaire (SBOM)** : à partir de la v12, chaque release porte la liste de ses composants au format SPDX : un fichier par architecture pour l'image, un pour le dashboard. Pour savoir si tu es concerné par une faille :

```bash
grype sbom:datick-v12.0.0-amd64.spdx.json
```

L'inventaire est aussi attaché à l'image :

```bash
docker buildx imagetools inspect ghcr.io/luquypest/datick:latest --format '{{ json .SBOM }}'
```

## Rotation de la clé de chiffrement

Pour changer `ENCRYPTION_KEY` sans rien rendre illisible :

1. Génère une clé : `docker compose exec bot node scripts/rotate-encryption-key.js --generate`
2. Mets la nouvelle clé dans `ENCRYPTION_KEY` et l'ancienne dans `dashboard.previousEncryptionKeys` d'un [`config.json`](./configuration#reglages-rares-config-json), puis redémarre le bot.
3. Rechiffre tout : `docker compose exec bot node scripts/rotate-encryption-key.js` (rapport par table, relançable sans risque). Depuis la v12, il couvre toutes les valeurs chiffrées : boîtes e-mail, connexions, SMS, LDAP, SIEM, CRM, suivi de développement, sauvegarde externe, secrets des tickets. Les signatures des journaux sont refaites aussi : si l'ancienne clé est retirée avant, la vérification signale une signature invalide.
4. Vérifie que le rapport n'indique aucun échec (`failed` à 0 partout), puis retire l'ancienne clé et redémarre.

::: warning Rotation faite avant la v12
Le script oubliait plusieurs réglages (SMS, LDAP, SIEM, SAML, CRM, suivi de développement, chat, sauvegarde externe, SSO des organisations). Si tu as déjà changé de clé, remets l'ancienne dans `previousEncryptionKeys`, relance le script, puis retire-la. Sans l'ancienne clé, saisis à nouveau ces secrets dans les réglages.
:::

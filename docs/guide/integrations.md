# Intégrations

## Vue d'ensemble des branchements

**Réglages → Autres outils → Vue d'ensemble** (v20.3, fondateurs) : tout ce qui est branché sur l'espace, au même endroit, avec son **état réel** et la date du dernier échange.

| État | Ce que ça veut dire |
|---|---|
| **Fonctionne** | Le dernier échange est passé |
| **À regarder** | Ça marche, mais quelque chose attend : quarantaine, livraisons en attente, clé qui expire bientôt, un appel refusé |
| **En échec** | Le dernier échange a échoué, ou la boîte n'est plus lue depuis une heure |
| **Aucun échange encore** | En service, mais rien n'est encore passé |
| **En pause** | Réglé, pas en service |

Ce qui est en échec ou à regarder est en haut, avec la raison en clair et **Réparer**, qui ouvre la bonne étape de la bonne page.

**Brancher étape par étape.** E-mail, messageries, SMS, téléphonie, widget, Slack, Teams, Jira, GitHub, GitLab, CRM et supervision s'ouvrent une étape à la fois : préparer chez le service, coller les clés, vérifier, mettre en service, donner l'adresse. Les clés sont chiffrées à l'enregistrement et ne reviennent jamais dans la page.

**Vérifier sans rien envoyer.** **Vérifier** lit le compte avec les clés enregistrées : aucun message, appel ni issue ne part. Une alerte de supervision ou un appel de ton standard se collent en JSON : Datick dit ce qui se passerait, sans ouvrir de ticket. Une extension montre ce qu'elle demande avant d'être installée. Deux essais ont un effet, et le disent : le message d'essai de Slack et Teams, publié dans le canal, et l'alerte de test, qui ouvre un ticket. Une passerelle SMS HTTP ne se vérifie qu'en envoyant un SMS.

**Réglages → Autres outils → Échanges** : ce que Datick a reçu et envoyé pendant 30 jours, par branchement, sens, résultat ou numéro de ticket. Un échec dit sa raison et comment le réparer. Ni le texte des messages, ni les adresses, ni les numéros, ni les clés n'y sont écrits. Le même échec répété dans l'heure tient sur une ligne, avec son nombre.

## Panels Discord

**Panels** (fondateurs) : publie dans un salon un message avec des **boutons** ou une **liste déroulante** (v16.2) pour ouvrir un ticket sans passer par les MP. Embed personnalisable (titre, description, couleur, image), jusqu'à 25 choix avec libellé, emoji, style et sujet, et un formulaire facultatif ouvert au clic.

![La page d'un panel, avec son aperçu](/images/panel.png)

La liste des panels dit lesquels sont publiés, dans quel salon, et lesquels ont été **modifiés depuis la publication**. Chaque panel a sa page : réglages à gauche, aperçu à droite, et sous chaque bouton ce que fait un clic, avec un lien vers son formulaire. **Enregistrer** met à jour le message déjà publié ; si c'est impossible (message supprimé, droits du bot), Datick le dit. **Copier** crée un panel identique, non publié. Supprimer le panel retire le message.

## Formulaires d'ouverture

**Réglages → Formulaires** : les questions posées avant l'ouverture d'un ticket, par un bouton de panel, en message privé et dans l'espace membre.

![La page d'un formulaire, essayé dans la fenêtre Discord](/images/formulaire.png)

- **Types de questions** (v16.2) : texte court ou long, nombre, date, adresse e-mail, téléphone, case à cocher, liste, un ou plusieurs choix, fichier, texte d'explication. Un formulaire a 5 champs au plus : c'est ce que contient une fenêtre Discord. Les types que Discord n'a pas restent visibles dans la liste, avec la raison, sans pouvoir être choisis.
- **Sujet associé** : le formulaire est posé à qui choisit ce sujet, ou pour tous les sujets qui n'en ont pas. **Utilisé par** liste les boutons de panel qui l'ouvrent.
- **Essayer** : remplis l'aperçu, comme sur Discord ou dans l'espace membre. Datick vérifie les réponses et montre le début du ticket, sans rien ouvrir ni envoyer.
- Sur Discord, une réponse refusée (nombre, date, adresse…) est expliquée et la fenêtre se rouvre avec ce qui était déjà écrit.

Pour un formulaire plus long, avec des étapes et des conditions, utilise le [catalogue de services](./espace-membre#le-catalogue-de-services) sur le site.

## API publique

::: tip Exemples prêts à copier
Scripts Python, JavaScript, PowerShell et cURL, Zapier, Make, n8n, Power Automate et réception des webhooks : [Exemples d'intégration](./exemples-api).
:::

Activable par espace (**Réglages → Extensions et webhooks → Webhooks et API**), avec des **clés API** (page **Clés API**) créées par les fondateurs : permissions au choix, durée de vie au choix (voir plus bas). Seule une empreinte de la clé est conservée. Les mêmes clés servent pour les deux versions. Un champ personnalisé ou une pièce jointe restreints (voir [Champs et pièces jointes restreints](./tickets#champs-et-pieces-jointes-restreints)) ne sont lus et écrits qu'avec la permission `read_restricted`.

**v3** (recommandée : la v2 plus l'écriture) — toutes les routes de la v2 sous `/api/v3/…`, et :

| Méthode | Route | Permission |
|---|---|---|
| `POST` | `/api/v3/tickets` — ouvrir un ticket au nom d'une adresse e-mail (`requester`, `subject`, `message`, `priority`, `tags`, `cc`, `fields`, `notify`) | `create_tickets` |
| `POST` | `/api/v3/tickets/:id/reply` — répondre au demandeur par son canal (`message`, `anonymous` ; un fichier en multipart, champ `file`) | `reply_tickets` |
| `POST` | `/api/v3/tickets/:id/notes` — note interne | `reply_tickets` |
| `PATCH` | `/api/v3/tickets/:id` — `priority`, `stage`, `team_id`, `assignees_add` / `_remove`, `tags_add` / `_remove`, `fields`, `cc_add` / `_remove` | `update_tickets` |
| `POST` / `DELETE` | `/api/v3/tickets/:id/links` (`ticket_id`, `relation` : `related`, `duplicate_of`, `has_duplicate`, `blocks`, `blocked_by`, `child`, `parent`) et `/api/v3/tickets/:id/links/:other` — lier, délier ; chaque ticket renvoie ses `links` | `update_tickets` |
| `GET` / `PUT` | `/api/v3/assets` (filtres `type`, `status`, `serial`, `q` ; `PUT` crée ou met à jour l'élément de même `serial`) et `/api/v3/assets/:id` — le [parc](./tickets#le-parc), s'il est activé | `read_assets` / `write_assets` |
| `GET` / `POST` / `PATCH` | `/api/v3/object-types`, `/api/v3/objects` (filtres `type_id`, `q`, `contact_id`, `organization_id`, `ticket_id`) et `/api/v3/objects/:id` — les [objets personnalisés](./tickets#les-objets-personnalises) ; un type réservé à des grades demande aussi `read_restricted` | `read_objects` / `write_objects` |
| `GET` / `POST` / `PATCH` | `/api/v3/organizations` (filtres `q`, `domain`, `offset`) et `/api/v3/organizations/:id` — `name`, `parent_id`, `team_id`, `manager_id`, `domains`, `fields`, `notes` | `read_contacts` / `write_contacts` |
| `POST` / `PATCH` | `/api/v3/contacts` (`email`, `name`, `organization_id` ; une adresse déjà connue renvoie sa fiche) et `/api/v3/contacts/:id` | `write_contacts` |
| `GET` / `POST` / `PATCH` | `/api/v3/articles` (filtres `q`, `status`, `visibility`, `lang`) et `/api/v3/articles/:id` — `title`, `content` (Markdown), `category`, `visibility`, `status`… Un article créé est un **brouillon** sauf demande contraire ; si l'espace valide ses articles, ce que publie une clé attend un valideur | `read_articles` / `write_articles` |
| `GET` / `POST` / `PATCH` | `/api/v3/problems` (filtre `status`), `/api/v3/problems/:id`, `POST …/:id/tickets` (rattacher un ticket), `POST …/:id/resolve` — les [problèmes](./problemes) | `read_itsm` / `write_itsm` |
| `GET` / `POST` / `PATCH` | `/api/v3/changes` (filtre `status`), `/api/v3/changes/:id`, `POST …/:id/status` — les changements. Une clé demande les validations et mène le changement, elle ne **valide jamais** | `read_itsm` / `write_itsm` |
| `GET` / `POST` | `/api/v3/loans` (`view`, `asset_id`), `POST …/:id/status` (`hand_over`, `extend`, `return`, `cancel`) — les prêts de matériel | `read_itsm` / `write_itsm` |
| `GET` / `POST` / `PATCH` | `/api/v3/contracts` (filtre `organization_id`), `/api/v3/contracts/:id` — les contrats des organisations, avec ce qui en est consommé | `read_itsm` / `write_itsm` |
| `GET` / `POST` / `DELETE` | `/api/v3/hooks` et `/api/v3/hooks/:id` — `event`, `url` : voir [Abonnements par l'API](#abonnements-par-l-api) | `manage_hooks` et `read_tickets` |

Une clé agit **à son nom** (« API · nom de la clé ») : chaque action est au journal, source *API*, et ne compte jamais comme un membre du staff dans les statistiques. Une modification est **vérifiée en entier avant d'écrire** : une erreur ne change rien. L'en-tête `Idempotency-Key` sur `POST /tickets` renvoie le même ticket si la requête est rejouée (24 h), même pendant que la première est encore en cours : pratique pour un outil qui réessaie. Écritures : 120 par minute et par clé ; au-delà, réponse 429 avec l'en-tête `Retry-After`. Les tickets confidentiels n'existent pas pour une clé.

**v2** :

| Méthode | Route | Permission |
|---|---|---|
| `GET` | `/api/v2/space` (l'espace de la clé et ses permissions) | toute clé |
| `GET` | `/api/v2/tickets?status=open\|closed&contact_id=&limit=&cursor=` | `read_tickets` |
| `GET` | `/api/v2/tickets/:id` (ticket, messages, pièces jointes) | `read_tickets` |
| `GET` | `/api/v2/tickets/:id/attachments/:fileId` (téléchargement) | `read_tickets` |
| `POST` | `/api/v2/tickets/:id/close` | `close_tickets` |
| `GET` | `/api/v2/contacts?q=&limit=&cursor=` | `read_contacts` |
| `GET` | `/api/v2/contacts/:id` | `read_contacts` |
| `GET` | `/api/v2/stats` | `read_stats` |

Les listes répondent `{ "data": [...], "next_cursor": "…" }` : repasse `next_cursor` en `?cursor=` pour la page suivante, `null` à la fin (100 éléments par page au plus, 50 par défaut). Un ticket donne son demandeur avec son type (`owner.kind` : `discord`, `email` ou `web`), sa fiche contact (`contact_id`), son étape et ses tags. Les contacts exposent leurs identités, jamais les notes internes du staff ; la permission `read_contacts` est à cocher à part.

**v1**, maintenue sans changement :

| Méthode | Route | Permission |
|---|---|---|
| `GET` | `/api/v1/tickets?status=open\|closed&page=1` | `read_tickets` |
| `GET` | `/api/v1/tickets/:id` (ticket et messages) | `read_tickets` |
| `POST` | `/api/v1/tickets/:id/close` | `close_tickets` |
| `GET` | `/api/v1/stats` | `read_stats` |

La clé s'envoie dans l'en-tête `Authorization: Bearer <clé>`. La description **OpenAPI 3** est publique sur `/api/v3/openapi.json`, `/api/v2/openapi.json` et `/api/v1/openapi.json`, et la page **Documentation API** du dashboard l'affiche avec un exemple en cURL, Python, JavaScript et PowerShell et une réponse type pour chaque route. Les tickets confidentiels ne sont jamais accessibles par l'API.

### Durée de vie, rotation et comptes de service

**Réglages → Clés API** liste les clés, celles en service d'abord. Chaque clé a sa page : ce qu'elle peut faire, son activité, et à droite sa date de fin, son dernier appel et ses adresses autorisées. Les droits y sont écrits en clair, rangés par domaine, et se changent **sans refaire la clé**. Une clé d'un compte de service ou d'une extension prend ses droits de là.

![La page d'une clé API : ses droits en clair, son dernier appel et sa date de fin](/images/cle-api.png)

- **Durée de vie** : 30, 90 ou 180 jours, un an, une date précise, ou sans expiration. Un fondateur peut imposer une **durée maximale** à l'espace (page **Clés API**, sous la liste) : une nouvelle clé doit alors expirer avant cette limite. Les fondateurs, et la personne responsable s'il s'agit d'un compte de service, reçoivent une alerte dans le centre de notifications **14 jours puis 1 jour** avant l'expiration, une seule fois à chaque étape.
- **Rotation** : le bouton **Renouveler**, sur la page de la clé, donne un nouveau secret, affiché une seule fois. L'ancien reste accepté pendant un **délai de transition** au choix (aucun, 1 heure, 24 heures, 3 ou 7 jours), le temps de mettre à jour l'outil qui l'utilise ; chaque réponse faite avec l'ancien porte l'en-tête `X-Datick-Key-Rotated: true`. **Arrêter maintenant** coupe l'ancien avant la fin du délai. La clé garde son nom, ses permissions et sa date d'expiration. La clé d'une [extension](#extensions) tourne avec son extension, pas ici.
- **Adresses IP autorisées** : une clé peut être limitée à des adresses (`203.0.113.7`) ou à des plages (`198.51.100.0/24`), 20 au plus, IPv4 ou IPv6. Ailleurs, elle répond 403. La liste se change à tout moment, sans nouvelle clé ; vide, la clé marche depuis n'importe où.
- **Comptes de service** : une identité pour une application (CRM, supervision…), avec un nom, une **personne responsable** du staff et ses propres permissions. Ses clés prennent ses permissions (les changer change celles de toutes ses clés) et agissent sous son nom (« Service · nom du compte ») dans le journal. **Désactiver** le compte refuse toutes ses clés d'un coup, le réactiver les rétablit ; le supprimer les révoque. Si la personne responsable quitte le staff, la page le signale.
- La page montre pour chaque clé sa dernière utilisation et l'adresse IP d'où elle venait. Une clé révoquée garde la date et l'auteur de la révocation. Création, renommage, droits, rotation, révocation et changements des comptes de service sont au journal d'audit.

### Power BI, Excel et Metabase

Les outils de rapports lisent les données de l'espace **sans pouvoir rien changer**. Crée une clé d'API avec la seule permission **Données pour Power BI, Excel et Metabase** (page **Clés API**) : elle n'ouvre rien d'autre, et aucune autre clé n'ouvre ces données.

**Power BI, Excel** : **Obtenir les données → Flux OData**, l'adresse `https://ton-domaine/api/odata/`, puis l'authentification **De base** : n'importe quel nom d'utilisateur, et la clé comme mot de passe. Choisis ensuite les tables, et relie-les par leurs identifiants (`tickets.team_id` avec `teams.id`, par exemple).

| Table | Contenu |
|---|---|
| `tickets` | état, étape, priorité, type, sujet, canal, équipe, organisation, première personne attribuée, dates, échéances SLA, durées en minutes, note, temps passé |
| `ticket_tags`, `ticket_fields` | tags et champs personnalisés de chaque ticket |
| `ratings`, `time_entries` | notes reçues, temps passé |
| `staff`, `teams`, `organizations` | les noms, pour les regroupements |
| `problems`, `changes` | problèmes et changements |

Le flux ne donne **jamais** : un message, un fichier, le nom ou l'adresse d'un demandeur, un ticket confidentiel, de la corbeille ou fusionné dans un autre, ni un champ réservé à une partie du staff. Un champ personnalisé peut contenir ce que tes membres y écrivent : regarde les tiens avant de partager un rapport.

Les options courantes d'OData sont prises en charge (`$select`, `$filter`, `$orderby`, `$top`, `$skip`, `$count`), avec 5 000 lignes par page. `https://ton-domaine/api/odata/tickets?$format=csv` donne un fichier CSV.

**Metabase, Grafana, Superset** lisent du SQL. Un script, lancé par l'administrateur du serveur, écrit de quoi créer une base à part, avec des vues sur ces mêmes tables et un utilisateur en lecture seule. Relis le fichier, puis applique-le :

```bash
docker compose exec -T bot node scripts/bi-views.js <identifiant de l'espace> > bi.sql
docker compose exec -T db sh -c 'mariadb -uroot -p"$MARIADB_ROOT_PASSWORD"' < bi.sql
```

Le nom de la base, l'utilisateur et le mot de passe sont au début du fichier : garde-le en lieu sûr ou supprime-le. Metabase doit pouvoir joindre la base de données : place-le sur le **même réseau Docker** plutôt que d'ouvrir le port de la base sur Internet. Relance le script après une mise à jour qui ajoute des colonnes ; le mot de passe change, sauf si tu en donnes un en deuxième argument.

## Webhooks sortants

**Réglages → Extensions et webhooks** : une adresse HTTPS prévenue des événements cochés. Par défaut : ouverture, fermeture et prise en charge d'un ticket. Aucune case cochée : `ticket_open`, `ticket_close`, `ticket_claim`, `ticket_note` et `ticket_priority` ; les autres se choisissent.

| Événement | Quand | Contenu propre à l'événement |
|---|---|---|
| `ticket_open`, `ticket_close`, `ticket_claim` | Ticket ouvert, fermé, pris en charge | |
| `ticket_note` | Note interne écrite par un membre du staff (dashboard, `/note`) ou par l'API | `noteId`, `author`, `via` (`dashboard`, `discord` ou `api`) ; **jamais le texte** |
| `ticket_priority` | Priorité changée, à la main, par une règle ou par l'API | `from`, `to`, `changedBy` ; `fromLevel` et `toLevel` si elle vient de la matrice impact × urgence |
| `ticket_message`, `ticket_reply` | Message du demandeur, réponse du staff | `by` ; **jamais le texte** |
| `ticket_stage`, `ticket_team`, `ticket_unassign`, `ticket_tags` | Étape ou équipe changée, personne retirée, tag ajouté ou retiré | `by`, et `from` / `to`, `team`, ou `change` (`added`, `removed`) et `tagId` |
| `ticket_resolve`, `ticket_reopen`, `ticket_rating` | Solution proposée, ticket rouvert, note reçue | `by`, `rating` |
| `ticket_merge` | Tickets fusionnés (un appel pour chacun des deux) | `from`, `into` |
| `problem_open`, `problem_resolve` | Problème créé, résolu | `problemId`, `title` à la création |
| `change_status` | Changement qui avance | `changeId`, `from`, `to` |
| `asset_loan` | Prêt réservé, remis, prolongé, rendu, annulé, bientôt fini ou en retard | `assetId`, `loanId`, `step` |
| `contract_alert` | Contrat bientôt consommé ou bientôt fini | `organizationId`, `contractId` |
| `rule_applied` | Action « Webhook » d'une règle | Toujours envoyé : c'est la règle qui le demande |

Une intégration qui écrit des notes par l'API recevrait aussi les siennes : ignore `ticket_note` quand `via` vaut `api`, pour ne pas te répondre sans fin.

- En-tête `X-TicketBot-Event`, et signature `X-TicketBot-Signature-256` (HMAC-SHA256 du corps) si un secret est défini.
- Adresses privées et internes refusées (protection anti-SSRF), délai de 5 secondes.
- Ticket confidentiel : seulement `{ ticketId, confidential: true }`.

**Livraisons (v12)** : chaque appel, au webhook de l'espace comme à ceux des [extensions](#extensions), est enregistré avec sa réponse. Sans réponse `2xx` (erreur, délai dépassé), il est **renvoyé seul** après 1 min, 5 min, 15 min, 1 h, 3 h, 6 h, 12 h et 24 h, puis **abandonné** ; une adresse refusée l'abandonne tout de suite. Après **10 livraisons abandonnées d'affilée**, le webhook de l'espace est **coupé** (au journal) : le réactiver est un choix du fondateur. La liste (Réglages → Extensions et webhooks, fondateurs) permet de **Renvoyer** une livraison, d'en **Annuler** une en attente et de **Tester le webhook** ; l'historique est gardé 30 jours, effacé avec le ticket qu'il nomme (anonymisation, effacement RGPD).

Chaque appel porte aussi :

| En-tête | Valeur |
|---|---|
| `X-Datick-Delivery` | Identifiant de la livraison, **le même à chaque essai** : ignore une livraison déjà reçue |
| `X-Datick-Event` | L'événement |
| `X-Datick-Timestamp` | Heure Unix de cet essai |
| `X-Datick-Signature` | Si un secret est défini : `t=<timestamp>,v1=<HMAC-SHA256 hex de "<timestamp>.<corps>">` |

Pour refuser un appel rejoué, vérifie `v1` avec ton secret et refuse un `t` de plus de 5 minutes. Le secret est relu à chaque essai : après un changement de secret, les nouveaux essais sont signés avec le nouveau. Récepteurs complets en Python et en Node.js : [Exemples d'intégration](./exemples-api#recevoir-les-webhooks). L'essentiel, en Node.js :

```js
const [, t, v1] = /^t=(\d+),v1=([0-9a-f]{64})$/.exec(req.get('X-Datick-Signature')) || [];
const expected = crypto.createHmac('sha256', SECRET).update(`${t}.${rawBody}`).digest('hex');
const ok = t && Math.abs(Date.now() / 1000 - Number(t)) < 300
  && crypto.timingSafeEqual(Buffer.from(v1, 'hex'), Buffer.from(expected, 'hex'));
```

### Abonnements par l'API

Depuis la v12.4, une clé avec les permissions `manage_hooks` et `read_tickets` peut s'abonner elle-même, sans toucher au webhook de l'espace : c'est ce que fait l'application [Zapier](./exemples-api#zapier).

- `POST /api/v3/hooks` avec `event` et `url` (https) renvoie l'`id` de l'abonnement et son `secret`, montré une seule fois : il signe `X-Datick-Signature`. 50 abonnements au plus par clé. Un problème, un changement, un prêt ou un contrat demande aussi `read_itsm`.
- `GET /api/v3/hooks` liste les abonnements de la clé, `DELETE /api/v3/hooks/:id` en retire un.
- Mêmes contenus et mêmes nouveaux essais que ci-dessus. Les appels s'arrêtent dès que la clé est révoquée, expirée ou perd ses permissions. Une adresse qui répond `410` est désabonnée.

## Notifications push

Chaque membre du staff peut recevoir les nouveaux messages et réponses en notification du navigateur (**Profil → Notifications → Navigateur et téléphone**, dans chaque espace), seulement pour les tickets qu'il peut voir. Il faut les clés `VAPID_*` du `.env`, générées par `setup.sh`.

## Le dashboard sur téléphone

Le dashboard **s'installe comme une application** (PWA), sur Android, iPhone et ordinateur : menu du navigateur → **Installer l'application** (Chrome, Edge) ou **Partager → Sur l'écran d'accueil** (Safari). Il s'ouvre alors en plein écran, sous le nom de l'instance, avec des raccourcis (appui long sur l'icône) vers **Ma file**, **Tickets** et **Tous mes espaces**, et reçoit les notifications push ci-dessus. Sans réseau, une page « Pas de connexion » s'affiche au lieu d'une erreur ; aucun ticket n'est gardé sur le téléphone. Rien à régler : il faut seulement que l'instance soit servie en HTTPS.

## Accès invités

**Accès invités** (fondateurs) : un lien temporaire en lecture seule vers des tickets choisis, pour une personne extérieure sans compte Discord (modérateur d'un partenaire, conseil…). Durée d'une heure à 30 jours, notes internes incluses ou non, chaque consultation inscrite au journal, révocable à tout moment. Les tickets se cherchent par titre, par personne ou par numéros (« 12, 45 ») ; à côté, la page dit ce que la personne verra. Un accès expiré ou révoqué se **refait** en un clic, avec un nouveau lien.

## Tickets par e-mail

Pour les personnes qui ne sont pas sur Discord : chaque e-mail reçu sur l'adresse du support ouvre un ticket, exactement comme un MP au bot (même salon, ou fil, ou aucun salon ; mêmes sujets, règles et automatismes). **Réglages → E-mail**, fondateurs :

| | |
|---|---|
| **Adresse** | Celle du support (`support@ton-domaine`), avec un nom affiché facultatif |
| **Réception (IMAP)** | Serveur, port 993 (TLS) ou 143, identifiant et mot de passe de la boîte : elle est lue **chaque minute**, chaque e-mail traité est marqué comme lu |
| **Envoi (SMTP)** | Serveur, port 587, 465, 25 ou 2525, identifiant et mot de passe : les réponses partent de l'adresse du support |

**Tester la connexion** vérifie les deux avant d'activer. Les mots de passe sont chiffrés en base (`ENCRYPTION_KEY`) et ne sont jamais réaffichés.

### Gmail et Microsoft 365, sans mot de passe

Google et Microsoft refusent les mots de passe ordinaires en IMAP et en SMTP (Microsoft a coupé cette connexion, Google exige des mots de passe d'application). Dans **Connexion à la boîte**, choisis **Google (Gmail, Workspace)** ou **Microsoft 365 (Outlook)**, puis **Se connecter avec…** : tu choisis la boîte du support chez le fournisseur et tu autorises Datick à la lire et à envoyer depuis elle.

- Les serveurs et le compte se règlent tout seuls ; aucun mot de passe n'est enregistré. Datick garde un **jeton d'accès** renouvelé tout seul, chiffré en base comme les mots de passe.
- **Reconnecter** si le fournisseur retire l'accès (mot de passe du compte changé, accès révoqué) : le message d'erreur sous les réglages le dit. **Déconnecter** retire l'accès (chez Google, il est aussi révoqué) et coupe la lecture de la boîte.
- Il faut d'abord que le propriétaire de l'instance déclare l'application, une fois pour tous les espaces : [Instance → Connexion → Boîtes e-mail](./instance#boites-e-mail-gmail-microsoft-365).

### Recevoir par webhook (Mailgun, Postmark, SendGrid, Amazon SES)

Au lieu de relever la boîte chaque minute, un service d'e-mails peut **envoyer chaque message à Datick dès qu'il arrive**. Dans **Arrivée des e-mails**, choisis **Envoyés par un service (webhook)** et le service, puis colle chez lui l'**adresse de réception** affichée (elle contient un secret propre à l'espace) :

| Service | Où la coller | Vérification |
|---|---|---|
| **Mailgun** | *Receiving → Create route*, action `forward` vers l'adresse (ajoute `/mime` à la fin pour recevoir le message brut) | La **clé de signature des webhooks** (*Sending → Webhooks*) : chaque requête est signée, une requête rejouée est refusée |
| **Postmark** | *Default Inbound Stream → Settings → Webhook URL* ; coche *Include raw email content* pour le message d'origine | Le secret de l'adresse |
| **SendGrid** | *Settings → Inbound Parse*, avec **POST the raw, full MIME message** coché | Le secret de l'adresse |
| **Amazon SES** | Règle de réception avec une action **SNS** (encodage Base64) vers un sujet, puis un abonnement HTTPS du sujet vers l'adresse (confirmé tout seul) | La **signature d'Amazon** sur chaque message, et l'**ARN du sujet** indiqué |

Un e-mail reçu ainsi suit exactement le même chemin qu'un e-mail relevé : fils, règles, pièces jointes, réponses automatiques ignorées. Les **réponses** partent toujours par le **SMTP** de la boîte (ou Google / Microsoft). **Nouvelle adresse** remplace l'adresse de réception (en cas de fuite) : l'ancienne cesse aussitôt de marcher. Une erreur (signature refusée, message brut manquant) s'affiche sous les réglages.

**Ce qui part par e-mail** : tout ce que le bot aurait envoyé en MP — accusé de réception, réponses du staff (dashboard, `/reply`, modèles), changement de statut, fermeture. Le sujet porte `[#<ticket>-<jeton>]` : une réponse arrive dans son ticket seulement avec ce jeton **et** depuis l'adresse qui l'a ouvert — un expéditeur usurpé ne peut pas écrire dans le ticket de quelqu'un d'autre. Un **nouvel e-mail**, sans ce jeton ni réponse à un message du support, ouvre un **nouveau ticket**, même si la personne en a déjà un d'ouvert. Quand elle a plusieurs tickets ouverts, chaque réponse du staff part dans le fil du ticket concerné.

**Copies** : les personnes en copie (Cc) de l'e-mail qui ouvre un ticket, et ses autres destinataires, deviennent les **copies** du ticket (hors adresses du support et demandeur, 10 au plus). Elles reçoivent en copie tout ce qui part au demandeur, et peuvent **répondre dans le fil** : leur message entre dans le ticket, à leur nom. Quelqu'un que le demandeur met en copie plus tard s'ajoute aussi. Sur la fiche, le panneau **Copies** les liste ; qui peut répondre au ticket en ajoute ou en retire (au journal). Un ticket **confidentiel** n'a jamais de copie.

**Mise en forme et signatures** : les réponses partent en **HTML**, avec une version texte à côté : gras, italique, listes, citations, code et liens écrits comme dans un message (`**gras**`, `- élément`, `[texte](https://…)`). Elles sont présentées aux couleurs de l'espace (nom, logo et couleur de l'[espace membre](./espace-membre#aux-couleurs-du-serveur)), sauf si **Mettre en forme aux couleurs de l'espace** est décoché. Sous chaque réponse du staff viennent la **signature de la personne** (Profil → Signature des e-mails, propre à chaque espace, jamais sous une réponse anonyme), puis la **signature de l'espace** (réglée ici). Aucun HTML écrit par quelqu'un n'est repris tel quel : seules ces marques deviennent de la mise en forme, et seuls les liens `https://` et `mailto:` sont cliquables.

**Modèle des e-mails** (sous la même case, fondateurs et permission **Paramètres**) : un **logo** (adresse https) et une **couleur** propres aux e-mails, sinon ceux de l'espace membre ; un **en-tête** au-dessus du message (horaires, avertissement) et un **pied de page** (raison sociale, mentions, liens), en markdown. L'**aperçu** montre un e-mail d'exemple pendant qu'on écrit. Il s'applique aux réponses du staff et aux messages automatiques envoyés par e-mail. Tout vider revient au modèle de l'espace membre.

**Filtrage** (*Filtrage des e-mails reçus*) — avant qu'un e-mail devienne un ticket :

| Règle | Effet |
|---|---|
| **Expéditeurs refusés** | Domaines (sous-domaines compris) ou adresses : ignorés, sans réponse |
| **Seulement ces domaines** | Vide = tout le monde ; sinon les autres expéditeurs vont en **quarantaine** (pratique pour un support interne) |
| **Spam signalé par le serveur de messagerie** | Lu dans les en-têtes posés par SpamAssassin, Microsoft 365 (SCL), Mailgun, Amazon SES, ou un échec **DMARC** (expéditeur peut-être usurpé) : **quarantaine** (par défaut), ignoré, ou laissé passer comme avant. Le **score** à partir duquel filtrer se règle (5 par défaut) |
| **Taille maximale** | Au-delà (10 Mo au plus) : quarantaine |

Les réponses automatiques (absences, robots, retours d'erreur) sont toujours ignorées, tout comme les **boucles** : le même message reçu plus de 3 fois en 24 h du même expéditeur, ou notre propre message qui revient (nos e-mails portent l'en-tête `X-Loop`).

La **quarantaine** liste les messages mis de côté, avec la raison, pendant **30 jours** (500 au plus). **Libérer** traite le message comme s'il venait d'arriver (un ticket, ou la réponse à un ticket) ; **Supprimer** l'efface. Les deux sont au journal ; réservé aux fondateurs.

**Chaque message n'est traité qu'une fois** : un e-mail reçu deux fois (un service de réception qui renvoie son webhook, un message relu dans la boîte) est reconnu par son `Message-ID`, ou à défaut par son expéditeur, sa date, son objet et son texte, et ignoré la seconde fois (empreintes gardées 30 jours). Un message dont le traitement échoue (base momentanément indisponible…) n'est pas perdu : il est relu à la minute suivante, cinq fois par jour au plus.

Le **diagnostic** (Réglages → E-mail, fondateurs) résume la santé des tickets par e-mail :
- un voyant **Tout va bien / À surveiller / Problème** ;
- les contrôles : boîte lue dans les 10 dernières minutes (ou dernier message reçu par webhook), dernière erreur enregistrée, messages abandonnés sur 7 jours, message en attente depuis plus d'une heure, quarantaine ;
- les compteurs : reçus sur 24 h et 7 jours, tickets ouverts par e-mail, envoyés, abandonnés, en attente ;
- les erreurs d'envoi les plus fréquentes de la semaine.

La **file d'envoi** garde les e-mails que le serveur d'envoi n'a pas pris (panne, refus temporaire `4xx`, identifiants à revoir) et les renvoie seule, de plus en plus espacés (1 min, 5 min, 15 min, 1 h, 3 h, 6 h, 12 h, 24 h), avant de les marquer **abandonnés**. Un refus définitif (`5xx` : adresse inconnue…) les abandonne tout de suite. Le message garde son `Message-ID` d'un essai à l'autre : le fil du ticket reste juste et la personne ne reçoit pas de doublon. **Renvoyer** retente un message en attente ou abandonné, **Annuler** le retire ; les deux sont au journal. L'historique des envois (sans leur contenu une fois envoyés) est gardé 30 jours ; réservé aux fondateurs. L'effacement des données d'un demandeur vide aussi ses messages de la file.

**E-mails non remis** : quand un serveur de messagerie signale qu'une réponse n'est pas arrivée (adresse supprimée, boîte pleine…), le ticket l'affiche avec la raison, une note l'indique dans la conversation et les personnes attribuées ou abonnées au ticket sont prévenues. L'envoi passe à **Non remis** dans la file. Un simple retard n'est pas signalé. Les rapports arrivent à l'adresse d'envoi : elle doit être lue par Datick.

**Copie cachée (Cci)** : dans le bloc des copies d'un ticket par e-mail, coche **Copie cachée (Cci)** en ajoutant l'adresse. Elle reçoit les réponses, et ni le demandeur ni les autres copies ne la voient ; le staff et le journal, si.

**Images collées dans un e-mail** : une capture placée dans le texte est gardée et affichée sous le message (avec les réglages des pièces jointes). Les images de moins de 6 Ko, celles du message cité et celles déjà reçues de la même personne (logo de signature) sont laissées de côté ; 10 au plus par message.

**Réponse à un ticket fermé** : par défaut (0), une réponse dans le fil d'un ticket fermé ouvre un nouveau ticket. Avec un délai (1 à 90 jours), la réponse du demandeur dans le fil d'un ticket fermé depuis moins longtemps **le rouvre** et y ajoute son message (raison « email_reply » au journal). Seule l'adresse du demandeur rouvre le ticket ; un ticket anonymisé n'est jamais rouvert.

**Ignorés** : réponses automatiques (absence, `Auto-Submitted`), retours d'erreur, listes de diffusion, l'adresse du support elle-même ; au-delà de 10 e-mails par heure d'un même expéditeur. Le texte cité de l'ancien message est retiré. La personne peut aussi suivre ses tickets dans l'[espace membre](./espace-membre), connectée par un lien reçu par e-mail.

**Plusieurs adresses** : sous **Autres adresses**, ajoute des adresses qui arrivent dans **la même boîte** (alias ou redirections : `facturation@`, `technique@`…), jusqu'à 20. Pour chacune :

| | |
|---|---|
| **Sujet** | Le sujet du ticket (parmi ceux de Réglages → Sujets et priorités) ; l'objet de l'e-mail reste en tête du premier message. Sans sujet : l'objet de l'e-mail, comme pour l'adresse principale |
| **Tag** | Ajouté au ticket à son ouverture : avec les [accès par tag](./equipe#reserver-des-tickets-a-une-partie-de-l-equipe), le ticket est réservé à ce groupe |
| **Répondre depuis cette adresse** | Les réponses du ticket partent de cette adresse, avec son nom affiché. Ton serveur d'envoi doit accepter cette adresse comme expéditeur ; sinon, laisse décoché : les réponses partent de l'adresse principale, dans le même fil |

L'adresse de réception est reconnue dans `To`, `Cc`, ou les en-têtes ajoutés par la boîte (`Delivered-To`, `X-Original-To`) pour une redirection. Les règles par sujet s'appliquent ensuite comme d'habitude. Un e-mail venant d'une de ces adresses est ignoré (pas de boucle). Chaque ajout, modification ou retrait est au journal.

**Pièces jointes** : gardées sur le serveur, téléchargeables depuis la fiche ticket (sous leur message, aperçu pour les images), avec les mêmes droits que le ticket. Tout se règle dans la même section :

| Réglage | Par défaut |
|---|---|
| Conserver les pièces jointes | oui (sinon, seul leur nom est noté) |
| Taille maximale par fichier | 10 Mo (jusqu'à 25) |
| Espace total du serveur | 500 Mo ; au-delà, les nouvelles ne sont plus gardées |
| Garder après la fermeture du ticket | 0 = toujours ; supprimées chaque nuit après ce délai. Tant que la page n'a jamais été enregistrée, rien n'est supprimé : choisis une durée (90 jours par exemple) et enregistre |
| Types refusés | exécutables et scripts (`exe`, `bat`, `js`, `html`, `svg`…), modifiables |
| Publier aussi dans le salon Discord | oui, jusqu'à 8 Mo par fichier |

L'espace utilisé s'affiche, avec **Appliquer la conservation maintenant** et **Supprimer celles des tickets fermés**. Une pièce jointe refusée est notée avec la raison (« type refusé », « plus de 10 Mo »…). Les fichiers sont dans le volume Docker `attachments`, copié par les [sauvegardes de nuit](./sauvegardes).

**Type réel (v12)** : Datick lit le contenu de chaque fichier et ne se fie ni à son nom ni au type annoncé. Un programme envoyé sous le nom `facture.pdf` est refusé comme un `.exe` (« type refusé, contenu .exe »), et seule une vraie image s'affiche dans la page. Un fichier texte qui contient du HTML reste accepté sous un nom de texte : rien n'est exécuté ni affiché depuis Datick. Un fichier envoyé par le **staff** n'est refusé que si c'est un programme caché sous un nom de document.

**Place** : le propriétaire de l'instance peut fixer en plus une [limite par espace](./instance#stockage-des-fichiers), qui compte aussi les images de la base de connaissances. Les fondateurs reçoivent une notification à 80 %, puis quand un fichier est refusé faute de place. Quand un ticket est anonymisé, purgé ou supprimé, ou que les données d'un membre sont effacées, les fichiers partent tout de suite.

::: tip Serveur mail sur ton réseau local
Par sécurité, les serveurs IMAP et SMTP doivent avoir une adresse publique (le bot ne se connecte jamais à une adresse interne choisie depuis le dashboard). Pour un serveur mail chez toi, `EMAIL_ALLOW_PRIVATE_HOSTS=true` dans `.env`.
:::

## WhatsApp, Messenger, Instagram, Telegram et SMS

Depuis la v12.4, un message envoyé à ton numéro, à ton bot ou (v14.9) à ta page ouvre un ticket. La suite de la conversation va dans le même ticket, et les réponses de l'équipe repartent par le même canal. **Réglages → Messageries et SMS**, fondateurs : chaque espace relie ses propres comptes.

| | WhatsApp | Messenger et Instagram | Telegram | SMS |
|---|---|---|---|---|
| **Ce qu'il faut** | Un numéro WhatsApp Business et une application Meta (API Cloud) | Une page Facebook et une application Meta ; pour Instagram, un compte professionnel relié à la page | Un bot créé avec [@BotFather](https://t.me/BotFather) | Un numéro Twilio, ou une passerelle HTTP |
| **Fichiers reçus** | Oui, 20 Mo au plus | Oui, 20 Mo au plus | Oui, 20 Mo au plus | MMS, avec Twilio |
| **Fichiers envoyés** | Oui | Oui, 8 Mo au plus | Oui | Le nom du fichier seulement |
| **Coût** | Selon Meta | Gratuit | Gratuit | Chaque SMS, selon le fournisseur |

Les pièces jointes suivent les limites réglées pour les [e-mails](#tickets-par-e-mail).

- **Quel ticket ?** Le ticket ouvert de la personne. S'il est fermé depuis moins de 24 heures (réglable, 0 pour jamais), il est rouvert. Sinon, un nouveau ticket est ouvert.
- **Règles, SLA et rapports** : ces canaux se choisissent comme Discord, l'e-mail et le web.
- **Réponse non remise** : une note interne le dit dans le ticket, avec la raison, et les personnes assignées sont prévenues.
- Les groupes Telegram et les réactions sont ignorés. Les boutons des messages Discord (fermer, noter…) n'existent pas sur ces canaux.

### WhatsApp

1. Sur [developers.facebook.com](https://developers.facebook.com), crée une application avec le produit **WhatsApp** et ajoute ton numéro.
2. Copie dans Datick l'**identifiant du numéro** (Phone number ID, pas le numéro lui-même), un **jeton d'accès permanent** (utilisateur système, permission `whatsapp_business_messaging`) et la **clé secrète** de l'application. Coche **Actif**, puis **Enregistre**.
3. Dans l'application Meta, **WhatsApp → Configuration** : colle l'**adresse de rappel** et le **jeton de vérification** affichés par Datick, puis abonne le champ **messages**.

::: warning La règle des 24 heures
WhatsApp n'accepte une réponse libre que dans les 24 heures qui suivent le dernier message de la personne. Passé ce délai, la fiche du ticket te prévient et rien n'est envoyé. 

Depuis la v14.9, tu peux alors envoyer un **modèle de message** approuvé par Meta : bouton **Envoyer un modèle WhatsApp** dans la fiche du ticket. Choisis le modèle, remplis les mots à compléter et relis le message. Il devient une réponse du ticket. Meta facture ces envois.
:::

![Un modèle WhatsApp choisi et rempli dans la fiche du ticket](/images/modele-whatsapp.png)

Pour les modèles, renseigne aussi l'**identifiant du compte WhatsApp Business** dans les réglages, et donne au jeton la permission `whatsapp_business_management`. Datick propose les modèles approuvés qui ne contiennent que du texte ; il compte les autres (image, bouton à compléter) sans les proposer. Les modèles se créent chez Meta.

Une personne qui cache son numéro derrière un nom d'utilisateur WhatsApp peut écrire et recevoir les réponses : Datick l'identifie avec l'identifiant que Meta donne à ton entreprise.

### Messenger et Instagram

1. Dans ton application sur [developers.facebook.com](https://developers.facebook.com), ajoute le produit **Messenger**, et **Instagram** si tu l'utilises. Relie ta page Facebook et crée son **jeton de page**. Permissions : `pages_messaging` et `pages_manage_metadata` ; pour Instagram, `instagram_basic` et `instagram_manage_messages`.
2. Dans Datick, colle l'**identifiant de la page**, le **jeton de la page** et la **clé secrète** de l'application. Pour Instagram, ajoute l'**identifiant du compte Instagram**. Coche **Actif**, puis **Enregistre** : Datick abonne la page aux messages.
3. Dans l'application Meta, règle les **webhooks** (objet « Page » pour Messenger, « Instagram » pour Instagram) : colle l'**adresse de rappel** et le **jeton de vérification** affichés par Datick, puis coche **messages**.

Tant que Meta n'a pas validé ton application, seules les personnes qui ont un rôle dans l'application peuvent écrire.

La règle des 24 heures vaut aussi ici, et il n'existe pas de modèle : passé ce délai, il faut attendre un nouveau message de la personne. Un fichier envoyé par l'équipe reste 15 minutes à une adresse secrète, le temps que Meta le lise.

### Telegram

Écris `/newbot` à [@BotFather](https://t.me/BotFather), colle le jeton dans Datick, coche **Actif** et enregistre. Datick donne lui-même son adresse à Telegram, qui doit pouvoir la joindre en https.

### SMS

- **Twilio** : numéro, Account SID et jeton. Dans la console Twilio, sur le numéro, **A message comes in → Webhook**, `HTTP POST`, avec l'adresse affichée par Datick.
- **HTTP générique** : la passerelle appelle l'adresse affichée avec `{ "from": "+33…", "text": "…", "id": "…" }` (`id` évite les doublons), et reçoit les réponses sur son adresse d'envoi : `{ "to": "+33…", "text": "…" }`. Ses appels ne sont pas signés : garde l'adresse secrète.

1 000 SMS au plus partent par jour et par espace. Cette passerelle est distincte de celle des [notifications du staff](./automatismes), réglée sur l'instance.

### Sécurité et données

Les jetons sont chiffrés en base et jamais réaffichés. La signature de Meta, le mot secret de Telegram et la signature de Twilio sont vérifiés à chaque appel. Si une adresse a fuité, **Changer l'adresse** coupe l'ancienne tout de suite. Le numéro ou le compte de la personne est gardé pour lui répondre : **Données personnelles → Données d'une personne** le retrouve par son numéro et l'efface.

::: info Ce qui est testé
Ces canaux ont été testés avec des serveurs qui imitent Meta, Telegram et Twilio, d'après leur documentation, **pas encore avec de vrais comptes**.
:::
### Signer les e-mails envoyés

**Réglages → E-mail → Signature des e-mails** (fondateurs). Deux signatures indépendantes, éteintes tant que rien n'est réglé.

| | DKIM | S/MIME |
|---|---|---|
| **Ce qu'elle prouve** | L'e-mail vient bien de ton domaine | Qui a envoyé le message, et qu'il n'a pas été modifié |
| **Qui la vérifie** | Le serveur du destinataire, pour trier les indésirables | Le logiciel du destinataire, qui affiche la signature |
| **Ce qu'il faut** | Accès au DNS du domaine | Un certificat fait pour l'adresse, délivré par une autorité de certification |

**DKIM** : **Créer une clé**, ajoute l'enregistrement TXT affiché dans le DNS du domaine, puis **Vérifier et activer**. La signature commence une fois l'enregistrement trouvé. **Changer la clé** en prépare une nouvelle ; l'ancienne signe jusqu'à ce que la nouvelle soit vérifiée. C'est inutile si ton serveur d'envoi signe déjà : Gmail, Microsoft 365 et les services d'envoi le font une fois ton domaine réglé chez eux.

**S/MIME** : importe le fichier `.p12` ou `.pfx` de l'adresse, avec son mot de passe. Le mot de passe n'est pas gardé. Les clés RSA (2048 bits au moins) et à courbe elliptique (P-256, P-384, P-521) sont acceptées. Chaque adresse d'envoi a son certificat.

Les clés privées sont chiffrées en base et jamais réaffichées. Chaque matin, Datick vérifie que la clé DKIM est toujours dans le DNS et prévient les fondateurs 30 jours, 7 jours et le jour même avant la fin d'un certificat. Un certificat expiré n'arrête pas les réponses : elles partent sans signature, et le **diagnostic** le signale.

Les messages ne sont pas chiffrés, seulement signés. Les e-mails de l'instance (invitations, liens de connexion) ne sont pas concernés.

## Téléphonie

Depuis la v13, les appels de l'équipe arrivent dans Datick : une fiche s'affiche pendant que ça sonne (qui appelle, ses tickets ouverts), chaque appel est au journal, et un appel manqué ou un message vocal ouvre un ticket. **Réglages → Téléphonie**, fondateurs. Éteinte tant que rien n'est réglé.

| | Twilio | Autre standard |
|---|---|---|
| **Pour qui** | Tu n'as pas de standard : Datick répond au numéro | Tu as déjà un standard (3CX, Asterisk…) |
| **Ce qu'il faut** | Un numéro Twilio, l'Account SID et le jeton | Un standard, ou un outil comme Zapier ou Make, capable d'appeler une adresse web |
| **Accueil et messagerie** | Faits par Datick | Faits par ton standard |
| **Coût** | Appels reçus et transférés, selon Twilio | Aucun de plus |

### Avec Twilio

Remplis le numéro, l'Account SID, le jeton et le téléphone de l'équipe, puis **Enregistrer** : Datick branche le numéro lui-même. Il doit être joignable en https. La personne entend la phrase d'accueil, puis le téléphone de l'équipe sonne. Sans réponse, elle peut laisser un message de 3 minutes au plus, joint au ticket avec le son.

::: tip Le répondeur du mobile
Si le téléphone de l'équipe est un mobile, son propre répondeur compte comme une réponse. Garde une sonnerie plus courte que la sienne : 15 à 20 secondes.
:::

### Avec un autre standard

Choisis **Autre standard**, enregistre, et fais appeler l'adresse affichée (`POST`, JSON) à chaque étape d'un appel :

```json
{ "id": "appel-42", "event": "ringing", "from": "+33612345678", "agent": "prenom" }
```

| Champ | Valeur |
|---|---|
| `id` | Obligatoire, le même pour tous les événements d'un appel |
| `event` | Obligatoire : `ringing`, `answered`, `ended`, `missed` ou `voicemail` |
| `direction` | `in` (par défaut) ou `out` pour un appel émis |
| `from`, `to` | Numéros au format international |
| `agent` | Identifiant ou nom d'utilisateur Datick de la personne qui répond |
| `name` | Nom de l'appelant, s'il est connu |
| `seconds` | Durée, à la fin |
| `text`, `recording` | Transcription et adresse du message vocal |

Ces appels ne sont pas signés : garde l'adresse secrète. Si elle a fuité, **Changer l'adresse** coupe l'ancienne tout de suite.

### Au quotidien

![La fiche d'un appel, avec les autres appels du même numéro](/images/appel.png)

- **La fiche d'appel** s'affiche en bas à droite pour qui peut voir les tickets. Elle disparaît quand quelqu'un d'autre répond. Tu peux y relier l'appel à un ticket ouvert, ou en ouvrir un avec ce que la personne demande.
- **Appels** (menu) : le journal d'un an, avec en tête les appels manqués sans ticket. La liste se cherche, se trie et se filtre (sens, membre de l'équipe, période), et le filtre reste dans l'adresse. Le fichier CSV demande **gérer les paramètres**, comme celui des contacts.
- **La fiche d'un appel** (un clic sur la ligne) : la personne, la durée, le temps avant de décrocher, le ticket lié ou de quoi en ouvrir un, et les **autres appels du même numéro**. Un numéro masqué n'a pas d'autres appels : rien ne dit que c'est la même personne.
- **Rappeler** : un clic sur un numéro le compose avec le téléphone ou le logiciel d'appel de ton ordinateur.
- **Qui appelle ?** Datick reconnaît un numéro déjà vu par WhatsApp ou SMS, ou une identité téléphone fusionnée avec une fiche contact. Sinon, une fiche est créée pour le numéro.
- **Répondre** : une réponse écrite dans un ticket ouvert par téléphone n'arrive pas à la personne. Le ticket le dit et donne le numéro à rappeler. Si l'appelant a aussi une adresse e-mail ou un compte connu, le ticket est ouvert à ce nom et la réponse part par là.
- **Règles et SLA** : le canal **Téléphone** se choisit comme les autres.

### Limites

- Les conversations **ne sont jamais enregistrées**, seulement les messages laissés sur la messagerie. Pas d'appel depuis le navigateur.
- Un numéro affiché peut être falsifié : ne donne rien de confidentiel sur sa seule foi. Datick ne dit rien des tickets à l'appelant.
- Un numéro masqué est au journal, sans ticket pour un appel manqué.

::: info Ce qui est testé
Testé avec un serveur qui imite Twilio, d'après sa documentation, **pas encore avec un vrai compte ni un vrai standard**.
:::

## Widget web

Un formulaire de ticket à coller sur **ton site**, pour les personnes sans compte Discord. **Réglages → Widget web** :

1. Coche **Activer le widget**. Indique éventuellement les **sites autorisés** à l'afficher (un par ligne, `https://exemple.com`) ; vide, n'importe quel site peut l'afficher.
2. **Enregistrer** donne le code à coller avant la fin de la balise `<body>` :

   ```html
   <script src="https://ton-domaine/widget.js" data-datick-widget="…" async></script>
   ```

   Un bouton **Support** apparaît en bas à droite et ouvre le formulaire. Options : `data-label` (texte du bouton), `data-color` (`#5865f2`), `data-side` (`left` ou `right`), `data-lang` (`fr`, `en`, `es`, `de`, `it`, `pt` ; sinon la langue du navigateur), `data-mode="inline"` (le formulaire s'affiche à l'endroit du code, hauteur réglable avec `data-height`).

La personne donne son nom (facultatif), son **adresse e-mail**, le sujet si l'espace en propose, et son message. Le ticket est le sien comme pour l'[espace membre](./espace-membre) sans Discord : la confirmation et les réponses du staff lui arrivent par l'[e-mail de l'instance](./instance#e-mail-de-l-instance), avec le lien pour suivre et répondre dans l'espace membre. **Sans e-mail de l'instance, le formulaire reste indisponible.** Les champs personnalisés et le formulaire d'intake ne sont pas demandés par le widget. Le visiteur peut joindre jusqu'à 3 fichiers, avec les règles des pièces jointes des e-mails. Si la [base de connaissances publique](./espace-membre#base-de-connaissances-publique) est en ligne, les articles qui ressemblent au message sont proposés pendant la saisie, chacun ouvert dans un nouvel onglet.

**Apparence et textes** règle, avec un aperçu à côté, le texte, la couleur et le côté du bouton, le titre et le message d'accueil. Un texte laissé vide reste celui de Datick, dans la langue du visiteur ; le tien s'affiche tel que tu l'écris. Une option écrite dans le code collé passe avant ces réglages. Un changement met jusqu'à 5 minutes à apparaître sur le bouton du site.

**Anti-spam**, sans service tiers : un champ caché que seuls les robots remplissent, au moins 3 secondes entre l'ouverture du formulaire et l'envoi (heure signée, valable 2 heures), **5 envois par heure et par adresse IP**, **3 par adresse e-mail**, 60 nouveaux tickets web par heure pour l'espace, la limite de tickets par jour de l'espace et la blacklist. **Nouveau code** invalide le code déjà collé (en cas d'abus) ; chaque modification est au journal.

### Le chat en direct

Avec **Proposer le chat en direct** coché, le widget propose **Discuter maintenant** dès qu'au moins un membre du staff a la disponibilité **Disponible** (et n'est pas en vacances) ; sinon il garde le formulaire. Le visiteur donne son nom, son adresse et sa question : un ticket s'ouvre (canal web, comme un ticket du widget), et la conversation s'affiche dans le widget. Le staff répond depuis la fiche du ticket, comme d'habitude ; la fiche indique si le visiteur est **là**. Tant qu'il l'est (vu il y a moins de 45 secondes), les réponses ne lui sont pas aussi envoyées par e-mail ; quand il ferme le chat ou s'en va, la suite part par e-mail avec le lien de suivi, comme pour tout ticket web. Le ticket garde toute la conversation ; les notes internes n'apparaissent jamais dans le widget. Mêmes protections que le formulaire, plus 20 messages par minute.

**La conversation se retrouve** quand le visiteur recharge la page ou change de page sur le même site, jusqu'à ce qu'il choisisse **Terminer la conversation**, ou pendant la durée réglée (1 jour par défaut). Sur un ordinateur partagé, il coche **Ordinateur partagé** : elle s'oublie à la fermeture de l'onglet. Si son navigateur refuse de garder des données, le chat marche, mais la conversation se perd avec la page ; il en est prévenu et reçoit la suite par e-mail.

Il peut joindre des **fichiers** (3 à la fois, mêmes règles que le formulaire). Chacun voit quand l'autre **écrit** ; le ticket dit si la dernière réponse a été **lue**. Une réponse que le visiteur n'a jamais affichée lui est envoyée par e-mail une fois parti.

**Horaires du chat** choisit un [calendrier](./mettre-en-place-un-sla) : en dehors, ou quand personne n'est disponible, le visiteur lit ton message d'absence et la prochaine ouverture, et passe au formulaire sans rien retaper.

#### La page « Chats du site »

Dans le menu, dès que le chat est activé. Elle montre d'abord **qui attend, et depuis quand**, puis les conversations en cours, les visiteurs partis et les chats terminés des 7 derniers jours. **Prendre** t'attribue le ticket et l'ouvre à côté de la liste pour répondre. On n'y voit que les tickets qu'on a le droit de voir.

![Les chats du site : qui attend, les conversations en cours, les visiteurs partis](/images/chats.png)

Par défaut, les personnes **Disponibles** sont prévenues sur le dashboard quand un visiteur ouvre un chat : **Réglages → Notifications → Chat du site**.

### L'arbre de questions

Sous les réglages du widget, **Arbre de questions** (sans IA) : des **étapes** écrites par l'équipe, chacune avec un message et jusqu'à six **boutons**. Un bouton mène à une autre étape, ouvre un **article public** de la base de connaissances (dans un nouvel onglet), ou passe la main : **Parler à quelqu'un** (le chat en direct si quelqu'un est disponible, sinon le formulaire) ou **Écrire un message** (le formulaire). **Parler à quelqu'un** reste proposé à chaque étape. Le **parcours** suivi (« Une livraison › Colis en retard ») est joint au premier message du ticket, pour que le staff sache ce qui a déjà été vu. 50 étapes au plus ; un article doit être public et publié.

## Slack et Microsoft Teams

**Réglages → Slack et Teams** (fondateurs) relie un canal de chaque outil ; **Réglages → Notifications** choisit ce qui y part (canal « Slack » ou « Teams » : un message par événement, quels que soient les destinataires). Un ticket confidentiel n'y donne que son numéro.

| | Slack | Microsoft Teams |
|---|---|---|
| **Relier** | Une app Slack avec *Incoming Webhooks* : colle l'adresse `https://hooks.slack.com/services/…` | Dans le canal, *Workflows* → « publier dans un canal quand une requête webhook est reçue » : colle l'adresse donnée |
| **Prendre** | Un vrai bouton : colle le *Signing secret* de l'app (*Basic Information → App Credentials*) et, dans *Interactivity*, l'adresse affichée (`…/api/chat/slack/actions/<espace>`). La première fois, la personne reçoit (visible d'elle seule) un lien pour relier son compte Slack à son compte ; ensuite « Prendre » lui attribue le ticket, avec ses droits | Ouvre le ticket dans le dashboard, qui propose de le prendre (Teams ne renvoie pas les clics d'un webhook) |
| **Répondre** | Ouvre le ticket dans le dashboard | Ouvre le ticket dans le dashboard |

Chaque appel de Slack est vérifié (signature HMAC de l'app, 5 minutes au plus) ; le bouton refuse une personne sans la permission **Prendre en charge** ou qui ne voit pas le ticket. Les adresses de webhook et le secret sont chiffrés et jamais réaffichés ; **Tester** envoie un message d'essai.

## CRM : HubSpot ou Salesforce

**Réglages → Jira, GitHub et CRM → CRM** (fondateurs) branche le CRM de l'espace, **en lecture seule** :

- **Fiche du demandeur** sur chaque ticket : nom, poste, société (secteur, chiffre d'affaires), propriétaire, étape, téléphone et un lien vers la fiche. Elle est cherchée par l'adresse e-mail du demandeur (ticket par e-mail ou web, ou adresse de sa fiche contact) et gardée 10 minutes ; seuls ceux qui voient le ticket la voient.
- **Synchronisation** des sociétés vers les **organisations** (avec le domaine de leur site) et des contacts vers les **contacts** (rattachés à leur société), à la main (**Synchroniser maintenant**, trois fois au plus en 10 minutes) ou chaque nuit. Une seconde synchronisation met à jour ce qu'elle a déjà créé, sans doublon ; chaque passage est au journal.

| CRM | Ce qu'il faut |
|---|---|
| **HubSpot** | Un **jeton d'application privée** (Paramètres HubSpot → Intégrations → Applications privées) avec les droits de lecture des contacts, des sociétés et des propriétaires ; l'ID du portail (facultatif) pour les liens |
| **Salesforce** | L'adresse de l'instance (`https://societe.my.salesforce.com`) et une **application connectée** avec le flux *client credentials* (identifiant et secret), ou un jeton d'accès |

Le jeton et le secret sont **chiffrés** et jamais renvoyés au navigateur ; Datick n'appelle que `api.hubapi.com` ou l'instance Salesforce indiquée, et n'écrit jamais dans le CRM.

## Jira, GitHub et GitLab

**Réglages → Jira, GitHub et CRM** (fondateurs) : depuis la fiche d'un ticket, **Développement → Créer une issue** (titre et description repris du ticket, modifiables) ou **Lier une issue** existante (`#34`, `ABC-12`). L'issue s'affiche sur le ticket avec son état ; quand elle est **fermée** (ou rouverte), une note interne le dit.

| Outil | Ce qu'il faut | Webhook (pour l'état) |
|---|---|---|
| **GitHub** | Le dépôt (`propriétaire/dépôt`) et un jeton à grain fin avec l'accès *Issues : lecture et écriture* | Événement **Issues**, type `application/json`, **secret** = la dernière partie de l'adresse affichée (la signature est vérifiée) |
| **GitLab** | L'adresse (gitlab.com ou la tienne, https), le projet (`groupe/projet` ou son identifiant) et un jeton avec la portée `api` | **Issues events**, **jeton secret** = la dernière partie de l'adresse affichée |
| **Jira** | L'adresse (`https://société.atlassian.net`), l'e-mail du compte, son **jeton d'API**, la clé du projet et le type de ticket (`Task`) | Événements « issue mis à jour », à l'adresse affichée |

Les jetons sont chiffrés et jamais renvoyés au navigateur ; **Nouveau secret** change l'adresse du webhook. Créer ou lier demande la permission **Répondre** sur un ticket qu'on voit ; chaque lien est au journal du ticket.

Le GitLab ou le Jira doit avoir une adresse publique. S'il est sur ton réseau local, mets `DEV_ALLOW_PRIVATE_HOSTS=true` dans `.env` puis relance `docker compose up -d` ; à éviter si des personnes en qui tu n'as pas confiance sont fondatrices d'un espace.

## Alertes de supervision

**Réglages → Alertes de supervision** (fondateurs et permission **Paramètres**) : chaque **source** a une adresse secrète à coller comme webhook dans l'outil, un sujet, une équipe, une priorité (urgente par défaut) et le choix de **fermer le ticket à la fin de l'alerte**.

| Outil | Réglage dans l'outil |
|---|---|
| **Prometheus Alertmanager** | Un `receiver` avec `webhook_configs: - url: <adresse>` et `send_resolved: true` |
| **Grafana** | Point de contact **Webhook** vers l'adresse (alertes unifiées) |
| **Uptime Kuma** | Notification **Webhook**, corps `application/json` |
| **Zabbix** | Média **Webhook** qui envoie `event_id`, `status` (`PROBLEM` / `RESOLVED`), `subject`, `message`, `host` |
| **Générique** | `POST` JSON `{ "key": "…", "status": "firing" | "resolved", "title": "…", "message": "…" }` (ou une liste) |

Une alerte qui se déclenche **ouvre un ticket** (« Supervision · *source* »), qui suit les règles, le SLA et les notifications comme les autres ; la même alerte encore active ajoute au plus une note par heure au ticket ouvert ; sa **fin** ajoute une note et le **ferme** (ou le laisse ouvert si la source le demande) ; si elle revient après, un nouveau ticket s'ouvre. Des alertes différentes reçues au même moment ouvrent chacune le leur. **Nouvelle adresse** remplace l'adresse secrète ; une source coupée ne reçoit plus rien.

## Extensions

**Réglages → Extensions et webhooks** (fondateurs) installe une extension à partir de son **manifeste** (collé, ou son adresse https) :

```json
{
  "name": "Inventaire",
  "version": "1.0.0",
  "description": "Le matériel du demandeur",
  "panel": { "url": "https://extension.example.com/panneau", "height": 240 },
  "permissions": ["read_tickets", "reply_tickets"],
  "webhook": { "url": "https://extension.example.com/evenements", "events": ["ticket_open", "ticket_close"] }
}
```

| | |
|---|---|
| **Panneau** | Affiché dans la fiche ticket, dans un **cadre isolé** (`sandbox` sans `allow-same-origin` : il n'accède ni à la session ni à la page). À son chargement, il reçoit par `postMessage` `{ type: "datick:context", ticket: { id, subject, status, priority, stage, requester } }` (sans demandeur pour un ticket confidentiel). Il peut envoyer `{ type: "datick:resize", height }` et `{ type: "datick:insertReply", text }` (texte ajouté à la réponse, si la personne peut répondre) — rien d'autre |
| **Permissions** | Celles d'une [clé API v3](#api-publique) : `read_tickets`, `reply_tickets`, `update_tickets`, `create_tickets`, et lire ou écrire contacts, parc, objets, articles (`read_…`, `write_…`), problèmes, changements, prêts et contrats (`read_itsm`, `write_itsm`). L'extension reçoit **sa propre clé**, limitée à ces permissions, affichée une seule fois à l'installation ; couper l'extension la suspend, la supprimer l'efface |
| **Webhook** | Les événements choisis parmi ceux des [webhooks](#webhooks-sortants), signés avec **son propre secret** : en-tête `X-Datick-Signature-256` = `sha256=` + HMAC-SHA256 du corps ; adresse https publique seulement |

**Catalogue** : le propriétaire de l'instance choisit des extensions dans **Instance → Extensions**. Elles sont alors proposées à tous les espaces, avec ce qu'elles demandent, et s'installent en un clic. Une nouvelle version au catalogue ne change pas celle qu'un espace a déjà installée.

Seules les adresses des panneaux installés peuvent être affichées en cadre par le dashboard (politique de sécurité du contenu). Chaque installation et suppression est au journal.

## Sauvegarde de la configuration

**Réglages → Sauvegardes** : export JSON de la configuration (paramètres, grades, tags, formulaires, panels, champs, FAQ et articles, modèles et macros, règles, procédures, statuts personnalisés, équipes) et import sur ce serveur ou un autre. Les secrets ne sont jamais exportés.

Depuis la v20.4, choisir un fichier montre d'abord **ce qu'il changerait** : chaque élément nouveau ou modifié, et chaque réglage avant et après. Rien n'est écrit avant **Importer la configuration**. La double authentification exigée, les salons et les rôles Discord ne sont pas dans cette liste.

Depuis la v6, l'export contient aussi les **objectifs SLA** (sans leurs niveaux d'escalade, qui nomment des personnes), le **catalogue de services** et les **modèles de tâches** ; les organisations, champs et objectifs cités par les règles le sont par leur nom. L'import fusionne par nom et ne supprime rien. Une macro qui change le statut retrouve le statut du même nom dans l'espace d'arrivée. La catégorie Discord d'un statut n'est reprise que si tu coches la reprise des salons. Les équipes arrivent avec leurs réglages, leurs sujets et leurs tags, mais sans membres : ce sont des comptes propres à chaque espace, et une équipe déjà présente garde les siens.

### Espace d'essai

**Réglages → Espace d'essai** (fondateurs) : une copie de tes réglages, pour les changer sans risque.

1. **Créer l'espace d'essai** : Datick copie les réglages, sans les tickets, les contacts ni l'équipe.
2. **Entrer dans l'espace d'essai** : change ce que tu veux, ouvre des tickets pour voir l'effet de tes règles. Aucun message n'est envoyé : ni e-mail, ni message Discord, ni SMS, ni notification push.
3. **Revenir à l'espace réel et comparer** : la page liste chaque changement fait dans l'essai. Coche ceux que tu gardes, puis **Appliquer à l'espace réel**.

À savoir :

- Un réglage aussi modifié dans l'espace réel depuis la copie est signalé et n'est pas coché d'avance.
- Rien n'est supprimé dans l'espace réel. Un élément supprimé dans l'essai est à supprimer à la main.
- Une règle qui nomme des personnes (assigner, prévenir) est à reporter à la main, pour ne pas perdre ces personnes.
- Restent propres à chaque espace : salons et rôles Discord, webhooks, clés API, portail, adresses IP, double authentification, calendriers.
- L'aide de l'IA, si elle est activée, appelle le fournisseur d'IA comme dans l'espace réel.
- Un seul espace d'essai par espace. Les réglages remplacés se retrouvent dans **Historique des modifications**.

## Venir d'un autre bot de tickets

**Réglages → Importer → Importer depuis un autre bot** reprend les tickets **encore ouverts** d'un autre bot (Ticket Tool, Tickets, Helper.gg…), sans rien supprimer :

1. choisis la catégorie Discord où l'autre bot range ses tickets, puis **Analyser** ;
2. pour chaque salon, le dashboard retrouve le membre qui l'a ouvert (dans les permissions du salon, ou une mention dans son sujet) ; les salons sans membre identifiable sont signalés ;
3. coche les salons à reprendre et **Reprendre** : chacun devient un ticket de ce bot.

Options : copier les 100 derniers messages du salon dans l'historique du ticket (messages du membre et réponses du staff ; ceux des bots sont ignorés), prévenir chaque membre en MP — dans sa langue — qu'il peut désormais répondre au bot, et déplacer les salons dans la catégorie « Ouvert ». Ensuite, retire l'ancien bot de ton serveur : les nouveaux tickets passent par celui-ci.

Les anciens tickets **déjà fermés** ne sont pas importés : aucun de ces bots ne permet d'exporter ses données. Garde leurs transcripts là où l'autre bot les a mis.

## Venir d'un autre outil d'assistance

**Réglages → Importer → Importer depuis un autre outil** (fondateurs) reprend un export de **Zendesk, Freshdesk, GLPI, osTicket, Zammad**, ou n'importe quel CSV / JSON aux colonnes courantes :

1. exporte depuis l'autre outil (CSV, JSON, ou un objet JSON par ligne) ; découpe les exports de plus de 10 Mo ou 20 000 lignes ;
2. choisis l'outil d'origine (la page dit où il range son export), puis le fichier et ce qu'il contient : **tickets**, **contacts**, **organisations** ou **articles** de la base ;
3. **Vérifier les colonnes** : chaque champ montre la colonne reconnue et sa première valeur ; choisis-en une autre si ce n'est pas la bonne ;
4. **Voir ce qui serait importé** : les vingt premières lignes telles qu'elles seraient écrites, le nombre d'ajouts, de mises à jour, de lignes déjà là et de lignes refusées, avec leur numéro et la raison. Rien n'est écrit avant ;
5. **Importer**.

**Imports précédents** (v20.4) garde chaque import : quand, par qui, combien de lignes ajoutées, mises à jour ou refusées. Seuls les nombres, les numéros des lignes refusées et la raison sont gardés, jamais le contenu du fichier.

Les colonnes sont reconnues par leur nom, en anglais ou en français, majuscules et accents ignorés (`subject`, `Titre`, `requester.email`, `Demandeur`, `Statut`…). Le demandeur est retrouvé par son **adresse e-mail** : il retrouve ses tickets dans l'espace membre comme pour un ticket par e-mail. Les statuts résolus ou fermés (y compris les codes de GLPI et Freshdesk) donnent des tickets fermés, les autres des tickets ouverts ; la priorité, les dates et l'organisation sont reprises, l'organisation créée si besoin. Quand l'export contient la conversation (`comments`, `conversations`, `articles`), les messages publics deviennent l'historique du ticket et les notes privées des notes internes. Les articles arrivent **en brouillon**, sans HTML, à relire avant publication. Chaque ligne déjà importée est retenue par son identifiant d'origine (`ID`, `Contact ID`, `Company ID`…, ou, sans colonne d'identifiant, par son contenu) : reprendre le même export ne crée pas de doublon. Coche **Mettre à jour ce qui est déjà importé** pour reprendre un export plus récent : les noms et organisations des contacts, les domaines des organisations, le texte des articles (l'ancien reste dans les versions précédentes) et, pour un ticket, son statut et sa priorité seulement (sa conversation reste celle importée la première fois). Chaque import est inscrit au journal d'audit.


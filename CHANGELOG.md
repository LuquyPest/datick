# Changelog

Les notes de chaque version publiée, en français et en anglais, sont tirées de [`dashboard/src/data/patchnotes.js`](dashboard/src/data/patchnotes.js) (source unique, aussi affichée dans le dashboard et sur la page [Versions](https://docs.bot.daryu.xyz/guide/versions) de la documentation). Ce fichier suit le travail en cours de la mission décrite dans [ROADMAP.md](ROADMAP.md), avant sa publication.

## Non publié (v12)

### Ajouté
- File d'envoi des e-mails (`email_outbox`, tâche `email-outbox`) : nouvelles tentatives avec attente croissante, erreurs temporaires et définitives distinguées, même `Message-ID` à chaque essai, « Renvoyer » et « Annuler » dans Réglages → E-mail, historique de 30 jours. API : `GET /api/email/outbox`, `POST /api/email/outbox/:id/retry`, `DELETE /api/email/outbox/:id` (fondateurs).
- Fichiers de suivi : `AUDIT.md`, `ROADMAP.md`, `ARCHITECTURE.md`, `DEVELOPMENT_STATUS.md`, ce fichier, `conception/v12.md`.

- Livraisons des webhooks (`webhook_deliveries`, tâche `webhook-retry`) : chaque appel du webhook de l'espace et des extensions enregistré, nouvelles tentatives avec attente croissante, même identifiant `X-Datick-Delivery` à chaque essai, signature horodatée `X-Datick-Signature: t=…,v1=…` (les anciennes signatures restent), coupure du webhook de l'espace après 10 échecs d'affilée. API : `GET /api/webhook-deliveries`, `POST /api/webhook-deliveries/test`, `POST /api/webhook-deliveries/:id/retry`, `DELETE /api/webhook-deliveries/:id` (fondateurs).

- Collisions sur la fiche ticket (`utils/ticketEditGuard.js`) : champ `expected` accepté par `PATCH /api/tickets/:id/{priority,subject,team,type,move}` (409 `conflict` avec la valeur actuelle et l'auteur, verrou Redis par ticket) ; `since` / `force` acceptés par `POST /api/tickets/:id/{reply,reply-file,apply-template}` (409 avec les messages arrivés depuis). Facultatifs : sans eux, comportement inchangé.

- Mise en attente jusqu'à une date (`utils/snooze.js`, tâche `ticket-wake`) : `POST /api/tickets/:id/snooze { until }`, `DELETE /api/tickets/:id/snooze` (permission « répondre ») ; réveil à la date, sur message du demandeur ou à la main ; événements `ticket_snooze` et `ticket_wake` au journal.
- Réouverture d'un ticket fermé par la réponse e-mail du demandeur dans son fil, pendant `reopenDays` jours (`PUT /api/email`, 0 à 90, 0 par défaut).

- Preuve des domaines des fournisseurs d'organisation par DNS TXT (`_datick-challenge.<domaine>`), « Vérifier les domaines » dans Instance → Connexion → Organisations. API : `POST /api/instance/org-sso/:id/verify-domains` (propriétaire de l'instance).

- Tickets épinglés (personnels) : `GET /api/tickets/pinned`, `POST`/`DELETE /api/tickets/:id/pin` ; bande « Épinglés » en tête de la liste.
- « Marquer comme spam » : `POST /api/tickets/:id/spam { block }` (permission de fermer ; `block` réservé aux fondateurs), `DELETE /api/tickets/:id/spam` ; événements `ticket_spam`, `ticket_not_spam`.

- Temps réel : événements numérotés par espace (`id:`), journal Redis court (`sse:log:<espace>`, 500 événements, 15 min) ; `GET /api/events` accepte `Last-Event-ID` ou `?lastEventId=` et renvoie ce qui a été manqué (mêmes filtres de visibilité), ou `resync` quand ce n'est plus gardé.

- Diagnostic e-mail : `GET /api/email/diagnostics` (fondateurs), bloc « Diagnostic » dans Réglages → E-mail.

- Brouillons synchronisés (`utils/ticketDrafts.js`, tâche `draft-purge`) : `GET /api/tickets/drafts`, `GET /api/tickets/:id/drafts`, `PUT /api/tickets/:id/drafts/:kind` (`reply` ou `note`) ; effacés à l'envoi, après 30 jours et à l'anonymisation du ticket.
- Onglets de tickets : `ticketTabs` dans `PUT /api/profile/ui-prefs` (12 au plus ; chaque clé envoyée remplace la sienne, les autres sont gardées), `GET /api/tickets/brief?ids=`.
- Vues : partage avec un rôle (`role_id`) ou tout le staff (`shared_all`, permission « Paramètres ») dans `POST`/`PATCH /api/ticket-views` ; `GET /api/ticket-views/share-options` ; épinglage `POST`/`DELETE /api/ticket-views/:id/pin`, `GET /api/ticket-views/pinned` (10 au plus) ; compteurs `POST /api/tickets/counts` ; filtre `match=any` (au moins un des opérateurs) dans `GET /api/tickets` et les vues.
- Recherche (`utils/searchQuery.js`) : opérateurs `org:` (avec les sous-organisations, `org:aucune`), `équipe:`, `sla:dépassé`, `type:incident|demande`, `champ:"Nom=valeur"` ; OU par virgules dans un opérateur, SAUF par `-` devant un opérateur ou un mot. Recherche globale de la palette : `GET /api/search?q=` (tickets visibles, articles pour qui les gère, organisations, parc s'il est activé).

- Corbeille (`utils/ticketTrash.js`, tâche `trash-purge`) : `POST /api/tickets/:id/trash` (ticket fermé, permission de fermer), `GET /api/tickets/trash`, `POST /api/tickets/:id/restore`, `DELETE /api/tickets/:id/trash` (anonymisation immédiate, fondateurs) ; anonymisation automatique après 30 jours ; événements `ticket_trash`, `ticket_restore`, `ticket_purge`.
- Portail par espace (Réglages → Fonctionnalités → Espace membre web) : nom affiché, icône d'onglet (PNG, WebP ou ICO, 50 Ko au plus, contenu contrôlé par ses premiers octets), 5 liens `https://` au plus, conditions d'utilisation et politique de confidentialité (adresse `https://` ou texte brut) ; champs `portalName`, `portalFavicon`, `portalLinks`, `portalTermsText`, `portalTermsUrl`, `portalPrivacyText`, `portalPrivacyUrl` de `PATCH /api/config`. Affichés dans l'espace membre, la base de connaissances publique (page rendue par le serveur comprise) et le widget.
- Portail par organisation (Organisations → Portail de l'organisation) : nom, logo, icône, couleur, accueil, liens, conditions et confidentialité pour les membres rattachés, hérités par les sous-organisations, champ par champ. `GET`/`PUT /api/organizations/:id/portal` (événement `organization_portal`, sans les contenus). Jamais montré sur une page publique.
- Workflows (`utils/workflow.js`, Réglages → Tickets → Workflow) : transitions de statut permises (depuis un statut ou n'importe lequel), chacune avec une permission de grade, une personne assignée et des champs à remplir au choix ; désactivés par défaut. `GET`/`PUT /api/workflow` (permission « Paramètres », événement `workflow_update`), `GET /api/tickets/:id/transitions`. Vérifiés dans `PATCH /api/tickets/:id/move` (409 ou 403, `workflow: true`), l'action groupée « statut » (refus dans `errors`), les macros, `/moveticket` et `PATCH /api/v3/tickets/:id` (409). Les déplacements automatiques (règles, mise en attente, validations) ne sont pas bloqués.

- SLA, prochaine réponse : objectif facultatif d'une politique (`nrtMinutes`). Une fois la première réponse donnée, chaque message du demandeur sans réponse fait courir un délai, compté depuis son plus ancien message sans réponse ; la réponse du staff termine le cycle. Visible sur la fiche (Objectifs SLA), dans la liste (« Prochaine réponse dépassée »), la file personnelle et le filtre « Hors délai ». Couvre aussi la fréquence de communication.
- SLA, historique par ticket (fiche → Objectifs SLA → Historique SLA, `GET /api/tickets/:id/sla`) : pauses et reprises (avec la durée de la pause), dépassements de chaque objectif (prise en charge, prochaine réponse, résolution, objectif interne) datés à leur échéance, prochaines réponses données à temps.
- SLA, exceptions justifiées : un dépassement se marque justifié avec un motif (3 à 500 caractères), permission « Paramètres » ; au journal (`ticket_sla_justified`, `ticket_sla_unjustified`), retirable (`PUT` / `DELETE /api/tickets/:id/sla/events/:eventId/justification`).
- SLA, rapport de conformité (Analytiques → Vue SLA → Conformité SLA, `GET /api/analytics/sla-compliance?from&to&policy&team`) : sur les tickets ouverts dans la période et visibles du lecteur, objectifs tenus, dépassés, justifiés, taux = tenus ÷ (tenus + dépassés − justifiés), par objectif, par politique et par équipe.
- Tests de changement d'heure (Europe/Paris) : échéances en heures ouvrées et sans calendrier, plages ouvrées à cheval sur le changement.
- Éditeur de workflow (ROADMAP 2.2) : schéma des statuts et transitions (clic sur deux statuts pour ajouter une transition) ; rattachement d'une transition à des types, sujets (et sous-sujets), services, équipes, organisations (et sous-organisations), la plus précise étant suivie ; brouillon sur le serveur (`PUT`/`DELETE /api/workflow/draft`) ; une version par publication, 50 gardées (`GET /api/workflow/versions`, `GET /api/workflow/versions/:id`, `POST /api/workflow/versions/:id/restore` vers le brouillon) ; simulation sur un ticket réel (`POST /api/workflow/simulate`, en tant que soi, un grade ou l'API) ; note facultative à la publication.
- Fournisseurs d'organisation (ROADMAP 2.7) : plusieurs fournisseurs pour les mêmes domaines s'ils sont rattachés à la même organisation (`POST /api/auth/sso/discover` renvoie `providers`, la page de connexion propose le choix) ; « SSO obligatoire sur les domaines vérifiés » (`required`) : pour le staff, mot de passe, passkey, LDAP, Discord et OIDC/SAML de l'instance refusés (403 `ssoRequired` ou `?error=sso_required`, statut `sso_required` au journal des connexions), pour les demandeurs plus de lien par e-mail ; comptes de secours (`breakGlass`, 10 au plus, événement `sso_break_glass` au journal de l'instance). Le propriétaire de l'instance et les fondateurs d'espace ne sont jamais concernés.

- **SLA des contrats** (ROADMAP 2.4) : un contrat d'organisation peut, en plus de son objectif SLA, désigner les **horaires** (calendrier) sur lesquels les délais de cet objectif se comptent (par exemple un support 24 h/24 pour un client, quand l'espace travaille en heures de bureau).
- Fiche ticket → **Objectifs SLA** : le nom de l'objectif appliqué, le contrat (et son organisation) qui l'a fourni, la mention « Délais comptés sur les horaires du contrat » et, si le contrat est terminé depuis, « Contrat terminé le … : ouvert pendant le contrat, le ticket garde cet objectif ».
- **Conformité SLA** (Analytiques → Vue SLA) : filtre **Contrat** et tableau **Par contrat** (« Sans contrat » pour les objectifs choisis autrement). `GET /api/analytics/sla-compliance` accepte `contract=<id>` et renvoie `byContract` et `contracts` (les contrats proposés au filtre).
- Organisations → Contrats : la ligne d'un contrat affiche son objectif SLA.

- **Permissions par champ personnalisé** (page **Champs**, bouton **Accès**) : qui **voit** le champ et qui peut le **modifier** (parmi ceux qui le voient) — tout le staff (par défaut), certains grades (et les grades au-dessus, comme la visibilité des tickets) ou les fondateurs seulement. Un champ masqué n'apparaît nulle part pour qui ne le voit pas : fiche du ticket, liste des champs, filtre de la liste, opérateur `champ:` de la recherche (ni trouvé ni exclu), fiche contact, variables des modèles de réponse (vides, dashboard et `/template`), message d'ouverture posté dans le salon Discord, message du workflow (« champ restreint »), API. Modifier sans le droit : 403, rien n'est écrit (contrôle de toutes les valeurs avant écriture).
- **Pièces jointes restreintes** : sous son message, chaque fichier conservé (e-mails, espace membre) a un bouton d'accès — staff et demandeur (par défaut), staff seulement, certains grades, fondateurs seulement. Contrôle serveur au téléchargement **et** à l'aperçu (403) ; pour les autres, le fichier est seulement marqué « Pièce jointe restreinte » (sans nom ni taille) ; le demandeur ne le voit plus dans l'espace membre (liste et téléchargement, 404). Au journal : « Accès à une pièce jointe modifié ». Le découpage d'un ticket garde la restriction sur la copie.
- **Permission de clé API `read_restricted`** (« Champs et pièces jointes restreints (API v2, v3) ») : sans elle, une clé voit ce que voit un membre du staff sans grade ; avec, l'accès complet.
- Routes : `PUT /api/tickets/:id/attachments/:fileId/access` ; `POST/PATCH /api/fields` acceptent `view_access`, `view_grade_ids`, `edit_access`, `edit_grade_ids`.

- Automatisations (ROADMAP 2.5, Réglages → Règles et automatismes) : conditions en **groupes** imbriqués (« toutes » ou « au moins une », deux niveaux de groupes sous la règle, 10 groupes et 20 conditions au plus) ; branche **Sinon** (`elseActions`, actions quand les conditions ne sont pas remplies) ; nouveaux déclencheurs **un tag est ajouté / retiré**, **quelqu'un est attribué / n'est plus attribué**, **une échéance SLA approche** (dernier quart du temps d'un objectif, une fois par échéance) et **appel du webhook entrant** ; nouvelles conditions **personne attribuée**, **tag ajouté ou retiré**, **objectif SLA qui approche** ; **au plus N fois par ticket** (`maxRuns`) ; nombre d'exécutions, tickets concernés et dernière exécution de chaque règle.
- Versions des règles : une par enregistrement (20 gardées), `GET /api/rules/:id/versions`, `POST /api/rules/:id/versions/:versionId/restore` (au journal, `rule_restore`).
- Simulation : `POST /api/rules/simulate { rule, limit, status }` sur les tickets récents visibles (200 au plus), sans rien modifier.
- Webhook entrant d'une règle : `POST /api/rule-hooks/:guildId/:ruleId/:secret { ticket, message }` (secret de 48 caractères comparé à temps constant, 120 appels par minute et par espace, avant la protection CSRF) ; `POST /api/rules/:id/hook-secret` crée une nouvelle adresse (au journal, `rule_hook_secret`).

### Modifié
- Réception e-mail : déduplication par `Message-ID` (ou expéditeur, date, objet, texte) dans `email_inbound_seen` ; un message IMAP dont le traitement échoue redevient non lu pour être retenté (5 fois par jour au plus).
- Effacement RGPD d'un demandeur et anonymisation des tickets : la file d'envoi et les livraisons de webhooks qui le nomment sont effacées aussi.
- Code : la vérification « ticket confidentiel » n'est plus faite deux fois dans `fireTicketWebhook` ; `emitWebhook`, devenu inutile, est retiré.
- **Choix du contrat d'un ticket** : c'est désormais le contrat en vigueur **le jour de l'ouverture du ticket** (dates incluses) qui porte un objectif SLA **actif** — celui de l'organisation, sinon de sa parente ; entre plusieurs, le plus récemment commencé. Avant, c'était le contrat en cours **aujourd'hui**, qu'il porte un objectif ou non : un ticket ouvert avant le début d'un contrat le prenait au premier recalcul (avec des échéances comptées depuis l'ouverture, donc parfois déjà dépassées), et un contrat sans objectif plus récent masquait celui qui en avait un.
- **Contrat expiré** : les tickets ouverts pendant le contrat gardent son objectif et ses horaires jusqu'à leur fermeture (les échéances ne bougent plus à l'expiration) ; les tickets ouverts après la fin suivent le choix habituel.
- Un contrat **renouvelé** automatiquement recalcule les tickets ouverts de l'organisation (ceux ouverts entre la fin du précédent et le passage de la tâche quotidienne prennent l'objectif du nouveau). Le renouvellement recopie le calendrier.
- Supprimer un calendrier le retire des contrats qui l'utilisaient.
- Sans contrat lié, le choix de l'objectif est inchangé (règle, puis critères).
- `GET /api/tickets/:id` : `fields` ne contient que les champs visibles, chacun avec `editable` ; nouveau `masked_vars` (variables des champs masqués, sans valeur).
- `GET /api/fields` : sans les champs masqués pour la personne ; chaque champ porte ses règles et `editable`. Un gestionnaire non fondateur ne peut régler que des accès qu'il a lui-même, et ne peut pas toucher à un champ qu'il ne voit pas (404) ou ne peut pas modifier (403).
- `PUT /api/tickets/:id/fields` : toutes les valeurs vérifiées avant d'écrire (avant : les effacements passaient avant une éventuelle erreur).
- `GET /api/tickets/:id/attachments` : liste aussi les fichiers des tickets qui ne sont pas venus par e-mail (fichiers de l'espace membre) ; champs `access`, `access_grade_ids`, `can_restrict` ; entrée `{ id, note_id, restricted: true }` pour un fichier masqué. La fiche ticket les affiche désormais pour tous les tickets.
- API v2 (`GET /tickets/{id}` et téléchargement) et v3 (champs de la réponse, `fields` en écriture → 403) suivent la permission `read_restricted`.
- Export / import de configuration : les règles d'accès des champs sont exportées (grades par nom) et réappliquées.
- Règles : « Arrêter après cette règle » vaut aussi quand la branche « Sinon » a joué ; une règle n'agit pas plus de 20 fois en une heure sur un même ticket (protection contre les boucles, toujours active) ; `POST /api/rules/test` renvoie l'arbre des conditions (`results` pour un groupe) et la branche (`branch`).
- Export / import de configuration : groupes de conditions, actions « Sinon » et limite par ticket repris ; la condition « personne attribuée » et l'adresse d'un webhook entrant ne sont pas exportées.

### Sécurité
- Fournisseur d'organisation (SSO) : un compte existant n'est plus rattaché par son adresse sur un domaine non prouvé, ni jamais s'il est fondateur d'un espace (nouvelles raisons de refus `sso_unverified_domain`, `sso_founder`). Le jeton SCIM d'une organisation n'adopte plus un compte existant dans ces mêmes cas. **Changement de comportement** : sur une instance existante, le propriétaire doit vérifier les domaines pour que des comptes déjà créés se connectent par le fournisseur de leur organisation pour la première fois (les comptes déjà rattachés ne sont pas touchés).

### Corrigé
- « Tester » une règle dont une action est un objectif SLA, une compétence, une escalade ou un message dans un salon échouait (action sans description) ; elle est maintenant décrite.
- Événement temps réel `assigned` filtré selon la visibilité du ticket (il était diffusé à tout le staff de l'espace).
- Calendriers : le jour du retour à l'heure d'hiver, une heure locale entre le changement en UTC et le changement local (01:00 à 03:00 à Paris) était placée une heure trop tard, et l'heure répétée prenait sa seconde occurrence. Une plage ouvrée de nuit ce jour-là (ex. 01:00–05:00) comptait 4 h au lieu de 5. `zoned()` essaie maintenant les décalages de la veille et du lendemain (aussi utilisé par les tickets récurrents).

### Migrations
- 112 : tables `email_inbound_seen` et `email_outbox`.
- 113 : table `webhook_deliveries`.
- 114 : colonnes `tickets.snoozed_until`, `tickets.snooze_prev_stage` (index), `email_settings.reopen_days`.
- 115 : table `ticket_pins`, colonnes `tickets.spam_at`, `tickets.spam_by`.
- 116 : colonnes `tickets.deleted_at` (index), `tickets.deleted_by`.
- 117 : colonnes `ticket_views.role_id` (index), `ticket_views.shared_all`, table `ticket_view_pins`.
- 118 : table `ticket_drafts`.
- 119 : colonnes `sla_policies.nrt_minutes`, `tickets.nrt_since`, `tickets.nrt_due_at` (index), table `ticket_sla_events`.
- 120 : colonnes `guild_config.portal_name`, `portal_favicon`, `portal_links`, `portal_terms_text`, `portal_terms_url`, `portal_privacy_text`, `portal_privacy_url`, table `organization_portal`.
- 121 : colonne `guild_config.workflow_enabled`, table `workflow_transitions`.
- Base commune : `login_logs.status` accepte `sso_required` (liste étendue au démarrage, rien de supprimé).
- 122 : colonnes `ticket_fields.view_access`, `view_grade_ids`, `edit_access`, `edit_grade_ids` ; `email_attachments.access`, `access_grade_ids`, `access_by`. Ajouts uniquement ; sans réglage, comportement inchangé.
- 123 : colonnes `contracts.calendar_id`, `tickets.sla_contract_id` (index `idx_tickets_sla_contract`). Ajouts uniquement.
- 124 : colonnes `workflow_transitions.scope`, `guild_config.workflow_draft`, table `workflow_versions` ; la clé unique (départ, arrivée) de `workflow_transitions` devient un index simple (deux transitions peuvent différer par leur rattachement ; aucune ligne supprimée).
- 125 : colonnes `ticket_rules.else_actions`, `ticket_rules.max_runs`, `ticket_rules.hook_secret`, tables `ticket_rule_runs` et `ticket_rule_versions`. Ajouts uniquement.

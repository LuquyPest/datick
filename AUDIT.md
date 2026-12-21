# Audit initial — Datick face à la mission « plateforme de ticketing professionnelle »

> Audit du 9 décembre 2026, sur `main` à `3c35d3e` (v11.0 à v11.5 fusionnées, dernière version publiée v10.0.0).
> Ce document fige l'état **initial**. L'avancement se suit dans [ROADMAP.md](ROADMAP.md), la dernière session dans [DEVELOPMENT_STATUS.md](DEVELOPMENT_STATUS.md).

## 1. Méthode

- Lecture du README, de `CONTRIBUTING.md` et des documents de conception `conception/v4.md` à `v11.md`.
- Inventaire du code : routes (`web/routes/`, 99 fichiers), services (`utils/`, 199 modules), pages et composants du dashboard, commandes Discord, schéma (167 tables, 113 migrations de tenant).
- Vérification **dans le code** de chaque exigence de la mission, pas seulement dans la documentation : présence d'une table, d'une route, d'un appel réel depuis l'interface, d'un test dans `tests/integration/harness.js`.
- Exécution des contrôles existants (section 5).

États : **EXISTING** (fonctionnel), **PARTIAL** (présent mais incomplet au regard de la mission), **MISSING** (absent).

## 2. Architecture constatée

| Élément | Constat |
|---|---|
| Serveur | Node 22, un seul processus : bot discord.js 14 + API Express 5 + tâches BullMQ (`bootstrap.js`, `index.js`, `web/server.js`) |
| Données | MariaDB 11 : une base globale (`ticketbot_global` : comptes, espaces, réglages d'instance) et **une base par espace** (`utils/tenantDb.js`, schéma `utils/tenantSchema.js`, migrations versionnées `utils/tenantMigrations.js`) |
| File et cache | Redis 7 : sessions, verrous, limitation de débit, bus SSE entre instances, files BullMQ (`utils/jobQueue.js`, tâches répétées) |
| Temps réel | SSE (`utils/sse.js`) avec bus Redis ; événements liés à un ticket filtrés par `canUserSeeTicket` |
| Frontend | React 19, Vite, Tailwind 4 ; ~60 pages, ~100 composants ; i18n maison (`dashboard/src/i18n/`, fr dans le code, en/es/de/it/pt en dictionnaires) |
| Haute dispo | actif-passif par élection d'un leader dans Redis (`utils/leader.js`) |
| Tests | une suite d'intégration unique (`tests/integration/harness.js`, ~10 800 lignes) contre MariaDB, Redis, OpenLDAP et Keycloak jetables ; test de fumée Playwright + axe-core du dashboard (WCAG 2.2 AA et clavier depuis la v12) ; test de charge hebdomadaire ; pas de tests unitaires séparés |
| CI | intégration, `npm audit`, ESLint, test de fumée, build du site et de l'image, charge hebdomadaire (à la demande depuis la v12) ; Dependabot avec fusion automatique |

**Isolation multi-tenant** : forte par construction (une base MariaDB par espace, le middleware `web/middleware/guild.js` fournit `req.guildDb` lié à l'espace de la session). Les clés Redis sont préfixées par l'espace. Les jetons (API, invités, liens signés) portent l'identifiant de l'espace et ne sont vérifiés que dans sa base.

**Organisations** : à l'intérieur d'un espace (table `organizations`) ; l'isolation entre organisations côté demandeur repose sur `utils/memberPortal.js` et la visibilité `portalVisibility` (none / manager / all).

## 3. Inventaire au regard de la mission

### 3.1 Gestion des tickets (§4)

| Fonctionnalité | État | Constat dans le code |
|---|---|---|
| Techniciens qui consultent un ticket | EXISTING | `utils/ticketPresence.js`, `POST /api/tickets/:id/presence` (battement 20 s) |
| Techniciens qui rédigent | EXISTING | `POST /:id/typing`, événement SSE `typing` filtré par visibilité |
| Détection des réponses simultanées | PARTIAL | côté navigateur seulement : avant d'envoyer, la fiche signale une réponse reçue en temps réel pendant la rédaction ou un collègue en train d'écrire ; rien côté serveur (un événement temps réel manqué laisse passer) |
| Collisions sur les champs (priorité, étape, équipe…) | MISSING | aucun contrôle : deux modifications concurrentes s'écrasent sans avertissement |
| Verrouillage optimiste | MISSING | `tickets.updated_at` existe mais n'est jamais comparé |
| Actualisation temps réel | EXISTING | SSE `ticket`, `note`, `note_update`, `participant_*` |
| Reconnexion temps réel | PARTIAL → TESTED (v12) | `EventSource` se reconnecte seul ; pas de rattrapage des événements manqués (pas de `Last-Event-ID`). v12 : événements numérotés, rejeu filtré, `resync` |
| Participants, observateurs, abonnés | EXISTING | `ticket_participants`, `ticket_followers`, `ticket_cc`, `ticket_assignees` (plusieurs techniciens) |
| Équipes collaboratrices | PARTIAL | une seule équipe par ticket (`tickets.team_id`) |
| Mentions | PARTIAL → TESTED (v12) | `@pseudo`, `<@id>`, `@Grade` dans les notes (`utils/mentions.js`) ; v12 : `@équipe` |
| Création au nom d'un utilisateur | EXISTING | `POST /api/tickets/open` (staff), API v1–v3 |
| Actions en masse | EXISTING | `POST /api/tickets/bulk` (statut, étape, priorité, tags, attribution, fusion…), 100 tickets max, visibilité vérifiée |
| Export d'une sélection | EXISTING | `GET /api/tickets/export` (CSV) |
| Épinglage d'un ticket | MISSING | seules les notes s'épinglent (`/notes/:id/pin`) |
| Marquer comme spam | PARTIAL | spam à l'entrée (e-mail, widget) ; pas d'action « spam » sur un ticket existant |
| Archivage | EXISTING | filtre `archived`, `utils/retention.js` |
| Corbeille avec restauration | MISSING | suppression = anonymisation/purge RGPD, sans corbeille |
| Transfert contrôlé entre organisations | PARTIAL | rattachement à une organisation modifiable ; pas de contrôle de divulgation (participants, pièces jointes, champs) |
| Numérotation personnalisable | MISSING | numéro = identifiant auto-incrémenté de l'espace |
| Mise en attente jusqu'à une date, réveil automatique | MISSING | les rappels (`ticket_reminders`) notifient mais ne changent pas l'état |
| Réouverture automatique sur réponse du demandeur | PARTIAL | Discord : bouton de réouverture ; e-mail : une réponse à un ticket **fermé** crée un nouveau ticket |
| Éditeur riche, Markdown, citations, liens | EXISTING | `FormatBar.jsx`, rendu `MessageContent.jsx` |
| Coller une capture (Ctrl+V), glisser-déposer | PARTIAL | `reply-file` accepte un fichier ; à vérifier finement dans l'interface |
| Brouillons automatiques par technicien et ticket | EXISTING | `useDraft` (localStorage, clé utilisateur + espace + ticket) ; **non synchronisés** entre appareils |
| Distinction réponse publique / note interne | EXISTING | `composeMode` reply/note |
| Envoi programmé | EXISTING | `scheduled_messages`, `utils/scheduledMessages.js` |
| Annulation d'envoi (délai) | MISSING | |
| Historique chronologique avec auteur | EXISTING | `GET /:id/history` (journal `audit_log`) |
| Valeurs avant/après | PARTIAL | présentes pour certaines actions seulement (`details` libre) |
| Distinction humain / API / automatisation | PARTIAL | acteurs « règle », « API », « SLA » existent, sans champ normalisé |
| Journal des consultations des tickets confidentiels | EXISTING | `ticket_access_log`, `GET /:id/access-log` |
| Tickets similaires sans IA | EXISTING | `utils/similarTickets.js` (FULLTEXT), doublons ouverts (`utils/openDuplicates.js`) |
| Incident majeur avec tickets liés | PARTIAL → TESTED (v12) | `incidents` + `incident_tickets` + page de statut ; problèmes ITIL avec résolution groupée. v12 : état, chronologie, mises à jour diffusées aux tickets liés et à la page de statut, organisations, services et composants touchés |

### 3.2 Recherche (§5)

| Fonctionnalité | État | Constat |
|---|---|---|
| Plein texte sur les messages et notes | EXISTING | index FULLTEXT sur `ticket_notes.content`, `utils/messageSearch.js` |
| Opérateurs `clé:valeur` | PARTIAL | `utils/searchQuery.js` : tag, de, avant/après, étape, priorité, statut, assigné, sujet — sans organisation, équipe, SLA, champs personnalisés |
| AND / OR / NOT, expression exacte | PARTIAL | AND implicite et guillemets ; ni OR ni NOT |
| Tolérance aux fautes | MISSING | |
| Autocomplétion, suggestions | PARTIAL | palette ⌘K (pages, tickets par numéro) ; pas de suggestions de filtres |
| Articles, organisations, parc, noms de pièces jointes | PARTIAL | recherches séparées par écran ; pas de recherche globale unifiée |
| Contenu des pièces jointes | MISSING | |
| Respect des permissions | EXISTING | `visibilityFilter` appliqué à la recherche |
| Historique des recherches | MISSING | |

### 3.3 Vues (§6)

| Fonctionnalité | État | Constat |
|---|---|---|
| Vues enregistrées | EXISTING | `ticket_views`, 20 par personne, partage avec une équipe |
| File personnelle triée par urgence SLA | EXISTING | `GET /api/tickets/queue` |
| Partage avec un rôle, vue globale | MISSING | équipe seulement |
| Conditions OR | MISSING | filtres combinés en ET |
| Colonnes personnalisables / redimensionnables / réordonnables | PARTIAL | choix des colonnes et préférences d'interface ; pas de redimensionnement ni de réordonnancement |
| Tri multiple, regroupement | MISSING | |
| Compteurs temps réel, épinglage dans la barre latérale | MISSING | |

### 3.4 Workflows (§7)

| Fonctionnalité | État | Constat |
|---|---|---|
| Statuts personnalisés | EXISTING | `ticket_stages`, `utils/stages.js` (avec catégorie « attente » qui met le SLA en pause) |
| Transitions autorisées, conditions, champs obligatoires par transition | MISSING | tout statut peut suivre n'importe quel statut |
| Éditeur graphique, versionnement, simulation | MISSING | |

C'est le plus gros manque structurel de la mission.

### 3.5 E-mail (§8)

| Fonctionnalité | État | Constat |
|---|---|---|
| Fils par jeton HMAC dans l'objet et Message-ID | EXISTING | `[#id-jeton]` ; réponse acceptée seulement avec le bon jeton **et** le bon expéditeur (ou une personne en copie) |
| Réponses automatiques, listes, MAILER-DAEMON ignorés | EXISTING | `AUTO()` dans `utils/emailTickets.js` |
| Boucles | EXISTING | en-tête `X-Loop`, `utils/mailFilter.js` |
| Spam et quarantaine | EXISTING | `email_quarantine`, en-têtes des serveurs de messagerie |
| Copies (Cc) | EXISTING | `ticket_cc` |
| Alias / plusieurs adresses | EXISTING | `email_addresses`, routage par sujet ou tag |
| Suppression de l'historique cité | EXISTING | `newText()` |
| **Déduplication à l'entrée (Message-ID)** | **MISSING** | un webhook rejoué par Mailgun/Postmark/SES, ou un message relu, crée un second ticket ou un second message |
| Message marqué lu avant traitement | risque | `\Seen` posé **avant** le traitement : une erreur de traitement perd le message sans trace |
| Rebonds (NDR) | PARTIAL | ignorés, pas exploités (adresse en échec non signalée) |
| Images CID, EML d'origine | MISSING | l'EML n'est gardé que pour la quarantaine |
| SPF/DKIM/DMARC | PARTIAL | lus dans les en-têtes pour le filtre anti-spam |
| **File d'envoi persistante, nouvelles tentatives** | **MISSING** | `sendToEmailOwner` envoie en direct ; en cas d'échec SMTP la réponse du staff **n'est jamais envoyée** et seul `email_settings.last_error` le garde |
| Historique des envois, rejeu | MISSING | |
| Diagnostic des boîtes | PARTIAL | `last_fetch_at`, `last_error`, carte e-mail de l'instance ; pas de compteurs ni de file visible |
| Signatures par technicien | EXISTING | `utils/signatures.js`, `EmailSignature.jsx` |

### 3.6 Dashboard (§9)

| Fonctionnalité | État |
|---|---|
| Palette ⌘K, raccourcis, visite guidée | EXISTING |
| Vue fractionnée liste + ticket | EXISTING |
| Onglets internes persistants | MISSING |
| Ticket précédent / suivant | PARTIAL (dans la vue fractionnée) |
| Thème clair / sombre / système, densité, langue | EXISTING |
| Fuseau horaire, format de date personnels | MISSING |
| Préférences synchronisées entre appareils | PARTIAL (`user_prefs` côté serveur pour une partie) → TESTED (v12) : `user_prefs.display_prefs` (thème, fuseau, format des dates, heure, menu, panneaux) |
| Panneaux redimensionnables | MISSING → TESTED (v12) : `Splitter` (souris, toucher, clavier), panneau de la fiche ticket et vue fractionnée |
| Accessibilité | PARTIAL (WCAG 2.1 AA automatique) → TESTED (v12) pour WCAG 2.2 AA automatique et le clavier scripté (lien d'évitement, focus, fenêtres modales, sans glisser, raccourcis à une touche désactivables) ; vérification par une personne (lecteurs d'écran, zoom, commande vocale) **non faite** |

### 3.7 SLA et OLA (§10)

| Fonctionnalité | État | Constat |
|---|---|---|
| Prise en charge, résolution, par priorité/type/sujet/canal | EXISTING | `sla_policies`, `utils/slaPolicies.js` |
| Calendriers multiples, fuseaux, jours fériés | EXISTING | `calendars`, `utils/calendars.js` (via `Intl`, donc changements d'heure gérés par le fuseau) |
| Pause en statut d'attente | EXISTING | `sla_paused_at`, `sla_paused_minutes` |
| Escalade par niveaux, OLA par équipe | EXISTING | `sla_escalations`, objectifs d'équipe |
| Délai de prochaine réponse, fréquence de communication | MISSING | |
| SLA selon contrat / organisation | PARTIAL | organisations avec SLA propres ; pas de lien direct contrat → politique |
| Historique des pauses et dépassements, exceptions justifiées | MISSING | seul le cumul est gardé |
| Tests changement d'heure | à vérifier | la suite couvre les heures ouvrées ; pas de cas DST explicite repéré |

### 3.8 Base de connaissances (§11)

| Fonctionnalité | État |
|---|---|
| Articles publics / internes, brouillons, traductions, avis, recherches sans résultat | EXISTING (`faq_entries`, `faq_feedback`, `kb_searches`) |
| Versions et restauration | EXISTING (`faq_revisions`, 50 par article) |
| Visibilité par organisation, équipe, rôle | MISSING (public / interne seulement) → TESTED (v12) : organisation et équipe existaient (v5.6) ; v12 ajoute « certains grades » (hiérarchie des tickets) |
| Responsable, date de révision, articles obsolètes | MISSING → TESTED (v12) : responsable, rythme de relecture, notification le jour de la relecture ; dates à relire et d'expiration (v5.6) |
| Validation avant publication | MISSING → TESTED (v12) : réglage par espace, permission `approve_kb`, modification en attente |
| Suggestion dans la fiche et avant ouverture | EXISTING |
| Article créé depuis un ticket résolu | MISSING → TESTED (v12) : brouillon staff depuis un ticket résolu ou fermé |
| Import / export Markdown | MISSING → TESTED (v12) : `.zip` / `.md`, en-tête avec les cibles par nom |

### 3.9 Portail (§12)

| Fonctionnalité | État |
|---|---|
| Ouverture, suivi, formulaires conditionnels, FAQ avant ouverture | EXISTING |
| Tickets de l'organisation selon les droits | EXISTING (`portalVisibility`) |
| Accord du responsable (catalogue) | EXISTING (v11.3) |
| Couleurs, logo de l'espace | EXISTING (`PortalBranding.jsx`) |
| Administrateur délégué côté client (gérer ses contacts) | MISSING → TESTED (v12) | `contacts.org_admin` (`utils/orgDelegation.js`) : ajout par e-mail, responsables, retrait, depuis l'espace membre ; journal source « Espace membre » |
| Brouillons de demande, ajout de participants par le demandeur | MISSING |
| Domaine personnalisé du portail | PARTIAL (adresse propre de la page de connexion d'une organisation, v11.1) |

### 3.10 SSO (§13)

| Fonctionnalité | État | Constat |
|---|---|---|
| OIDC, SAML, LDAP/AD, SCIM, passkeys, 2FA par rôle | EXISTING | testés contre Keycloak et OpenLDAP réels |
| Identité liée par (fournisseur, sujet) | EXISTING | `account_identities (provider, subject)` |
| Découverte par domaine | EXISTING | « Continuer avec l'adresse de mon organisation » |
| Messageries publiques refusées, domaine unique par fournisseur | EXISTING | |
| **Preuve de possession du domaine (DNS TXT)** | **MISSING** → TESTED (v12) | les domaines sont déclarés par le propriétaire de l'instance, sans vérification |
| **Rattachement d'un compte existant par l'adresse** | **risque** → corrigé (v12) | `staffAccount()` liait un compte existant dont l'adresse vérifiée est dans le domaine ; seul le propriétaire de l'instance était exclu, pas un fondateur d'espace. Le SCIM d'une organisation adoptait aussi un compte existant |
| Plusieurs fournisseurs par organisation | PARTIAL | un fournisseur par domaine |
| SSO obligatoire par organisation, comptes de secours | MISSING | |
| Liste et révocation des sessions | EXISTING | `user_sessions`, `utils/sessionsRevoke.js` |

### 3.11 Automatisations (§14)

| Fonctionnalité | État |
|---|---|
| Règles quand / si / alors, ordre, test, journal | EXISTING (`utils/ruleEngine.js` : 6 déclencheurs, ~15 conditions, ~20 actions) |
| Minuteries en heures ouvrées | EXISTING (`utils/ruleTimers.js`) |
| Groupes OR imbriqués, IF/ELSE | MISSING |
| Déclencheurs tag, affectation, SLA proche, webhook entrant | PARTIAL / MISSING |
| Action requête HTTP | PARTIAL (webhook de l'espace, protégé SSRF) |
| Versionnement, simulation sur tickets existants, limite d'exécutions | PARTIAL (test d'une règle) |

### 3.12 Notifications (§15)

| Fonctionnalité | État | Constat |
|---|---|---|
| Événements, destinataires, canaux (e-mail, Discord, SMS, Slack, Teams, push) | EXISTING | `notification_rules`, `user_notification_prefs` |
| **Centre de notifications persistant (lu / non lu, historique)** | **PARTIAL → TESTED (v12)** | la cloche (`NotificationContext.jsx`) gardait les notifications **en mémoire** : perdues au rechargement. v12 : `staff_notifications` (`utils/notificationCenter.js`), lu / non lu, historique, regroupement par ticket, ne pas déranger, résumé par e-mail |
| Ne pas déranger, plages silencieuses, résumé quotidien | MISSING | |

### 3.13 Rapports (§16)

| Fonctionnalité | État |
|---|---|
| Tableaux de bord personnels / partagés, rapports CSV / XLSX / PDF programmés | EXISTING |
| FCR, satisfaction (CSAT, NPS, CES), SLA, charge | EXISTING |
| **Médianes / percentiles** | **PARTIAL → TESTED (v12)** : médiane et 90e centile (rang le plus proche, `stageStats.percentile`) de première réponse et de résolution dans les rapports par groupe et leurs exports, la qualité (et par étape), la comparaison de périodes, le constructeur et le mode NOC |
| **Constructeur de rapports (dimensions libres, tableaux croisés, comparaison de périodes)** | **MISSING → TESTED (v12)** : `utils/reportBuilder.js`, 12 dimensions (dont état, mois, semaine, jour), 11 mesures, tableau croisé, période précédente de même longueur, lien partageable, export CSV |
| **Mode plein écran NOC** | **MISSING → TESTED (v12)** : page `/noc` sans menu, plein écran, `utils/nocBoard.js` relu toutes les 30 s et après un changement de ticket |
| **Méthodes de calcul documentées** | **PARTIAL → TESTED (v12)** : tableau dans la documentation (Équipe → Les rapports) et rappel « Méthodes de calcul » sous les rapports et le constructeur |

### 3.14 API et webhooks (§17)

| Fonctionnalité | État | Constat |
|---|---|---|
| API v1, v2, v3, OpenAPI (`/openapi.json`), page de documentation | EXISTING | |
| Clés d'idempotence | EXISTING | API v3 |
| Limitation de débit | EXISTING | |
| Clés API avec permissions | PARTIAL → TESTED (v12) | permissions par clé ; pas d'expiration, de rotation ni de comptes de service. v12 : durée de vie et durée maximale de l'espace, alertes 14 j et 1 j, rotation avec délai de transition, comptes de service (responsable, permissions héritées, désactivation) |
| Webhooks signés HMAC, protection SSRF (IP publique, DNS épinglé) | EXISTING | `utils/webhookEmitter.js` |
| Exemples d'intégration | PARTIAL → TESTED (v12) | un `curl` par route dans le dashboard, jamais exécuté : apostrophe non échappée, `cursor=1` refusé. v12 : fichiers et page dédiés, quatre langages, exécutés par les tests ; Power Automate non exécuté chez Microsoft |
| Horodatage | PARTIAL | dans le corps, pas en en-tête signé séparé |
| **Historique des livraisons, nouvelles tentatives, rejeu, désactivation après échecs** | **MISSING** | envoi unique, erreur avalée (`catch {}`) |
| Plusieurs abonnements webhook | PARTIAL | un webhook par espace + les extensions |

### 3.15 Sécurité (§18–19)

| Élément | État | Constat |
|---|---|---|
| Isolation des bases par espace | EXISTING | |
| CSRF | EXISTING | en-tête `X-Requested-With` exigé sur les écritures, cookies de session |
| SSRF | EXISTING | liste de blocage + DNS épinglé |
| Pièces jointes servies sans risque | EXISTING | `Content-Disposition: attachment`, `nosniff`, `CSP sandbox` |
| Antivirus | EXISTING | ClamAV sur tous les fichiers (v11.0) |
| Type MIME réel | EXISTING (lot 4.9) | `utils/fileType.js`, pour tout fichier gardé ou envoyé par le staff. Les fichiers envoyés par un demandeur sur Discord restent chez Discord et ne sont pas lus (sauf par l'antivirus) |
| Quotas de stockage par espace | EXISTING (lot 4.9) | limite de l'instance (`utils/fileStore.js`) et limite de l'espace |
| Secrets chiffrés, clé à part pour les sauvegardes | EXISTING | `utils/secretBox.js`, `BACKUP_PASSPHRASE_KEY` |
| Journal d'audit, export SIEM | EXISTING | v12 : journal des espaces chaîné et signé, vérifié chaque nuit, preuve à garder hors du serveur (celui de l'instance ne l'est pas) |
| Journal **inaltérable** (chaînage) | EXISTING (lot 4.5) | une modification reste possible pour qui a accès à la base, mais elle se voit (`utils/auditChain.js`) |
| Détection de secrets dans les tickets, partage de secret à usage unique | EXISTING (lot 4.10) | `utils/secretScan.js`, `utils/ticketSecrets.js` ; messages et sujets seulement, pas les champs personnalisés, les formulaires ni la quarantaine |
| Événement SSE `assigned` non filtré | défaut mineur | diffusé à tout le staff de l'espace (numéro du ticket et personne attribuée), même pour un ticket confidentiel |

### 3.16 Fiabilité (§20–21)

| Élément | État |
|---|---|
| Tâches répétées BullMQ avec verrous Redis, leader unique | EXISTING |
| Santé, métriques Prometheus, alertes, Grafana | EXISTING |
| Test de charge hebdomadaire avec seuils | EXISTING (300 ouvertures) ; pas de jeux de 100 000 / 1 000 000 tickets → **TESTED (v12)** : trois volumes avec objectifs, phase « Rapports », `docs/guide/performances.md` |
| Sauvegardes chiffrées, vérifiées, hors site, restauration d'un espace | EXISTING pour les bases. **Relevé au lot 4.7** : les pièces jointes et les images n'étaient pas dans la sauvegarde de nuit, et la documentation ne le disait pas → corrigé |
| Mise à jour réversible | EXISTING |
| File de messages persistante pour e-mails et webhooks, file d'échecs | MISSING |
| Traduction du dashboard (6 langues) | **Relevé au lot 4.7** : 240 modèles masqués par de plus généraux et textes des champs jamais traduits → corrigé. Reste **PARTIAL** : une phrase découpée en plusieurs morceaux par le code (`Texte {valeur} suite` en JSX) ne correspond à aucun modèle ; corrigé sur la page Santé, les autres pages n'ont pas été passées en revue |
| RPO / RTO documentés | MISSING → **TESTED (v12)** : `docs/guide/reprise-apres-sinistre.md`, vérifié par `tests/restore/run.sh` |

### 3.17 IA (§23)

| Fonction | État | Détail |
|---|---|---|
| Aide à la rédaction (résumé, réponse, correction, traduction) | EXISTING (lot 5.1) | `utils/aiAssist.js`, éteinte par défaut, deux accords nécessaires ; testée avec un fournisseur simulé, pas avec un vrai |
| Recherche sémantique | EXISTING (lot 5.2) | `utils/kbSemantic.js`, base de connaissances côté staff, éteinte par défaut, deux accords nécessaires ; pas sur les tickets ni pour les visiteurs (coût, confidentialité) |

## 4. Problèmes techniques relevés

1. **Pertes silencieuses** : e-mail sortant en échec, webhook en échec, e-mail entrant dont le traitement échoue après le marquage `\Seen`. Ce sont les défauts les plus graves pour un usage professionnel.
2. **Doublons possibles** à l'entrée e-mail (webhooks rejoués, relecture IMAP).
3. **Écrasements concurrents** sur la fiche ticket (pas de version).
4. **Rattachement SSO par adresse** sans preuve de domaine (voir 3.10).
5. **Duplication** : la vérification « ticket confidentiel » est faite deux fois dans `fireTicketWebhook`.
6. **Fichiers volumineux** : `web/routes/tickets.js` (1 984 lignes), `TicketDetail.jsx` (2 444), `Tickets.jsx` (1 258) — à découper au fil des modifications, sans réécriture d'ensemble.
7. **Version** : `package.json` en 10.0.0 alors que la v11 est fusionnée (corrigé par la publication de la v11.0.0).
8. **CI (corrigé au lot 4.6)** : il n'y avait ni analyse du code (CodeQL), ni analyse de l'image, ni SBOM ; la détection de secrets reste externe (GitGuardian).
9. **Diffusion SSE** : `canUserSeeTicket` est évalué pour chaque client à chaque événement (coût linéaire en nombre de connexions).
10. **Charge (relevé au lot 4.1, corrigé)** : à 1 000 000 de tickets, chaque ouverture de ticket relisait tous les tickets de l'espace pour la fiche contact (3 ouvertures par seconde) ; « Ma file » lisait jusqu'à 30 millions de messages ; la recherche comparait le sujet de chaque ticket (`LIKE '%…%'`, plus de 30 s pour des mots courants, sans limite de durée) ; les rapports filtraient les dates sans index ; l'export CSV chargeait toute la table en mémoire.
13. **Isolation entre espaces (vérifiée au lot 4.3)** : aucune fuite ni écriture d'un espace vers un autre sur les 804 routes. Le contrôle repose sur la session (espace choisi) et sur le rôle relu à chaque requête dans la base de l'espace ; un identifiant d'espace dans l'adresse, les paramètres, le corps ou un en-tête n'a pas d'effet pour une personne qui n'y est pas.
14. **Analyse du code et de l'image (lot 4.6)** : 85 alertes CodeQL lues une par une, sept défauts réels corrigés (liste et tri dans conception/v12.md § 3.34). L'image publiée v11.0.0 contient des vulnérabilités corrigées depuis dans Alpine et Node.js : seule une nouvelle publication les retire chez les utilisateurs.
12. **Concurrence (relevé et corrigé au lot 4.2)** : fermer, rouvrir et fusionner relisaient le ticket puis écrivaient sans condition ; deux actions simultanées passaient toutes les deux (doubles transcripts, messages, enquêtes et statistiques, deux salons, deux fusions, fusions croisées qui fermaient les deux tickets). La vérification de collision des réponses n'était pas sous verrou. Les relances et l'annulation d'une validation n'étaient pas atomiques.
15. **Créations simultanées (relevé et corrigé au lot 4.8)** : `createTicket` regroupe les créations simultanées d'une même personne, ce qui est voulu pour une rafale de MP. L'API, la supervision et les e-mails passaient par le même regroupement : des demandes différentes étaient fondues dans un seul ticket, avec une réponse 200. L'option `distinct` les met maintenant en file.
16. **Événements de webhook sans effet (relevé au lot 4.8, corrigé juste après)** : Réglages → Webhooks sortants proposait `ticket_note` et `ticket_priority`, mais le code n'envoyait que `ticket_open`, `ticket_close`, `ticket_claim` et `rule_applied`. Ce dernier n'était pas proposé, donc l'action « Webhook » d'une règle ne partait jamais vers le webhook de l'espace avec les cases par défaut. Les deux premiers sont maintenant envoyés, et `rule_applied` l'est toujours.
17. **Descriptions de l'API en français seulement (relevé au lot 4.8, corrigé juste après)** : les textes des routes viennent de la description OpenAPI du serveur ; la page « Documentation API » les traduit maintenant, et la suite d'intégration refuse une route sans traduction. Le fichier OpenAPI téléchargé reste en français.
18. **Fichiers qui ne suivaient pas leur ticket ou leur espace (relevé et corrigé au lot 4.9)** : un espace relié à un serveur Discord changeait d'identifiant mais ses fichiers restaient dans l'ancien dossier (pièces jointes et images perdues pour lui) ; un espace supprimé laissait ses fichiers sur le disque, sans fin ; les fichiers d'un membre effacé ou d'un ticket purgé attendaient la nuit, et ceux qu'il avait joints au ticket d'un autre n'étaient pas effacés ; sans réglages e-mail enregistrés, les fichiers sans usage n'étaient jamais nettoyés ; deux fichiers simultanés pouvaient dépasser la place permise.
19. **Conservation des pièces jointes sans réglages e-mail (relevé au lot 4.9, corrigé après le lot 5.2 : la page affiche « toujours » et un avis, le fondateur choisit la durée)** : un espace qui n'a jamais enregistré ses réglages e-mail voit « 90 jours » dans la page, mais les fichiers reçus par l'espace membre ou le widget sont gardés sans limite. Appliquer la règle effacerait d'un coup d'anciens fichiers : décision du propriétaire.
20. **Rotation de la clé de chiffrement incomplète (relevé et corrigé au lot 4.10)** : le script ne traitait que la 2FA, les boîtes e-mail, les connexions et les transcripts. Les secrets SMS, LDAP, SIEM, SAML, CRM, suivi de développement, chat, sauvegarde externe et SSO des organisations restaient sous l'ancienne clé, donc illisibles une fois celle-ci retirée. Il cherche maintenant toute valeur chiffrée, par sa forme, dans toutes les tables. Une instance qui a déjà changé de clé doit relancer le script avec l'ancienne.
21. **Consultation d'une pièce jointe confidentielle non inscrite (relevé et corrigé au lot 4.10)** : la colonne n'acceptait pas la valeur `attachment`, et l'erreur était ignorée. Les ouvertures passées ne peuvent pas être retrouvées.
22. **Mots de passe dans le journal (relevé et corrigé au lot 4.10)** : les extraits de messages y étaient écrits tels quels. Les nouveaux sont nettoyés ; un ancien l'est quand on masque son message.
11. **Charge (restant)** : la fiche ticket fait une trentaine de requêtes ; les moyennes « depuis toujours » des chiffres du dashboard et les compteurs des vues lisent toute la table (0,6 à 0,9 s à 1 000 000 de tickets) ; 5 connexions par espace dans `config.example.json` limitent un espace très actif.

## 5. Contrôles exécutés

| Contrôle | Résultat |
|---|---|
| `npm run lint` | réussi, 0 avertissement |
| `npm run test:integration` (MariaDB, Redis, OpenLDAP, Keycloak) | voir [DEVELOPMENT_STATUS.md](DEVELOPMENT_STATUS.md) (résultat réel de la session) |
| Test de fumée du dashboard | non exécuté dans cette session (passe en CI ; en local via `npm run test:smoke:docker`) |
| Test de charge | non exécuté à l'audit (CI hebdomadaire verte le 7 décembre 2026) ; lot 4.1 : 10 000, 100 000 et 1 000 000 de tickets en local, objectifs tenus (voir `docs/guide/performances.md`) |

## 6. Conclusion

Datick couvre déjà l'essentiel du périmètre d'un outil comme Zendesk ou GLPI côté assistance, avec une isolation par espace solide. Les écarts réels se regroupent en trois familles :

- **Fiabilité des échanges** (e-mail entrant et sortant, webhooks) : pas de file, pas de nouvelle tentative, pas de déduplication. À traiter d'abord.
- **Concurrence et confort du technicien** : verrouillage optimiste, mise en attente datée, corbeille, épinglage, centre de notifications persistant, onglets.
- **Personnalisation profonde** : workflows avec transitions, recherche avancée (OR/NOT, plus de clés), vues partagées par rôle, visibilité fine de la base de connaissances, administrateur délégué côté client.

# État de développement — dernière session

> À lire en premier à chaque reprise, puis vérifier la cohérence avec `git log` et `git status`.

**Session** : 9 au 11 décembre 2026 · **Branche** : `feat/v12-audit` (worktree `/opt/docker/sunset/datick-v12`), partie de `main` à `3c35d3e` · Push des branches et ouverture des PR autorisés par l'utilisateur ; ni fusion ni déploiement en production sans son accord. Rebasée sur `main` à `8d60387` (v11.0.0 publiée).

## Phase actuelle

Phase 1 — Fondamentaux du ticketing : terminée (1.1 à 1.16, lots 1 à 12, PR #292 à #303). Phase 2 — Personnalisation : terminée côté code (2.1 à 2.8, PR #304 à #311, fusionnées le 21 décembre) : 2.1 et 2.2 (workflows et leur éditeur), 2.3 (SLA), 2.4 (SLA des contrats), 2.5 (automatisations), 2.6 (permissions par champ et pièce jointe), 2.7 (SSO des organisations), 2.8 (portail). Phase 3 — Collaboration et expérience : terminée côté code (vérification manuelle de l'accessibilité restante) ; 3.1 (base de connaissances, branche `feat/v12-base-connaissances`, PR #312) 3.2 (incident majeur, branche `feat/v12-incident-majeur`, PR #313), 3.3 (mentions `@équipe`, branche `feat/v12-mentions-equipe`, PR #314) 3.4 (centre de notifications, branche `feat/v12-centre-notifications`, PR #315) 3.5 (administrateur délégué, branche `feat/v12-admin-delegue`, PR #316) 3.6 (préférences d'affichage, PR #317), 3.7 (rapports, PR #318) et 3.8 (accessibilité WCAG 2.2 AA, branche `feat/v12-accessibilite`, PR #319 ; partie automatique et clavier faite, vérification par une personne restante) faits, empilés sur 2.5. Phase 4 — Qualité professionnelle : en cours ; 4.1 (charge 10 000 / 100 000 / 1 000 000 tickets, branche `feat/v12-charge`, PR #320, empilée sur 3.8) 4.2 (concurrence, branche `feat/v12-concurrence`, PR #322, empilée sur la CI allégée #321) 4.3 (tests multi-tenant offensifs, branche `feat/v12-multitenant`, PR #323, empilée sur #322) 4.4 (clés API : durée de vie, rotation, comptes de service, branche `feat/v12-cles-api`, PR #324, empilée sur #323) et 4.5 (journal d'activité chaîné, branche `feat/v12-audit-chaine`, empilée sur #324) faits.

## Terminé dans cette session

| Élément | ROADMAP |
|---|---|
| Audit initial, fichiers de suivi | 0.1 – 0.3 |
| Déduplication des e-mails entrants (Message-ID ou empreinte des champs), retenter un message IMAP dont le traitement échoue | 1.1 |
| File d'envoi persistante des e-mails : nouvelles tentatives, backoff, erreurs temporaires / définitives, renvoi et annulation, historique 30 jours, écran dans Réglages → E-mail (6 langues) | 1.2 |
| Événement SSE `assigned` filtré par visibilité | 1.7 |
| Webhooks fiables : livraisons enregistrées, nouvelles tentatives, même identifiant, signature horodatée, renvoi / annulation / test, coupure après 10 échecs, RGPD (branche `feat/v12-webhooks`, migration 113) | 1.4 |
| Collisions sur la fiche ticket : valeur attendue par champ (priorité, étape, équipe, type, titre), verrou Redis par ticket, 409 avec l'auteur ; réponses vérifiées côté serveur (`since` / `force`) (branche `feat/v12-collisions`) | 1.5 |
| Mise en attente jusqu'à une date (réveil à la date, sur message du demandeur ou à la main, retour au statut d'avant, rappel aux responsables) ; réouverture d'un ticket fermé par la réponse e-mail du demandeur, délai réglable (branche `feat/v12-attente`, migration 114) | 1.8, 1.9 |
| SSO : preuve des domaines par DNS TXT ; un compte existant n'est rattaché par son adresse (connexion ou SCIM d'organisation) que sur un domaine prouvé, jamais celui d'un fondateur (branche `feat/v12-sso`) | 1.16 |
| Épingler un ticket (personnel), marquer comme spam (fermeture silencieuse, blocage au choix du fondateur) (branche `feat/v12-epingle`, migration 115) | 1.11 |
| Rattrapage du temps réel après reconnexion : événements numérotés, journal Redis court, rejeu filtré, `resync` (branche `feat/v12-sse`) | 1.6 |
| Diagnostic e-mail dans Réglages : voyant, contrôles, compteurs, erreurs fréquentes (branche `feat/v12-diag-email`) | 1.3 |
| Onglets de tickets persistants (préférences, suivis d'un appareil à l'autre) ; brouillons de réponse et de note synchronisés entre appareils (branche `feat/v12-onglets`, migration 118) | 1.14, 1.15 |
| Vues : partage par rôle ou avec tout le staff, épinglage dans la barre latérale, compteurs en temps réel, « au moins une condition » (branche `feat/v12-vues`, migration 117) | 1.13 |
| Recherche : opérateurs organisation, équipe, SLA, type, champ ; OU par virgules, SAUF par « - » ; recherche globale de la palette (tickets, articles, organisations, parc) (branche `feat/v12-recherche`) | 1.12 |
| Portail personnalisé : nom, icône d'onglet, liens, CGU et confidentialité par espace et par organisation (héritée par les sous-organisations) ; espace membre, base publique, widget (branche `feat/v12-portail`, migration 120) | 2.8 |
| Workflows : transitions de statut permises, permission de grade, personne assignée et champs obligatoires par transition, vérifiés partout où une personne ou l'API change le statut ; statuts inaccessibles signalés (branche `feat/v12-workflows`, migration 121) | 2.1 |
| Automatisations : groupes de conditions imbriqués, « Sinon », déclencheurs tag / attribution / échéance SLA proche / webhook entrant, versions, simulation sur les derniers tickets, limite par ticket et anti-boucle (branche `feat/v12-automatisations`, migration 125) | 2.5 |
| Base de connaissances : visibilité par grades, responsable et rythme de relecture avec notification, validation avant publication (permission « Valider les articles », modification en attente), article depuis un ticket résolu ou fermé, export / import Markdown (`.md`, `.zip`) (branche `feat/v12-base-connaissances`, migration 126) | 3.1 |
| Incident majeur : état, périmètre (organisations, services, composants), chronologie, mise à jour diffusée sur les tickets liés (demandeurs prévenus une fois) et la page de statut, tickets liés à la main ou d'un coup, panneau de la fiche ticket (branche `feat/v12-incident-majeur`, migration 127) | 3.2 |
| Mentions `@équipe` dans les notes internes : suggestions, une notification par personne, nom le plus long entre grade et équipe, notifications dans la langue de chacun (branche `feat/v12-mentions-equipe`, sans migration) | 3.3 |
| Centre de notifications persistant : lu / non lu, historique, regroupement par ticket, synchronisation entre onglets, ne pas déranger (jusqu'à une date, heures calmes), résumé par e-mail quotidien ou hebdomadaire, rétention 90 jours (branche `feat/v12-centre-notifications`, migration 128) | 3.4 |
| Administrateur délégué côté client : rôle donné sur la fiche contact ; dans l'espace membre, contacts de l'organisation et de ses filiales (ajout par e-mail avec invitation, responsables, retrait), connexion par e-mail des contacts ajoutés, journal (branche `feat/v12-admin-delegue`, migration 129) | 3.5 |
| Préférences d'affichage : fuseau, ordre des dates et heure 12 / 24 h sur toutes les dates du dashboard staff, panneau de la fiche ticket et vue fractionnée redimensionnables (souris, toucher, clavier), thème, menu, panneaux et dates synchronisés avec le compte (branche `feat/v12-preferences`, colonne globale `user_prefs.display_prefs`, sans migration d'espace) | 3.6 |
| Accessibilité WCAG 2.2 AA : règles 2.2 d'axe-core sur toutes les pages du test de fumée, test clavier scripté (lien « Aller au contenu », focus visible et non masqué, fenêtres modales, alternatives au glissement), un contour de focus pour tous les éléments, cibles de 24 px, fenêtres modales communes (`useDialog`), raccourcis à une touche désactivables, défauts de la page Grades corrigés, page de documentation ; vérification par une personne (lecteurs d'écran, zoom, commande vocale) pas faite | 3.8 |
| Journal d'activité chaîné et signé : détection des lignes changées ou supprimées en base, vérification de nuit et à la demande, effacements RGPD et rétention par marque signée, preuve hors du serveur, ancre, envoi au SIEM, redémarrage expliqué (branche `feat/v12-audit-chaine`, migration 132) | 4.5 |
| Analyse de sécurité : CodeQL et image publiée chaque semaine, inventaire SPDX de l'image et du dashboard, vulnérabilités corrigeables refusées ; défauts trouvés corrigés (branche `feat/v12-ci-securite`) | 4.6 |
| Reprise après sinistre : pièces jointes et images sauvegardées, essai de restauration chronométré, fréquence réglable, restauration en une commande sur une machine neuve, guide avec perte et durée (branche `feat/v12-pra`) | 4.7 |
| Exemples d'intégration exécutés par les tests : scripts (Python, JavaScript, PowerShell, cURL), récepteurs de webhooks, n8n, Power Automate, quatre langages dans « Documentation API » ; demandes simultanées d'un même expéditeur (API, supervision, e-mail) qui ne sont plus fondues en un ticket ; clé d'idempotence réservée avant la création (branche `feat/v12-exemples`, sans migration) | 4.8 |
| Événements de webhook `ticket_note` et `ticket_priority` réellement envoyés, `rule_applied` jamais filtré, descriptions de l'API traduites (branche `fix/v12-webhooks-evenements`, sans migration) | après 4.8 |
| Aide par IA, éteinte par défaut : résumé, réponse proposée, correction, traduction ; Claude ou service compatible OpenAI ; deux accords (propriétaire, fondateur), données nettoyées, rien d'envoyé sans une personne (branche `feat/v12-ia`, migration 135) | 5.1 |
| Recherche par le sens dans la base de connaissances, éteinte par défaut : articles suggérés, champ « Chercher un article », réponse proposée ; service compatible OpenAI, deux accords, seuil étalonné sur le modèle, repli sur la recherche par mots (branche `feat/v12-recherche-sens`, migration 136) | 5.2 |
| Secrets dans les messages : reconnus dans six langues, signalés (par défaut) ou masqués dès la réception, gardés chiffrés et lus au journal ; partage et demande par lien à usage unique ; rotation de la clé de chiffrement étendue à toutes les valeurs chiffrées (branche `feat/v12-secrets`, migration 134) | 4.10 |
| Fichiers : type lu dans le contenu, programme renommé refusé, limite de stockage par espace réglée par le propriétaire de l'instance, nettoyage de nuit et à la demande, fichiers effacés ou déplacés avec leur ticket, leur membre et leur espace (branche `feat/v12-pieces-jointes`) | 4.9 |
| Clés API : durée de vie (prédéfinie, date, durée maximale de l'espace), alertes 14 j puis 1 j dans le centre de notifications, rotation avec délai de transition (en-tête `X-Datick-Key-Rotated`) ou arrêt immédiat, comptes de service (responsable du staff, permissions héritées par leurs clés, désactivation), dernière IP, auteur de la révocation (branche `feat/v12-cles-api`, migration 131) | 4.4 |
| Tests multi-tenant offensifs : 804 routes lues dans le code, attaquées depuis l'espace A vers un espace B rempli de témoins (142 tables sur 144) par six profils ; aucune fuite, B inchangé ; le test détecte une fuite et une écriture introduites exprès (branche `feat/v12-multitenant`, sans changement du code applicatif) | 4.3 |
| Concurrence : 10 vérifications de deux actions simultanées (fermeture, réouverture, fusion, fusions croisées, réponses, deux champs, attributions, validations) ; 6 défauts corrigés par des transitions conditionnelles et la réponse sous le verrou du ticket ; section « À plusieurs sur le même ticket » (branche `feat/v12-concurrence`, sans migration) | 4.2 |
| Charge : trois volumes (10 000, 100 000, 1 000 000 de tickets) avec objectifs, données réalistes (historique, loi de Zipf), phase « Rapports », base en mémoire au choix ; cinq défauts corrigés (fiche contact à l'ouverture en O(N), « Ma file » sur tous les messages, recherche du sujet sans index et sans limite de durée, dates sans index, export en mémoire) ; page « Performances » (branche `feat/v12-charge`, migration 130) | 4.1 |
| Rapports : constructeur (lignes, colonnes ou tableau croisé parmi 12 dimensions dont mois et semaine, 11 mesures, période précédente, lien partageable, CSV), 90e centile à côté de chaque médiane de délai, mode NOC plein écran (`/noc`), méthodes de calcul documentées (branche `feat/v12-rapports`, sans migration) | 3.7 |
| Permissions par champ (qui voit, qui modifie) et par pièce jointe conservée, masquage partout (fiche, filtres, recherche, contact, modèles, salon, API), permission de clé API `read_restricted` (branche `feat/v12-permissions-champs`, migration 122) | 2.6 |
| SLA des contrats : objectif et horaires du contrat en vigueur à l'ouverture du ticket, gardés après la fin du contrat ; contrat affiché sur la fiche ; conformité SLA filtrée et ventilée par contrat (branche `feat/v12-sla-contrats`, migration 123) | 2.4 |
| SSO des organisations : plusieurs fournisseurs par organisation, SSO obligatoire sur les domaines prouvés, comptes de secours (branche `feat/v12-sso-organisations`, sans migration) | 2.7 |
| Éditeur de workflow : schéma cliquable, rattachement des transitions (types, sujets, services, équipes, organisations), brouillon serveur, versions, simulation sur un ticket (branche `feat/v12-workflows-editeur`, migration 124) | 2.2 |
| SLA : prochaine réponse, historique des pauses et dépassements, exceptions justifiées, rapport de conformité, tests de changement d'heure (bug de `zoned()` corrigé) (branche `feat/v12-sla`, migration 119) | 2.3 |
| Corbeille des tickets fermés : masqués partout (listes, rapports, espace membre, API), restauration, anonymisation après 30 jours ou tout de suite par un fondateur (branche `feat/v12-corbeille`, migration 116) | 1.10 |

Hors mission, à la demande de l'utilisateur : README mis à jour pour la v11 et v11.0.0 datée (PR #291, branche `docs/readme-v11`), puis publication de la v11.0.0.

## Fichiers modifiés (lot 1)

- Nouveaux : `utils/emailOutbox.js`, `dashboard/src/components/EmailOutbox.jsx`, `conception/v12.md`, `AUDIT.md`, `ROADMAP.md`, `ARCHITECTURE.md`, `CHANGELOG.md`, `DEVELOPMENT_STATUS.md`
- Modifiés : `utils/emailTickets.js`, `utils/tenantMigrations.js`, `utils/jobQueue.js`, `utils/sse.js`, `utils/ticketRetention.js`, `web/routes/emailSettings.js`, `web/routes/members.js`, `dashboard/src/components/EmailSettings.jsx`, `dashboard/src/i18n/{en,es,de,it,pt}.js`, `dashboard/src/data/patchnotes.js`, `docs/guide/integrations.md`, `docs/en/integrations.md`, `SECURITY.md`, `tests/integration/harness.js`

## Migrations créées

- 112 : `email_inbound_seen`, `email_outbox`
- 113 : `webhook_deliveries`
- 114 : `tickets.snoozed_until`, `tickets.snooze_prev_stage`, `email_settings.reopen_days`
- 115 : `ticket_pins`, `tickets.spam_at`, `tickets.spam_by`
- 116 : `tickets.deleted_at`, `tickets.deleted_by`
- 117 : `ticket_views.role_id`, `ticket_views.shared_all`, `ticket_view_pins`
- 118 : `ticket_drafts`
- 119 : `sla_policies.nrt_minutes`, `tickets.nrt_since`, `tickets.nrt_due_at`, `ticket_sla_events`
- 120 : colonnes `portal_*` de `guild_config`, `organization_portal`
- 121 : `guild_config.workflow_enabled`, `workflow_transitions`
- 122 : `ticket_fields.view_access`, `view_grade_ids`, `edit_access`, `edit_grade_ids`, `email_attachments.access`, `access_grade_ids`, `access_by`
- 123 : `contracts.calendar_id`, `tickets.sla_contract_id`
- 124 : `workflow_transitions.scope`, `guild_config.workflow_draft`, `workflow_versions`
- 125 : `ticket_rules.else_actions`, `max_runs`, `hook_secret`, `ticket_rule_runs`, `ticket_rule_versions`
- 131 : `service_accounts` ; `api_keys.previous_hash`, `previous_until`, `rotated_at`, `service_account_id`, `expiry_warned_days`, `last_used_ip`, `revoked_at`, `revoked_by` ; `guild_config.api_key_max_days`
- 132 : `audit_seals`, `audit_chain`
- 133 : `email_attachments.type_checked` ; base globale : `guilds.storage_quota_mb`
- 134 : `ticket_secrets` ; `guild_config.secret_mode` ; `ticket_access_log.kind` en VARCHAR(16)
- 135 : `guild_config.ai_enabled`, `ai_instructions`
- 136 : `guild_config.kb_semantic`, table `faq_embeddings`

## Tests exécutés (résultats réels)

| Contrôle | Résultat |
|---|---|
| Suite d'intégration sur `main` avant tout changement | 2336 réussies, 0 échec |
| Suite d'intégration sur la branche (lot 1) | 2354 réussies, 0 échec (18 nouvelles vérifications « e-mail v12 ») |
| Suite d'intégration, lot 2 (webhooks) | 2371 réussies, 0 échec (17 nouvelles vérifications « webhooks v12 ») |
| Suite d'intégration, lot 3 (collisions) | 2382 réussies, 0 échec (11 nouvelles vérifications « collisions v12 ») |
| Suite d'intégration, lot 2.5 (automatisations), empilé sur 2.6 | 2667 réussies, 0 échec (27 nouvelles vérifications « automatisations v12 »). Premier passage : 1 échec dû au test (« matrice: migration 55 » : tickets de test « urgents » insérés sans le niveau de priorité 4, corrigé dans les données du test) et arrêt de la suite dans « sauvegarde espace » (`ENOBUFS` : la sortie du script de déchiffrement dépassait la limite par défaut de 1 Mio de `execFileSync` avec les données de test ajoutées ; limite portée à 256 Mio dans le test, vérification inchangée) |
| Test de fumée du dashboard, lot 2.5 | dark : 165 réussis, 0 échec (groupes, « Sinon », webhook entrant sur la page Règles) ; en : 8 réussis, 0 échec |
| Suite d'intégration, lot 3.1 (base de connaissances), empilé sur 2.5 | 2704 réussies, 0 échec (37 nouvelles vérifications « base connaissances v12 »), au premier passage |
| Test de fumée du dashboard, lot 3.1 | dark : 169 réussis, 0 échec (validation, relecture, réglage de la validation sur la page FAQ ; panneau « Base de connaissances » de la fiche) ; en : 8 réussis, 0 échec |
| Suite d'intégration, lot 3.2 (incident majeur), empilé sur 3.1 | 2730 réussies, 0 échec (26 nouvelles vérifications « incident majeur v12 »). Passages précédents : arrêt de la suite (identifiants de demandeurs du test hors du format que le faux client Discord résout, corrigé dans le test) ; puis 1 échec de « journal: filtre catégorie », dont la liste de préfixes écrite à la main ignorait les liens de tickets classés « tickets » (problèmes, changements, et les nouveaux liens d'incident) : le test compare maintenant chaque ligne à la catégorie définie dans `utils/audit.js` |
| Test de fumée du dashboard, lot 3.2 | dark : 174 réussis, 0 échec (état, suivi, diffusion, chronologie, tickets liés, panneau de la fiche) ; en : 8 réussis, 0 échec |
| Suite d'intégration, lot 3.3 (mentions `@équipe`), empilé sur 3.2 | 2738 réussies, 0 échec (8 nouvelles vérifications « mentions équipe v12 »). Premier passage : 3 échecs qui ont révélé un défaut réel — « @Support N2 v12 » visait aussi le grade « Support » (corrigé : à chaque `@`, le nom le plus long l'emporte) — et un test de langue écrit sans passer la langue du bot en « automatique » (corrigé dans le test) |
| Test de fumée du dashboard, lot 3.3 | dark : 175 réussis, 0 échec (suggestion d'une équipe en tapant « @Pai » dans une note) ; en : 8 réussis, 0 échec. Deux premiers passages : la vérification cliquait sur le bandeau d'une note épinglée « Note interne : … » au lieu du bouton de mode (sélecteur corrigé, nom exact) |
| Suite d'intégration, lot 3.4 (centre de notifications), empilé sur 3.3 | 2772 réussies, 0 échec (34 nouvelles vérifications « centre notifications v12 »). Premier passage : 1 échec dû au test — S1 avait coupé le MP d'attribution dans un test antérieur ; le test le rallume le temps de la vérification puis rétablit la préférence |
| Test de fumée du dashboard, lot 3.4 | dark : 180 réussis, 0 échec (page Notifications, historique, cloche regroupée par ticket, réglages) ; en : 8 réussis, 0 échec |
| Suite d'intégration, lot 3.5 (administrateur délégué), empilé sur 3.4 | 2793 réussies, 0 échec (21 nouvelles vérifications « administrateur délégué v12 »). Premier passage : 15 échecs, dus au test (identifiant Discord que le faux client ne reconnaît pas comme membre du serveur) ; le test utilise une identité e-mail, et le code laisse aussi l'administrateur se connecter par e-mail. La vérification de l'invitation, resserrée, a ensuite révélé un défaut réel : le lien pointait vers `/espace/espace/connexion` (puis vers la page qui attend un jeton) ; il mène maintenant à l'accueil de l'espace membre |
| Test de fumée du dashboard, lot 3.5 | dark : 182 réussis, 0 échec (contacts de l'organisation, formulaire d'ajout) ; en : 8 réussis, 0 échec |
| Suite d'intégration, lot 3.6 (préférences d'affichage), empilé sur 3.5 | 2808 réussies, 0 échec (15 nouvelles vérifications « préférences affichage v12 »). Premier passage : 2 échecs dus au test (session « autre appareil » révoquée plus tôt dans la suite) ; le test crée sa propre session |
| Test de fumée du dashboard, lot 3.6 | dark : 184 réussis, 0 échec (réglages Dates et heures ; préférences du compte appliquées : dates année-mois-jour, panneau de 400 px élargi au clavier) ; en : 8 réussis, 0 échec |
| Suite d'intégration, lot 3.7 (rapports), empilé sur 3.6 | 2829 réussies, 0 échec (21 nouvelles vérifications « rapports v12 »). Premier passage : 1 échec dû au code (le constructeur gardait 8 mesures au plus et perdait la 9e demandée) ; limite retirée |
| Test de fumée du dashboard, lot 3.7 | dark : 186 réussis, 0 échec (constructeur avec période précédente, mode NOC). Premier passage : 1 échec d'accessibilité (contraste du tableau par équipe du mode NOC), corrigé ; en : 8 réussis, 0 échec |
| Suite d'intégration, lot 3.8 (accessibilité), empilé sur 3.7 | 2833 réussies, 0 échec (4 nouvelles vérifications « accessibilité v12 ») |
| Suite d'intégration, lot 4.1 (charge), empilé sur 3.8 | 2840 réussies, 0 échec (7 nouvelles vérifications « charge v12 » : index de la migration 130, recherche par début de mot dans le sujet et le pseudo, extrait, filtre de statut, export CSV en plusieurs paquets) |
| Test de fumée, CI allégée (branche `feat/v12-ci`) : attente fixe de 1,6 s seulement sur les pages à graphique, mouvement réduit | dark seul : 575 s avant, dark + en : 347 s après (en local, image Playwright), 195 réussis, 0 échec, mêmes vérifications |
| Suite d'intégration, lot 4.5 (journal chaîné), empilé sur 4.4 | 2916 réussies, 0 échec (25 nouvelles vérifications « journal chaîné v12 »). Premier passage interrompu par un vrai défaut : interblocage entre deux scellements simultanés, corrigé. Deuxième : 2 échecs dus au test (recherche trop large, clé d'origine non déclarée), corrigés dans le test |
| Suite d'intégration, lot 4.6 (analyse de sécurité), empilé sur 4.5 | 2925 réussies, 0 échec (9 nouvelles vérifications « analyse de code v12 »). Contre-épreuve sur l'ancien code : 8 échouent ; la 9e (iCalendar) était mal écrite, refaite |
| Image Docker, lot 4.6, en CI | inventaire de 288 paquets npm et 18 paquets Alpine. Premier passage refusé : vulnérabilités corrigeables d'Alpine (OpenSSL, BusyBox, zlib), plus aucune après `apk upgrade`. CodeQL : 85 alertes, 32 restantes, toutes fausses (§ 3.34) |
| Reprise après sinistre, lot 4.7 (`npm run test:restore`, local) | 24 réussies, 0 échec ; instance vide restaurée en 27 s ; copie de 2 000 fichiers de 100 Ko en 31 s, remise en 45 s |
| Suite d'intégration, lot 4.7, empilé sur 4.6 | 2927 réussies, 0 échec (2 nouvelles) |
| Traductions, lot 4.7 (`npm run test:i18n`) | complètes dans les 5 langues : 3649 textes, 1388 modèles, aucun masqué |
| Test de fumée du dashboard, lot 4.7 (sombre, mobile, anglais, local) | 364 réussies, 0 échec ; page Instance → Santé ajoutée aux écrans vérifiés en anglais |
| Suite d'intégration, lot 4.8, empilé sur 4.7 | 2976 réussies, 0 échec (49 nouvelles : 45 « exemples v12 », 4 « arrivées simultanées v12 »). Contre-épreuve sur l'ancien code serveur : 6 échouent (API, supervision, e-mail) |
| CI de la PR #331 | toute verte (intégration, image, restauration, test de fumée, documentation) ; exemples PowerShell exécutés avec le `pwsh` de la machine de GitHub |
| Workflows n8n, lot 4.8 (`N8N=1`, n8n 3.6.6, local) | 4 vérifications de plus, réussies : import et publication, formulaire → ticket, webhook signé → ticket relu, appels falsifiés ou anciens → 401. Pas lancé en CI (image de 2 Go) |
| PowerShell, lot 4.8 | `datick.ps1` et les extraits exécutés sous PowerShell 7 ; compatibilité 5.1 vérifiée par PSScriptAnalyzer, pas exécutée |
| Power Automate, lot 4.8 | fichiers valides selon le schéma Logic Apps de Microsoft (vérifié à la main), appels HTTP acceptés par un vrai Datick ; **jamais exécutés chez Microsoft** |
| Test de fumée du dashboard, lot 4.8 (sombre, anglais, local) | 202 réussis, 0 échec (2 nouveaux) ; passage anglais relancé après la dernière retouche de la page |
| Traductions et documentation, lot 4.8 | 3653 textes, 1388 modèles, complets ; construction VitePress réussie, ancres vérifiées |
| Correction après le lot 4.8 (événements de webhook, descriptions de l'API) | intégration : 2984 réussies, 0 échec (8 nouvelles ; 6 échouent sur l'ancien code serveur) ; test de fumée (sombre, anglais) : 202 réussis, 0 échec, après correction d'une page « Documentation API » vide en français qu'il avait relevée ; 3708 textes, 1388 modèles, complets ; documentation construite |
| CI de la PR #332 | toute verte (intégration, test de fumée, documentation, analyse) |
| Suite d'intégration, lot 4.9 | 3013 réussies, 0 échec (29 nouvelles, `tests/integration/files.js`). Contre-épreuve : sept protections retirées une par une, chacune fait échouer au moins un test |
| Test de fumée du dashboard, lot 4.9 (sombre, anglais, local) | 202 réussis, 0 échec |
| Traductions et documentation, lot 4.9 | 3725 textes, 1404 modèles, complets ; construction VitePress réussie, ancres vérifiées |
| CI de la PR #333 | toute verte (intégration, test de fumée, documentation, analyse) |
| Suite d'intégration, lot 4.10 | 3063 réussies, 0 échec (50 nouvelles, `tests/integration/secrets.js`). Premier passage : 1 échec dans un test du planning, qui lisait l'heure deux fois (15 jours au lieu de 14 à une milliseconde près) ; corrigé dans le test, même vérification. Contre-épreuve : quatorze protections retirées une par une, chacune fait échouer au moins un test (la dernière après correction du test « deux clics ») |
| Test de fumée du dashboard, lot 4.10 (sombre, anglais, local) | 205 réussis, 0 échec |
| Traductions et documentation, lot 4.10 | 3802 textes, 1405 modèles, complets ; construction VitePress réussie, ancres vérifiées |
| CI de la PR #334 | intégration, test de fumée, documentation et analyse verts. GitGuardian (alerte 43428540, « Username Password ») relevait des exemples de mots de passe écrits en clair dans `tests/integration/secrets.js`, pas l'adresse `postgres://` comme diagnostiqué d'abord. Avec l'accord du propriétaire (21 décembre), l'historique des PR #334, #335 et #336 a été réécrit deux fois : l'adresse, puis ces exemples, maintenant tirés au hasard à chaque passage (reconnus 2000 fois sur 2000). GitGuardian vert depuis. Contenus finaux identiques à part ce fichier, auteurs et dates gardés, anciens commits gardés en local sous `refs/sauvegarde/` |
| Suite d'intégration, lot 5.1 | 3093 réussies, 0 échec (30 nouvelles, `tests/integration/ai.js`, avec un fournisseur simulé). Contre-épreuve : quinze protections retirées une par une, chacune fait échouer au moins un test |
| Test de fumée du dashboard, lot 5.1 (sombre, anglais, local) | 209 réussis, 0 échec |
| Traductions et documentation, lot 5.1 | 3862 textes, 1411 modèles, complets ; construction VitePress réussie, ancres vérifiées |
| Suite d'intégration, lot 5.2 | 3131 réussies, 0 échec (38 nouvelles, `tests/integration/semantic.js`, avec un service simulé). Contre-épreuve : 21 protections retirées une par une ; 20 vues du premier coup, la dernière (espace éteint, vecteurs pas encore effacés) après ajout d'un test |
| Test de fumée du dashboard, lot 5.2 (sombre, anglais, local) | 210 réussis, 0 échec |
| Comparaison de 2000 articles (1536 nombres chacun), lot 5.2 | 25 à 40 ms, lecture en base comprise, en local |
| Traductions et documentation, lot 5.2 | 3887 textes, 1414 modèles, complets ; construction VitePress réussie, ancres vérifiées |
| Option de conservation des pièces jointes (après le lot 5.2) | 3133 réussies, 0 échec (2 nouvelles dans `tests/integration/files.js`, qui échouent sur l'ancien code) ; fumée 210 réussis ; documentation construite |
| CI de la PR #335 | toute verte (intégration, test de fumée, documentation, analyse, image Docker, reprise après sinistre, GitGuardian) |
| Test de fumée du dashboard, lot 4.5 | dark : 191 réussis (2 nouveaux), en : 8 réussis, 0 échec |
| Mesure du journal chaîné, 1 000 000 de lignes, en local (base en mémoire) | scellement initial 34 s, une ligne 3 à 5 ms, vérification complète 14 s (159 Mo), purge de 480 000 lignes 50 s ; environ 150 octets par sceau |
| Suite d'intégration, lot 4.4 (clés API), empilé sur 4.3 | 2891 réussies, 0 échec (33 nouvelles vérifications « clés API v12 »). Premier passage : 3 échecs dans le test des alertes, qui supposait un seul fondateur (l'espace en a 4 à ce stade de la suite ; chaque étape était bien envoyée une fois à chacun) ; corrigé dans le test |
| Test de fumée du dashboard, lot 4.4 | dark : 189 réussis (2 nouveaux : rotation en cours, comptes de service), en : 8 réussis, 0 échec |
| Documentation, lot 4.4 | construction VitePress réussie |
| Suite d'intégration, lot 4.3 (multi-tenant), empilé sur 4.2 | 2858 réussies, 0 échec (6 nouvelles vérifications « multi-tenant v12 » : 804 routes, 4000 requêtes, 3204 refusées, 7 réponses 501 voulues « notifications non configurées »). Deux premiers passages : remplissage de B à 0 puis 63 tables sur 92 (insertion par objet refusée par l'accès à la base, colonnes JSON) ; corrigé dans le test. Avec une fuite et une écriture introduites exprès : 2 échecs, comme attendu |
| Suite d'intégration, lot 4.2 (concurrence), empilé sur la CI allégée | 2852 réussies, 0 échec (12 nouvelles vérifications « concurrence v12 », dont 2 qui contrôlent la mise en place). Premier passage : 2 échecs dus au test (le valideur de la suite n'existait plus à ce moment ; recréé dans le bloc). Les mêmes tests sur l'ancien code : 6 échecs (fermetures, réouvertures, fusion double, fusions croisées, réponses, relances), ce qui confirme qu'ils détectent les défauts |
| Test de fumée du dashboard, lot 4.2 | dark : 187 réussis, en : 8 réussis, 0 échec |
| CI de la PR #321 (CI allégée) | **échec** au premier passage d'un test sans rapport avec la modification : « SSO organisations v12 : domaine prouvé → mot de passe refusé » lisait le journal des connexions avant son écriture (`logLogin` n'est pas attendu par la route). Corrigé dans le test (attente de la ligne, 2 s au plus) ; suite d'intégration en local : 2840 réussies, 0 échec |
| Test de fumée du dashboard, lot 4.1 | dark : 187 réussis, 0 échec ; en : 8 réussis, 0 échec |
| Test de charge, lot 4.1, en local (4 cœurs, base en mémoire) | 10 000 : objectifs tenus (113 requêtes / s, 95e centile 1,0 s, création 143 / s, lecture lourde la plus lente 0,24 s, 309 Mo). 100 000 : tenus (132 requêtes / s, 95e centile 0,73 s, création 151 / s, lecture lourde la plus lente 1,5 s, 408 Mo). 1 000 000 : tenus (61 requêtes / s, 95e centile 1,6 s, création 152 / s, recherche de mots très courants arrêtée à 5 s comme prévu, lecture lourde la plus lente 4,4 s, 569 Mo). Avant les corrections, à 1 000 000 : 10 requêtes / s, 95e centile 9,8 s, création 3 / s |
| Test de fumée du dashboard, lot 3.8 (règles WCAG 2.2 AA d'axe-core, test clavier) | dark : 187 réussis, 0 échec (dont le test clavier : 210 arrêts) ; en : 8 ; light : 174 ; mobile : 160 ; pro : 174 ; pro-light : 174 ; tous sans échec. Premier passage avec les règles 2.2 : 137 relevés de taille de cible (7 éléments), corrigés ; premier test clavier : focus non rendu au bouton d'origine quand un champ de la fenêtre prend le focus seul, corrigé |
| Suite d'intégration, lot 2.6 (permissions par champ et pièce jointe), empilé sur 2.4 | 2640 réussies, 0 échec (34 nouvelles vérifications « permissions champs v12 ») au premier passage après rebase. Avant rebase, premier passage : 1 échec dû au code (« journal: filtre catégorie », action nommée `attachment_access` au lieu de `ticket_attachment_access`), corrigé dans le code |
| Test de fumée du dashboard (dark), lot 2.6 | 162 réussis, 0 échec (pièce jointe restreinte, accès d'un champ) |
| Suite d'intégration, lot 2.4 (SLA des contrats), empilé sur 2.7 | 2606 réussies, 0 échec (18 nouvelles vérifications « sla contrats v12 »), au premier passage après rebase |
| Test de fumée du dashboard (dark), lot 2.4 | 160 réussis, 0 échec |
| Suite d'intégration, lot 2.7 (SSO des organisations) | 2588 réussies, 0 échec (9 nouvelles vérifications « SSO organisations v12 »), au premier passage |
| Test de fumée du dashboard (dark), lot 2.7 | 160 réussis, 0 échec (SSO obligatoire et comptes de secours dans Instance → Connexion) |
| Suite d'intégration, lot 2.2 (éditeur de workflow) | 2579 réussies, 0 échec (20 nouvelles vérifications « éditeur workflow v12 »). Premiers passages, dus au test : arrêt dans le nettoyage (`ticket_subjects` relu déjà décodé, renvoyé tel quel), puis 1 échec d'un test plus loin (« types: migration 53 » compte les tickets d'un autre type que « demande » ; le ticket « incident » du bloc est remis en « demande » au nettoyage) |
| Test de fumée du dashboard (dark), lot 2.2 | 159 réussis, 0 échec (brouillon et simulation de la page Workflow) |
| Suite d'intégration, Phase 2 empilée (portail + workflows + SLA, après rebase) | 2559 réussies, 0 échec (19 « portail v12 », 24 « workflow v12 », 29 « sla v12 ») ; portail + workflows seuls : 2530 réussies, 0 échec |
| Test de fumée du dashboard (dark), Phase 2 empilée | 157 réussis, 0 échec ; portail + workflows seuls : 155 réussis, 0 échec |
| Suite d'intégration, lot portail (2.8) | 2506 réussies, 0 échec (19 nouvelles vérifications « portail v12 »). Premier passage : arrêt de la suite dû au test (identifiants de membres déjà pris par un contact du harness) ; deuxième : 1 échec dû au test (lecture de la colonne `details` du journal) |
| Test de fumée du dashboard (dark), lot portail | réussi, 0 échec |
| Suite d'intégration, lot 13 (workflows) | 2511 réussies, 0 échec (24 nouvelles vérifications « workflow v12 »), au premier passage |
| Test de fumée du dashboard (dark), lot 13 | 155 réussis, 0 échec (nouvelle page « Workflow »). Premier passage : 1 échec dû au test (adresse `/settings?tab=workflow` au lieu de `/reglages/workflow`, la redirection ne connaît que les anciens onglets) |
| Suite d'intégration, lot SLA (2.3) | 2516 réussies, 0 échec (29 nouvelles vérifications « sla v12 »). Premier passage : 1 échec dû au test (la session S2 avait déjà reçu `view_tickets` à cet endroit du harness), corrigé avec un membre du support sans grade. Les tests de changement d'heure ont révélé un vrai bug de `zoned()`, corrigé |
| Test de fumée du dashboard (dark), lot SLA | 156 réussis, 0 échec. Premier passage : **échec** d'accessibilité (bouton « Actualiser » existant de la vue SLA sans nom accessible), corrigé |
| Suite d'intégration, lot 12 (onglets, brouillons) | 2487 réussies, 0 échec (12 nouvelles vérifications « brouillons v12 » / « onglets v12 ») |
| Test de fumée du dashboard (dark), lot 12 | 154 réussis, 0 échec |
| Suite d'intégration, lot 11 (vues) | 2475 réussies, 0 échec (13 nouvelles vérifications « vues v12 »). Premier passage : 1 échec dû au test (`de:` est lui-même un opérateur, donc « au moins une condition » le comptait aussi) |
| Test de fumée du dashboard (dark), lot 11 | 154 réussis, 0 échec. Premier passage : **échec** d'accessibilité (contraste des compteurs de vues, `opacity-70` sur du texte de 10 px) sur 3 pages ; corrigé (couleur du bouton, sans opacité) |
| Suite d'intégration, lot 10 (recherche) | 2462 réussies, 0 échec (20 nouvelles vérifications « recherche v12 » / « recherche globale v12 »). Premier passage : 6 échecs. 5 dus au test (d'autres blocs du harness ont des tickets « remboursement » ; comparaison limitée aux tickets du bloc) et 1 vrai défaut : le OU ne gérait pas les valeurs entre guillemets (`tag:"VIP op","Gold op"`), corrigé dans le parseur |
| Test de fumée du dashboard (dark), lot 10 | 154 réussis, 0 échec |
| Suite d'intégration, lot 9 (corbeille) | 2442 réussies, 0 échec (10 nouvelles vérifications « corbeille v12 »). Premier passage : arrêt de la suite dû au test (session membre déjà déconnectée à cet endroit du harness), corrigé avec une session membre dédiée |
| Suite d'intégration, lot 8 (diagnostic e-mail) | 2432 réussies, 0 échec (6 nouvelles vérifications). Premier passage : 3 échecs et arrêt de la suite, dus au test (session fondateur `F` déjà déconnectée à cet endroit du harness), corrigé avec la session `FV` |
| Suite d'intégration, lot 7 (rattrapage SSE) | 2426 réussies, 0 échec (8 nouvelles vérifications « SSE v12 ») |
| Suite d'intégration, lot 6 (épingler, spam) | 2418 réussies, 0 échec (10 nouvelles vérifications « épingle v12 » / « spam v12 »). Premier passage : 1 échec dû au test (le support choisi avait reçu un grade plus tôt dans le harness), corrigé avec un ticket restreint à un grade que personne n'a |
| Suite d'intégration, lot 5 (SSO) | 2408 réussies, 0 échec (8 nouvelles vérifications « SSO v12 ») |
| Suite d'intégration, lot 4 (attente, réouverture) | 2400 réussies, 0 échec (12 « attente v12 », 6 « e-mail v12 » de réouverture). Premier passage : 2 échecs, dus au test (salon Discord inexistant pour le faux client), corrigés en utilisant un ticket sans salon |
| Site de documentation (`vitepress build`) | réussi après correction d'un lien mort (`SECURITY.md` est inclus dans le site) |
| `npm run lint` | réussi, 0 avertissement |
| `npm run test:i18n` | réussi (3551 textes, 1343 modèles, lot 4.2) |
| `npx vite build` | réussi |
| Test de fumée du dashboard (dark), lot 9, dans l'image Playwright | 154 réussis, 0 échec |
| CI des PR #292 à #299 après la réécriture de l'historique (attribution retirée), puis #300 | toutes vertes, test de fumée (dark) compris |
| Test de fumée du dashboard (dark), CI des PR #292 et #293 | **échec** : la page E-mail plantait (`/api/email/outbox` absent des données de test → `items` indéfini). Corrigé : données de test pour la file d'envoi et les livraisons de webhooks, composants tolérants. Relancé en local dans l'image Playwright (`npm run test:smoke:docker`) |

## Problèmes connus

- IA (5.1) : jamais essayée avec un vrai fournisseur (aucune clé ici), donc la qualité des textes n'est pas évaluée. Le nettoyage ne retire ni une adresse postale ni le nom d'un tiers. Pas de plafond en argent, seulement en nombre de demandes. `@anthropic-ai/sdk` ajoute environ 33 Mo à l'image.
- Recherche par le sens (5.2) : jamais essayée avec un service du commerce. L'étalonnage a été vérifié sur trois vrais modèles en local (`multilingual-e5-small`, `paraphrase-multilingual-MiniLM-L12-v2`, `bge-m3`) avec huit articles et neuf questions : c'est peu ; e5 laisse passer plus de résultats approximatifs. Seuls les 6000 premiers caractères d'un article comptent, 2000 articles au plus par espace. Les traductions ne sont pas indexées.
- Secrets (4.10) : champs personnalisés, formulaires, quarantaine e-mail et transcripts déjà enregistrés ne sont pas analysés. `/reply`, l'API v3, les messages programmés, les règles et la correction d'un message envoyé ne posent pas la question avant l'envoi. Les originaux sur Discord et dans les e-mails ne peuvent pas être réécrits.
- Fichiers (4.9) : un espace qui n'a jamais enregistré ses réglages e-mail garde sans limite les fichiers reçus par l'espace membre ou le widget. Décision du propriétaire (21 décembre) : c'est une option, pas une règle imposée ; la page l'affiche (« 0 = toujours » et un avis) et le fondateur choisit une durée, appliquée la nuit suivante. Les fichiers envoyés par un demandeur sur Discord ne sont pas lus. Un programme dans un ZIP n'est vu que par l'antivirus.
- Exemples (4.8) : le fichier OpenAPI téléchargé reste en français (la page du dashboard est traduite). Pas de clé d'idempotence sur les réponses et les notes de l'API.
- Permissions (2.6) : les fichiers envoyés par le staff passent par le CDN Discord et ne peuvent pas être restreints ; les règles automatiques et le workflow lisent toutes les valeurs côté serveur ; les extensions n'ont pas la permission `read_restricted`.
- Concurrence (4.2) : les champs personnalisés, les tags et l'équipe d'escalade n'ont pas de valeur attendue (au dernier qui écrit).
- Charge (4.1) : mesures faites sur une machine de 4 cœurs avec la base en mémoire ; en CI, seul le volume 10 000 tourne chaque semaine, 100 000 et 1 000 000 n'ont pas encore été lancés sur les machines de GitHub. Restent lents à 1 000 000 de tickets : moyennes « depuis toujours » du dashboard et compteurs des vues (0,6 à 0,9 s), export CSV complet (4,3 s). La fiche ticket fait une trentaine de requêtes. Une recherche de mots très courants est arrêtée à 5 s (422) : voulu.
- Accessibilité (3.8) : aucune vérification par une personne n'a été faite (NVDA, VoiceOver, TalkBack, zoom 400 %, espacement du texte, couleurs forcées, commande vocale). Les graphiques des Analytiques n'ont pas d'équivalent textuel vérifié. La liste est dans `docs/guide/accessibilite.md`.

- SLA des contrats (2.4) : changement de comportement voulu, un ticket ouvert avant le début d'un contrat ne prend plus l'objectif de ce contrat (avant, il le prenait au premier recalcul, avec des échéances parfois déjà dépassées). Le calendrier du contrat ne compte que les délais de son objectif (ni message « hors horaires », ni minuteries des règles, ni OLA).

- SSO obligatoire (2.7) : une session ouverte avant l'activation reste valable jusqu'à sa fin ; un compte Discord sans adresse confirmée n'est pas reconnu comme appartenant au domaine.

- Test « updater: reçoit la demande une seule fois » instable en CI (échec sur #305, réussi en local et sur les autres PR) : la demande n'est transmise au service de mise à jour qu'après la sauvegarde préalable, faite en arrière-plan, et le test interrogeait trop tôt. Corrigé dans le test (attente de la fin de l'étape « backup », 10 s au plus), sans changer ce qu'il vérifie ; 2579 réussies, 0 échec après correction.

- Portail (2.8) : pas de domaine personnalisé ni de CSS ; les e-mails, la page de connexion `/espace` et le widget ne prennent pas le portail de l'organisation ; pas de case « j'accepte les conditions » ; la liste des espaces d'un membre reste en cache 5 minutes.
- SLA (2.3) : pas encore de niveaux d'escalade ni de notification sur la prochaine réponse ; rapport de conformité sans export ni envoi programmé ; dépassements antérieurs à la migration 119 absents de l'historique (le rapport les voit par les colonnes des tickets).

- Lot 5 : sur une instance déjà en service, un compte créé autrement qu'en SSO ne peut plus faire sa **première** connexion par le fournisseur de son organisation tant que le domaine n'est pas vérifié (voulu, documenté dans les patchnotes).
- Les textes du diagnostic SSO (« Tester ») venus du serveur ne sont pas traduits (lacune antérieure à la v12).

- La déduplication sans `Message-ID` ni date repose sur l'expéditeur, l'objet et le texte : deux messages identiques envoyés volontairement sans ces en-têtes seraient fusionnés. Cas très rare (tous les clients de messagerie posent un `Message-ID`).
- Les rebonds (NDR) ne sont toujours pas reliés aux messages de la file (ROADMAP 1.3).

## Blocages

Aucun.

## Décisions techniques

Voir [ARCHITECTURE.md](ARCHITECTURE.md), tableau « Décisions techniques », et [conception/v12.md](conception/v12.md) § 3.1.

## Prochaine action

État au 21 décembre 2026 : **toutes les PR de la v12 sont fusionnées dans `main`** (#292 à #324, #328 à #336, par commits de fusion, dans l'ordre de la pile ; #327, helmet 9, en « squash »). Avant de fusionner, le résultat complet a été construit et testé sur la machine (installation propre `npm ci`, intégration 3133 réussies, fumée 210, lint, traductions) ; `main` lui est identique. Les 33 alertes CodeQL de `main` sont fermées dans GitHub avec leur raison (§ 3.34 de `conception/v12.md`, plus deux nouvelles vérifiées : expression régulière bornée à 400 caractères, mesurée ; requête dans `safeFetch` elle-même).

0. Réglages plus simples (§ 3.41 de `conception/v12.md`) : branche `feat/reglages-simples`, à relire et fusionner avant la publication.
1. Publier la v12 (étiquette `v12.0.0`) : décision du propriétaire. Le contrôle « Image publiée » reste rouge tant que l'image `latest` est la v11 (56 alertes Grype : Node 22.23.5, OpenSSL, BusyBox, zlib). L'image v12 construite ici avec la dernière image de base (Node 22.24.0) : aucune faille trouvée par Grype.
2. Déployer la v12 en production (`docker compose up -d`), puis relancer `rotate-encryption-key.js` si la clé de chiffrement avait déjà été changée : décision du propriétaire.
3. GitGuardian : l'alerte 43428540 ne se ferme que dans son tableau de bord (pas d'accès ici) ; la cause est retirée de l'historique.
4. Essais reportés à plus tard, à la demande du propriétaire : IA et recherche par le sens avec un vrai fournisseur, vérification manuelle de l'accessibilité (liste dans `docs/guide/accessibilite.md`).

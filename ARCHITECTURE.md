# Architecture

Vue d'ensemble pour qui reprend le code. Les choix de chaque version sont détaillés dans `conception/` ; l'état fonctionnel dans [ROADMAP.md](ROADMAP.md).

## Processus et services

```
              ┌────────────── conteneur « bot » (Node 22) ──────────────┐
 Discord ───► │ discord.js (index.js, events/, commands/)               │
 IMAP / ────► │ tâches BullMQ (utils/jobQueue.js) : e-mail, SLA, règles, │ ──► SMTP, webhooks,
 webhooks     │   rapports, sauvegardes, file d'envoi…                   │     Slack, Teams, SMS
 Navigateur ─►│ API Express 5 (web/server.js, web/routes/) + SSE         │
              │ dashboard React servi en statique (dashboard/dist)       │
              └───────────┬───────────────────────────┬──────────────────┘
                          │                           │
                 MariaDB 11                       Redis 7
      base globale + une base par espace   sessions, verrous, files BullMQ,
                                           limites de débit, bus SSE, élection du leader
```

- **Un seul processus** porte le bot, l'API et les tâches. En haute disponibilité (`docker-compose.ha.yml`), deux instances tournent ; celle qui détient le verrou Redis (`utils/leader.js`) exécute le bot et les tâches, l'autre attend. Avec `HA_MODE=active` (v13, `utils/haActive.js`), toutes servent le dashboard et l'API et sont connectées à Discord ; le meneur seul migre, traite les événements et lance les tâches. Une valeur gardée en mémoire passe alors par `utils/cacheBus.js`.
- **Démarrage** : `bootstrap.js` crée ou met à jour la base globale, puis `index.js` lance le reste ; chaque base d'espace est migrée à sa première ouverture (`utils/tenantMigrations.js`, verrou `GET_LOCK` par base).

## Données

| Base | Contenu | Évolution |
|---|---|---|
| `ticketbot_global` | comptes, identités (fournisseur, sujet), espaces, réglages et journal de l'instance, passkeys | `bootstrap.js` (`ADD COLUMN IF NOT EXISTS`) |
| une base par espace | tickets, messages, contacts, organisations, réglages de l'espace, journal | migrations numérotées à la fin de `utils/tenantMigrations.js` ; une version publiée n'est jamais modifiée |

**Isolation** : la session désigne l'espace ; `web/middleware/guild.js` vérifie l'appartenance et fournit `req.guildDb`, lié à la seule base de cet espace. Les jetons publics (API, invités, liens signés) contiennent l'identifiant de l'espace et sont vérifiés dans sa base. Les clés Redis sont préfixées par l'espace.

**Visibilité dans un espace** : `utils/gradePermissions.js` (`visibilityFilter`, `canUserSeeTicket`) applique grades, tags, tickets confidentiels ; toute route et tout événement SSE lié à un ticket passent par là.

## Modules clés

| Domaine | Fichiers |
|---|---|
| Cycle d'un ticket | `utils/ticketManager.js`, `web/routes/tickets.js` (l'ordre des parties) et `web/routes/tickets/` (un fichier par sujet) |
| E-mail | `utils/emailTickets.js` (réception, fils, envoi), `utils/emailOutbox.js` (file d'envoi, v12), `utils/mailFilter.js` (spam, quarantaine), `utils/inboundEmail.js` (webhooks de réception), `utils/mailOAuth.js` |
| Temps réel | `utils/sse.js`, `utils/ticketPresence.js` |
| SLA | `utils/slaPolicies.js`, `utils/calendars.js`, `utils/slaEscalation.js` |
| Règles | `utils/ruleEngine.js`, `utils/ruleTimers.js` |
| Connexion | `web/routes/auth.js`, `utils/loginProviders.js`, `utils/orgSso.js`, `utils/saml.js`, `utils/scim.js`, `utils/passkeys.js` |
| Sorties HTTP | `utils/webhookEmitter.js` (liste de blocage SSRF, DNS épinglé) — toute requête vers une adresse fournie par un utilisateur passe par là |
| Sauvegardes | `utils/spaceBackup.js`, `utils/instanceBackup.js`, `utils/scheduledBackup.js` |

## Frontend

React 19 + Vite + Tailwind 4 (`dashboard/`). Textes écrits en français dans le code ; les dictionnaires `dashboard/src/i18n/{en,es,de,it,pt}.js` traduisent ce qui est affiché (nœuds de texte et attributs), `npm run test:i18n` vérifie leur alignement. Contenu utilisateur rendu dans `translate="no"`.

## Décisions techniques

| Date | Décision | Raison |
|---|---|---|
| 2026-12-09 | La file d'envoi des e-mails est une **table** (`email_outbox`) relevée par une tâche répétée, pas des jobs BullMQ individuels | le contenu à renvoyer doit survivre à une perte de Redis, se sauvegarder avec l'espace, être visible et rejouable depuis l'interface ; même modèle que `scheduled_messages` |
| 2026-12-09 | Premier envoi **immédiat**, file seulement en cas d'échec | latence inchangée dans le cas normal ; aucune régression pour les intégrations qui attendent l'envoi |
| 2026-12-09 | Le `Message-ID` est fixé avant le premier essai | un renvoi est le même message pour le destinataire ; le fil du ticket reste cohérent |
| 2026-12-09 | Déduplication à l'entrée par empreinte réservée **avant** le traitement et libérée en cas d'échec | évite les doublons de webhooks concurrents sans perdre un message dont le traitement a échoué |
| 2026-12-09 | Pas de moteur de recherche externe pour l'instant | l'index FULLTEXT de MariaDB couvre le besoin actuel ; à réévaluer avec les tests de charge à 1 M tickets (ROADMAP 4.1) |

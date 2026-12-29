// Versioned migrations of the per-guild databases. Each database records the versions it has
// applied (schema_migrations); a migration runs once, in order, and an error stops the run
// instead of being silently ignored. To change the schema, append a new version at the end —
// never edit an applied one. GET_LOCK keeps two bot instances from migrating the same base.
const logger = require('./logger');

// v6 (migration 82): the inactivity and escalation settings become four rules « when time passes »
// with the same effect, in the staff's language; tickets already warned or alerted are not again
function timersAsRulesStatements() {
  const T = require('./locales/staff');
  const LANGS = ['fr', 'en', 'es', 'de', 'it', 'pt'];
  const q = v => `'${String(v).replace(/\\/g, '\\\\').replace(/'/g, "''")}'`;
  // The text in the staff language (auto and unknown: French), as an SQL expression
  const text = key => `CASE staff_language ${LANGS.map((l, i) => `WHEN '${l}' THEN ${q(T[key][i])}`).join(' ')} ELSE ${q(T[key][0])} END`;
  const timer = (basis, minutes) => `JSON_OBJECT('basis', '${basis}', 'minutes', ${minutes}, 'direction', 'after', 'businessHours', false)`;
  const rule = (origin, name, position, timerSql, conditions, actions) => `INSERT INTO ticket_rules (name, position, active, triggers, match_mode, conditions, actions, stop_after, origin, timer)
    SELECT ${q(name)}, ${position}, 1, '["time"]', 'all', ${conditions}, ${actions}, 0, '${origin}', ${timerSql}
    FROM guild_config WHERE id = 1 AND NOT EXISTS (SELECT 1 FROM ticket_rules WHERE origin = '${origin}')`;
  const notResolved = `JSON_OBJECT('field', 'resolved', 'not', false, 'values', JSON_ARRAY('no'))`;
  const urgentHandled = `JSON_ARRAY(JSON_OBJECT('field', 'priority', 'not', false, 'values', JSON_ARRAY('urgent')), JSON_OBJECT('field', 'assigned', 'not', false, 'values', JSON_ARRAY('yes')), ${notResolved})`;
  const fill = (sql, vars) => Object.entries(vars).reduce((acc, [k, v]) => `REPLACE(${acc}, '{${k}}', ${v})`, sql);
  return [
    'ALTER TABLE guild_config ADD COLUMN IF NOT EXISTS timers_in_rules TINYINT(1) NOT NULL DEFAULT 0',
    rule('inactivity_warn', 'Inactivité : avertissement', 1000, timer('last_message', 'inactive_warning_hours * 60'), `JSON_ARRAY(${notResolved})`,
      `JSON_ARRAY(JSON_OBJECT('type', 'reply', 'value', ${fill(text('inactive.warn'), { h: 'inactive_warning_hours', left: 'GREATEST(inactive_hours - inactive_warning_hours, 0)' })}))`),
    rule('inactivity_close', 'Inactivité : fermeture', 1001, timer('last_message', 'inactive_hours * 60'), `JSON_ARRAY(${notResolved})`, `JSON_ARRAY(JSON_OBJECT('type', 'close', 'value', true))`),
    rule('escalation_alert', 'Escalade : alerte', 1002, timer('last_activity', 'escalation_alert_hours * 60'), urgentHandled,
      `JSON_ARRAY(JSON_OBJECT('type', 'channelPost', 'value', JSON_OBJECT('channelId', NULL, 'text', ${fill(text('escalation.alert'), { h: 'escalation_alert_hours' })})))`),
    rule('escalation_close', 'Escalade : fermeture', 1003, timer('last_activity', 'escalation_close_hours * 60'), urgentHandled,
      `JSON_ARRAY(JSON_OBJECT('type', 'reply', 'value', ${text('escalation.closed')}), JSON_OBJECT('type', 'close', 'value', true))`),
    // Already done by the old checks: not again for the same moment
    `INSERT IGNORE INTO rule_timer_fired (ticket_id, rule_id, basis_at)
      SELECT t.id, r.id, t.last_message_at FROM tickets t JOIN ticket_rules r ON r.origin = 'inactivity_warn'
      WHERE t.status = 'open' AND t.warned_inactive = 1 AND t.last_message_at IS NOT NULL`,
    `INSERT IGNORE INTO rule_timer_fired (ticket_id, rule_id, basis_at)
      SELECT t.id, r.id, COALESCE(t.last_message_at, t.created_at) FROM tickets t JOIN ticket_rules r ON r.origin = 'escalation_alert'
      WHERE t.status = 'open' AND t.escalation_alerted = 1`,
    "UPDATE guild_config SET timers_in_rules = 1 WHERE id = 1 AND EXISTS (SELECT 1 FROM ticket_rules WHERE origin = 'inactivity_close')",
  ];
}

const MIGRATIONS = [
  {
    version: 1,
    name: 'Historique (modifications antérieures au versionnement)',
    // Written before versioning, idempotent (IF NOT EXISTS): errors on bases that already have
    // these changes are expected and ignored for this version only.
    tolerant: true,
    statements: [

      `ALTER TABLE dashboard_users ADD COLUMN IF NOT EXISTS bio VARCHAR(160) DEFAULT NULL`,
      `ALTER TABLE dashboard_users ADD COLUMN IF NOT EXISTS banner_color VARCHAR(7) NOT NULL DEFAULT '#6366f1'`,
      `ALTER TABLE dashboard_users ADD COLUMN IF NOT EXISTS profile_picture_url VARCHAR(512) DEFAULT NULL`,
      // Phase 2 — new ticket tracking columns
      `ALTER TABLE tickets ADD COLUMN IF NOT EXISTS staff_reminder_sent_at DATETIME DEFAULT NULL`,
      `ALTER TABLE tickets ADD COLUMN IF NOT EXISTS user_warned_inactive TINYINT(1) NOT NULL DEFAULT 0`,
      // Phase 1 — feature flags in guild_config
      `ALTER TABLE guild_config ADD COLUMN IF NOT EXISTS faq_enabled TINYINT(1) NOT NULL DEFAULT 0`,
      `ALTER TABLE guild_config ADD COLUMN IF NOT EXISTS intake_form_enabled TINYINT(1) NOT NULL DEFAULT 0`,
      `ALTER TABLE guild_config ADD COLUMN IF NOT EXISTS staff_reminder_enabled TINYINT(1) NOT NULL DEFAULT 0`,
      `ALTER TABLE guild_config ADD COLUMN IF NOT EXISTS staff_reminder_hours INT NOT NULL DEFAULT 4`,
      `ALTER TABLE guild_config ADD COLUMN IF NOT EXISTS user_inactive_enabled TINYINT(1) NOT NULL DEFAULT 0`,
      `ALTER TABLE guild_config ADD COLUMN IF NOT EXISTS user_inactive_warn_hours INT NOT NULL DEFAULT 24`,
      `ALTER TABLE guild_config ADD COLUMN IF NOT EXISTS user_inactive_close_hours INT NOT NULL DEFAULT 72`,
      `ALTER TABLE guild_config ADD COLUMN IF NOT EXISTS internal_notes_enabled TINYINT(1) NOT NULL DEFAULT 1`,
      `ALTER TABLE guild_config ADD COLUMN IF NOT EXISTS monthly_goals_enabled TINYINT(1) NOT NULL DEFAULT 0`,
      `ALTER TABLE guild_config ADD COLUMN IF NOT EXISTS leaderboard_enabled TINYINT(1) NOT NULL DEFAULT 1`,
      `ALTER TABLE guild_config ADD COLUMN IF NOT EXISTS webhooks_enabled TINYINT(1) NOT NULL DEFAULT 0`,
      `ALTER TABLE guild_config ADD COLUMN IF NOT EXISTS webhook_events JSON NOT NULL DEFAULT ('["ticket_open","ticket_close","ticket_claim"]')`,
      `ALTER TABLE guild_config ADD COLUMN IF NOT EXISTS api_keys_enabled TINYINT(1) NOT NULL DEFAULT 0`,
      `ALTER TABLE guild_config ADD COLUMN IF NOT EXISTS webhook_secret VARCHAR(255) DEFAULT NULL`,
      // Phase 3 — per-subject welcome messages + ip allowlist
      `ALTER TABLE guild_config ADD COLUMN IF NOT EXISTS subject_welcome_messages JSON NOT NULL DEFAULT ('{}')`,
      `ALTER TABLE guild_config ADD COLUMN IF NOT EXISTS ip_allowlist JSON NOT NULL DEFAULT ('[]')`,
      // Phase 4 — intake form modal fields + panels
      `ALTER TABLE intake_form_fields ADD COLUMN IF NOT EXISTS placeholder VARCHAR(100) DEFAULT NULL`,
      `ALTER TABLE intake_form_fields ADD COLUMN IF NOT EXISTS style ENUM('short','paragraph') NOT NULL DEFAULT 'short'`,
      `ALTER TABLE intake_form_fields ADD COLUMN IF NOT EXISTS min_length INT DEFAULT NULL`,
      `ALTER TABLE intake_form_fields ADD COLUMN IF NOT EXISTS max_length INT DEFAULT NULL`,
      // Event journal: origin of each action + related ticket (utils/audit.js)
      `ALTER TABLE audit_log ADD COLUMN IF NOT EXISTS source VARCHAR(16) NOT NULL DEFAULT 'dashboard'`,
      `ALTER TABLE audit_log ADD COLUMN IF NOT EXISTS ticket_id INT DEFAULT NULL`,
      `UPDATE audit_log SET source = 'sa' WHERE actor_id LIKE 'sa:%' AND source = 'dashboard'`,
      `CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_log (created_at)`,
      `CREATE INDEX IF NOT EXISTS idx_audit_action ON audit_log (action)`,
      `CREATE INDEX IF NOT EXISTS idx_audit_ticket ON audit_log (ticket_id)`,
      // Ticket stages (Ouvert / En attente / En cours) mapped to Discord categories
      `ALTER TABLE tickets ADD COLUMN IF NOT EXISTS stage ENUM('open','waiting','in_progress') NOT NULL DEFAULT 'open'`,
      `ALTER TABLE guild_config ADD COLUMN IF NOT EXISTS waiting_category_id VARCHAR(32) DEFAULT NULL`,
      `ALTER TABLE guild_config ADD COLUMN IF NOT EXISTS in_progress_category_id VARCHAR(32) DEFAULT NULL`,
      // Multiple assignees per ticket (claimed_by stays the primary one); backfill from claimed_by
      `CREATE TABLE IF NOT EXISTS ticket_assignees (
        ticket_id INT NOT NULL, user_id VARCHAR(32) NOT NULL, assigned_by_id VARCHAR(32) DEFAULT NULL,
        assigned_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY (ticket_id, user_id),
        INDEX idx_ta_user (user_id),
        CONSTRAINT fk_ta_ticket FOREIGN KEY (ticket_id) REFERENCES tickets(id) ON DELETE CASCADE)`,
      `INSERT IGNORE INTO ticket_assignees (ticket_id, user_id, assigned_by_id)
       SELECT id, claimed_by, claimed_by FROM tickets WHERE claimed_by IS NOT NULL`,
      // Saved ticket list views (per user)
      `CREATE TABLE IF NOT EXISTS ticket_views (
        id INT AUTO_INCREMENT PRIMARY KEY, user_id VARCHAR(32) NOT NULL, name VARCHAR(60) NOT NULL,
        filters JSON NOT NULL, is_default TINYINT(1) NOT NULL DEFAULT 0,
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, INDEX idx_tv_user (user_id))`,
      // Grades granted by the Discord support / chief support roles (utils/staffSync.js)
      `ALTER TABLE guild_config ADD COLUMN IF NOT EXISTS support_grade_id INT DEFAULT NULL`,
      `ALTER TABLE guild_config ADD COLUMN IF NOT EXISTS chief_grade_id INT DEFAULT NULL`,
      // Ratings: attributed to the claimer, else the closer; may be unattributed (auto/API close)
      `ALTER TABLE tickets ADD COLUMN IF NOT EXISTS closed_by_id VARCHAR(32) DEFAULT NULL`,
      `ALTER TABLE ticket_ratings MODIFY closed_by_id VARCHAR(32) DEFAULT NULL`,
      // Webhook secrets used to be written in clear into the audit log
      `UPDATE audit_log SET details = JSON_SET(details, '$.webhookSecret', '[modifié]')
       WHERE action = 'config_update' AND JSON_EXISTS(details, '$.webhookSecret')
         AND JSON_VALUE(details, '$.webhookSecret') IS NOT NULL
         AND JSON_VALUE(details, '$.webhookSecret') <> '[modifié]'`,
      // Free comment left with a satisfaction rating
      `ALTER TABLE ticket_ratings ADD COLUMN IF NOT EXISTS comment TEXT DEFAULT NULL`,
      // Reply templates: personal or shared (existing ones stay shared) + usage counter
      `ALTER TABLE reply_templates ADD COLUMN IF NOT EXISTS scope ENUM('personal','shared') NOT NULL DEFAULT 'shared'`,
      `ALTER TABLE reply_templates ADD COLUMN IF NOT EXISTS use_count INT NOT NULL DEFAULT 0`,
      // Macros: actions applied when the template is sent (stage, tag, priority, assign, close)
      `ALTER TABLE reply_templates ADD COLUMN IF NOT EXISTS actions JSON DEFAULT NULL`,
      // Discord DM when someone else assigns you a ticket (profile setting)
      `ALTER TABLE dashboard_users ADD COLUMN IF NOT EXISTS notify_assign_dm TINYINT(1) NOT NULL DEFAULT 1`,
      `ALTER TABLE dashboard_users ADD COLUMN IF NOT EXISTS notify_mention_dm TINYINT(1) NOT NULL DEFAULT 1`,
      // Per-stage SLA: time in the current stage counts from stage_changed_at (utils/sla.js)
      `ALTER TABLE tickets ADD COLUMN IF NOT EXISTS stage_changed_at DATETIME DEFAULT NULL`,
      `UPDATE tickets SET stage_changed_at = created_at WHERE stage_changed_at IS NULL`,
      `ALTER TABLE guild_config ADD COLUMN IF NOT EXISTS sla_open_hours INT NOT NULL DEFAULT 0`,
      `ALTER TABLE guild_config ADD COLUMN IF NOT EXISTS sla_waiting_hours INT NOT NULL DEFAULT 0`,
      `ALTER TABLE guild_config ADD COLUMN IF NOT EXISTS sla_in_progress_hours INT NOT NULL DEFAULT 0`,
      // Ticket merged into another one (the source is closed)
      `ALTER TABLE tickets ADD COLUMN IF NOT EXISTS merged_into INT DEFAULT NULL`,
      // Automatic events shown in the ticket history (merge, closed by the member…)
      `ALTER TABLE ticket_notes MODIFY source ENUM('web','discord','reply','user','scheduled','system') NOT NULL DEFAULT 'web'`,
      // Mandatory 2FA for the staff of this server (utils/twoFactorPolicy.js)
      `ALTER TABLE guild_config ADD COLUMN IF NOT EXISTS require_2fa ENUM('none','founders','staff') NOT NULL DEFAULT 'none'`,
      // Language of the messages sent to members (utils/i18n.js)
      `ALTER TABLE guild_config ADD COLUMN IF NOT EXISTS bot_language ENUM('fr','en','auto') NOT NULL DEFAULT 'fr'`,
      // Automatic FAQ shown in DM before a ticket is opened (utils/faq.js)
      `CREATE TABLE IF NOT EXISTS faq_entries (
        id INT AUTO_INCREMENT PRIMARY KEY, question VARCHAR(200) NOT NULL, answer TEXT NOT NULL,
        keywords VARCHAR(500) NOT NULL DEFAULT '', active TINYINT(1) NOT NULL DEFAULT 1,
        shown_count INT NOT NULL DEFAULT 0, solved_count INT NOT NULL DEFAULT 0,
        created_by_tag VARCHAR(100) DEFAULT NULL, created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP)`,
    ],
  },
  {
    version: 2,
    name: 'Suppression des tables et colonnes des fonctionnalités retirées (badges, rôles staff, ancienne FAQ)',
    statements: [
      'DROP TABLE IF EXISTS user_badges',
      'DROP TABLE IF EXISTS badge_definitions',
      'DROP TABLE IF EXISTS staff_roles',
      'DROP TABLE IF EXISTS faq_rules',
      'ALTER TABLE guild_config DROP COLUMN IF EXISTS badges_enabled',
    ],
  },
  {
    version: 3,
    name: 'Réouverture d\'un ticket par le membre (délai en jours, 0 = désactivée)',
    statements: ['ALTER TABLE guild_config ADD COLUMN IF NOT EXISTS member_reopen_days INT NOT NULL DEFAULT 7'],
  },
  {
    version: 4,
    name: 'Notification du membre aux changements d\'étape (option)',
    statements: ['ALTER TABLE guild_config ADD COLUMN IF NOT EXISTS notify_member_stage TINYINT(1) NOT NULL DEFAULT 0'],
  },
  {
    version: 5,
    name: 'Suivi des notes basses (seuil, date de recontact)',
    statements: [
      'ALTER TABLE guild_config ADD COLUMN IF NOT EXISTS low_rating_threshold TINYINT NOT NULL DEFAULT 2',
      'ALTER TABLE tickets ADD COLUMN IF NOT EXISTS followup_at DATETIME DEFAULT NULL',
      'ALTER TABLE tickets ADD COLUMN IF NOT EXISTS followup_by_tag VARCHAR(100) DEFAULT NULL',
    ],
  },
  {
    version: 6,
    name: 'Rappels personnels sur les tickets',
    statements: [`CREATE TABLE IF NOT EXISTS ticket_reminders (
      id INT AUTO_INCREMENT PRIMARY KEY, ticket_id INT NOT NULL, user_id VARCHAR(32) NOT NULL,
      remind_at DATETIME NOT NULL, note VARCHAR(200) DEFAULT NULL, sent_at DATETIME DEFAULT NULL,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      INDEX idx_tr_due (sent_at, remind_at), INDEX idx_tr_user (user_id),
      CONSTRAINT fk_trm_ticket FOREIGN KEY (ticket_id) REFERENCES tickets(id) ON DELETE CASCADE)`],
  },
  {
    version: 7,
    name: 'Tickets liés (sans fusion)',
    statements: [`CREATE TABLE IF NOT EXISTS ticket_links (
      ticket_a INT NOT NULL, ticket_b INT NOT NULL, created_by_tag VARCHAR(100) DEFAULT NULL,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY (ticket_a, ticket_b), INDEX idx_tl_b (ticket_b),
      CONSTRAINT fk_tl_a FOREIGN KEY (ticket_a) REFERENCES tickets(id) ON DELETE CASCADE,
      CONSTRAINT fk_tl_b FOREIGN KEY (ticket_b) REFERENCES tickets(id) ON DELETE CASCADE)`],
  },
  {
    version: 8,
    name: 'Statut de disponibilité du staff',
    statements: ["ALTER TABLE dashboard_users ADD COLUMN IF NOT EXISTS availability ENUM('available','busy','away') NOT NULL DEFAULT 'available'"],
  },
  {
    version: 9,
    name: 'Champs personnalisés des tickets',
    statements: [
      `CREATE TABLE IF NOT EXISTS ticket_fields (
        id INT AUTO_INCREMENT PRIMARY KEY, label VARCHAR(80) NOT NULL, type ENUM('text','number') NOT NULL DEFAULT 'text',
        required TINYINT(1) NOT NULL DEFAULT 0, subject VARCHAR(100) DEFAULT NULL, position INT NOT NULL DEFAULT 0,
        active TINYINT(1) NOT NULL DEFAULT 1, created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP)`,
      `CREATE TABLE IF NOT EXISTS ticket_field_values (
        ticket_id INT NOT NULL, field_id INT NOT NULL, value VARCHAR(200) NOT NULL,
        PRIMARY KEY (ticket_id, field_id), INDEX idx_tfv_field (field_id, value),
        CONSTRAINT fk_tfv_ticket FOREIGN KEY (ticket_id) REFERENCES tickets(id) ON DELETE CASCADE,
        CONSTRAINT fk_tfv_field FOREIGN KEY (field_id) REFERENCES ticket_fields(id) ON DELETE CASCADE)`,
    ],
  },
  {
    version: 10,
    name: 'Règles automatiques par sujet',
    statements: [`CREATE TABLE IF NOT EXISTS subject_rules (
      id INT AUTO_INCREMENT PRIMARY KEY, subject VARCHAR(100) NOT NULL,
      tag_id INT DEFAULT NULL, priority ENUM('low','normal','urgent') DEFAULT NULL, visibility_grade_id INT DEFAULT NULL,
      active TINYINT(1) NOT NULL DEFAULT 1, created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP)`],
  },
  {
    version: 11,
    name: 'Salon du rapport mensuel',
    statements: ['ALTER TABLE guild_config ADD COLUMN IF NOT EXISTS monthly_report_channel_id VARCHAR(32) DEFAULT NULL'],
  },
  {
    version: 12,
    name: 'Recherche plein texte dans les messages',
    statements: ['ALTER TABLE ticket_notes ADD FULLTEXT INDEX IF NOT EXISTS ft_tn_content (content)'],
  },
  {
    version: 13,
    name: 'Historique de la configuration',
    statements: [`CREATE TABLE IF NOT EXISTS config_history (
      id INT AUTO_INCREMENT PRIMARY KEY,
      actor_id VARCHAR(40) NOT NULL, actor_tag VARCHAR(100) NOT NULL,
      source ENUM('settings','import','restore') NOT NULL DEFAULT 'settings',
      restored_from INT DEFAULT NULL,
      changes JSON NOT NULL,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      INDEX idx_ch_created (created_at))`],
  },
  {
    version: 14,
    name: 'Espace membre web',
    statements: ['ALTER TABLE guild_config ADD COLUMN IF NOT EXISTS member_portal_enabled TINYINT(1) NOT NULL DEFAULT 1'],
  },
  {
    version: 15,
    name: 'Notes épinglées, messages modifiés ou supprimés par le membre',
    statements: [
      `ALTER TABLE ticket_notes
         ADD COLUMN IF NOT EXISTS pinned_at DATETIME DEFAULT NULL,
         ADD COLUMN IF NOT EXISTS pinned_by_tag VARCHAR(100) DEFAULT NULL,
         ADD COLUMN IF NOT EXISTS discord_message_id VARCHAR(32) DEFAULT NULL,
         ADD COLUMN IF NOT EXISTS edited_at DATETIME DEFAULT NULL,
         ADD COLUMN IF NOT EXISTS edit_history JSON DEFAULT NULL,
         ADD COLUMN IF NOT EXISTS deleted_at DATETIME DEFAULT NULL`,
      'ALTER TABLE ticket_notes ADD INDEX IF NOT EXISTS idx_tn_dmsg (discord_message_id)',
    ],
  },
  {
    version: 16,
    name: 'Annonces d\'incident',
    statements: [
      `CREATE TABLE IF NOT EXISTS incidents (
        id INT AUTO_INCREMENT PRIMARY KEY,
        title VARCHAR(120) NOT NULL, message TEXT NOT NULL,
        subjects JSON DEFAULT NULL,
        notify_on_resolve TINYINT(1) NOT NULL DEFAULT 1, resolved_message TEXT DEFAULT NULL,
        created_by_id VARCHAR(32) NOT NULL, created_by_tag VARCHAR(100) NOT NULL,
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        resolved_at DATETIME DEFAULT NULL, resolved_by_tag VARCHAR(100) DEFAULT NULL)`,
      `CREATE TABLE IF NOT EXISTS incident_tickets (
        incident_id INT NOT NULL, ticket_id INT NOT NULL, owner_id VARCHAR(32) NOT NULL,
        notified_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (incident_id, ticket_id), INDEX idx_it_owner (incident_id, owner_id),
        CONSTRAINT fk_it_incident FOREIGN KEY (incident_id) REFERENCES incidents(id) ON DELETE CASCADE)`,
    ],
  },
  {
    version: 17,
    name: 'Nettoyage : notes /note dans l\'historique, tables et réglages inutilisés',
    statements: [
      // /note used to write to staff_notes, which nothing displayed: those notes join the ticket history
      // (the table no longer exists on new servers: created empty so the copy below always runs)
      `CREATE TABLE IF NOT EXISTS staff_notes (id INT AUTO_INCREMENT PRIMARY KEY, ticket_id INT NOT NULL,
         author_id VARCHAR(32) NOT NULL, author_tag VARCHAR(100) NOT NULL, content TEXT NOT NULL, created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP)`,
      `INSERT INTO ticket_notes (ticket_id, author_id, author_tag, content, source, created_at)
         SELECT ticket_id, author_id, author_tag, content, 'web', created_at FROM staff_notes`,
      'DROP TABLE IF EXISTS staff_notes',
      'DROP TABLE IF EXISTS monthly_goals', // never written: the monthly goal is a fixed 50 tickets
      // Settings that nothing read (fixed embed colour; the bot's name is its Discord nickname)
      'ALTER TABLE guild_config DROP COLUMN IF EXISTS embed_color, DROP COLUMN IF EXISTS bot_display_name',
    ],
  },
  {
    version: 18,
    name: 'Variables des champs personnalisés dans les modèles',
    statements: ['ALTER TABLE ticket_fields ADD COLUMN IF NOT EXISTS var_name VARCHAR(40) DEFAULT NULL'],
  },
  {
    version: 19,
    name: 'Règles par mots-clés du message',
    statements: [
      `ALTER TABLE subject_rules ADD COLUMN IF NOT EXISTS match_type ENUM('subject','keyword') NOT NULL DEFAULT 'subject',
         ADD COLUMN IF NOT EXISTS keywords VARCHAR(300) DEFAULT NULL, MODIFY subject VARCHAR(100) DEFAULT NULL`,
    ],
  },
  {
    version: 20,
    name: 'Espace membre aux couleurs du serveur',
    statements: [
      `ALTER TABLE guild_config ADD COLUMN IF NOT EXISTS portal_logo MEDIUMTEXT DEFAULT NULL,
         ADD COLUMN IF NOT EXISTS portal_color VARCHAR(7) DEFAULT NULL,
         ADD COLUMN IF NOT EXISTS portal_welcome VARCHAR(500) DEFAULT NULL`,
    ],
  },
  {
    version: 21,
    name: 'Procédures par sujet',
    statements: [
      `CREATE TABLE IF NOT EXISTS procedures (
        id INT AUTO_INCREMENT PRIMARY KEY, title VARCHAR(100) NOT NULL, subject VARCHAR(100) DEFAULT NULL,
        steps JSON NOT NULL, active TINYINT(1) NOT NULL DEFAULT 1, position INT NOT NULL DEFAULT 0,
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP)`,
      `CREATE TABLE IF NOT EXISTS ticket_procedure_checks (
        ticket_id INT NOT NULL, procedure_id INT NOT NULL, step_id VARCHAR(12) NOT NULL,
        checked_by_id VARCHAR(32) NOT NULL, checked_by_tag VARCHAR(100) NOT NULL,
        checked_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (ticket_id, procedure_id, step_id),
        CONSTRAINT fk_tpc_ticket FOREIGN KEY (ticket_id) REFERENCES tickets(id) ON DELETE CASCADE,
        CONSTRAINT fk_tpc_proc FOREIGN KEY (procedure_id) REFERENCES procedures(id) ON DELETE CASCADE)`,
    ],
  },
  {
    version: 22,
    name: 'Temps passé sur les tickets',
    statements: [
      `CREATE TABLE IF NOT EXISTS ticket_time (
        id INT AUTO_INCREMENT PRIMARY KEY, ticket_id INT NOT NULL,
        user_id VARCHAR(32) NOT NULL, user_tag VARCHAR(100) NOT NULL,
        source ENUM('timer','manual') NOT NULL DEFAULT 'timer',
        started_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, ended_at DATETIME DEFAULT NULL,
        seconds INT DEFAULT NULL, note VARCHAR(200) DEFAULT NULL,
        INDEX idx_tt_user_running (user_id, ended_at), INDEX idx_tt_ticket (ticket_id),
        CONSTRAINT fk_tt_ticket FOREIGN KEY (ticket_id) REFERENCES tickets(id) ON DELETE CASCADE)`,
    ],
  },
  {
    version: 23,
    name: 'Profils des membres : discussion du staff et étiquettes',
    statements: [
      `CREATE TABLE IF NOT EXISTS member_notes (
        id INT AUTO_INCREMENT PRIMARY KEY, member_id VARCHAR(32) NOT NULL, parent_id INT DEFAULT NULL,
        author_id VARCHAR(32) NOT NULL, author_tag VARCHAR(100) NOT NULL, content TEXT NOT NULL,
        pinned TINYINT(1) NOT NULL DEFAULT 0, created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, edited_at DATETIME DEFAULT NULL,
        INDEX idx_mn_member (member_id, created_at),
        CONSTRAINT fk_mn_parent FOREIGN KEY (parent_id) REFERENCES member_notes(id) ON DELETE CASCADE)`,
      `CREATE TABLE IF NOT EXISTS member_profiles (
        member_id VARCHAR(32) NOT NULL PRIMARY KEY, labels JSON DEFAULT NULL,
        updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP)`,
    ],
  },
  {
    version: 24,
    name: 'Accès invités temporaires',
    statements: [
      `CREATE TABLE IF NOT EXISTS guest_invites (
        id INT AUTO_INCREMENT PRIMARY KEY, token_hash CHAR(64) NOT NULL UNIQUE, label VARCHAR(100) NOT NULL,
        ticket_ids JSON NOT NULL, include_notes TINYINT(1) NOT NULL DEFAULT 0,
        expires_at DATETIME NOT NULL, revoked_at DATETIME DEFAULT NULL,
        created_by_id VARCHAR(32) NOT NULL, created_by_tag VARCHAR(100) NOT NULL,
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, last_used_at DATETIME DEFAULT NULL, uses INT NOT NULL DEFAULT 0)`,
    ],
  },
  {
    version: 25,
    name: 'Fils privés, catégories de débordement, vocal de ticket, réponses modifiables',
    statements: [
      `ALTER TABLE guild_config
         ADD COLUMN IF NOT EXISTS ticket_mode ENUM('channel','thread') NOT NULL DEFAULT 'channel',
         ADD COLUMN IF NOT EXISTS thread_parent_channel_id VARCHAR(32) DEFAULT NULL,
         ADD COLUMN IF NOT EXISTS health_alerts_enabled TINYINT(1) NOT NULL DEFAULT 1`,
      `ALTER TABLE tickets
         ADD COLUMN IF NOT EXISTS voice_channel_id VARCHAR(32) DEFAULT NULL,
         ADD COLUMN IF NOT EXISTS opened_by_id VARCHAR(32) DEFAULT NULL`,
      'ALTER TABLE ticket_notes ADD COLUMN IF NOT EXISTS reply_refs JSON DEFAULT NULL',
      // Extra categories created when a stage category reaches Discord's 50-channel limit
      `CREATE TABLE IF NOT EXISTS overflow_categories (
        category_id VARCHAR(32) NOT NULL PRIMARY KEY, base_category_id VARCHAR(32) NOT NULL, position INT NOT NULL,
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, INDEX idx_oc_base (base_category_id))`,
    ],
  },
  {
    version: 26,
    name: 'Tickets suivis',
    statements: [
      `CREATE TABLE IF NOT EXISTS ticket_followers (
        ticket_id INT NOT NULL, user_id VARCHAR(32) NOT NULL, created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (ticket_id, user_id), INDEX idx_tf_user (user_id),
        CONSTRAINT fk_tf_ticket FOREIGN KEY (ticket_id) REFERENCES tickets(id) ON DELETE CASCADE)`,
    ],
  },
  {
    version: 27,
    name: 'Absences planifiées',
    statements: [
      `CREATE TABLE IF NOT EXISTS staff_absences (
        id INT AUTO_INCREMENT PRIMARY KEY, user_id VARCHAR(32) NOT NULL,
        starts_at DATETIME NOT NULL, ends_at DATETIME NOT NULL, reason VARCHAR(160) DEFAULT NULL,
        state ENUM('planned','active','done') NOT NULL DEFAULT 'planned', set_vacation TINYINT(1) NOT NULL DEFAULT 0,
        created_by_id VARCHAR(32) NOT NULL, created_by_tag VARCHAR(100) NOT NULL,
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_sa_user (user_id, starts_at), INDEX idx_sa_state (state, starts_at))`,
    ],
  },
  {
    version: 28,
    name: 'Consultations des tickets confidentiels, déconnexion après inactivité',
    statements: [
      `CREATE TABLE IF NOT EXISTS ticket_access_log (
        id INT AUTO_INCREMENT PRIMARY KEY, ticket_id INT NOT NULL,
        user_id VARCHAR(64) NOT NULL, user_tag VARCHAR(100) NOT NULL,
        kind ENUM('view','notes','transcript','pdf','guest') NOT NULL DEFAULT 'view',
        ip VARCHAR(45) DEFAULT NULL, created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_tal_ticket (ticket_id, created_at), INDEX idx_tal_created (created_at))`,
      'ALTER TABLE guild_config ADD COLUMN IF NOT EXISTS idle_timeout_minutes INT NOT NULL DEFAULT 0',
    ],
  },
  {
    version: 29,
    name: 'Format des tickets en trois modes, permission « Ouvrir un ticket pour un membre »',
    statements: [
      // 'channel' meant "channels with overflow categories", now 'auto' (channels, then threads when full)
      "ALTER TABLE guild_config MODIFY ticket_mode ENUM('channel','auto','thread') NOT NULL DEFAULT 'auto'",
      "UPDATE guild_config SET ticket_mode = 'auto' WHERE ticket_mode = 'channel'",
      "INSERT IGNORE INTO grade_permissions (grade_id, permission) SELECT grade_id, 'create_ticket' FROM grade_permissions WHERE permission = 'reply_ticket'",
    ],
  },
  {
    version: 30,
    name: 'Rôles du staff rattachés à des tags',
    statements: [
      `CREATE TABLE IF NOT EXISTS access_roles (
        id INT AUTO_INCREMENT PRIMARY KEY, name VARCHAR(80) NOT NULL, color VARCHAR(7) NOT NULL DEFAULT '#6366f1',
        position INT NOT NULL DEFAULT 0, created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP)`,
      `CREATE TABLE IF NOT EXISTS access_role_members (
        role_id INT NOT NULL, user_id VARCHAR(32) NOT NULL, PRIMARY KEY (role_id, user_id), INDEX idx_srm_user (user_id),
        CONSTRAINT fk_srm_role FOREIGN KEY (role_id) REFERENCES access_roles(id) ON DELETE CASCADE)`,
      `CREATE TABLE IF NOT EXISTS access_role_tags (
        role_id INT NOT NULL, tag_id INT NOT NULL, PRIMARY KEY (role_id, tag_id), INDEX idx_srt_tag (tag_id),
        CONSTRAINT fk_srt_role FOREIGN KEY (role_id) REFERENCES access_roles(id) ON DELETE CASCADE,
        CONSTRAINT fk_srt_tag FOREIGN KEY (tag_id) REFERENCES ticket_tags(id) ON DELETE CASCADE)`,
    ],
  },
  {
    version: 31,
    name: 'Messages aux membres en espagnol, allemand, italien et portugais',
    statements: [
      `ALTER TABLE guild_config MODIFY COLUMN bot_language ENUM('fr','en','es','de','it','pt','auto') NOT NULL DEFAULT 'fr'`,
    ],
  },
  {
    version: 32,
    name: 'Statistiques publiques du support dans un salon',
    statements: [
      'ALTER TABLE guild_config ADD COLUMN IF NOT EXISTS public_stats_channel_id VARCHAR(32) DEFAULT NULL',
      'ALTER TABLE guild_config ADD COLUMN IF NOT EXISTS public_stats_message_id VARCHAR(32) DEFAULT NULL',
      'ALTER TABLE guild_config ADD COLUMN IF NOT EXISTS public_stats_target_hours INT NOT NULL DEFAULT 2',
    ],
  },
  {
    version: 33,
    name: 'Historique des réglages : changements faits par l\'assistant /setup',
    statements: [
      `ALTER TABLE config_history MODIFY COLUMN source ENUM('settings','import','restore','setup') NOT NULL DEFAULT 'settings'`,
    ],
  },
  {
    version: 34,
    name: 'Format de ticket « base de données » : aucun salon Discord',
    statements: [
      "ALTER TABLE guild_config MODIFY ticket_mode ENUM('channel','auto','thread','database') NOT NULL DEFAULT 'auto'",
    ],
  },
  {
    version: 35,
    name: 'Tickets par e-mail (boîte IMAP, envoi SMTP)',
    statements: [
      `CREATE TABLE IF NOT EXISTS email_settings (
        id            TINYINT PRIMARY KEY,
        enabled       TINYINT(1) NOT NULL DEFAULT 0,
        address       VARCHAR(254) DEFAULT NULL,
        display_name  VARCHAR(100) DEFAULT NULL,
        imap_host     VARCHAR(255) DEFAULT NULL,
        imap_port     INT NOT NULL DEFAULT 993,
        imap_user     VARCHAR(254) DEFAULT NULL,
        imap_password TEXT DEFAULT NULL,
        smtp_host     VARCHAR(255) DEFAULT NULL,
        smtp_port     INT NOT NULL DEFAULT 587,
        smtp_user     VARCHAR(254) DEFAULT NULL,
        smtp_password TEXT DEFAULT NULL,
        last_fetch_at DATETIME DEFAULT NULL,
        last_error    VARCHAR(300) DEFAULT NULL,
        updated_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
      )`,
      `CREATE TABLE IF NOT EXISTS email_contacts (
        owner_id   VARCHAR(32) PRIMARY KEY,
        address    VARCHAR(254) NOT NULL,
        name       VARCHAR(100) DEFAULT NULL,
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
      )`,
      `CREATE TABLE IF NOT EXISTS email_threads (
        ticket_id       INT PRIMARY KEY,
        last_message_id VARCHAR(255) DEFAULT NULL,
        updated_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
      )`,
    ],
  },
  {
    version: 36,
    name: 'Pièces jointes des e-mails conservées',
    statements: [
      'ALTER TABLE email_settings ADD COLUMN IF NOT EXISTS attach_enabled TINYINT(1) NOT NULL DEFAULT 1',
      'ALTER TABLE email_settings ADD COLUMN IF NOT EXISTS attach_max_mb INT NOT NULL DEFAULT 10',
      'ALTER TABLE email_settings ADD COLUMN IF NOT EXISTS attach_quota_mb INT NOT NULL DEFAULT 500',
      'ALTER TABLE email_settings ADD COLUMN IF NOT EXISTS attach_retention_days INT NOT NULL DEFAULT 90',
      'ALTER TABLE email_settings ADD COLUMN IF NOT EXISTS attach_post_discord TINYINT(1) NOT NULL DEFAULT 1',
      'ALTER TABLE email_settings ADD COLUMN IF NOT EXISTS attach_blocked VARCHAR(600) DEFAULT NULL',
      `CREATE TABLE IF NOT EXISTS email_attachments (
        id           INT AUTO_INCREMENT PRIMARY KEY,
        ticket_id    INT NOT NULL,
        note_id      INT DEFAULT NULL,
        filename     VARCHAR(150) NOT NULL,
        content_type VARCHAR(100) NOT NULL DEFAULT 'application/octet-stream',
        size         INT NOT NULL,
        sha256       CHAR(64) NOT NULL,
        stored_name  CHAR(32) NOT NULL,
        created_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_ea_ticket (ticket_id),
        CONSTRAINT fk_ea_ticket FOREIGN KEY (ticket_id) REFERENCES tickets(id) ON DELETE CASCADE
      )`,
    ],
  },
  {
    version: 37,
    name: 'Langue du bot pour le staff (réponses aux commandes, messages des salons)',
    statements: [
      "ALTER TABLE guild_config ADD COLUMN IF NOT EXISTS staff_language ENUM('fr','en','es','de','it','pt','auto') NOT NULL DEFAULT 'fr'",
    ],
  },
  {
    version: 38,
    name: 'Invitations dans l\'équipe par e-mail (v4)',
    statements: [
      `CREATE TABLE IF NOT EXISTS team_invitations (
        id             INT AUTO_INCREMENT PRIMARY KEY,
        email          VARCHAR(254) NOT NULL,
        role           ENUM('support','fondateur') NOT NULL DEFAULT 'support',
        grade_id       INT DEFAULT NULL,
        token_hash     CHAR(64) NOT NULL,
        invited_by_id  VARCHAR(32) NOT NULL,
        invited_by_tag VARCHAR(100) NOT NULL,
        created_at     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        expires_at     DATETIME NOT NULL,
        accepted_at    DATETIME DEFAULT NULL,
        accepted_by    VARCHAR(32) DEFAULT NULL,
        revoked_at     DATETIME DEFAULT NULL,
        UNIQUE KEY uniq_ti_token (token_hash),
        INDEX idx_ti_email (email),
        CONSTRAINT fk_ti_grade FOREIGN KEY (grade_id) REFERENCES grades(id) ON DELETE SET NULL
      )`,
    ],
  },
  {
    version: 39,
    name: 'Contacts : une fiche par personne, plusieurs identités (Discord, e-mail, web) (v4)',
    statements: [
      `CREATE TABLE IF NOT EXISTS contacts (
        id           INT AUTO_INCREMENT PRIMARY KEY,
        display_name VARCHAR(100) NOT NULL,
        email        VARCHAR(254) DEFAULT NULL,
        notes        TEXT DEFAULT NULL,
        seed         VARCHAR(32) DEFAULT NULL,
        created_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        UNIQUE KEY uniq_contact_seed (seed),
        INDEX idx_contact_name (display_name)
      )`,
      `CREATE TABLE IF NOT EXISTS contact_identities (
        value      VARCHAR(32) PRIMARY KEY,
        contact_id INT NOT NULL,
        kind       ENUM('discord','email','web') NOT NULL,
        label      VARCHAR(254) DEFAULT NULL,
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_ci_contact (contact_id),
        CONSTRAINT fk_ci_contact FOREIGN KEY (contact_id) REFERENCES contacts(id) ON DELETE CASCADE
      )`,
      // The cards gather tickets by owner: profiles, directory and sync read tickets.owner_id
      'CREATE INDEX IF NOT EXISTS idx_tickets_owner ON tickets (owner_id)',
      ...require('./contactsSync').SYNC_STATEMENTS,
    ],
  },
  {
    version: 40,
    name: 'Portail : ouverture de tickets par connexion e-mail, sans Discord (v4)',
    // Off for the existing spaces (nothing changes); on for a space created without Discord
    statements: ['ALTER TABLE guild_config ADD COLUMN IF NOT EXISTS portal_email_open TINYINT(1) NOT NULL DEFAULT 0'],
  },
  {
    version: 41,
    name: 'Widget web : formulaire de ticket à intégrer sur un site (v4.1)',
    // Off everywhere; the public token is created when a founder turns the widget on
    statements: [
      'ALTER TABLE guild_config ADD COLUMN IF NOT EXISTS widget_enabled TINYINT(1) NOT NULL DEFAULT 0',
      'ALTER TABLE guild_config ADD COLUMN IF NOT EXISTS widget_token VARCHAR(64) DEFAULT NULL',
      'ALTER TABLE guild_config ADD COLUMN IF NOT EXISTS widget_origins TEXT DEFAULT NULL',
    ],
  },
  {
    version: 42,
    name: 'E-mail : plusieurs adresses par espace, routées vers un sujet ou un tag (v4.1)',
    statements: [
      `CREATE TABLE IF NOT EXISTS email_addresses (
        id           INT AUTO_INCREMENT PRIMARY KEY,
        address      VARCHAR(254) NOT NULL,
        display_name VARCHAR(100) DEFAULT NULL,
        subject      VARCHAR(100) DEFAULT NULL,
        tag_id       INT DEFAULT NULL,
        reply_from   TINYINT(1) NOT NULL DEFAULT 0,
        created_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        UNIQUE KEY uq_email_address (address)
      )`,
      // The address a ticket came in on (its replies can leave from it)
      'ALTER TABLE email_threads ADD COLUMN IF NOT EXISTS via_address_id INT DEFAULT NULL',
    ],
  },
  {
    version: 43,
    name: 'Statuts personnalisés (v4.2)',
    statements: [
      `CREATE TABLE IF NOT EXISTS ticket_stages (
        id          INT AUTO_INCREMENT PRIMARY KEY,
        label       VARCHAR(40) NOT NULL,
        color       VARCHAR(16) NOT NULL DEFAULT 'violet',
        kind        ENUM('open','waiting','in_progress') NOT NULL DEFAULT 'in_progress',
        category_id VARCHAR(32) DEFAULT NULL,
        sla_hours   INT NOT NULL DEFAULT 0,
        position    INT NOT NULL DEFAULT 0,
        created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
      )`,
      // « s_<id> » for a custom status; the three built-in values are unchanged
      "ALTER TABLE tickets MODIFY stage VARCHAR(40) NOT NULL DEFAULT 'open'",
    ],
  },
  {
    version: 44,
    name: 'Équipes et files, attribution automatique (v4.2)',
    statements: [
      `CREATE TABLE IF NOT EXISTS teams (
        id           INT AUTO_INCREMENT PRIMARY KEY,
        name         VARCHAR(60) NOT NULL,
        color        VARCHAR(16) NOT NULL DEFAULT 'violet',
        assign_mode  ENUM('none','round_robin','load') NOT NULL DEFAULT 'none',
        max_open     INT NOT NULL DEFAULT 0,
        subjects     TEXT DEFAULT NULL,
        tag_ids      TEXT DEFAULT NULL,
        last_user_id VARCHAR(32) DEFAULT NULL,
        created_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
      )`,
      `CREATE TABLE IF NOT EXISTS team_members (
        team_id  INT NOT NULL,
        user_id  VARCHAR(32) NOT NULL,
        added_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (team_id, user_id),
        INDEX idx_tm_user (user_id),
        CONSTRAINT fk_tm_team FOREIGN KEY (team_id) REFERENCES teams(id) ON DELETE CASCADE
      )`,
      'ALTER TABLE tickets ADD COLUMN IF NOT EXISTS team_id INT DEFAULT NULL',
      'CREATE INDEX IF NOT EXISTS idx_tickets_team ON tickets (team_id)',
    ],
  },
  {
    version: 45,
    name: 'Catégories en arbre : délai par catégorie (v4.2)',
    // The existing subjects are kept as they are: they become the categories
    statements: ['ALTER TABLE guild_config ADD COLUMN IF NOT EXISTS subject_sla JSON DEFAULT NULL'],
  },
  {
    version: 46,
    name: 'Validations : accord d\'une personne avant d\'avancer (v4.2)',
    statements: [
      `CREATE TABLE IF NOT EXISTS ticket_approvals (
        id               INT AUTO_INCREMENT PRIMARY KEY,
        ticket_id        INT NOT NULL,
        approver_id      VARCHAR(32) DEFAULT NULL,
        approver_email   VARCHAR(254) DEFAULT NULL,
        approver_name    VARCHAR(100) NOT NULL,
        reason           TEXT NOT NULL,
        next_stage       VARCHAR(40) DEFAULT NULL,
        status           ENUM('pending','approved','rejected','cancelled') NOT NULL DEFAULT 'pending',
        requested_by_id  VARCHAR(32) DEFAULT NULL,
        requested_by_tag VARCHAR(100) DEFAULT NULL,
        decision_comment VARCHAR(1000) DEFAULT NULL,
        decided_by_tag   VARCHAR(100) DEFAULT NULL,
        decided_at       DATETIME DEFAULT NULL,
        token_hash       CHAR(64) DEFAULT NULL,
        expires_at       DATETIME DEFAULT NULL,
        reminded_at      DATETIME DEFAULT NULL,
        remind_count     INT NOT NULL DEFAULT 0,
        created_at       DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_ap_ticket (ticket_id),
        INDEX idx_ap_status (status),
        UNIQUE KEY uq_ap_token (token_hash),
        CONSTRAINT fk_ap_ticket FOREIGN KEY (ticket_id) REFERENCES tickets(id) ON DELETE CASCADE
      )`,
    ],
  },
  {
    version: 47,
    name: 'Base de connaissances : articles publics ou réservés aux membres, catégories (v4.2)',
    statements: [
      // The existing FAQ entries stay where they were (member space, DM suggestions): 'members'
      `ALTER TABLE faq_entries ADD COLUMN IF NOT EXISTS visibility ENUM('members','public') NOT NULL DEFAULT 'members'`,
      `ALTER TABLE faq_entries ADD COLUMN IF NOT EXISTS category VARCHAR(80) NOT NULL DEFAULT ''`,
      'ALTER TABLE faq_entries ADD COLUMN IF NOT EXISTS view_count INT NOT NULL DEFAULT 0',
      'ALTER TABLE faq_entries ADD COLUMN IF NOT EXISTS updated_at DATETIME DEFAULT NULL',
      // The public page (/aide/<space>) answers only once a founder turns it on
      'ALTER TABLE guild_config ADD COLUMN IF NOT EXISTS kb_public TINYINT(1) NOT NULL DEFAULT 0',
    ],
  },
  {
    version: 48,
    name: 'E-mail par OAuth2 : Gmail / Google Workspace et Microsoft 365 (v5.0)',
    statements: [
      // password = IMAP/SMTP account and password as before (the existing boxes keep it)
      `ALTER TABLE email_settings ADD COLUMN IF NOT EXISTS auth_mode ENUM('password','google','microsoft') NOT NULL DEFAULT 'password'`,
      'ALTER TABLE email_settings ADD COLUMN IF NOT EXISTS oauth_account VARCHAR(254) DEFAULT NULL',
      // Tokens sealed by utils/secretBox.js (rewritten by scripts/rotate-encryption-key.js)
      'ALTER TABLE email_settings ADD COLUMN IF NOT EXISTS oauth_refresh TEXT DEFAULT NULL',
      'ALTER TABLE email_settings ADD COLUMN IF NOT EXISTS oauth_access TEXT DEFAULT NULL',
      'ALTER TABLE email_settings ADD COLUMN IF NOT EXISTS oauth_expires_at DATETIME DEFAULT NULL',
    ],
  },
  {
    version: 49,
    name: 'Réception des e-mails par webhook : Mailgun, Postmark, SendGrid, Amazon SES (v5.0)',
    statements: [
      `ALTER TABLE email_settings ADD COLUMN IF NOT EXISTS inbound_mode ENUM('imap','webhook') NOT NULL DEFAULT 'imap'`,
      `ALTER TABLE email_settings ADD COLUMN IF NOT EXISTS inbound_provider ENUM('mailgun','postmark','sendgrid','ses') DEFAULT NULL`,
      // Secret of the URL and Mailgun signing key: sealed (utils/secretBox.js)
      'ALTER TABLE email_settings ADD COLUMN IF NOT EXISTS inbound_token TEXT DEFAULT NULL',
      'ALTER TABLE email_settings ADD COLUMN IF NOT EXISTS inbound_secret TEXT DEFAULT NULL',
      'ALTER TABLE email_settings ADD COLUMN IF NOT EXISTS inbound_topic VARCHAR(300) DEFAULT NULL',
      'ALTER TABLE email_settings ADD COLUMN IF NOT EXISTS last_inbound_at DATETIME DEFAULT NULL',
    ],
  },
  {
    version: 50,
    name: 'Copies des tickets par e-mail : les CC restent en copie des réponses (v5.0)',
    statements: [
      `CREATE TABLE IF NOT EXISTS ticket_cc (
        id         INT AUTO_INCREMENT PRIMARY KEY,
        ticket_id  INT NOT NULL,
        address    VARCHAR(254) NOT NULL,
        name       VARCHAR(100) DEFAULT NULL,
        added_by   VARCHAR(100) NOT NULL DEFAULT 'email',
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        UNIQUE KEY uq_cc (ticket_id, address),
        CONSTRAINT fk_cc_ticket FOREIGN KEY (ticket_id) REFERENCES tickets(id) ON DELETE CASCADE
      )`,
    ],
  },
  {
    version: 51,
    name: 'E-mails mis en forme : signatures par personne et par espace, modèle aux couleurs de l\'espace (v5.0)',
    statements: [
      'ALTER TABLE dashboard_users ADD COLUMN IF NOT EXISTS email_signature TEXT DEFAULT NULL',
      'ALTER TABLE email_settings ADD COLUMN IF NOT EXISTS signature TEXT DEFAULT NULL',
      // The template with the space's name, logo and colour (1); a bare message (0), as before
      'ALTER TABLE email_settings ADD COLUMN IF NOT EXISTS branded TINYINT(1) NOT NULL DEFAULT 1',
    ],
  },
  {
    version: 52,
    name: 'Filtrage des e-mails reçus : règles d\'import, anti-spam, quarantaine (v5.0)',
    statements: [
      'ALTER TABLE email_settings ADD COLUMN IF NOT EXISTS filter_block TEXT DEFAULT NULL',
      'ALTER TABLE email_settings ADD COLUMN IF NOT EXISTS filter_allow TEXT DEFAULT NULL',
      'ALTER TABLE email_settings ADD COLUMN IF NOT EXISTS filter_max_mb INT NOT NULL DEFAULT 10',
      // Spam seen by the mail servers: kept aside to review (default), dropped, or let through as before
      `ALTER TABLE email_settings ADD COLUMN IF NOT EXISTS spam_action ENUM('quarantine','drop','off') NOT NULL DEFAULT 'quarantine'`,
      'ALTER TABLE email_settings ADD COLUMN IF NOT EXISTS spam_threshold DECIMAL(4,1) NOT NULL DEFAULT 5.0',
      `CREATE TABLE IF NOT EXISTS email_quarantine (
        id           INT AUTO_INCREMENT PRIMARY KEY,
        from_address VARCHAR(254) NOT NULL,
        from_name    VARCHAR(100) DEFAULT NULL,
        subject      VARCHAR(200) NOT NULL DEFAULT '',
        excerpt      VARCHAR(300) NOT NULL DEFAULT '',
        reason       VARCHAR(200) NOT NULL,
        score        DECIMAL(6,2) DEFAULT NULL,
        raw_gz       MEDIUMBLOB DEFAULT NULL,
        fields       MEDIUMTEXT DEFAULT NULL,
        received_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_eq_received (received_at)
      )`,
    ],
  },
  {
    version: 53,
    name: 'Types de tickets : Incident ou Demande (v5.1)',
    statements: [
      // The existing tickets are requests
      `ALTER TABLE tickets ADD COLUMN IF NOT EXISTS ticket_type ENUM('incident','request') NOT NULL DEFAULT 'request'`,
      'CREATE INDEX IF NOT EXISTS idx_tickets_type ON tickets (ticket_type)',
      'ALTER TABLE guild_config ADD COLUMN IF NOT EXISTS ticket_types_enabled TINYINT(1) NOT NULL DEFAULT 1',
      // An existing space keeps its screens as they were (turned on in Settings); a space created
      // after this version has its row inserted after the migrations, so it keeps the default (on)
      'UPDATE guild_config SET ticket_types_enabled = 0',
      'ALTER TABLE guild_config ADD COLUMN IF NOT EXISTS ticket_type_labels JSON DEFAULT NULL',
      'ALTER TABLE guild_config ADD COLUMN IF NOT EXISTS subject_types JSON DEFAULT NULL',
    ],
  },
  {
    version: 54,
    name: 'Résolution et clôture : solution, accord du demandeur, clôture automatique (v5.1)',
    statements: [
      'ALTER TABLE tickets ADD COLUMN IF NOT EXISTS resolved_at DATETIME DEFAULT NULL',
      'ALTER TABLE tickets ADD COLUMN IF NOT EXISTS resolution TEXT DEFAULT NULL',
      'ALTER TABLE tickets ADD COLUMN IF NOT EXISTS resolved_by_tag VARCHAR(100) DEFAULT NULL',
      // SHA-256 of the link « C'est résolu » sent by e-mail (never the link itself)
      'ALTER TABLE tickets ADD COLUMN IF NOT EXISTS resolution_token CHAR(64) DEFAULT NULL',
      'CREATE INDEX IF NOT EXISTS idx_tickets_resolved ON tickets (resolved_at)',
      'CREATE INDEX IF NOT EXISTS idx_tickets_restoken ON tickets (resolution_token)',
      'ALTER TABLE guild_config ADD COLUMN IF NOT EXISTS resolution_enabled TINYINT(1) NOT NULL DEFAULT 1',
      // Existing spaces close as before until turned on; a new space has it on (row inserted after the migrations)
      'UPDATE guild_config SET resolution_enabled = 0',
      'ALTER TABLE guild_config ADD COLUMN IF NOT EXISTS resolution_autoclose_days INT NOT NULL DEFAULT 7',
    ],
  },
  {
    version: 55,
    name: 'Matrice de priorité : urgence × impact, 6 niveaux (v5.1)',
    statements: [
      'ALTER TABLE tickets ADD COLUMN IF NOT EXISTS urgency TINYINT DEFAULT NULL',
      'ALTER TABLE tickets ADD COLUMN IF NOT EXISTS impact TINYINT DEFAULT NULL',
      // 1 very low … 5 very high, 6 major; the 3 priorities of before stay, kept in step (utils/priorityMatrix.js)
      'ALTER TABLE tickets ADD COLUMN IF NOT EXISTS priority_level TINYINT NOT NULL DEFAULT 3',
      'ALTER TABLE tickets ADD COLUMN IF NOT EXISTS priority_forced TINYINT(1) NOT NULL DEFAULT 0',
      "UPDATE tickets SET priority_level = CASE priority WHEN 'low' THEN 2 WHEN 'urgent' THEN 4 ELSE 3 END",
      'ALTER TABLE guild_config ADD COLUMN IF NOT EXISTS priority_matrix_enabled TINYINT(1) NOT NULL DEFAULT 1',
      // Existing spaces keep their 3 priorities on screen until turned on; a new space has the matrix
      'UPDATE guild_config SET priority_matrix_enabled = 0',
      'ALTER TABLE guild_config ADD COLUMN IF NOT EXISTS priority_matrix JSON DEFAULT NULL',
    ],
  },
  {
    version: 56,
    name: 'Calendriers : horaires d\'ouverture, fuseau, jours fériés, réponse hors horaires (v5.1)',
    statements: [
      `CREATE TABLE IF NOT EXISTS calendars (
        id            INT AUTO_INCREMENT PRIMARY KEY,
        name          VARCHAR(60) NOT NULL,
        timezone      VARCHAR(64) NOT NULL DEFAULT 'Europe/Paris',
        hours         JSON DEFAULT NULL,
        closed_days   JSON DEFAULT NULL,
        outside_reply TINYINT(1) NOT NULL DEFAULT 0,
        outside_text  VARCHAR(1000) DEFAULT NULL,
        created_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
      )`,
      // No calendar = always open, as before
      'ALTER TABLE guild_config ADD COLUMN IF NOT EXISTS calendar_id INT DEFAULT NULL',
      'ALTER TABLE teams ADD COLUMN IF NOT EXISTS calendar_id INT DEFAULT NULL',
    ],
  },
  {
    version: 57,
    name: 'Objectifs SLA : prise en charge et résolution en heures ouvrées (v5.1)',
    statements: [
      `CREATE TABLE IF NOT EXISTS sla_policies (
        id             INT AUTO_INCREMENT PRIMARY KEY,
        name           VARCHAR(60) NOT NULL,
        position       INT NOT NULL DEFAULT 0,
        conditions     JSON DEFAULT NULL,
        tto_minutes    INT DEFAULT NULL,
        ttr_minutes    INT DEFAULT NULL,
        business_hours TINYINT(1) NOT NULL DEFAULT 1,
        active         TINYINT(1) NOT NULL DEFAULT 1,
        created_at     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
      )`,
      // No objective = no deadline beyond the stage ones (as before)
      'ALTER TABLE tickets ADD COLUMN IF NOT EXISTS sla_policy_id INT DEFAULT NULL',
      'ALTER TABLE tickets ADD COLUMN IF NOT EXISTS tto_due_at DATETIME DEFAULT NULL',
      'ALTER TABLE tickets ADD COLUMN IF NOT EXISTS ttr_due_at DATETIME DEFAULT NULL',
      'ALTER TABLE tickets ADD COLUMN IF NOT EXISTS sla_paused_at DATETIME DEFAULT NULL',
      'ALTER TABLE tickets ADD COLUMN IF NOT EXISTS sla_paused_minutes INT NOT NULL DEFAULT 0',
      'CREATE INDEX IF NOT EXISTS idx_tickets_ttr ON tickets (ttr_due_at)',
    ],
  },
  {
    version: 58,
    name: 'Escalade par niveaux et objectifs internes par équipe (OLA) (v5.1)',
    statements: [
      // A level belongs to an SLA objective (tto / ttr) or to a team (ola)
      `CREATE TABLE IF NOT EXISTS sla_escalations (
        id         INT AUTO_INCREMENT PRIMARY KEY,
        policy_id  INT DEFAULT NULL,
        team_id    INT DEFAULT NULL,
        objective  VARCHAR(8) NOT NULL,
        percent    SMALLINT NOT NULL,
        actions    JSON DEFAULT NULL,
        INDEX idx_esc_policy (policy_id),
        INDEX idx_esc_team (team_id)
      )`,
      // Each level fires once per ticket
      `CREATE TABLE IF NOT EXISTS sla_escalation_fired (
        ticket_id     INT NOT NULL,
        escalation_id INT NOT NULL,
        fired_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (ticket_id, escalation_id)
      )`,
      'ALTER TABLE teams ADD COLUMN IF NOT EXISTS ola_minutes INT DEFAULT NULL',
      'ALTER TABLE tickets ADD COLUMN IF NOT EXISTS team_since DATETIME DEFAULT NULL',
      'ALTER TABLE tickets ADD COLUMN IF NOT EXISTS ola_due_at DATETIME DEFAULT NULL',
      'ALTER TABLE tickets ADD COLUMN IF NOT EXISTS ola_paused_minutes INT NOT NULL DEFAULT 0',
      'UPDATE tickets SET team_since = created_at WHERE team_id IS NOT NULL AND team_since IS NULL',
    ],
  },
  {
    version: 59,
    name: 'Moteur de règles : quand, si, alors ; reprise des règles par sujet et par mots-clés (v5.2)',
    statements: [
      `CREATE TABLE IF NOT EXISTS ticket_rules (
        id          INT AUTO_INCREMENT PRIMARY KEY,
        name        VARCHAR(80) NOT NULL,
        position    INT NOT NULL DEFAULT 0,
        active      TINYINT(1) NOT NULL DEFAULT 1,
        triggers    JSON NOT NULL,
        match_mode  VARCHAR(3) NOT NULL DEFAULT 'all',
        conditions  JSON DEFAULT NULL,
        actions     JSON NOT NULL,
        stop_after  TINYINT(1) NOT NULL DEFAULT 0,
        origin      VARCHAR(16) DEFAULT NULL,
        legacy      JSON DEFAULT NULL,
        created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
      )`,
      // Same effect: at the opening, the subject (one contained in the other, a category covers
      // its sub-categories) or the keywords of the first message; priority, tag, grade
      `INSERT INTO ticket_rules (name, position, active, triggers, match_mode, conditions, actions, origin, legacy)
       SELECT LEFT(IF(match_type = 'keyword', CONCAT('Mots-clés : ', keywords), CONCAT('Sujet : ', subject)), 80), id, active, '["created"]', 'all',
              IF(match_type = 'keyword', JSON_ARRAY(JSON_OBJECT('field', 'text', 'not', false, 'values', JSON_ARRAY(keywords))),
                                         JSON_ARRAY(JSON_OBJECT('field', 'subject', 'not', false, 'values', JSON_ARRAY(subject)))),
              CONCAT('[', CONCAT_WS(',',
                IF(priority IS NULL, NULL, JSON_OBJECT('type', 'priority', 'value', priority)),
                IF(tag_id IS NULL, NULL, JSON_OBJECT('type', 'tagAdd', 'value', tag_id)),
                IF(visibility_grade_id IS NULL, NULL, JSON_OBJECT('type', 'grade', 'value', visibility_grade_id))), ']'),
              'subject',
              JSON_OBJECT('match_type', COALESCE(match_type, 'subject'), 'subject', subject, 'keywords', keywords, 'tag_id', tag_id, 'priority', priority, 'visibility_grade_id', visibility_grade_id)
       FROM subject_rules WHERE priority IS NOT NULL OR tag_id IS NOT NULL OR visibility_grade_id IS NOT NULL ORDER BY id`,
      'DELETE FROM subject_rules',
    ],
  },
  {
    version: 60,
    name: 'Règles temporelles : « quand le temps passe » (v5.2)',
    statements: [
      'ALTER TABLE ticket_rules ADD COLUMN IF NOT EXISTS timer JSON DEFAULT NULL',
      // Once per rule, ticket and moment it counts from (a new reply or status starts it again)
      `CREATE TABLE IF NOT EXISTS rule_timer_fired (
        ticket_id INT NOT NULL,
        rule_id   INT NOT NULL,
        basis_at  DATETIME NOT NULL,
        fired_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (ticket_id, rule_id, basis_at)
      )`,
    ],
  },
  {
    version: 61,
    name: 'Notifications : événements × destinataires × canaux, préférences, textes du demandeur (v5.2)',
    statements: [
      `CREATE TABLE IF NOT EXISTS notification_rules (
        id         INT AUTO_INCREMENT PRIMARY KEY,
        event      VARCHAR(24) NOT NULL,
        recipients JSON NOT NULL,
        channels   JSON NOT NULL,
        emails     JSON DEFAULT NULL,
        imposed    TINYINT(1) NOT NULL DEFAULT 0,
        active     TINYINT(1) NOT NULL DEFAULT 1
      )`,
      // What was sent before (utils/followers.js, utils/assignNotify.js)
      `INSERT INTO notification_rules (event, recipients, channels) SELECT * FROM (
        SELECT 'member_reply' AS e, '["followers"]' AS r, '["dashboard"]' AS c UNION ALL SELECT 'staff_reply', '["followers"]', '["dashboard"]'
        UNION ALL SELECT 'note', '["followers"]', '["dashboard"]' UNION ALL SELECT 'closed', '["followers"]', '["dashboard"]'
        UNION ALL SELECT 'assigned', '["assignee"]', '["dashboard","discord"]') d
       WHERE NOT EXISTS (SELECT 1 FROM notification_rules)`,
      `CREATE TABLE IF NOT EXISTS user_notification_prefs (
        user_id VARCHAR(32) NOT NULL,
        event   VARCHAR(24) NOT NULL,
        channel VARCHAR(12) NOT NULL,
        enabled TINYINT(1) NOT NULL DEFAULT 1,
        PRIMARY KEY (user_id, event, channel)
      )`,
      "INSERT IGNORE INTO user_notification_prefs (user_id, event, channel, enabled) SELECT user_id, 'assigned', 'discord', 0 FROM dashboard_users WHERE notify_assign_dm = 0",
      `CREATE TABLE IF NOT EXISTS notification_templates (
        tkey VARCHAR(40) NOT NULL,
        lang VARCHAR(2) NOT NULL,
        text TEXT NOT NULL,
        PRIMARY KEY (tkey, lang)
      )`,
    ],
  },
  {
    version: 62,
    name: 'Slack et Microsoft Teams : notifications d\'équipe et bouton « Prendre » (v5.2)',
    statements: [
      `CREATE TABLE IF NOT EXISTS chat_integrations (
        kind           VARCHAR(8) PRIMARY KEY,
        webhook_url    TEXT DEFAULT NULL,
        signing_secret TEXT DEFAULT NULL,
        active         TINYINT(1) NOT NULL DEFAULT 0
      )`,
      `CREATE TABLE IF NOT EXISTS chat_user_links (
        provider    VARCHAR(8) NOT NULL,
        team_id     VARCHAR(32) NOT NULL,
        external_id VARCHAR(32) NOT NULL,
        user_id     VARCHAR(32) NOT NULL,
        linked_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (provider, team_id, external_id)
      )`,
    ],
  },
  {
    version: 63,
    name: 'Organisations : contacts regroupés par domaine ou à la main, SLA et horaires propres (v5.3)',
    statements: [
      `CREATE TABLE IF NOT EXISTS organizations (
        id          INT AUTO_INCREMENT PRIMARY KEY,
        name        VARCHAR(100) NOT NULL,
        parent_id   INT DEFAULT NULL,
        team_id     INT DEFAULT NULL,
        manager_id  VARCHAR(32) DEFAULT NULL,
        calendar_id INT DEFAULT NULL,
        fields      JSON DEFAULT NULL,
        notes       TEXT DEFAULT NULL,
        created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        UNIQUE KEY uniq_org_name (name)
      )`,
      `CREATE TABLE IF NOT EXISTS organization_domains (
        domain          VARCHAR(253) PRIMARY KEY,
        organization_id INT NOT NULL,
        INDEX idx_od_org (organization_id)
      )`,
      'ALTER TABLE contacts ADD COLUMN IF NOT EXISTS organization_id INT DEFAULT NULL',
      'ALTER TABLE contacts ADD COLUMN IF NOT EXISTS org_manual TINYINT(1) NOT NULL DEFAULT 0',
      'CREATE INDEX IF NOT EXISTS idx_contacts_org ON contacts (organization_id)',
      'ALTER TABLE tickets ADD COLUMN IF NOT EXISTS organization_id INT DEFAULT NULL',
      'CREATE INDEX IF NOT EXISTS idx_tickets_org ON tickets (organization_id)',
    ],
  },
  {
    version: 64,
    name: 'Portail d\'organisation : les tickets de son organisation dans l\'espace membre (v5.3)',
    statements: [
      // Nobody by default: nothing new is shown until a founder chooses it
      "ALTER TABLE organizations ADD COLUMN IF NOT EXISTS portal_visibility VARCHAR(8) NOT NULL DEFAULT 'none'",
      'ALTER TABLE contacts ADD COLUMN IF NOT EXISTS org_portal_manager TINYINT(1) NOT NULL DEFAULT 0',
    ],
  },
  {
    version: 65,
    name: 'Catalogue de services : services par catégorie, formulaires conditionnels, gabarits (v5.3)',
    statements: [
      `CREATE TABLE IF NOT EXISTS catalog_services (
        id          INT AUTO_INCREMENT PRIMARY KEY,
        name        VARCHAR(80) NOT NULL,
        description VARCHAR(300) DEFAULT NULL,
        icon        VARCHAR(16) DEFAULT NULL,
        category    VARCHAR(60) DEFAULT NULL,
        position    INT NOT NULL DEFAULT 0,
        active      TINYINT(1) NOT NULL DEFAULT 1,
        fields      JSON DEFAULT NULL,
        subject     VARCHAR(100) DEFAULT NULL,
        ticket_type VARCHAR(10) DEFAULT NULL,
        team_id     INT DEFAULT NULL,
        priority    VARCHAR(10) DEFAULT NULL,
        created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
      )`,
      'ALTER TABLE tickets ADD COLUMN IF NOT EXISTS catalog_service_id INT DEFAULT NULL',
      // The opening forms of before, copied as services (the forms themselves keep working in Discord)
      `INSERT INTO catalog_services (name, category, position, active, fields, subject)
       SELECT LEFT(f.name, 80), 'Demandes', f.id, f.active,
              COALESCE((SELECT JSON_ARRAYAGG(JSON_OBJECT('key', CONCAT('f', ff.id), 'label', LEFT(ff.label, 100),
                  'type', IF(ff.field_type = 'choice', 'select', ff.field_type), 'choices', JSON_EXTRACT(COALESCE(ff.choices, '[]'), '$'),
                  'required', ff.required = 1, 'default', '', 'showIf', NULL) ORDER BY ff.position, ff.id)
                FROM intake_form_fields ff WHERE ff.form_id = f.id), '[]'),
              f.subject
       FROM intake_forms f WHERE NOT EXISTS (SELECT 1 FROM catalog_services) ORDER BY f.id`,
    ],
  },
  {
    version: 66,
    name: 'Tickets récurrents : ouverts tout seuls selon une périodicité (v5.3)',
    statements: [
      `CREATE TABLE IF NOT EXISTS recurring_tickets (
        id             INT AUTO_INCREMENT PRIMARY KEY,
        name           VARCHAR(80) NOT NULL,
        subject        VARCHAR(100) DEFAULT NULL,
        content        TEXT NOT NULL,
        frequency      VARCHAR(10) NOT NULL,
        run_time       VARCHAR(5) NOT NULL,
        weekday        TINYINT DEFAULT NULL,
        monthday       TINYINT DEFAULT NULL,
        timezone       VARCHAR(64) NOT NULL DEFAULT 'Europe/Paris',
        service_id     INT DEFAULT NULL,
        ticket_type    VARCHAR(10) DEFAULT NULL,
        priority       VARCHAR(10) DEFAULT NULL,
        team_id        INT DEFAULT NULL,
        skip_if_open   TINYINT(1) NOT NULL DEFAULT 1,
        active         TINYINT(1) NOT NULL DEFAULT 1,
        next_run_at    DATETIME DEFAULT NULL,
        last_run_at    DATETIME DEFAULT NULL,
        last_ticket_id INT DEFAULT NULL,
        created_at     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_rt_next (active, next_run_at)
      )`,
    ],
  },
  {
    version: 67,
    name: 'Tâches de ticket et modèles de tâches (v5.4)',
    statements: [
      `CREATE TABLE IF NOT EXISTS ticket_tasks (
        id              INT AUTO_INCREMENT PRIMARY KEY,
        ticket_id       INT NOT NULL,
        title           VARCHAR(200) NOT NULL,
        description     TEXT DEFAULT NULL,
        assignee_id     VARCHAR(32) DEFAULT NULL,
        team_id         INT DEFAULT NULL,
        planned_minutes INT DEFAULT NULL,
        due_at          DATETIME DEFAULT NULL,
        state           VARCHAR(4) NOT NULL DEFAULT 'todo',
        visible         TINYINT(1) NOT NULL DEFAULT 0,
        position        INT NOT NULL DEFAULT 0,
        created_by      VARCHAR(32) DEFAULT NULL,
        done_at         DATETIME DEFAULT NULL,
        done_by_tag     VARCHAR(100) DEFAULT NULL,
        created_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_tk_ticket (ticket_id),
        INDEX idx_tk_assignee (assignee_id, state),
        INDEX idx_tk_due (due_at),
        CONSTRAINT fk_tk_ticket FOREIGN KEY (ticket_id) REFERENCES tickets(id) ON DELETE CASCADE
      )`,
      `CREATE TABLE IF NOT EXISTS task_templates (
        id    INT AUTO_INCREMENT PRIMARY KEY,
        name  VARCHAR(80) NOT NULL,
        tasks JSON NOT NULL
      )`,
      // The time spent goes to the ticket or to one of its tasks
      'ALTER TABLE ticket_time ADD COLUMN IF NOT EXISTS task_id INT DEFAULT NULL',
      'CREATE INDEX IF NOT EXISTS idx_tt_task ON ticket_time (task_id)',
    ],
  },
  {
    version: 68,
    name: 'Planning : flux iCal personnel (v5.4)',
    statements: [
      // The secret link of a staff member's iCal feed, stored hashed (none until they ask for one)
      'ALTER TABLE dashboard_users ADD COLUMN IF NOT EXISTS ical_token_hash CHAR(64) DEFAULT NULL',
      'CREATE INDEX IF NOT EXISTS idx_du_ical ON dashboard_users (ical_token_hash)',
    ],
  },
  {
    version: 69,
    name: 'Interface du staff : colonnes de la liste, vues partagées par équipe (v5.4)',
    statements: [
      'ALTER TABLE dashboard_users ADD COLUMN IF NOT EXISTS ui_prefs JSON DEFAULT NULL',
      // A saved view of the ticket list can be shared with a team: its members see it
      'ALTER TABLE ticket_views ADD COLUMN IF NOT EXISTS team_id INT DEFAULT NULL',
      'CREATE INDEX IF NOT EXISTS idx_tv_team ON ticket_views (team_id)',
    ],
  },
  {
    version: 70,
    name: 'Coûts : taux horaires, forfait par ticket, frais ajoutés (v5.4)',
    statements: [
      "ALTER TABLE guild_config ADD COLUMN IF NOT EXISTS cost_currency VARCHAR(3) NOT NULL DEFAULT 'EUR'",
      'ALTER TABLE guild_config ADD COLUMN IF NOT EXISTS cost_default_rate_cents INT NOT NULL DEFAULT 0',
      'ALTER TABLE guild_config ADD COLUMN IF NOT EXISTS cost_fixed_cents INT NOT NULL DEFAULT 0',
      `CREATE TABLE IF NOT EXISTS cost_rates (
        scope        VARCHAR(4) NOT NULL,
        target_id    VARCHAR(32) NOT NULL,
        hourly_cents INT NOT NULL,
        PRIMARY KEY (scope, target_id)
      )`,
      `CREATE TABLE IF NOT EXISTS ticket_costs (
        id             INT AUTO_INCREMENT PRIMARY KEY,
        ticket_id      INT NOT NULL,
        label          VARCHAR(120) NOT NULL,
        amount_cents   INT NOT NULL,
        created_by_id  VARCHAR(32) DEFAULT NULL,
        created_by_tag VARCHAR(100) DEFAULT NULL,
        created_at     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_tc_ticket (ticket_id),
        INDEX idx_tc_date (created_at),
        CONSTRAINT fk_tc_ticket FOREIGN KEY (ticket_id) REFERENCES tickets(id) ON DELETE CASCADE
      )`,
    ],
  },
  {
    version: 71,
    name: 'Problèmes : la cause commune de plusieurs tickets (v5.5, désactivé par défaut)',
    statements: [
      'ALTER TABLE guild_config ADD COLUMN IF NOT EXISTS problems_enabled TINYINT(1) NOT NULL DEFAULT 0',
      `CREATE TABLE IF NOT EXISTS problems (
        id          INT AUTO_INCREMENT PRIMARY KEY,
        title       VARCHAR(200) NOT NULL,
        description TEXT DEFAULT NULL,
        symptoms    TEXT DEFAULT NULL,
        cause       TEXT DEFAULT NULL,
        workaround  TEXT DEFAULT NULL,
        solution    TEXT DEFAULT NULL,
        status      VARCHAR(12) NOT NULL DEFAULT 'open',
        assignee_id VARCHAR(32) DEFAULT NULL,
        team_id     INT DEFAULT NULL,
        created_by  VARCHAR(32) DEFAULT NULL,
        created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        resolved_at DATETIME DEFAULT NULL,
        INDEX idx_pb_status (status)
      )`,
      `CREATE TABLE IF NOT EXISTS problem_tickets (
        problem_id INT NOT NULL,
        ticket_id  INT NOT NULL,
        linked_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (problem_id, ticket_id),
        INDEX idx_pt_ticket (ticket_id),
        CONSTRAINT fk_pt_problem FOREIGN KEY (problem_id) REFERENCES problems(id) ON DELETE CASCADE,
        CONSTRAINT fk_pt_ticket FOREIGN KEY (ticket_id) REFERENCES tickets(id) ON DELETE CASCADE
      )`,
      `CREATE TABLE IF NOT EXISTS problem_tasks (
        id         INT AUTO_INCREMENT PRIMARY KEY,
        problem_id INT NOT NULL,
        title      VARCHAR(200) NOT NULL,
        done       TINYINT(1) NOT NULL DEFAULT 0,
        CONSTRAINT fk_pk_problem FOREIGN KEY (problem_id) REFERENCES problems(id) ON DELETE CASCADE
      )`,
    ],
  },
  {
    version: 72,
    name: 'Changements : plans, risques, validations, créneau, tâches (v5.5, désactivé par défaut)',
    statements: [
      'ALTER TABLE guild_config ADD COLUMN IF NOT EXISTS changes_enabled TINYINT(1) NOT NULL DEFAULT 0',
      `CREATE TABLE IF NOT EXISTS changes (
        id            INT AUTO_INCREMENT PRIMARY KEY,
        title         VARCHAR(200) NOT NULL,
        description   TEXT DEFAULT NULL,
        deploy_plan   TEXT DEFAULT NULL,
        rollback_plan TEXT DEFAULT NULL,
        risks         TEXT DEFAULT NULL,
        impact        TEXT DEFAULT NULL,
        risk_level    VARCHAR(6) NOT NULL DEFAULT 'low',
        status        VARCHAR(12) NOT NULL DEFAULT 'draft',
        assignee_id   VARCHAR(32) DEFAULT NULL,
        team_id       INT DEFAULT NULL,
        starts_at     DATETIME DEFAULT NULL,
        ends_at       DATETIME DEFAULT NULL,
        created_by    VARCHAR(32) DEFAULT NULL,
        created_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_ch_status (status),
        INDEX idx_ch_start (starts_at)
      )`,
      `CREATE TABLE IF NOT EXISTS change_approvals (
        id          INT AUTO_INCREMENT PRIMARY KEY,
        change_id   INT NOT NULL,
        approver_id VARCHAR(32) NOT NULL,
        decision    VARCHAR(8) NOT NULL DEFAULT 'pending',
        comment     VARCHAR(1000) DEFAULT NULL,
        decided_at  DATETIME DEFAULT NULL,
        UNIQUE KEY uniq_ca (change_id, approver_id),
        CONSTRAINT fk_ca_change FOREIGN KEY (change_id) REFERENCES changes(id) ON DELETE CASCADE
      )`,
      `CREATE TABLE IF NOT EXISTS change_links (
        change_id INT NOT NULL,
        kind      VARCHAR(8) NOT NULL,
        target_id INT NOT NULL,
        PRIMARY KEY (change_id, kind, target_id),
        INDEX idx_cl_target (kind, target_id),
        CONSTRAINT fk_cl_change FOREIGN KEY (change_id) REFERENCES changes(id) ON DELETE CASCADE
      )`,
      `CREATE TABLE IF NOT EXISTS change_tasks (
        id        INT AUTO_INCREMENT PRIMARY KEY,
        change_id INT NOT NULL,
        title     VARCHAR(200) NOT NULL,
        done      TINYINT(1) NOT NULL DEFAULT 0,
        CONSTRAINT fk_ck_change FOREIGN KEY (change_id) REFERENCES changes(id) ON DELETE CASCADE
      )`,
    ],
  },
  {
    version: 73,
    name: 'Base de connaissances gérée : brouillons, visibilités, révisions, traductions, retours (v5.6)',
    statements: [
      // Every existing article stays published, with the visibility it had
      "ALTER TABLE faq_entries MODIFY COLUMN visibility ENUM('members','public','staff','organization','team') NOT NULL DEFAULT 'members'",
      "ALTER TABLE faq_entries ADD COLUMN IF NOT EXISTS status VARCHAR(10) NOT NULL DEFAULT 'published'",
      'ALTER TABLE faq_entries ADD COLUMN IF NOT EXISTS organization_id INT DEFAULT NULL',
      'ALTER TABLE faq_entries ADD COLUMN IF NOT EXISTS team_id INT DEFAULT NULL',
      'ALTER TABLE faq_entries ADD COLUMN IF NOT EXISTS review_at DATE DEFAULT NULL',
      'ALTER TABLE faq_entries ADD COLUMN IF NOT EXISTS expires_at DATE DEFAULT NULL',
      'ALTER TABLE faq_entries ADD COLUMN IF NOT EXISTS lang VARCHAR(2) DEFAULT NULL',
      'ALTER TABLE faq_entries ADD COLUMN IF NOT EXISTS translation_of INT DEFAULT NULL',
      'ALTER TABLE faq_entries ADD COLUMN IF NOT EXISTS helpful_yes INT NOT NULL DEFAULT 0',
      'ALTER TABLE faq_entries ADD COLUMN IF NOT EXISTS helpful_no INT NOT NULL DEFAULT 0',
      `CREATE TABLE IF NOT EXISTS faq_revisions (
        id             INT AUTO_INCREMENT PRIMARY KEY,
        faq_id         INT NOT NULL,
        question       VARCHAR(200) NOT NULL,
        answer         TEXT NOT NULL,
        category       VARCHAR(80) NOT NULL DEFAULT '',
        edited_by_tag  VARCHAR(100) DEFAULT NULL,
        created_at     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_fr_faq (faq_id, id)
      )`,
      `CREATE TABLE IF NOT EXISTS faq_feedback (
        id         INT AUTO_INCREMENT PRIMARY KEY,
        faq_id     INT NOT NULL,
        helpful    TINYINT(1) NOT NULL,
        comment    VARCHAR(1000) DEFAULT NULL,
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_ff_faq (faq_id, created_at)
      )`,
      // What readers looked for and did not find
      `CREATE TABLE IF NOT EXISTS kb_searches (
        query   VARCHAR(100) PRIMARY KEY,
        misses  INT NOT NULL DEFAULT 0,
        last_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
      )`,
    ],
  },
  {
    version: 74,
    name: 'Tableaux de bord : widgets, tableaux personnels et partagés (v5.6)',
    statements: [
      `CREATE TABLE IF NOT EXISTS dashboards (
        id         INT AUTO_INCREMENT PRIMARY KEY,
        owner_id   VARCHAR(32) NOT NULL,
        name       VARCHAR(60) NOT NULL,
        widgets    JSON NOT NULL,
        sharing    VARCHAR(8) NOT NULL DEFAULT 'private',
        team_id    INT DEFAULT NULL,
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_db_owner (owner_id),
        INDEX idx_db_sharing (sharing, team_id)
      )`,
    ],
  },
  {
    version: 75,
    name: 'Rapports programmés envoyés par e-mail (v5.6)',
    statements: [
      `CREATE TABLE IF NOT EXISTS scheduled_reports (
        id           INT AUTO_INCREMENT PRIMARY KEY,
        owner_id     VARCHAR(32) NOT NULL,
        name         VARCHAR(80) NOT NULL,
        dimension    VARCHAR(16) NOT NULL,
        days         INT NOT NULL DEFAULT 30,
        format       VARCHAR(4) NOT NULL DEFAULT 'xlsx',
        frequency    VARCHAR(8) NOT NULL DEFAULT 'weekly',
        weekday      TINYINT DEFAULT 1,
        monthday     TINYINT DEFAULT 1,
        run_time     VARCHAR(5) NOT NULL DEFAULT '08:00',
        timezone     VARCHAR(64) NOT NULL DEFAULT 'Europe/Paris',
        recipients   TEXT NOT NULL,
        active       TINYINT(1) NOT NULL DEFAULT 1,
        next_run_at  DATETIME DEFAULT NULL,
        last_sent_at DATETIME DEFAULT NULL,
        last_error   VARCHAR(300) DEFAULT NULL,
        created_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_sr_next (active, next_run_at)
      )`,
    ],
  },
  {
    version: 76,
    name: 'Enquête de satisfaction : délai, questions, lien externe, taux de réponse (v5.6)',
    statements: [
      // 0 minute, built-in: what was sent before (the rating at the closing)
      'ALTER TABLE guild_config ADD COLUMN IF NOT EXISTS survey_delay_minutes INT NOT NULL DEFAULT 0',
      "ALTER TABLE guild_config ADD COLUMN IF NOT EXISTS survey_mode VARCHAR(8) NOT NULL DEFAULT 'builtin'",
      'ALTER TABLE guild_config ADD COLUMN IF NOT EXISTS survey_external_url VARCHAR(500) DEFAULT NULL',
      'ALTER TABLE guild_config ADD COLUMN IF NOT EXISTS survey_questions JSON DEFAULT NULL',
      `CREATE TABLE IF NOT EXISTS survey_requests (
        id            INT AUTO_INCREMENT PRIMARY KEY,
        ticket_id     INT NOT NULL,
        owner_id      VARCHAR(32) NOT NULL,
        token_hash    CHAR(64) NOT NULL,
        pending_token VARCHAR(64) DEFAULT NULL,
        send_at       DATETIME NOT NULL,
        sent_at       DATETIME DEFAULT NULL,
        answered_at   DATETIME DEFAULT NULL,
        expires_at    DATETIME NOT NULL,
        created_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_sq_token (token_hash),
        INDEX idx_sq_due (sent_at, send_at),
        INDEX idx_sq_ticket (ticket_id)
      )`,
      `CREATE TABLE IF NOT EXISTS survey_responses (
        id         INT AUTO_INCREMENT PRIMARY KEY,
        request_id INT NOT NULL,
        ticket_id  INT NOT NULL,
        rating     TINYINT NOT NULL,
        comment    TEXT DEFAULT NULL,
        answers    JSON DEFAULT NULL,
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_srsp_date (created_at)
      )`,
    ],
  },
  {
    version: 77,
    name: 'Imports depuis d\'autres outils : ce qui a déjà été repris (v5.7)',
    statements: [
      `CREATE TABLE IF NOT EXISTS import_refs (
        source      VARCHAR(12) NOT NULL,
        kind        VARCHAR(16) NOT NULL,
        external_id VARCHAR(64) NOT NULL,
        local_id    INT NOT NULL,
        imported_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (source, kind, external_id)
      )`,
    ],
  },
  {
    version: 78,
    name: 'Rétention des tickets clos (anonymisation ou suppression) et archives (v5.7)',
    statements: [
      `ALTER TABLE guild_config ADD COLUMN IF NOT EXISTS ticket_retention_mode VARCHAR(10) NOT NULL DEFAULT 'off'`,
      `ALTER TABLE guild_config ADD COLUMN IF NOT EXISTS ticket_retention_months SMALLINT NOT NULL DEFAULT 36`,
      `ALTER TABLE guild_config ADD COLUMN IF NOT EXISTS ticket_archive_months SMALLINT NOT NULL DEFAULT 0`,
      `ALTER TABLE tickets ADD COLUMN IF NOT EXISTS anonymized_at DATETIME DEFAULT NULL`,
      `CREATE INDEX IF NOT EXISTS idx_tickets_closed_at ON tickets (status, closed_at)`,
    ],
  },
  {
    version: 79,
    name: 'Données rattachées à un ticket supprimées avec lui : enquêtes, fils e-mail, déclenchements (#76)',
    statements: [
      `DELETE FROM survey_requests WHERE ticket_id NOT IN (SELECT id FROM tickets)`,
      `ALTER TABLE survey_requests ADD CONSTRAINT fk_sq_ticket FOREIGN KEY IF NOT EXISTS (ticket_id) REFERENCES tickets(id) ON DELETE CASCADE`,
      `DELETE FROM survey_responses WHERE ticket_id NOT IN (SELECT id FROM tickets)`,
      `ALTER TABLE survey_responses ADD CONSTRAINT fk_srsp_ticket FOREIGN KEY IF NOT EXISTS (ticket_id) REFERENCES tickets(id) ON DELETE CASCADE`,
      `DELETE FROM email_threads WHERE ticket_id NOT IN (SELECT id FROM tickets)`,
      `ALTER TABLE email_threads ADD CONSTRAINT fk_et_ticket FOREIGN KEY IF NOT EXISTS (ticket_id) REFERENCES tickets(id) ON DELETE CASCADE`,
      `DELETE FROM sla_escalation_fired WHERE ticket_id NOT IN (SELECT id FROM tickets)`,
      `ALTER TABLE sla_escalation_fired ADD CONSTRAINT fk_sef_ticket FOREIGN KEY IF NOT EXISTS (ticket_id) REFERENCES tickets(id) ON DELETE CASCADE`,
      `DELETE FROM rule_timer_fired WHERE ticket_id NOT IN (SELECT id FROM tickets)`,
      `ALTER TABLE rule_timer_fired ADD CONSTRAINT fk_rtf_ticket FOREIGN KEY IF NOT EXISTS (ticket_id) REFERENCES tickets(id) ON DELETE CASCADE`,
    ],
  },
  {
    version: 80,
    name: 'Images des articles de la base de connaissances (v6)',
    statements: [
      `CREATE TABLE IF NOT EXISTS faq_images (
        id           INT AUTO_INCREMENT PRIMARY KEY,
        token        CHAR(32) NOT NULL,
        faq_id       INT NOT NULL,
        content_type VARCHAR(20) NOT NULL,
        size         INT NOT NULL,
        sha256       CHAR(64) NOT NULL,
        stored_name  CHAR(32) NOT NULL,
        created_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        UNIQUE KEY uq_fi_token (token),
        INDEX idx_fi_faq (faq_id),
        CONSTRAINT fk_fi_faq FOREIGN KEY (faq_id) REFERENCES faq_entries(id) ON DELETE CASCADE
      )`,
    ],
  },
  {
    version: 81,
    name: 'Objectif SLA choisi par une règle (v6)',
    statements: [
      `ALTER TABLE tickets ADD COLUMN IF NOT EXISTS sla_forced TINYINT(1) NOT NULL DEFAULT 0`,
    ],
  },
  {
    version: 82,
    name: 'Inactivité et escalade deviennent des règles temporelles, même effet (v6)',
    statements: timersAsRulesStatements(),
  },
  {
    version: 83,
    name: 'Types de liens entre tickets : doublon, bloque, parent / enfant (v7)',
    statements: [
      // kind: related | duplicate | blocks | parent ; from_id: the ticket the asymmetric kind reads
      // from (« from_id is a duplicate of / blocks / is the parent of » the other one)
      `ALTER TABLE ticket_links ADD COLUMN IF NOT EXISTS kind VARCHAR(12) NOT NULL DEFAULT 'related',
         ADD COLUMN IF NOT EXISTS from_id INT DEFAULT NULL`,
      `ALTER TABLE guild_config ADD COLUMN IF NOT EXISTS close_children_with_parent TINYINT(1) NOT NULL DEFAULT 0`,
    ],
  },
  {
    version: 84,
    name: 'Sous-tâches des tickets (v7)',
    statements: [
      `ALTER TABLE ticket_tasks ADD COLUMN IF NOT EXISTS parent_id INT DEFAULT NULL, ADD INDEX IF NOT EXISTS idx_tk_parent (parent_id)`,
      `ALTER TABLE ticket_tasks ADD CONSTRAINT fk_tk_parent FOREIGN KEY IF NOT EXISTS (parent_id) REFERENCES ticket_tasks(id) ON DELETE CASCADE`,
    ],
  },
  {
    version: 85,
    name: 'Doublons ouverts : « ce n\'est pas un doublon » (v7)',
    statements: [`ALTER TABLE tickets ADD COLUMN IF NOT EXISTS duplicate_dismissed_at DATETIME DEFAULT NULL`],
  },
  {
    version: 86,
    name: 'Compétences et langues du staff pour l\'attribution (v7)',
    statements: [
      `CREATE TABLE IF NOT EXISTS skills (
        id   INT AUTO_INCREMENT PRIMARY KEY,
        name VARCHAR(40) NOT NULL,
        UNIQUE KEY uq_skill_name (name)
      )`,
      `CREATE TABLE IF NOT EXISTS staff_skills (
        user_id  VARCHAR(32) NOT NULL,
        skill_id INT NOT NULL,
        PRIMARY KEY (user_id, skill_id),
        CONSTRAINT fk_staffskill_skill FOREIGN KEY (skill_id) REFERENCES skills(id) ON DELETE CASCADE
      )`,
      `CREATE TABLE IF NOT EXISTS subject_skills (
        subject  VARCHAR(100) NOT NULL,
        skill_id INT NOT NULL,
        PRIMARY KEY (subject, skill_id),
        CONSTRAINT fk_subjskill_skill FOREIGN KEY (skill_id) REFERENCES skills(id) ON DELETE CASCADE
      )`,
      `CREATE TABLE IF NOT EXISTS ticket_skills (
        ticket_id INT NOT NULL,
        skill_id  INT NOT NULL,
        PRIMARY KEY (ticket_id, skill_id),
        CONSTRAINT fk_tskill_ticket FOREIGN KEY (ticket_id) REFERENCES tickets(id) ON DELETE CASCADE,
        CONSTRAINT fk_tskill_skill FOREIGN KEY (skill_id) REFERENCES skills(id) ON DELETE CASCADE
      )`,
      // Languages the person answers in (fr,en,…); empty: not said
      `ALTER TABLE dashboard_users ADD COLUMN IF NOT EXISTS languages VARCHAR(40) DEFAULT NULL`,
    ],
  },
  {
    version: 87,
    name: 'Niveaux de support des équipes (v7)',
    statements: [`ALTER TABLE teams ADD COLUMN IF NOT EXISTS level TINYINT DEFAULT NULL`],
  },
  {
    version: 88,
    name: 'Contrats des organisations (v7)',
    statements: [
      `CREATE TABLE IF NOT EXISTS contracts (
        id               INT AUTO_INCREMENT PRIMARY KEY,
        organization_id  INT NOT NULL,
        name             VARCHAR(100) NOT NULL,
        kind             VARCHAR(10) NOT NULL DEFAULT 'hours',
        quota            INT DEFAULT NULL,
        starts_on        DATE NOT NULL,
        ends_on          DATE DEFAULT NULL,
        sla_policy_id    INT DEFAULT NULL,
        alert_percent    TINYINT NOT NULL DEFAULT 80,
        alert_days       SMALLINT NOT NULL DEFAULT 30,
        auto_renew       TINYINT(1) NOT NULL DEFAULT 0,
        renewal_of       INT DEFAULT NULL,
        notes            TEXT DEFAULT NULL,
        quota_alerted_at DATETIME DEFAULT NULL,
        end_alerted_at   DATETIME DEFAULT NULL,
        created_at       DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_contract_org (organization_id, starts_on),
        CONSTRAINT fk_contract_org FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE
      )`,
    ],
  },
  {
    version: 89,
    name: 'CRM de l\'espace : HubSpot ou Salesforce (v7)',
    statements: [`ALTER TABLE guild_config ADD COLUMN IF NOT EXISTS crm_provider VARCHAR(12) DEFAULT NULL, ADD COLUMN IF NOT EXISTS crm_config TEXT DEFAULT NULL`],
  },
  {
    version: 90,
    name: 'Parc : types, éléments, relations et historique (v7)',
    statements: [
      `ALTER TABLE guild_config ADD COLUMN IF NOT EXISTS assets_enabled TINYINT(1) NOT NULL DEFAULT 0`,
      `CREATE TABLE IF NOT EXISTS asset_types (
        id       INT AUTO_INCREMENT PRIMARY KEY,
        name     VARCHAR(60) NOT NULL,
        icon     VARCHAR(16) DEFAULT NULL,
        fields   JSON DEFAULT NULL,
        position INT NOT NULL DEFAULT 0,
        UNIQUE KEY uq_asset_type_name (name)
      )`,
      `CREATE TABLE IF NOT EXISTS assets (
        id               INT AUTO_INCREMENT PRIMARY KEY,
        type_id          INT NOT NULL,
        name             VARCHAR(150) NOT NULL,
        status           VARCHAR(12) NOT NULL DEFAULT 'in_use',
        serial           VARCHAR(100) DEFAULT NULL,
        location         VARCHAR(200) DEFAULT NULL,
        owner_contact_id INT DEFAULT NULL,
        owner_org_id     INT DEFAULT NULL,
        fields           JSON DEFAULT NULL,
        notes            TEXT DEFAULT NULL,
        created_at       DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at       DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        INDEX idx_asset_type (type_id), INDEX idx_asset_org (owner_org_id), INDEX idx_asset_contact (owner_contact_id), INDEX idx_asset_name (name),
        CONSTRAINT fk_asset_type FOREIGN KEY (type_id) REFERENCES asset_types(id),
        CONSTRAINT fk_asset_contact FOREIGN KEY (owner_contact_id) REFERENCES contacts(id) ON DELETE SET NULL,
        CONSTRAINT fk_asset_org FOREIGN KEY (owner_org_id) REFERENCES organizations(id) ON DELETE SET NULL
      )`,
      `CREATE TABLE IF NOT EXISTS asset_relations (
        from_id INT NOT NULL,
        to_id   INT NOT NULL,
        kind    VARCHAR(12) NOT NULL,
        PRIMARY KEY (from_id, to_id, kind),
        INDEX idx_asset_rel_to (to_id),
        CONSTRAINT fk_asset_rel_from FOREIGN KEY (from_id) REFERENCES assets(id) ON DELETE CASCADE,
        CONSTRAINT fk_asset_rel_to FOREIGN KEY (to_id) REFERENCES assets(id) ON DELETE CASCADE
      )`,
      `CREATE TABLE IF NOT EXISTS asset_history (
        id         INT AUTO_INCREMENT PRIMARY KEY,
        asset_id   INT NOT NULL,
        actor_tag  VARCHAR(100) NOT NULL,
        changes    JSON DEFAULT NULL,
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_asset_hist (asset_id),
        CONSTRAINT fk_asset_hist FOREIGN KEY (asset_id) REFERENCES assets(id) ON DELETE CASCADE
      )`,
    ],
  },
  {
    version: 91,
    name: 'Parc : éléments liés aux tickets, problèmes et changements (v7)',
    statements: [
      `CREATE TABLE IF NOT EXISTS asset_links (
        asset_id    INT NOT NULL,
        target_type VARCHAR(8) NOT NULL,
        target_id   INT NOT NULL,
        created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (asset_id, target_type, target_id),
        INDEX idx_asset_link_target (target_type, target_id),
        CONSTRAINT fk_asset_link_asset FOREIGN KEY (asset_id) REFERENCES assets(id) ON DELETE CASCADE
      )`,
    ],
  },
  {
    version: 92,
    name: 'Mises en production (v7)',
    statements: [
      `CREATE TABLE IF NOT EXISTS releases (
        id            INT AUTO_INCREMENT PRIMARY KEY,
        title         VARCHAR(200) NOT NULL,
        description   TEXT DEFAULT NULL,
        status        VARCHAR(14) NOT NULL DEFAULT 'preparation',
        rollback_plan TEXT DEFAULT NULL,
        review        TEXT DEFAULT NULL,
        assignee_id   VARCHAR(32) DEFAULT NULL,
        starts_at     DATETIME DEFAULT NULL,
        ends_at       DATETIME DEFAULT NULL,
        created_by    VARCHAR(32) DEFAULT NULL,
        created_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        finished_at   DATETIME DEFAULT NULL
      )`,
      `CREATE TABLE IF NOT EXISTS release_changes (
        release_id INT NOT NULL,
        change_id  INT NOT NULL,
        PRIMARY KEY (release_id, change_id),
        INDEX idx_rc_change (change_id),
        CONSTRAINT fk_rc_release FOREIGN KEY (release_id) REFERENCES releases(id) ON DELETE CASCADE,
        CONSTRAINT fk_rc_change FOREIGN KEY (change_id) REFERENCES changes(id) ON DELETE CASCADE
      )`,
      `CREATE TABLE IF NOT EXISTS release_steps (
        id          INT AUTO_INCREMENT PRIMARY KEY,
        release_id  INT NOT NULL,
        stage       VARCHAR(14) NOT NULL,
        title       VARCHAR(200) NOT NULL,
        done        TINYINT(1) NOT NULL DEFAULT 0,
        done_by_tag VARCHAR(100) DEFAULT NULL,
        done_at     DATETIME DEFAULT NULL,
        INDEX idx_rs_release (release_id),
        CONSTRAINT fk_rs_release FOREIGN KEY (release_id) REFERENCES releases(id) ON DELETE CASCADE
      )`,
    ],
  },
  {
    version: 93,
    name: 'Comité des changements (v7)',
    statements: [
      `CREATE TABLE IF NOT EXISTS cab_members (user_id VARCHAR(32) PRIMARY KEY)`,
      `CREATE TABLE IF NOT EXISTS cab_meetings (
        id         INT AUTO_INCREMENT PRIMARY KEY,
        title      VARCHAR(150) NOT NULL,
        starts_at  DATETIME NOT NULL,
        status     VARCHAR(10) NOT NULL DEFAULT 'planned',
        notes      TEXT DEFAULT NULL,
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
      )`,
      `CREATE TABLE IF NOT EXISTS cab_agenda (
        meeting_id     INT NOT NULL,
        change_id      INT NOT NULL,
        position       INT NOT NULL DEFAULT 0,
        decision       VARCHAR(10) DEFAULT NULL,
        decision_note  TEXT DEFAULT NULL,
        decided_at     DATETIME DEFAULT NULL,
        decided_by_tag VARCHAR(100) DEFAULT NULL,
        PRIMARY KEY (meeting_id, change_id),
        INDEX idx_cab_agenda_change (change_id),
        CONSTRAINT fk_cab_agenda_meeting FOREIGN KEY (meeting_id) REFERENCES cab_meetings(id) ON DELETE CASCADE,
        CONSTRAINT fk_cab_agenda_change FOREIGN KEY (change_id) REFERENCES changes(id) ON DELETE CASCADE
      )`,
      `CREATE TABLE IF NOT EXISTS cab_votes (
        meeting_id INT NOT NULL,
        change_id  INT NOT NULL,
        user_id    VARCHAR(32) NOT NULL,
        vote       VARCHAR(8) NOT NULL,
        comment    TEXT DEFAULT NULL,
        voted_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (meeting_id, change_id, user_id),
        CONSTRAINT fk_cab_votes_item FOREIGN KEY (meeting_id, change_id) REFERENCES cab_agenda(meeting_id, change_id) ON DELETE CASCADE
      )`,
    ],
  },
  {
    version: 94,
    name: 'Page de statut publique (v7)',
    statements: [
      `ALTER TABLE guild_config ADD COLUMN IF NOT EXISTS status_page_enabled TINYINT(1) NOT NULL DEFAULT 0, ADD COLUMN IF NOT EXISTS status_page_title VARCHAR(120) DEFAULT NULL`,
      `ALTER TABLE incidents ADD COLUMN IF NOT EXISTS public TINYINT(1) NOT NULL DEFAULT 0`,
      `CREATE TABLE IF NOT EXISTS status_components (
        id          INT AUTO_INCREMENT PRIMARY KEY,
        name        VARCHAR(80) NOT NULL,
        description VARCHAR(300) DEFAULT NULL,
        status      VARCHAR(16) NOT NULL DEFAULT 'operational',
        position    INT NOT NULL DEFAULT 0,
        updated_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
      )`,
      `CREATE TABLE IF NOT EXISTS status_component_events (
        id           INT AUTO_INCREMENT PRIMARY KEY,
        component_id INT NOT NULL,
        status       VARCHAR(16) NOT NULL,
        at           DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        INDEX idx_sce_comp (component_id, at),
        CONSTRAINT fk_sce_comp FOREIGN KEY (component_id) REFERENCES status_components(id) ON DELETE CASCADE
      )`,
      `CREATE TABLE IF NOT EXISTS status_subscribers (
        id           INT AUTO_INCREMENT PRIMARY KEY,
        email        VARCHAR(254) NOT NULL,
        token_hash   CHAR(64) NOT NULL,
        unsub_token  VARCHAR(48) NOT NULL,
        lang         VARCHAR(2) NOT NULL DEFAULT 'fr',
        confirmed_at DATETIME DEFAULT NULL,
        created_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        UNIQUE KEY uq_status_sub (email), INDEX idx_status_sub_token (token_hash), INDEX idx_status_sub_unsub (unsub_token)
      )`,
    ],
  },
  {
    version: 95,
    name: 'Modèle des e-mails de l\'espace (v7)',
    statements: [`ALTER TABLE guild_config ADD COLUMN IF NOT EXISTS email_template TEXT DEFAULT NULL`],
  },
  {
    version: 96,
    name: 'Chat en direct dans le widget (v7)',
    statements: [
      `ALTER TABLE guild_config ADD COLUMN IF NOT EXISTS widget_chat TINYINT(1) NOT NULL DEFAULT 0`,
      `CREATE TABLE IF NOT EXISTS chat_sessions (
        id           INT AUTO_INCREMENT PRIMARY KEY,
        token_hash   CHAR(64) NOT NULL,
        ticket_id    INT NOT NULL,
        owner_id     VARCHAR(32) NOT NULL,
        created_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        last_seen_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        ended_at     DATETIME DEFAULT NULL,
        UNIQUE KEY uq_chat_token (token_hash), INDEX idx_chat_ticket (ticket_id),
        CONSTRAINT fk_chat_ticket FOREIGN KEY (ticket_id) REFERENCES tickets(id) ON DELETE CASCADE
      )`,
    ],
  },
  {
    version: 97,
    name: 'Arbre de questions du widget (v7)',
    statements: [`ALTER TABLE guild_config ADD COLUMN IF NOT EXISTS widget_bot TEXT DEFAULT NULL`],
  },
  {
    version: 98,
    name: 'Jira, GitHub et GitLab : issues liées aux tickets (v7)',
    statements: [
      `ALTER TABLE guild_config ADD COLUMN IF NOT EXISTS dev_integrations TEXT DEFAULT NULL`,
      `CREATE TABLE IF NOT EXISTS ticket_issues (
        id          INT AUTO_INCREMENT PRIMARY KEY,
        ticket_id   INT NOT NULL,
        provider    VARCHAR(8) NOT NULL,
        external_id VARCHAR(60) NOT NULL,
        issue_key   VARCHAR(40) NOT NULL,
        url         VARCHAR(500) DEFAULT NULL,
        title       VARCHAR(300) DEFAULT NULL,
        state       VARCHAR(8) NOT NULL DEFAULT 'open',
        status_name VARCHAR(60) DEFAULT NULL,
        updated_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        UNIQUE KEY uq_ticket_issue (ticket_id, provider, external_id), INDEX idx_issue_ext (provider, external_id),
        CONSTRAINT fk_ticket_issue FOREIGN KEY (ticket_id) REFERENCES tickets(id) ON DELETE CASCADE
      )`,
    ],
  },
  {
    version: 99,
    name: 'Alertes de supervision entrantes (v7)',
    statements: [
      `CREATE TABLE IF NOT EXISTS monitoring_sources (
        id         INT AUTO_INCREMENT PRIMARY KEY,
        name       VARCHAR(60) NOT NULL,
        kind       VARCHAR(14) NOT NULL,
        subject    VARCHAR(100) DEFAULT NULL,
        team_id    INT DEFAULT NULL,
        priority   VARCHAR(8) NOT NULL DEFAULT 'urgent',
        auto_close TINYINT(1) NOT NULL DEFAULT 1,
        active     TINYINT(1) NOT NULL DEFAULT 1,
        secret     CHAR(40) NOT NULL,
        last_at    DATETIME DEFAULT NULL,
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
      )`,
      `CREATE TABLE IF NOT EXISTS monitoring_alerts (
        id           INT AUTO_INCREMENT PRIMARY KEY,
        source_id    INT NOT NULL,
        alert_key    VARCHAR(80) NOT NULL,
        ticket_id    INT DEFAULT NULL,
        state        VARCHAR(8) NOT NULL DEFAULT 'firing',
        last_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        last_note_at DATETIME DEFAULT NULL,
        UNIQUE KEY uq_mon_alert (source_id, alert_key),
        CONSTRAINT fk_mon_alert_source FOREIGN KEY (source_id) REFERENCES monitoring_sources(id) ON DELETE CASCADE,
        CONSTRAINT fk_mon_alert_ticket FOREIGN KEY (ticket_id) REFERENCES tickets(id) ON DELETE SET NULL
      )`,
    ],
  },
  {
    version: 100,
    name: 'Extensions de l\'espace (v7)',
    statements: [
      `CREATE TABLE IF NOT EXISTS extensions (
        id             INT AUTO_INCREMENT PRIMARY KEY,
        name           VARCHAR(60) NOT NULL,
        manifest       TEXT NOT NULL,
        api_key_id     INT DEFAULT NULL,
        webhook_secret VARCHAR(64) DEFAULT NULL,
        active         TINYINT(1) NOT NULL DEFAULT 1,
        installed_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
      )`,
    ],
  },
  {
    version: 101,
    name: 'Plannings communs et créneaux (v8)',
    statements: [
      `CREATE TABLE IF NOT EXISTS shared_plannings (
        id          INT AUTO_INCREMENT PRIMARY KEY,
        name        VARCHAR(80) NOT NULL,
        description VARCHAR(300) DEFAULT NULL,
        created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
      )`,
      `CREATE TABLE IF NOT EXISTS shared_planning_members (
        planning_id INT NOT NULL,
        kind        VARCHAR(4) NOT NULL,
        ref         VARCHAR(32) NOT NULL,
        PRIMARY KEY (planning_id, kind, ref),
        INDEX idx_spm_ref (kind, ref),
        CONSTRAINT fk_spm_planning FOREIGN KEY (planning_id) REFERENCES shared_plannings(id) ON DELETE CASCADE
      )`,
      `CREATE TABLE IF NOT EXISTS planning_slots (
        id          INT AUTO_INCREMENT PRIMARY KEY,
        planning_id INT NOT NULL,
        title       VARCHAR(120) NOT NULL,
        user_id     VARCHAR(32) DEFAULT NULL,
        skill_id    INT DEFAULT NULL,
        starts_at   DATETIME NOT NULL,
        ends_at     DATETIME NOT NULL,
        weekly      TINYINT(1) NOT NULL DEFAULT 0,
        until       DATE DEFAULT NULL,
        created_by  VARCHAR(32) DEFAULT NULL,
        created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_slot_planning (planning_id, starts_at), INDEX idx_slot_user (user_id),
        CONSTRAINT fk_slot_planning FOREIGN KEY (planning_id) REFERENCES shared_plannings(id) ON DELETE CASCADE
      )`,
    ],
  },
  {
    version: 102,
    name: 'Catégories en arbre de la base de connaissances (v8)',
    statements: [
      `CREATE TABLE IF NOT EXISTS kb_categories (
        id        INT AUTO_INCREMENT PRIMARY KEY,
        name      VARCHAR(80) NOT NULL,
        parent_id INT DEFAULT NULL,
        position  INT NOT NULL DEFAULT 0,
        sort_key  VARCHAR(40) NOT NULL DEFAULT '',
        INDEX idx_kbcat_parent (parent_id, position)
      )`,
      'ALTER TABLE faq_entries ADD COLUMN IF NOT EXISTS category_id INT DEFAULT NULL, ADD COLUMN IF NOT EXISTS position INT NOT NULL DEFAULT 0',
      // The full path « Parent › Child » stays in `category`, read by the public page, the member space and the API
      "ALTER TABLE faq_entries MODIFY COLUMN category VARCHAR(255) NOT NULL DEFAULT ''",
      "ALTER TABLE faq_revisions MODIFY COLUMN category VARCHAR(255) NOT NULL DEFAULT ''",
      // The categories of before (free text) become root categories, in alphabetical order
      `INSERT INTO kb_categories (name, position, sort_key)
       SELECT c, ROW_NUMBER() OVER (ORDER BY c) - 1, LPAD(ROW_NUMBER() OVER (ORDER BY c) - 1, 4, '0')
       FROM (SELECT DISTINCT LEFT(category, 80) AS c FROM faq_entries WHERE category <> '') x
       WHERE NOT EXISTS (SELECT 1 FROM kb_categories)`,
      'UPDATE faq_entries f JOIN kb_categories k ON k.parent_id IS NULL AND k.name = LEFT(f.category, 80) SET f.category_id = k.id WHERE f.category <> \'\' AND f.category_id IS NULL',
    ],
  },
  {
    version: 103,
    name: 'Signatures électroniques, catalogue par organisation (v8)',
    statements: [
      `CREATE TABLE IF NOT EXISTS signatures (
        id               INT AUTO_INCREMENT PRIMARY KEY,
        target_type      VARCHAR(8) NOT NULL,
        target_id        INT NOT NULL,
        title            VARCHAR(200) NOT NULL,
        document         MEDIUMTEXT NOT NULL,
        content_hash     CHAR(64) NOT NULL,
        signer_name      VARCHAR(100) NOT NULL,
        signer_email     VARCHAR(254) DEFAULT NULL,
        signer_user_id   VARCHAR(32) DEFAULT NULL,
        status           VARCHAR(8) NOT NULL DEFAULT 'pending',
        token_hash       CHAR(64) DEFAULT NULL,
        expires_at       DATETIME NOT NULL,
        requested_by_id  VARCHAR(32) DEFAULT NULL,
        requested_by_tag VARCHAR(100) DEFAULT NULL,
        signed_name      VARCHAR(100) DEFAULT NULL,
        signed_at        DATETIME DEFAULT NULL,
        signed_ip        VARCHAR(45) DEFAULT NULL,
        signed_ua        VARCHAR(300) DEFAULT NULL,
        decline_reason   TEXT DEFAULT NULL,
        created_at       DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_sig_target (target_type, target_id), INDEX idx_sig_token (token_hash)
      )`,
      // A service of the catalogue only for some organisations (NULL: everyone)
      'ALTER TABLE catalog_services ADD COLUMN IF NOT EXISTS organization_ids JSON DEFAULT NULL',
    ],
  },
  {
    version: 104,
    name: 'Licences et garanties du parc (v8)',
    statements: [
      `ALTER TABLE assets ADD COLUMN IF NOT EXISTS warranty_ends_on DATE DEFAULT NULL, ADD COLUMN IF NOT EXISTS support_ends_on DATE DEFAULT NULL,
        ADD COLUMN IF NOT EXISTS seats INT DEFAULT NULL, ADD COLUMN IF NOT EXISTS licence_expires_on DATE DEFAULT NULL, ADD COLUMN IF NOT EXISTS cost DECIMAL(12,2) DEFAULT NULL`,
      `CREATE TABLE IF NOT EXISTS asset_assignments (
        id          INT AUTO_INCREMENT PRIMARY KEY,
        licence_id  INT NOT NULL,
        kind        VARCHAR(8) NOT NULL,
        ref         VARCHAR(32) NOT NULL,
        assigned_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        UNIQUE KEY uq_asset_assign (licence_id, kind, ref),
        CONSTRAINT fk_asset_assign_licence FOREIGN KEY (licence_id) REFERENCES assets(id) ON DELETE CASCADE
      )`,
      `CREATE TABLE IF NOT EXISTS asset_expiry_alerts (
        asset_id  INT NOT NULL,
        kind      VARCHAR(8) NOT NULL,
        ends_on   DATE NOT NULL,
        threshold SMALLINT NOT NULL,
        sent_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (asset_id, kind, ends_on, threshold),
        CONSTRAINT fk_asset_expiry_asset FOREIGN KEY (asset_id) REFERENCES assets(id) ON DELETE CASCADE
      )`,
    ],
  },
  {
    version: 105,
    name: 'Registre des traitements RGPD (v8)',
    statements: ['ALTER TABLE guild_config ADD COLUMN IF NOT EXISTS gdpr_register TEXT DEFAULT NULL'],
  },
  {
    version: 106,
    name: 'Veille des stocks OVH Eco',
    statements: [
      'ALTER TABLE guild_config ADD COLUMN IF NOT EXISTS eco_watch_enabled TINYINT(1) NOT NULL DEFAULT 0, ADD COLUMN IF NOT EXISTS eco_watch_channel_id VARCHAR(20) DEFAULT NULL',
      `CREATE TABLE IF NOT EXISTS eco_alerts (
        id               INT AUTO_INCREMENT PRIMARY KEY,
        user_id          VARCHAR(20) NOT NULL,
        username         VARCHAR(100) NOT NULL DEFAULT '',
        label            VARCHAR(80) NOT NULL DEFAULT '',
        plan_codes       JSON NOT NULL,
        datacenters      JSON NOT NULL,
        max_price        DECIMAL(10,2) DEFAULT NULL,
        channel_id       VARCHAR(20) NOT NULL,
        enabled          TINYINT(1) NOT NULL DEFAULT 1,
        notifications    INT NOT NULL DEFAULT 0,
        last_notified_at DATETIME DEFAULT NULL,
        created_at       DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_eco_alert_user (user_id)
      )`,
      `CREATE TABLE IF NOT EXISTS eco_alert_sent (
        alert_id  INT NOT NULL,
        plan_code VARCHAR(100) NOT NULL,
        sent_at   DATETIME NOT NULL,
        PRIMARY KEY (alert_id, plan_code),
        CONSTRAINT fk_eco_sent_alert FOREIGN KEY (alert_id) REFERENCES eco_alerts(id) ON DELETE CASCADE
      )`,
    ],
  },
  {
    version: 107,
    name: 'Sauvegarde planifiée de l\'espace (S3, SFTP)',
    statements: [
      `CREATE TABLE IF NOT EXISTS backup_schedule (
        id               TINYINT PRIMARY KEY,
        enabled          TINYINT(1) NOT NULL DEFAULT 0,
        frequency        ENUM('daily','weekly') NOT NULL DEFAULT 'daily',
        weekday          TINYINT NOT NULL DEFAULT 1,
        hour             TINYINT NOT NULL DEFAULT 3,
        keep_count       SMALLINT NOT NULL DEFAULT 7,
        target           ENUM('s3','sftp') NOT NULL DEFAULT 's3',
        s3_endpoint      VARCHAR(255) NOT NULL DEFAULT '',
        s3_region        VARCHAR(64) NOT NULL DEFAULT '',
        s3_bucket        VARCHAR(255) NOT NULL DEFAULT '',
        s3_prefix        VARCHAR(255) NOT NULL DEFAULT '',
        s3_access_key    VARCHAR(255) NOT NULL DEFAULT '',
        s3_secret        TEXT DEFAULT NULL,
        sftp_host        VARCHAR(255) NOT NULL DEFAULT '',
        sftp_port        SMALLINT UNSIGNED NOT NULL DEFAULT 22,
        sftp_user        VARCHAR(100) NOT NULL DEFAULT '',
        sftp_password    TEXT DEFAULT NULL,
        sftp_key         TEXT DEFAULT NULL,
        sftp_path        VARCHAR(255) NOT NULL DEFAULT '',
        sftp_fingerprint VARCHAR(100) NOT NULL DEFAULT '',
        passphrase       TEXT DEFAULT NULL,
        updated_by_tag   VARCHAR(100) DEFAULT NULL,
        updated_at       DATETIME DEFAULT NULL
      )`,
      `CREATE TABLE IF NOT EXISTS backup_runs (
        id          INT AUTO_INCREMENT PRIMARY KEY,
        kind        ENUM('scheduled','manual','test') NOT NULL DEFAULT 'scheduled',
        started_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        finished_at DATETIME DEFAULT NULL,
        ok          TINYINT(1) DEFAULT NULL,
        name        VARCHAR(255) DEFAULT NULL,
        size        BIGINT DEFAULT NULL,
        removed     INT NOT NULL DEFAULT 0,
        error       VARCHAR(500) DEFAULT NULL,
        INDEX idx_backup_runs_started (started_at)
      )`,
    ],
  },
  {
    version: 108,
    name: 'Déconnexion après inactivité propre aux fondateurs',
    statements: ['ALTER TABLE guild_config ADD COLUMN IF NOT EXISTS idle_timeout_founder_minutes SMALLINT UNSIGNED NOT NULL DEFAULT 0'],
  },
  {
    version: 109,
    name: 'Modèles de réponse réservés à une organisation',
    statements: ['ALTER TABLE reply_templates ADD COLUMN IF NOT EXISTS organization_id INT DEFAULT NULL'],
  },
  {
    version: 110,
    name: 'Rapport mensuel envoyé au responsable de l\'organisation',
    statements: ['ALTER TABLE organizations ADD COLUMN IF NOT EXISTS monthly_report TINYINT(1) NOT NULL DEFAULT 0'],
  },
  {
    version: 111,
    name: 'Accord du responsable de l\'organisation avant le support',
    statements: [
      'ALTER TABLE catalog_services ADD COLUMN IF NOT EXISTS org_approval TINYINT(1) NOT NULL DEFAULT 0',
      "ALTER TABLE ticket_approvals ADD COLUMN IF NOT EXISTS kind VARCHAR(8) NOT NULL DEFAULT 'staff'",
    ],
  },
  {
    version: 112,
    name: 'E-mail : messages reçus déjà traités, file d\'envoi avec nouvelles tentatives',
    statements: [
      // Fingerprint of each incoming message (Message-ID, else its main fields): a webhook replayed
      // by the provider or a message read twice is not handled twice (utils/emailTickets.js)
      `CREATE TABLE IF NOT EXISTS email_inbound_seen (
        fingerprint CHAR(64) NOT NULL PRIMARY KEY,
        ticket_id   INT DEFAULT NULL,
        created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_eis_created (created_at)
      )`,
      // Outgoing e-mails and their attempts (utils/emailOutbox.js); payload only while a retry may be needed
      `CREATE TABLE IF NOT EXISTS email_outbox (
        id              INT AUTO_INCREMENT PRIMARY KEY,
        ticket_id       INT DEFAULT NULL,
        to_address      VARCHAR(254) NOT NULL,
        subject         VARCHAR(300) NOT NULL DEFAULT '',
        message_id      VARCHAR(255) NOT NULL,
        status          VARCHAR(10) NOT NULL DEFAULT 'pending',
        attempts        INT NOT NULL DEFAULT 0,
        next_attempt_at DATETIME DEFAULT NULL,
        last_error      VARCHAR(500) DEFAULT NULL,
        payload         LONGTEXT DEFAULT NULL,
        created_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        sent_at         DATETIME DEFAULT NULL,
        INDEX idx_eo_due (status, next_attempt_at),
        INDEX idx_eo_ticket (ticket_id),
        INDEX idx_eo_to (to_address),
        INDEX idx_eo_created (created_at)
      )`,
    ],
  },
  {
    version: 113,
    name: 'Webhooks : livraisons enregistrées, nouvelles tentatives',
    statements: [
      // utils/webhookDeliveries.js: one row per call of the space's webhook or of an extension's
      `CREATE TABLE IF NOT EXISTS webhook_deliveries (
        id              INT AUTO_INCREMENT PRIMARY KEY,
        delivery_id     CHAR(36) NOT NULL,
        target          VARCHAR(20) NOT NULL,
        ticket_id       INT DEFAULT NULL,
        url             VARCHAR(500) NOT NULL,
        event           VARCHAR(40) NOT NULL,
        body            MEDIUMTEXT NOT NULL,
        status          VARCHAR(10) NOT NULL DEFAULT 'pending',
        attempts        INT NOT NULL DEFAULT 0,
        response_status SMALLINT DEFAULT NULL,
        last_error      VARCHAR(300) DEFAULT NULL,
        next_attempt_at DATETIME DEFAULT NULL,
        created_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        delivered_at    DATETIME DEFAULT NULL,
        UNIQUE KEY uq_wd_delivery (delivery_id),
        INDEX idx_wd_due (status, next_attempt_at),
        INDEX idx_wd_target (target, id),
        INDEX idx_wd_ticket (ticket_id),
        INDEX idx_wd_created (created_at)
      )`,
    ],
  },
  {
    version: 114,
    name: 'Mise en attente jusqu\'à une date, réouverture sur réponse par e-mail',
    statements: [
      // utils/snooze.js: wake-up time and the stage to come back to
      'ALTER TABLE tickets ADD COLUMN IF NOT EXISTS snoozed_until DATETIME DEFAULT NULL',
      'ALTER TABLE tickets ADD COLUMN IF NOT EXISTS snooze_prev_stage VARCHAR(16) DEFAULT NULL',
      'ALTER TABLE tickets ADD INDEX IF NOT EXISTS idx_tickets_snoozed (snoozed_until)',
      // utils/emailTickets.js: an answer in the thread of a ticket closed less than N days ago reopens it (0: a new ticket, as before)
      'ALTER TABLE email_settings ADD COLUMN IF NOT EXISTS reopen_days SMALLINT NOT NULL DEFAULT 0',
    ],
  },
  {
    version: 115,
    name: 'Tickets épinglés, tickets marqués comme spam',
    statements: [
      // utils/ticketPins.js: each staff member's pinned tickets
      `CREATE TABLE IF NOT EXISTS ticket_pins (
        user_id VARCHAR(64) NOT NULL, ticket_id INT NOT NULL, created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (user_id, ticket_id), KEY idx_ticket_pins_ticket (ticket_id)
      )`,
      // utils/ticketSpam.js
      'ALTER TABLE tickets ADD COLUMN IF NOT EXISTS spam_at DATETIME DEFAULT NULL',
      'ALTER TABLE tickets ADD COLUMN IF NOT EXISTS spam_by VARCHAR(100) DEFAULT NULL',
    ],
  },
  {
    version: 116,
    name: 'Corbeille des tickets',
    statements: [
      // utils/ticketTrash.js: a closed ticket in the trash is hidden everywhere; anonymised after 30 days
      'ALTER TABLE tickets ADD COLUMN IF NOT EXISTS deleted_at DATETIME DEFAULT NULL',
      'ALTER TABLE tickets ADD COLUMN IF NOT EXISTS deleted_by VARCHAR(100) DEFAULT NULL',
      'ALTER TABLE tickets ADD INDEX IF NOT EXISTS idx_tickets_deleted (deleted_at)',
    ],
  },
  {
    version: 117,
    name: 'Vues partagées par rôle ou avec tout le staff, vues épinglées',
    statements: [
      // web/routes/ticketViews.js: a view is shared with a team (v5.4), a role or the whole staff
      'ALTER TABLE ticket_views ADD COLUMN IF NOT EXISTS role_id INT DEFAULT NULL',
      'ALTER TABLE ticket_views ADD COLUMN IF NOT EXISTS shared_all TINYINT(1) NOT NULL DEFAULT 0',
      'CREATE INDEX IF NOT EXISTS idx_tv_role ON ticket_views (role_id)',
      // Views pinned in the sidebar, per person (one's own or one shared with them)
      `CREATE TABLE IF NOT EXISTS ticket_view_pins (
        user_id VARCHAR(32) NOT NULL, view_id INT NOT NULL, created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (user_id, view_id), INDEX idx_tvp_view (view_id),
        CONSTRAINT fk_tvp_view FOREIGN KEY (view_id) REFERENCES ticket_views(id) ON DELETE CASCADE)`,
    ],
  },
  {
    version: 118,
    name: 'Brouillons synchronisés entre appareils',
    statements: [
      // utils/ticketDrafts.js: the unsent reply / note of a person on a ticket
      `CREATE TABLE IF NOT EXISTS ticket_drafts (
        user_id VARCHAR(32) NOT NULL, ticket_id INT NOT NULL, kind ENUM('reply','note') NOT NULL,
        content TEXT NOT NULL, updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        PRIMARY KEY (user_id, ticket_id, kind), INDEX idx_td_ticket (ticket_id), INDEX idx_td_updated (updated_at),
        CONSTRAINT fk_td_ticket FOREIGN KEY (ticket_id) REFERENCES tickets(id) ON DELETE CASCADE)`,
    ],
  },
  {
    version: 119,
    name: 'SLA : prochaine réponse, historique des pauses et dépassements, exceptions justifiées',
    statements: [
      // utils/slaPolicies.js: the next response time of an objective, and the cycle of a ticket
      'ALTER TABLE sla_policies ADD COLUMN IF NOT EXISTS nrt_minutes INT DEFAULT NULL',
      'ALTER TABLE tickets ADD COLUMN IF NOT EXISTS nrt_since DATETIME DEFAULT NULL',
      'ALTER TABLE tickets ADD COLUMN IF NOT EXISTS nrt_due_at DATETIME DEFAULT NULL',
      'CREATE INDEX IF NOT EXISTS idx_tickets_nrt ON tickets (nrt_due_at)',
      // utils/slaEvents.js: pauses, resumptions, breaches (once per breach_key), next responses in time
      `CREATE TABLE IF NOT EXISTS ticket_sla_events (
        id INT AUTO_INCREMENT PRIMARY KEY, ticket_id INT NOT NULL,
        kind ENUM('pause','resume','breach','met') NOT NULL, objective VARCHAR(8) DEFAULT NULL, breach_key VARCHAR(40) DEFAULT NULL,
        at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, due_at DATETIME DEFAULT NULL, minutes INT DEFAULT NULL,
        policy_id INT DEFAULT NULL, team_id INT DEFAULT NULL,
        justified_at DATETIME DEFAULT NULL, justified_by VARCHAR(32) DEFAULT NULL, justified_by_tag VARCHAR(100) DEFAULT NULL, justification VARCHAR(500) DEFAULT NULL,
        UNIQUE KEY uq_tse_breach (ticket_id, breach_key), INDEX idx_tse_ticket (ticket_id, at), INDEX idx_tse_at (at),
        CONSTRAINT fk_tse_ticket FOREIGN KEY (ticket_id) REFERENCES tickets(id) ON DELETE CASCADE)`,
    ],
  },
  {
    version: 120,
    name: 'Portail : nom, icône, liens, CGU et confidentialité par espace et par organisation',
    statements: [
      // utils/portalBranding.js: the space's portal (member space, public knowledge base, widget)
      `ALTER TABLE guild_config ADD COLUMN IF NOT EXISTS portal_name VARCHAR(80) DEFAULT NULL,
         ADD COLUMN IF NOT EXISTS portal_favicon MEDIUMTEXT DEFAULT NULL,
         ADD COLUMN IF NOT EXISTS portal_links TEXT DEFAULT NULL,
         ADD COLUMN IF NOT EXISTS portal_terms_text TEXT DEFAULT NULL,
         ADD COLUMN IF NOT EXISTS portal_terms_url VARCHAR(500) DEFAULT NULL,
         ADD COLUMN IF NOT EXISTS portal_privacy_text TEXT DEFAULT NULL,
         ADD COLUMN IF NOT EXISTS portal_privacy_url VARCHAR(500) DEFAULT NULL`,
      // What an organisation overrides for its members (NULL: the space's value)
      `CREATE TABLE IF NOT EXISTS organization_portal (
        organization_id INT NOT NULL PRIMARY KEY,
        name VARCHAR(80) DEFAULT NULL, logo MEDIUMTEXT DEFAULT NULL, favicon MEDIUMTEXT DEFAULT NULL,
        color VARCHAR(7) DEFAULT NULL, welcome VARCHAR(500) DEFAULT NULL, links TEXT DEFAULT NULL,
        terms_text TEXT DEFAULT NULL, terms_url VARCHAR(500) DEFAULT NULL,
        privacy_text TEXT DEFAULT NULL, privacy_url VARCHAR(500) DEFAULT NULL,
        updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        CONSTRAINT fk_op_org FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE)`,
    ],
  },
  {
    version: 121,
    name: 'Workflows : transitions de statut autorisées et leurs conditions',
    statements: [
      // utils/workflow.js: off by default; on, only the declared transitions are allowed
      'ALTER TABLE guild_config ADD COLUMN IF NOT EXISTS workflow_enabled TINYINT(1) NOT NULL DEFAULT 0',
      `CREATE TABLE IF NOT EXISTS workflow_transitions (
        id INT AUTO_INCREMENT PRIMARY KEY, from_stage VARCHAR(20) NOT NULL, to_stage VARCHAR(20) NOT NULL,
        permission VARCHAR(40) DEFAULT NULL, require_assignee TINYINT(1) NOT NULL DEFAULT 0, required_fields JSON DEFAULT NULL,
        UNIQUE KEY uq_wf_transition (from_stage, to_stage))`,
    ],
  },
  {
    version: 122,
    name: 'Permissions par champ personnalisé et par pièce jointe',
    statements: [
      // utils/fieldAccess.js: who sees / changes each field ('all' = as before)
      `ALTER TABLE ticket_fields ADD COLUMN IF NOT EXISTS view_access VARCHAR(10) NOT NULL DEFAULT 'all',
         ADD COLUMN IF NOT EXISTS view_grade_ids TEXT DEFAULT NULL,
         ADD COLUMN IF NOT EXISTS edit_access VARCHAR(10) NOT NULL DEFAULT 'all',
         ADD COLUMN IF NOT EXISTS edit_grade_ids TEXT DEFAULT NULL`,
      // Who opens each kept file ('all' = staff and requester, as before)
      `ALTER TABLE email_attachments ADD COLUMN IF NOT EXISTS access VARCHAR(10) NOT NULL DEFAULT 'all',
         ADD COLUMN IF NOT EXISTS access_grade_ids TEXT DEFAULT NULL,
         ADD COLUMN IF NOT EXISTS access_by VARCHAR(100) DEFAULT NULL`,
    ],
  },
  {
    version: 123,
    name: 'SLA des contrats : calendrier du contrat, contrat qui a fourni l\'objectif d\'un ticket',
    statements: [
      // utils/contracts.js: the business hours the contract's SLA objective is counted on (NULL: the usual calendar)
      'ALTER TABLE contracts ADD COLUMN IF NOT EXISTS calendar_id INT DEFAULT NULL',
      // utils/slaPolicies.js: the contract whose objective the ticket follows (NULL: chosen otherwise)
      'ALTER TABLE tickets ADD COLUMN IF NOT EXISTS sla_contract_id INT DEFAULT NULL',
      'CREATE INDEX IF NOT EXISTS idx_tickets_sla_contract ON tickets (sla_contract_id, created_at)',
    ],
  },
  {
    version: 124,
    name: 'Workflows : rattachement des transitions, brouillon, versions',
    statements: [
      // utils/workflow.js (2.2): a transition kept for some tickets (types, subjects, services, teams, organisations)
      'ALTER TABLE workflow_transitions ADD COLUMN IF NOT EXISTS scope JSON DEFAULT NULL',
      // Two transitions A → B may now differ by their scope: the unique key becomes a plain index (no row removed)
      'ALTER TABLE workflow_transitions DROP INDEX IF EXISTS uq_wf_transition',
      'CREATE INDEX IF NOT EXISTS idx_wf_to ON workflow_transitions (to_stage)',
      // The draft being written, not applied
      'ALTER TABLE guild_config ADD COLUMN IF NOT EXISTS workflow_draft MEDIUMTEXT DEFAULT NULL',
      // One row per publication (the last 50 kept)
      `CREATE TABLE IF NOT EXISTS workflow_versions (
        id INT AUTO_INCREMENT PRIMARY KEY, enabled TINYINT(1) NOT NULL DEFAULT 0, transitions MEDIUMTEXT NOT NULL,
        note VARCHAR(120) DEFAULT NULL, created_by VARCHAR(32) DEFAULT NULL, created_by_tag VARCHAR(100) DEFAULT NULL,
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP)`,
    ],
  },
  {
    version: 125,
    name: 'Automatisations : branche sinon, limite d\'exécutions, webhook entrant, versions des règles',
    statements: [
      // utils/ruleEngine.js (2.5): actions when the conditions do not hold, runs per ticket, secret of the incoming webhook
      'ALTER TABLE ticket_rules ADD COLUMN IF NOT EXISTS else_actions JSON DEFAULT NULL',
      'ALTER TABLE ticket_rules ADD COLUMN IF NOT EXISTS max_runs INT DEFAULT NULL',
      'ALTER TABLE ticket_rules ADD COLUMN IF NOT EXISTS hook_secret VARCHAR(64) DEFAULT NULL',
      // How many times a rule acted on a ticket, and in the current hour (guard against loops)
      `CREATE TABLE IF NOT EXISTS ticket_rule_runs (
        rule_id INT NOT NULL, ticket_id INT NOT NULL, runs INT NOT NULL DEFAULT 0,
        window_start DATETIME DEFAULT NULL, window_runs INT NOT NULL DEFAULT 0, last_run_at DATETIME DEFAULT NULL,
        PRIMARY KEY (rule_id, ticket_id), KEY idx_rule_runs_ticket (ticket_id))`,
      // One row per save of a rule (the last 20 kept)
      `CREATE TABLE IF NOT EXISTS ticket_rule_versions (
        id INT AUTO_INCREMENT PRIMARY KEY, rule_id INT NOT NULL, data MEDIUMTEXT NOT NULL,
        created_by VARCHAR(32) DEFAULT NULL, created_by_tag VARCHAR(100) DEFAULT NULL,
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, KEY idx_rule_versions (rule_id, id))`,
    ],
  },  {
    version: 126,
    name: 'Base de connaissances : visibilité par grade, responsable, relecture, validation, article depuis un ticket',
    statements: [
      // utils/kbAccess.js (3.1): « grades » visibility (the grades in view_grade_ids and the ones above)
      "ALTER TABLE faq_entries MODIFY COLUMN visibility ENUM('members','public','staff','organization','team','grades') NOT NULL DEFAULT 'members'",
      'ALTER TABLE faq_entries ADD COLUMN IF NOT EXISTS view_grade_ids TEXT DEFAULT NULL',
      // The owner, the review rhythm, the reminder sent, the last review
      'ALTER TABLE faq_entries ADD COLUMN IF NOT EXISTS owner_id VARCHAR(32) DEFAULT NULL, ADD COLUMN IF NOT EXISTS owner_tag VARCHAR(100) DEFAULT NULL',
      'ALTER TABLE faq_entries ADD COLUMN IF NOT EXISTS review_every_days INT DEFAULT NULL, ADD COLUMN IF NOT EXISTS review_notified_at DATETIME DEFAULT NULL',
      'ALTER TABLE faq_entries ADD COLUMN IF NOT EXISTS reviewed_at DATETIME DEFAULT NULL, ADD COLUMN IF NOT EXISTS reviewed_by_tag VARCHAR(100) DEFAULT NULL',
      // Validation: a change waiting, who submitted, the refusal comment, who validated
      'ALTER TABLE faq_entries ADD COLUMN IF NOT EXISTS pending_changes MEDIUMTEXT DEFAULT NULL',
      'ALTER TABLE faq_entries ADD COLUMN IF NOT EXISTS submitted_by_id VARCHAR(32) DEFAULT NULL, ADD COLUMN IF NOT EXISTS submitted_by_tag VARCHAR(100) DEFAULT NULL',
      'ALTER TABLE faq_entries ADD COLUMN IF NOT EXISTS review_comment VARCHAR(500) DEFAULT NULL',
      'ALTER TABLE faq_entries ADD COLUMN IF NOT EXISTS approved_by_tag VARCHAR(100) DEFAULT NULL, ADD COLUMN IF NOT EXISTS approved_at DATETIME DEFAULT NULL',
      // The ticket an article was written from
      'ALTER TABLE faq_entries ADD COLUMN IF NOT EXISTS source_ticket_id INT DEFAULT NULL',
      'ALTER TABLE guild_config ADD COLUMN IF NOT EXISTS kb_approval TINYINT(1) NOT NULL DEFAULT 0',
    ],
  },
  {
    version: 127,
    name: 'Incident majeur : état, périmètre (organisations, services, composants), chronologie, tickets liés à la main',
    statements: [
      // utils/incidents.js (3.2): the state while it is open, and its scope
      "ALTER TABLE incidents ADD COLUMN IF NOT EXISTS state VARCHAR(16) NOT NULL DEFAULT 'investigating'",
      'ALTER TABLE incidents ADD COLUMN IF NOT EXISTS organization_ids JSON DEFAULT NULL, ADD COLUMN IF NOT EXISTS service_ids JSON DEFAULT NULL, ADD COLUMN IF NOT EXISTS component_ids JSON DEFAULT NULL',
      // How a ticket was linked: when it opened (auto) or by someone (manual)
      "ALTER TABLE incident_tickets ADD COLUMN IF NOT EXISTS source VARCHAR(8) NOT NULL DEFAULT 'auto', ADD COLUMN IF NOT EXISTS linked_by_tag VARCHAR(100) DEFAULT NULL",
      'ALTER TABLE incident_tickets ADD INDEX IF NOT EXISTS idx_it_ticket (ticket_id)',
      // The timeline: opened, edited, state, update (propagated), linked, unlinked, resolved
      `CREATE TABLE IF NOT EXISTS incident_updates (
        id          INT AUTO_INCREMENT PRIMARY KEY,
        incident_id INT NOT NULL,
        kind        VARCHAR(16) NOT NULL,
        state       VARCHAR(16) DEFAULT NULL,
        message     TEXT DEFAULT NULL,
        public      TINYINT(1) NOT NULL DEFAULT 0,
        ticket_id   INT DEFAULT NULL,
        propagated  VARCHAR(255) DEFAULT NULL,
        author_id   VARCHAR(32) DEFAULT NULL,
        author_tag  VARCHAR(100) DEFAULT NULL,
        created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_iu_incident (incident_id, id),
        CONSTRAINT fk_iu_incident FOREIGN KEY (incident_id) REFERENCES incidents(id) ON DELETE CASCADE
      )`,
    ],
  },
  {
    version: 128,
    name: 'Centre de notifications : notifications gardées (lu / non lu), ne pas déranger, résumé par e-mail',
    statements: [
      // utils/notificationCenter.js (3.4): what reached a staff member in the dashboard, kept 90 days
      `CREATE TABLE IF NOT EXISTS staff_notifications (
        id          BIGINT AUTO_INCREMENT PRIMARY KEY,
        user_id     VARCHAR(32) NOT NULL,
        event       VARCHAR(32) NOT NULL,
        kind        VARCHAR(32) DEFAULT NULL,
        ticket_id   INT DEFAULT NULL,
        data        JSON NOT NULL,
        quiet       TINYINT(1) NOT NULL DEFAULT 0,
        created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        read_at     DATETIME DEFAULT NULL,
        INDEX idx_sn_user (user_id, id),
        INDEX idx_sn_unread (user_id, read_at),
        INDEX idx_sn_created (created_at)
      )`,
      // One row per person: do not disturb (until, daily quiet hours in their time zone) and the digest
      `CREATE TABLE IF NOT EXISTS staff_notification_settings (
        user_id        VARCHAR(32) NOT NULL PRIMARY KEY,
        dnd_until      DATETIME DEFAULT NULL,
        quiet_start    CHAR(5) DEFAULT NULL,
        quiet_end      CHAR(5) DEFAULT NULL,
        timezone       VARCHAR(64) NOT NULL DEFAULT 'Europe/Paris',
        digest         VARCHAR(8) NOT NULL DEFAULT 'off',
        digest_hour    TINYINT NOT NULL DEFAULT 8,
        digest_last_at DATETIME DEFAULT NULL,
        lang           VARCHAR(5) NOT NULL DEFAULT 'fr'
      )`,
    ],
  },
  {
    version: 129,
    name: 'Administrateur délégué côté client : contacts gérés par l\'organisation',
    statements: [
      // utils/orgDelegation.js (3.5): set by the staff; manages their organisation's contacts in the member space
      'ALTER TABLE contacts ADD COLUMN IF NOT EXISTS org_admin TINYINT(1) NOT NULL DEFAULT 0',
      // Who of the organisation added this contact (a contact id), and when: such a contact may sign in by e-mail
      'ALTER TABLE contacts ADD COLUMN IF NOT EXISTS org_added_by INT DEFAULT NULL, ADD COLUMN IF NOT EXISTS org_added_at DATETIME DEFAULT NULL',
      'ALTER TABLE contacts ADD INDEX IF NOT EXISTS idx_contacts_org (organization_id)',
    ],
  },
  {
    version: 130,
    name: 'Index des messages par ticket et origine, des tickets par date et par sujet (charge, ROADMAP 4.1)',
    statements: [
      // « Ma file », the list and the reminders read the last message of the member and of the staff
      // of each ticket (MAX(created_at) by ticket_id and source): found in the index, never by
      // reading every message of the space (seen under load: 30 million rows read for 250 tickets)
      'ALTER TABLE ticket_notes ADD INDEX IF NOT EXISTS idx_tn_ticket_source (ticket_id, source, created_at)',
      // Reports, statistics and the NOC filter tickets by date of opening, first response or closing:
      // without these, each of them read the whole table (1 to 2 s on a million tickets)
      'ALTER TABLE tickets ADD INDEX IF NOT EXISTS idx_tickets_created (created_at)',
      'ALTER TABLE tickets ADD INDEX IF NOT EXISTS idx_tickets_first_response (first_response_at)',
      'ALTER TABLE tickets ADD INDEX IF NOT EXISTS idx_tickets_closed (closed_at)',
      // Search (utils/messageSearch.js): the subject and the member name through an index instead of
      // LIKE '%…%' over every ticket. Rebuilds the table once: a few minutes for a million tickets
      'ALTER TABLE tickets ADD FULLTEXT INDEX IF NOT EXISTS ft_tickets_subject (subject, owner_tag)',
    ],
  },
  {
    version: 131,
    name: 'Clés d\'API : rotation, comptes de service, alerte d\'expiration (ROADMAP 4.4)',
    statements: [
      // utils/apiKeys.js: a non-human identity that owns keys, with a person responsible for it
      `CREATE TABLE IF NOT EXISTS service_accounts (
        id          INT AUTO_INCREMENT PRIMARY KEY,
        name        VARCHAR(100) NOT NULL,
        description VARCHAR(300) DEFAULT NULL,
        owner_id    VARCHAR(32) NOT NULL,
        permissions JSON NOT NULL DEFAULT ('[]'),
        active      TINYINT(1) NOT NULL DEFAULT 1,
        created_by  VARCHAR(32) NOT NULL,
        created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        disabled_at DATETIME DEFAULT NULL
      )`,
      // Rotation: the previous secret keeps working until previous_until (a grace period)
      'ALTER TABLE api_keys ADD COLUMN IF NOT EXISTS previous_hash VARCHAR(64) DEFAULT NULL, ADD COLUMN IF NOT EXISTS previous_until DATETIME DEFAULT NULL, ADD COLUMN IF NOT EXISTS rotated_at DATETIME DEFAULT NULL',
      'ALTER TABLE api_keys ADD INDEX IF NOT EXISTS idx_api_keys_previous (previous_hash)',
      'ALTER TABLE api_keys ADD COLUMN IF NOT EXISTS service_account_id INT DEFAULT NULL, ADD INDEX IF NOT EXISTS idx_api_keys_service (service_account_id)',
      // Last warning sent before the expiry (days before: 14, then 1), and where the key was last used from
      'ALTER TABLE api_keys ADD COLUMN IF NOT EXISTS expiry_warned_days SMALLINT DEFAULT NULL, ADD COLUMN IF NOT EXISTS last_used_ip VARCHAR(45) DEFAULT NULL',
      'ALTER TABLE api_keys ADD COLUMN IF NOT EXISTS revoked_at DATETIME DEFAULT NULL, ADD COLUMN IF NOT EXISTS revoked_by VARCHAR(32) DEFAULT NULL',
      // Longest lifetime allowed for a new key (days, 0 = no limit, as before)
      'ALTER TABLE guild_config ADD COLUMN IF NOT EXISTS api_key_max_days SMALLINT NOT NULL DEFAULT 0',
    ],
  },
  {
    version: 132,
    name: 'Journal d\'activité chaîné (v12)',
    statements: [
      // One seal per journal row, in its own table: audit_log is not rewritten (utils/auditChain.js)
      `CREATE TABLE IF NOT EXISTS audit_seals (
        seq        BIGINT NOT NULL PRIMARY KEY,
        audit_id   INT NOT NULL,
        salt       BINARY(16) DEFAULT NULL,
        body_hash  BINARY(32) NOT NULL,
        hash       BINARY(32) NOT NULL,
        state      VARCHAR(10) DEFAULT NULL,
        mark_hash  BINARY(32) DEFAULT NULL,
        mark_mac   BINARY(32) DEFAULT NULL,
        UNIQUE KEY uq_audit_seals_audit (audit_id)
      )`,
      `CREATE TABLE IF NOT EXISTS audit_chain (
        id            TINYINT NOT NULL PRIMARY KEY,
        uid           CHAR(32) DEFAULT NULL,
        reason        VARCHAR(16) DEFAULT NULL,
        started_at    DATETIME DEFAULT NULL,
        start_seq     BIGINT NOT NULL DEFAULT 0,
        start_hash    BINARY(32) DEFAULT NULL,
        head_seq      BIGINT NOT NULL DEFAULT 0,
        head_hash     BINARY(32) DEFAULT NULL,
        head_audit_id INT NOT NULL DEFAULT 0,
        mac           BINARY(32) DEFAULT NULL,
        last_check    JSON DEFAULT NULL
      )`,
    ],
  },
  {
    version: 133,
    name: 'Type réel des pièces jointes (v12)',
    statements: [
      // 0: the type is the one the sender announced (before v12), read again by the nightly cleaning (utils/fileStore.js)
      'ALTER TABLE email_attachments ADD COLUMN IF NOT EXISTS type_checked TINYINT(1) NOT NULL DEFAULT 0',
    ],
  },
  {
    version: 134,
    name: 'Secrets des tickets : masqués, partagés, demandés (v12)',
    statements: [
      // utils/ticketSecrets.js; value_enc is encrypted, token_hash is the SHA-256 of the link
      `CREATE TABLE IF NOT EXISTS ticket_secrets (
        id INT AUTO_INCREMENT PRIMARY KEY, ticket_id INT NOT NULL, note_id INT DEFAULT NULL,
        kind VARCHAR(8) NOT NULL, type VARCHAR(16) DEFAULT NULL, label VARCHAR(100) DEFAULT NULL,
        value_enc TEXT DEFAULT NULL, token_hash CHAR(64) DEFAULT NULL,
        created_by VARCHAR(32) DEFAULT NULL, created_by_tag VARCHAR(100) DEFAULT NULL,
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        expires_at DATETIME DEFAULT NULL, used_at DATETIME DEFAULT NULL, revoked_at DATETIME DEFAULT NULL,
        UNIQUE KEY uq_tsec_token (token_hash), INDEX idx_tsec_ticket (ticket_id, id), INDEX idx_tsec_note (note_id),
        CONSTRAINT fk_tsec_ticket FOREIGN KEY (ticket_id) REFERENCES tickets(id) ON DELETE CASCADE,
        CONSTRAINT fk_tsec_note FOREIGN KEY (note_id) REFERENCES ticket_notes(id) ON DELETE CASCADE)`,
      // off | warn (the staff is told) | mask (also taken out of the messages received)
      "ALTER TABLE guild_config ADD COLUMN IF NOT EXISTS secret_mode VARCHAR(8) NOT NULL DEFAULT 'warn'",
      // The kinds were a fixed list without « attachment »: opening a file of a confidential ticket was
      // refused by the database, so it was never in the log. « secret » is new.
      "ALTER TABLE ticket_access_log MODIFY kind VARCHAR(16) NOT NULL DEFAULT 'view'",
    ],
  },
  {
    version: 135,
    name: 'Aide par IA, éteinte par défaut (v12)',
    statements: [ // utils/aiAssist.js
      'ALTER TABLE guild_config ADD COLUMN IF NOT EXISTS ai_enabled TINYINT(1) NOT NULL DEFAULT 0',
      'ALTER TABLE guild_config ADD COLUMN IF NOT EXISTS ai_instructions TEXT DEFAULT NULL',
    ],
  },
  {
    version: 136,
    name: 'Recherche par le sens dans la base de connaissances, éteinte par défaut (v12)',
    statements: [ // utils/kbSemantic.js
      'ALTER TABLE guild_config ADD COLUMN IF NOT EXISTS kb_semantic TINYINT(1) NOT NULL DEFAULT 0',
      `CREATE TABLE IF NOT EXISTS faq_embeddings (
        faq_id INT NOT NULL PRIMARY KEY, model_key CHAR(16) NOT NULL, text_hash CHAR(64) NOT NULL, vec MEDIUMBLOB NOT NULL,
        updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        CONSTRAINT fk_fe_faq FOREIGN KEY (faq_id) REFERENCES faq_entries(id) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
    ],
  },
  {
    version: 137,
    name: 'Couleurs des messages imposées par l\'espace (v12.1)',
    statements: [ // utils/messageColors.js: NULL = each person chooses
      'ALTER TABLE guild_config ADD COLUMN IF NOT EXISTS message_colors TEXT DEFAULT NULL',
    ],
  },
  {
    version: 138,
    name: 'E-mails non remis, images dans les messages, copies cachées (v12.3)',
    statements: [
      'ALTER TABLE email_outbox ADD COLUMN IF NOT EXISTS bounced_at DATETIME DEFAULT NULL', // utils/emailBounces.js
      'ALTER TABLE email_attachments ADD COLUMN IF NOT EXISTS in_body TINYINT(1) NOT NULL DEFAULT 0', // shown in the message
      'ALTER TABLE ticket_cc ADD COLUMN IF NOT EXISTS hidden TINYINT(1) NOT NULL DEFAULT 0', // blind copy
    ],
  },
  {
    version: 139,
    name: 'Abonnements aux événements par l\'API : Zapier, Make (v12.4)', // utils/apiHooks.js
    statements: [
      `CREATE TABLE IF NOT EXISTS api_hooks (
        id         INT AUTO_INCREMENT PRIMARY KEY,
        api_key_id INT NOT NULL,
        event      VARCHAR(40) NOT NULL,
        url        VARCHAR(500) NOT NULL,
        secret     VARCHAR(255) NOT NULL,
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        KEY idx_hook_event (event), KEY idx_hook_key (api_key_id)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
    ],
  },
  {
    version: 140,
    name: 'Tickets par WhatsApp, Telegram et SMS (v12.4)', // utils/messaging.js
    statements: [
      `CREATE TABLE IF NOT EXISTS messaging_channels (
        channel         VARCHAR(16) PRIMARY KEY,
        enabled         TINYINT(1) NOT NULL DEFAULT 0,
        config          TEXT DEFAULT NULL,
        secrets         TEXT DEFAULT NULL,
        token           VARCHAR(400) DEFAULT NULL,
        last_inbound_at DATETIME DEFAULT NULL,
        last_error      VARCHAR(300) DEFAULT NULL
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
      `CREATE TABLE IF NOT EXISTS messaging_contacts (
        owner_id        VARCHAR(32) PRIMARY KEY,
        channel         VARCHAR(16) NOT NULL,
        remote_id       VARCHAR(191) NOT NULL,
        phone           VARCHAR(20) DEFAULT NULL,
        name            VARCHAR(100) DEFAULT NULL,
        last_inbound_at DATETIME DEFAULT NULL
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
      "ALTER TABLE contact_identities MODIFY COLUMN kind VARCHAR(16) NOT NULL", // whatsapp, telegram, sms join discord, email, web
    ],
  },
  {
    version: 141,
    name: 'QR codes du parc (v12.4)',
    statements: [
      'ALTER TABLE assets ADD COLUMN IF NOT EXISTS qr_code VARCHAR(16) DEFAULT NULL', // utils/assetQr.js
      'ALTER TABLE assets ADD UNIQUE INDEX IF NOT EXISTS uq_assets_qr (qr_code)',
    ],
  },
  {
    version: 142,
    name: 'Traduction automatique des messages (v12.4)',
    statements: ['ALTER TABLE guild_config ADD COLUMN IF NOT EXISTS ai_translate TINYINT(1) NOT NULL DEFAULT 0'], // utils/aiTranslate.js
  },
  {
    version: 143,
    name: 'Signature des e-mails, DKIM et S/MIME (v12.4)', // utils/emailSigning.js
    statements: [
      `CREATE TABLE IF NOT EXISTS email_signing (
        id          INT AUTO_INCREMENT PRIMARY KEY,
        kind        VARCHAR(8) NOT NULL,
        scope       VARCHAR(254) NOT NULL,
        selector    VARCHAR(63) NOT NULL DEFAULT '',
        private_key TEXT NOT NULL,
        public_key  TEXT DEFAULT NULL,
        certificate MEDIUMTEXT DEFAULT NULL,
        active      TINYINT(1) NOT NULL DEFAULT 0,
        expires_at  DATETIME DEFAULT NULL,
        dns_ok      TINYINT(1) DEFAULT NULL,
        checked_at  DATETIME DEFAULT NULL,
        warned      SMALLINT DEFAULT NULL,
        created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        UNIQUE KEY uq_signing (kind, scope, selector)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
    ],
  },
  {
    version: 144,
    name: 'Objets personnalisés (v13)', // utils/objects.js
    statements: [
      `CREATE TABLE IF NOT EXISTS object_types (
        id        INT AUTO_INCREMENT PRIMARY KEY,
        name      VARCHAR(60) NOT NULL,
        plural    VARCHAR(60) NOT NULL,
        icon      VARCHAR(16) DEFAULT NULL,
        fields    JSON DEFAULT NULL,
        grade_ids JSON DEFAULT NULL,
        position  INT NOT NULL DEFAULT 0,
        UNIQUE KEY uq_object_type (name)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
      `CREATE TABLE IF NOT EXISTS custom_objects (
        id              INT AUTO_INCREMENT PRIMARY KEY,
        type_id         INT NOT NULL,
        name            VARCHAR(200) NOT NULL,
        contact_id      INT DEFAULT NULL,
        organization_id INT DEFAULT NULL,
        fields          JSON DEFAULT NULL,
        search          TEXT DEFAULT NULL,
        created_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        INDEX idx_object_type (type_id, name), INDEX idx_object_contact (contact_id), INDEX idx_object_org (organization_id),
        CONSTRAINT fk_object_type FOREIGN KEY (type_id) REFERENCES object_types(id),
        CONSTRAINT fk_object_contact FOREIGN KEY (contact_id) REFERENCES contacts(id) ON DELETE SET NULL,
        CONSTRAINT fk_object_org FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE SET NULL
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
      `CREATE TABLE IF NOT EXISTS object_refs (
        from_id   INT NOT NULL,
        field_key VARCHAR(40) NOT NULL,
        to_id     INT NOT NULL,
        PRIMARY KEY (from_id, field_key), INDEX idx_object_ref_to (to_id),
        CONSTRAINT fk_object_ref_from FOREIGN KEY (from_id) REFERENCES custom_objects(id) ON DELETE CASCADE,
        CONSTRAINT fk_object_ref_to FOREIGN KEY (to_id) REFERENCES custom_objects(id) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
      `CREATE TABLE IF NOT EXISTS object_tickets (
        object_id INT NOT NULL,
        ticket_id INT NOT NULL,
        PRIMARY KEY (object_id, ticket_id), INDEX idx_object_ticket (ticket_id),
        CONSTRAINT fk_object_ticket_o FOREIGN KEY (object_id) REFERENCES custom_objects(id) ON DELETE CASCADE,
        CONSTRAINT fk_object_ticket_t FOREIGN KEY (ticket_id) REFERENCES tickets(id) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
      `CREATE TABLE IF NOT EXISTS object_history (
        id         INT AUTO_INCREMENT PRIMARY KEY,
        object_id  INT NOT NULL,
        actor_tag  VARCHAR(100) NOT NULL,
        changes    JSON DEFAULT NULL,
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_object_hist (object_id),
        CONSTRAINT fk_object_hist FOREIGN KEY (object_id) REFERENCES custom_objects(id) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
    ],
  },
  {
    version: 145,
    name: 'Téléphonie : réglages et journal des appels (v13)', // utils/telephony.js
    statements: [
      `CREATE TABLE IF NOT EXISTS telephony_settings (
        id           TINYINT PRIMARY KEY,
        enabled      TINYINT(1) NOT NULL DEFAULT 0,
        config       TEXT DEFAULT NULL,
        secrets      TEXT DEFAULT NULL,
        token        VARCHAR(400) DEFAULT NULL,
        last_call_at DATETIME DEFAULT NULL,
        last_error   VARCHAR(300) DEFAULT NULL
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
      // The charset of the space's database, as contact_identities it is joined with
      `CREATE TABLE IF NOT EXISTS calls (
        id           INT AUTO_INCREMENT PRIMARY KEY,
        provider_ref CHAR(64) NOT NULL,
        direction    ENUM('in','out') NOT NULL,
        status       ENUM('ringing','answered','ended','missed','voicemail') NOT NULL,
        owner_id     VARCHAR(32) NOT NULL,
        phone        VARCHAR(20) DEFAULT NULL,
        caller_name  VARCHAR(100) DEFAULT NULL,
        callee       VARCHAR(40) DEFAULT NULL,
        agent_id     VARCHAR(32) DEFAULT NULL,
        agent_tag    VARCHAR(100) DEFAULT NULL,
        ticket_id    INT DEFAULT NULL,
        seconds      INT DEFAULT NULL,
        started_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        answered_at  DATETIME DEFAULT NULL,
        ended_at     DATETIME DEFAULT NULL,
        UNIQUE KEY uq_call_ref (provider_ref), INDEX idx_call_owner (owner_id), INDEX idx_call_started (started_at),
        CONSTRAINT fk_call_ticket FOREIGN KEY (ticket_id) REFERENCES tickets(id) ON DELETE SET NULL
      ) ENGINE=InnoDB`,
    ],
  },
  {
    version: 146,
    name: 'Page d\'accueil de l\'espace membre (v14)', // utils/portalHome.js
    statements: [
      // organization_id 0: the page of the space
      `CREATE TABLE IF NOT EXISTS portal_homes (
        organization_id INT PRIMARY KEY,
        enabled         TINYINT(1) NOT NULL DEFAULT 0,
        page            MEDIUMTEXT NOT NULL,
        updated_by      VARCHAR(100) DEFAULT NULL,
        updated_at      TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
      )`,
    ],
  },
  {
    version: 147,
    name: 'Catalogue : message libre facultatif (v14)', // utils/catalog.js
    statements: ['ALTER TABLE catalog_services ADD COLUMN IF NOT EXISTS ask_message TINYINT(1) NOT NULL DEFAULT 1'],
  },
  {
    version: 148,
    name: 'Catalogue : plusieurs tickets par demande, adresse par formulaire (v14)', // utils/catalog.js
    statements: [
      `ALTER TABLE catalog_services
        ADD COLUMN IF NOT EXISTS extra_tickets TEXT DEFAULT NULL,
        ADD COLUMN IF NOT EXISTS address VARCHAR(50) DEFAULT NULL,
        ADD COLUMN IF NOT EXISTS address_open TINYINT(1) NOT NULL DEFAULT 0,
        ADD UNIQUE KEY IF NOT EXISTS uniq_service_address (address)`,
    ],
  },
  {
    version: 149,
    name: 'Parc : prêts de matériel ; changements : périodes bloquées (v14.2)', // utils/assetLoans.js, utils/changeBlackouts.js
    statements: [
      'ALTER TABLE assets ADD COLUMN IF NOT EXISTS loanable TINYINT(1) NOT NULL DEFAULT 0',
      `CREATE TABLE IF NOT EXISTS asset_loans (
        id             INT AUTO_INCREMENT PRIMARY KEY,
        asset_id       INT NOT NULL,
        contact_id     INT DEFAULT NULL,
        staff_id       VARCHAR(32) DEFAULT NULL,
        ticket_id      INT DEFAULT NULL,
        starts_on      DATE NOT NULL,
        due_on         DATE NOT NULL,
        out_at         DATETIME DEFAULT NULL,
        returned_at    DATETIME DEFAULT NULL,
        cancelled_at   DATETIME DEFAULT NULL,
        note           VARCHAR(500) DEFAULT NULL,
        return_note    VARCHAR(500) DEFAULT NULL,
        reminded_on    DATE DEFAULT NULL,
        created_by     VARCHAR(32) DEFAULT NULL,
        created_by_tag VARCHAR(100) DEFAULT NULL,
        created_at     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_loan_asset (asset_id, due_on), INDEX idx_loan_open (returned_at, cancelled_at, due_on), INDEX idx_loan_contact (contact_id),
        CONSTRAINT fk_loan_asset FOREIGN KEY (asset_id) REFERENCES assets(id) ON DELETE CASCADE,
        CONSTRAINT fk_loan_contact FOREIGN KEY (contact_id) REFERENCES contacts(id) ON DELETE SET NULL,
        CONSTRAINT fk_loan_ticket FOREIGN KEY (ticket_id) REFERENCES tickets(id) ON DELETE SET NULL
      )`,
      `CREATE TABLE IF NOT EXISTS change_blackouts (
        id         INT AUTO_INCREMENT PRIMARY KEY,
        title      VARCHAR(150) NOT NULL,
        reason     VARCHAR(500) DEFAULT NULL,
        starts_at  DATETIME NOT NULL,
        ends_at    DATETIME NOT NULL,
        created_by VARCHAR(32) DEFAULT NULL,
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_blackout_period (ends_at, starts_at)
      )`,
      'ALTER TABLE changes ADD COLUMN IF NOT EXISTS blackout_reason VARCHAR(500) DEFAULT NULL',
    ],
  },
  {
    version: 150,
    name: 'Conversations avec un tiers dans un ticket (v14.3)', // utils/sideConversations.js
    statements: [
      `CREATE TABLE IF NOT EXISTS side_conversations (
        id              INT AUTO_INCREMENT PRIMARY KEY,
        ticket_id       INT NOT NULL,
        subject         VARCHAR(150) NOT NULL,
        address         VARCHAR(254) NOT NULL,
        name            VARCHAR(100) DEFAULT NULL,
        status          VARCHAR(10) NOT NULL DEFAULT 'open',
        unread          INT NOT NULL DEFAULT 0,
        last_message_id VARCHAR(255) DEFAULT NULL,
        created_by      VARCHAR(32) DEFAULT NULL,
        created_by_tag  VARCHAR(100) DEFAULT NULL,
        created_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        last_at         DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_side_ticket (ticket_id, last_at), INDEX idx_side_address (address), INDEX idx_side_author (created_by),
        CONSTRAINT fk_side_ticket FOREIGN KEY (ticket_id) REFERENCES tickets(id) ON DELETE CASCADE
      )`,
      `CREATE TABLE IF NOT EXISTS side_messages (
        id         INT AUTO_INCREMENT PRIMARY KEY,
        side_id    INT NOT NULL,
        direction  VARCHAR(3) NOT NULL,
        author_id  VARCHAR(32) DEFAULT NULL,
        author_tag VARCHAR(100) DEFAULT NULL,
        content    MEDIUMTEXT NOT NULL,
        message_id VARCHAR(255) DEFAULT NULL,
        sent_files TEXT DEFAULT NULL,
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_sm_side (side_id, id),
        CONSTRAINT fk_sm_side FOREIGN KEY (side_id) REFERENCES side_conversations(id) ON DELETE CASCADE
      )`,
      'ALTER TABLE email_attachments ADD COLUMN IF NOT EXISTS side_message_id INT DEFAULT NULL',
      'ALTER TABLE ticket_secrets ADD COLUMN IF NOT EXISTS side_message_id INT DEFAULT NULL',
    ],
  },
  {
    version: 151,
    name: 'Conversations avec un tiers : plusieurs destinataires (v14.4)', // utils/sideConversations.js
    statements: [
      `CREATE TABLE IF NOT EXISTS side_copies (
        id      INT AUTO_INCREMENT PRIMARY KEY,
        side_id INT NOT NULL,
        address VARCHAR(254) NOT NULL,
        name    VARCHAR(100) DEFAULT NULL,
        UNIQUE KEY uq_side_copy (side_id, address), INDEX idx_side_copy_address (address),
        CONSTRAINT fk_side_copy FOREIGN KEY (side_id) REFERENCES side_conversations(id) ON DELETE CASCADE
      )`,
      // Who wrote an answer (NULL: the main address, the only one before)
      'ALTER TABLE side_messages ADD COLUMN IF NOT EXISTS address VARCHAR(254) DEFAULT NULL',
    ],
  },
  {
    version: 152,
    name: 'Adresses autorisées d\'une clé d\'API (v14.6)', // utils/apiKeys.js
    statements: ['ALTER TABLE api_keys ADD COLUMN IF NOT EXISTS allowed_ips JSON DEFAULT NULL'],
  },
  {
    version: 153,
    name: 'Règles qui attendent et étapes en parallèle (v14.7)', // utils/ruleFlows.js
    statements: [
      `CREATE TABLE IF NOT EXISTS rule_flows (
        id           INT AUTO_INCREMENT PRIMARY KEY,
        rule_id      INT NOT NULL,
        ticket_id    INT NOT NULL,
        rule_name    VARCHAR(80) NOT NULL,
        trigger_name VARCHAR(20) NOT NULL,
        branch       VARCHAR(4) NOT NULL DEFAULT 'then',
        state        MEDIUMTEXT NOT NULL,
        status       VARCHAR(10) NOT NULL DEFAULT 'running',
        reason       VARCHAR(100) DEFAULT NULL,
        busy_until   DATETIME DEFAULT NULL,
        checked_at   DATETIME DEFAULT NULL,
        created_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        ended_at     DATETIME DEFAULT NULL,
        INDEX idx_flow_status (status, checked_at), INDEX idx_flow_ticket (ticket_id), INDEX idx_flow_rule (rule_id, ticket_id, status),
        CONSTRAINT fk_flow_ticket FOREIGN KEY (ticket_id) REFERENCES tickets(id) ON DELETE CASCADE
      )`,
    ],
  },
  {
    version: 154,
    name: 'Parc rempli par Intune et l\'agent GLPI, consommables, revue après incident (v14.8)', // utils/assetSources.js, consumables.js, incidentReviews.js
    statements: [
      `CREATE TABLE IF NOT EXISTS asset_sources (
        id            INT AUTO_INCREMENT PRIMARY KEY,
        name          VARCHAR(60) NOT NULL,
        kind          VARCHAR(10) NOT NULL,
        type_id       INT DEFAULT NULL,
        active        TINYINT(1) NOT NULL DEFAULT 1,
        settings      TEXT NOT NULL,
        running_since DATETIME DEFAULT NULL,
        last_run_at   DATETIME DEFAULT NULL,
        last_error    VARCHAR(255) DEFAULT NULL,
        last_result   VARCHAR(255) DEFAULT NULL,
        created_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
      )`,
      `CREATE TABLE IF NOT EXISTS asset_sightings (
        source_id   INT NOT NULL,
        external_id VARCHAR(150) NOT NULL,
        asset_id    INT DEFAULT NULL,
        data        TEXT NOT NULL,
        seen_at     DATETIME NOT NULL,
        claimed_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (source_id, external_id), INDEX idx_sighting_asset (asset_id, seen_at),
        CONSTRAINT fk_sighting_source FOREIGN KEY (source_id) REFERENCES asset_sources(id) ON DELETE CASCADE,
        CONSTRAINT fk_sighting_asset FOREIGN KEY (asset_id) REFERENCES assets(id) ON DELETE CASCADE
      )`,
      `CREATE TABLE IF NOT EXISTS consumables (
        id         INT AUTO_INCREMENT PRIMARY KEY,
        name       VARCHAR(120) NOT NULL,
        reference  VARCHAR(100) DEFAULT NULL,
        location   VARCHAR(200) DEFAULT NULL,
        stock      INT NOT NULL DEFAULT 0,
        alert_at   INT DEFAULT NULL,
        alerted    TINYINT(1) NOT NULL DEFAULT 0,
        notes      TEXT DEFAULT NULL,
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
      )`,
      `CREATE TABLE IF NOT EXISTS consumable_moves (
        id            INT AUTO_INCREMENT PRIMARY KEY,
        consumable_id INT NOT NULL,
        delta         INT NOT NULL,
        stock_after   INT NOT NULL,
        reason        VARCHAR(200) DEFAULT NULL,
        ticket_id     INT DEFAULT NULL,
        actor_tag     VARCHAR(100) NOT NULL,
        created_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_cmove (consumable_id, id),
        CONSTRAINT fk_cmove_item FOREIGN KEY (consumable_id) REFERENCES consumables(id) ON DELETE CASCADE,
        CONSTRAINT fk_cmove_ticket FOREIGN KEY (ticket_id) REFERENCES tickets(id) ON DELETE SET NULL
      )`,
      `CREATE TABLE IF NOT EXISTS incident_reviews (
        incident_id  INT PRIMARY KEY,
        summary TEXT DEFAULT NULL, impact TEXT DEFAULT NULL, cause TEXT DEFAULT NULL, good TEXT DEFAULT NULL, bad TEXT DEFAULT NULL,
        problem_id   INT DEFAULT NULL,
        published_at DATETIME DEFAULT NULL,
        updated_by   VARCHAR(100) DEFAULT NULL,
        updated_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        CONSTRAINT fk_review_incident FOREIGN KEY (incident_id) REFERENCES incidents(id) ON DELETE CASCADE,
        CONSTRAINT fk_review_problem FOREIGN KEY (problem_id) REFERENCES problems(id) ON DELETE SET NULL
      )`,
      `CREATE TABLE IF NOT EXISTS incident_actions (
        id          INT AUTO_INCREMENT PRIMARY KEY,
        incident_id INT NOT NULL,
        title       VARCHAR(200) NOT NULL,
        owner_id    VARCHAR(32) DEFAULT NULL,
        due_on      DATE DEFAULT NULL,
        done_at     DATETIME DEFAULT NULL,
        reminded_on DATE DEFAULT NULL,
        created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_iaction (incident_id), INDEX idx_iaction_due (done_at, due_on),
        CONSTRAINT fk_iaction_incident FOREIGN KEY (incident_id) REFERENCES incidents(id) ON DELETE CASCADE
      )`,
    ],
  },
  {
    version: 155,
    name: 'Suivi d\'une demande par lien (v14.9)',
    statements: [
      'ALTER TABLE catalog_services ADD COLUMN IF NOT EXISTS follow_link TINYINT(1) NOT NULL DEFAULT 0',
      'ALTER TABLE tickets ADD COLUMN IF NOT EXISTS follow_version INT UNSIGNED DEFAULT NULL', // none: no link; raised: the links sent before stop
    ],
  },
  {
    version: 156,
    name: 'Lecture hors ligne permise par l\'espace (v15.0)', // utils/idleTimeout.js, dashboard/src/utils/offlineTickets.js
    statements: ['ALTER TABLE guild_config ADD COLUMN IF NOT EXISTS offline_reading_enabled TINYINT(1) NOT NULL DEFAULT 0'],
  },
  {
    version: 159,
    name: 'Raison et questionnaire de risque des changements, rôles d\'un incident (v15.4)', // utils/changes.js, utils/incidents.js
    statements: [
      'ALTER TABLE changes ADD COLUMN IF NOT EXISTS reason TEXT DEFAULT NULL, ADD COLUMN IF NOT EXISTS risk_answers JSON DEFAULT NULL',
      `CREATE TABLE IF NOT EXISTS incident_roles (
        incident_id INT NOT NULL,
        role        VARCHAR(16) NOT NULL,
        user_id     VARCHAR(32) NOT NULL,
        PRIMARY KEY (incident_id, role),
        CONSTRAINT fk_irole_incident FOREIGN KEY (incident_id) REFERENCES incidents(id) ON DELETE CASCADE
      )`,
    ],
  },
  {
    version: 161,
    name: 'Règles : brouillon et échecs (v16.0)', // utils/ruleEngine.js
    statements: [
      'ALTER TABLE ticket_rules ADD COLUMN IF NOT EXISTS draft MEDIUMTEXT DEFAULT NULL',
      'ALTER TABLE ticket_rules ADD COLUMN IF NOT EXISTS failures INT NOT NULL DEFAULT 0',
      'ALTER TABLE ticket_rules ADD COLUMN IF NOT EXISTS last_failure TEXT DEFAULT NULL',
    ],
  },
  {
    version: 162,
    name: 'Formulaires d\'ouverture : types et aide ; panels : liste déroulante et état publié (v16.2)', // utils/intakeForms.js, utils/panels.js
    statements: [
      'ALTER TABLE intake_form_fields ADD COLUMN IF NOT EXISTS type VARCHAR(20) DEFAULT NULL, ADD COLUMN IF NOT EXISTS help TEXT DEFAULT NULL',
      "ALTER TABLE ticket_panels ADD COLUMN IF NOT EXISTS display VARCHAR(10) NOT NULL DEFAULT 'buttons', ADD COLUMN IF NOT EXISTS placeholder VARCHAR(150) DEFAULT NULL, ADD COLUMN IF NOT EXISTS published_hash VARCHAR(64) DEFAULT NULL",
    ],
  },
  {
    version: 163,
    name: 'Champs des tickets : liste, choix multiple, date, case (v16.4)', // utils/ticketFields.js
    statements: ["ALTER TABLE ticket_fields MODIFY COLUMN type VARCHAR(20) NOT NULL DEFAULT 'text', ADD COLUMN IF NOT EXISTS choices TEXT DEFAULT NULL"],
  },
  {
    version: 164,
    name: 'Kanban : limite par colonne (v17)', // web/routes/tickets/board.js
    statements: ['ALTER TABLE guild_config ADD COLUMN IF NOT EXISTS board_limits TEXT DEFAULT NULL'],
  },
  {
    version: 165,
    name: 'Journal des automatisations (v18.3)', // utils/automationJournal.js
    statements: [
      `CREATE TABLE IF NOT EXISTS automation_runs (
        id BIGINT AUTO_INCREMENT PRIMARY KEY,
        kind VARCHAR(16) NOT NULL,
        ref_id INT DEFAULT NULL,
        name VARCHAR(120) DEFAULT NULL,
        ticket_id INT DEFAULT NULL,
        flow_id INT DEFAULT NULL,
        result VARCHAR(10) NOT NULL,
        detail JSON DEFAULT NULL,
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        KEY idx_ar_ref (kind, ref_id),
        KEY idx_ar_created (created_at),
        KEY idx_ar_flow (flow_id),
        CONSTRAINT fk_ar_ticket FOREIGN KEY (ticket_id) REFERENCES tickets(id) ON DELETE CASCADE
      )`,
    ],
  },
  {
    version: 170,
    name: 'Historique des escalades SLA (v19.0)', // utils/slaBoard.js
    statements: [
      `CREATE TABLE IF NOT EXISTS sla_escalation_log (
        id INT AUTO_INCREMENT PRIMARY KEY,
        ticket_id INT NOT NULL,
        policy_id INT DEFAULT NULL,
        team_id INT DEFAULT NULL,
        objective VARCHAR(8) NOT NULL,
        percent SMALLINT NOT NULL,
        result VARCHAR(10) NOT NULL DEFAULT 'done',
        done JSON DEFAULT NULL,
        at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        KEY idx_sel_at (at),
        KEY idx_sel_policy (policy_id, at),
        CONSTRAINT fk_sel_ticket FOREIGN KEY (ticket_id) REFERENCES tickets(id) ON DELETE CASCADE
      )`,
      // What the journal of the automations still holds (30 days)
      `INSERT INTO sla_escalation_log (ticket_id, policy_id, team_id, objective, percent, result, done, at)
        SELECT r.ticket_id, IF(r.kind = 'sla', r.ref_id, NULL), IF(r.kind = 'ola', r.ref_id, NULL), JSON_VALUE(r.detail, '$.objective'), JSON_VALUE(r.detail, '$.percent'), r.result, COALESCE(JSON_QUERY(r.detail, '$.done'), '[]'), r.created_at
        FROM automation_runs r WHERE r.kind IN ('sla', 'ola') AND r.ticket_id IS NOT NULL AND JSON_VALUE(r.detail, '$.objective') IS NOT NULL AND JSON_VALUE(r.detail, '$.percent') IS NOT NULL
          AND NOT EXISTS (SELECT 1 FROM sla_escalation_log) ORDER BY r.id`,
    ],
  },
  {
    version: 171,
    name: 'Rapports enregistrés (v19.1)', // utils/savedReports.js
    statements: [
      `CREATE TABLE IF NOT EXISTS saved_reports (
        id INT AUTO_INCREMENT PRIMARY KEY,
        owner_id VARCHAR(32) NOT NULL,
        name VARCHAR(80) NOT NULL,
        shared TINYINT(1) NOT NULL DEFAULT 0,
        options JSON NOT NULL,
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        KEY idx_svr_owner (owner_id)
      )`,
    ],
  },
  {
    version: 172,
    name: 'Rapports programmés : contenu au choix et historique des envois (v19.1)', // utils/scheduledReports.js, reportSendings.js
    statements: [
      // breakdown: what was sent before
      "ALTER TABLE scheduled_reports ADD COLUMN IF NOT EXISTS content VARCHAR(10) NOT NULL DEFAULT 'breakdown'",
      'ALTER TABLE scheduled_reports ADD COLUMN IF NOT EXISTS options JSON DEFAULT NULL',
      `CREATE TABLE IF NOT EXISTS report_sendings (
        id INT AUTO_INCREMENT PRIMARY KEY,
        kind VARCHAR(10) NOT NULL,
        ref_id INT DEFAULT NULL,
        name VARCHAR(120) DEFAULT NULL,
        owner_id VARCHAR(32) DEFAULT NULL,
        mode VARCHAR(8) NOT NULL DEFAULT 'auto',
        format VARCHAR(4) DEFAULT NULL,
        recipients JSON DEFAULT NULL,
        total INT DEFAULT NULL,
        result VARCHAR(8) NOT NULL,
        reason VARCHAR(16) DEFAULT NULL,
        at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        KEY idx_rs_at (at),
        KEY idx_rs_ref (kind, ref_id, id)
      )`,
    ],
  },
  {
    version: 174,
    name: 'Catalogue : accord, tâches, délai, brouillon et versions d\'un service (v19.2)', // utils/catalog.js, utils/catalogAdmin.js
    statements: [
      `ALTER TABLE catalog_services
        ADD COLUMN IF NOT EXISTS approver_id VARCHAR(32) DEFAULT NULL,
        ADD COLUMN IF NOT EXISTS task_template_id INT DEFAULT NULL,
        ADD COLUMN IF NOT EXISTS sla_policy_id INT DEFAULT NULL,
        ADD COLUMN IF NOT EXISTS delay_days INT DEFAULT NULL,
        ADD COLUMN IF NOT EXISTS draft JSON DEFAULT NULL,
        ADD COLUMN IF NOT EXISTS draft_at DATETIME DEFAULT NULL,
        ADD COLUMN IF NOT EXISTS draft_by VARCHAR(100) DEFAULT NULL,
        ADD COLUMN IF NOT EXISTS published_at DATETIME DEFAULT NULL`,
      // The services of before were all offered, or have been: none is a draft
      'UPDATE catalog_services SET published_at = created_at WHERE published_at IS NULL',
      `CREATE TABLE IF NOT EXISTS catalog_service_versions (
        id INT AUTO_INCREMENT PRIMARY KEY,
        service_id INT NOT NULL,
        data JSON NOT NULL,
        created_by_tag VARCHAR(100) DEFAULT NULL,
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        KEY idx_csv_service (service_id, id)
      )`,
      'CREATE INDEX IF NOT EXISTS idx_tickets_service ON tickets (catalog_service_id, created_at)',
      // The tasks of a service wait for its agreement
      'ALTER TABLE ticket_approvals ADD COLUMN IF NOT EXISTS task_template_id INT DEFAULT NULL',
    ],
  },
  {
    version: 175,
    name: 'Base de connaissances : brouillon d\'un article publié, auteur et note de chaque version, avis et recherches à traiter, lectures (v19.3)',
    statements: [
      'ALTER TABLE faq_entries ADD COLUMN IF NOT EXISTS draft MEDIUMTEXT DEFAULT NULL, ADD COLUMN IF NOT EXISTS draft_at DATETIME DEFAULT NULL, ADD COLUMN IF NOT EXISTS draft_by_tag VARCHAR(100) DEFAULT NULL',
      // The text in place: who wrote it, when, what they said of it; a version keeps the same of its own text
      'ALTER TABLE faq_entries ADD COLUMN IF NOT EXISTS text_by_tag VARCHAR(100) DEFAULT NULL, ADD COLUMN IF NOT EXISTS text_at DATETIME DEFAULT NULL, ADD COLUMN IF NOT EXISTS text_note VARCHAR(200) DEFAULT NULL, ADD COLUMN IF NOT EXISTS text_origin VARCHAR(10) DEFAULT NULL',
      'ALTER TABLE faq_revisions ADD COLUMN IF NOT EXISTS written_by_tag VARCHAR(100) DEFAULT NULL, ADD COLUMN IF NOT EXISTS written_at DATETIME DEFAULT NULL, ADD COLUMN IF NOT EXISTS note VARCHAR(200) DEFAULT NULL, ADD COLUMN IF NOT EXISTS origin VARCHAR(10) DEFAULT NULL',
      'ALTER TABLE faq_feedback ADD COLUMN IF NOT EXISTS handled_at DATETIME DEFAULT NULL, ADD COLUMN IF NOT EXISTS handled_by_tag VARCHAR(100) DEFAULT NULL',
      "ALTER TABLE kb_searches ADD COLUMN IF NOT EXISTS state VARCHAR(10) NOT NULL DEFAULT 'open', ADD COLUMN IF NOT EXISTS state_at DATETIME DEFAULT NULL, ADD COLUMN IF NOT EXISTS state_by_tag VARCHAR(100) DEFAULT NULL, ADD COLUMN IF NOT EXISTS state_misses INT NOT NULL DEFAULT 0, ADD COLUMN IF NOT EXISTS faq_id INT DEFAULT NULL",
      // How many times an article is read, day by day: a number, never who
      `CREATE TABLE IF NOT EXISTS faq_reads (
        faq_id INT NOT NULL,
        day    DATE NOT NULL,
        n      INT NOT NULL DEFAULT 0,
        PRIMARY KEY (faq_id, day)
      )`,
    ],
  },
  {
    version: 178,
    name: 'Parc : réparations, sortie, éléments à traiter (v19.4)', // utils/assetLife.js, utils/assetAttention.js
    statements: [
      `ALTER TABLE assets ADD COLUMN IF NOT EXISTS status_since DATETIME DEFAULT NULL, ADD COLUMN IF NOT EXISTS retired_on DATE DEFAULT NULL,
        ADD COLUMN IF NOT EXISTS retired_reason VARCHAR(12) DEFAULT NULL, ADD COLUMN IF NOT EXISTS retired_note VARCHAR(300) DEFAULT NULL`,
      // Since when each element has its status, from its history (« updated_at » does not move)
      `UPDATE assets a SET a.updated_at = a.updated_at, a.status_since = (SELECT MAX(h.created_at) FROM asset_history h WHERE h.asset_id = a.id AND (h.changes LIKE '%"statut"%' OR h.changes LIKE '%"prêt"%' OR h.changes LIKE '%"created"%'))
        WHERE a.status_since IS NULL`,
      "UPDATE assets SET updated_at = updated_at, retired_on = DATE(status_since) WHERE status = 'retired' AND retired_on IS NULL",
      'ALTER TABLE asset_history ADD COLUMN IF NOT EXISTS previous JSON DEFAULT NULL',
      "ALTER TABLE asset_types ADD COLUMN IF NOT EXISTS owner_rule VARCHAR(8) NOT NULL DEFAULT 'any'",
      `CREATE TABLE IF NOT EXISTS asset_repairs (
        id           INT AUTO_INCREMENT PRIMARY KEY,
        asset_id     INT NOT NULL,
        reason       VARCHAR(300) NOT NULL,
        provider     VARCHAR(120) DEFAULT NULL,
        reference    VARCHAR(100) DEFAULT NULL,
        ticket_id    INT DEFAULT NULL,
        sent_on      DATE NOT NULL,
        expected_on  DATE DEFAULT NULL,
        returned_on  DATE DEFAULT NULL,
        outcome      VARCHAR(8) DEFAULT NULL,
        cost         DECIMAL(12,2) DEFAULT NULL,
        note         VARCHAR(500) DEFAULT NULL,
        actor_tag    VARCHAR(100) NOT NULL,
        created_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_repair_asset (asset_id, returned_on),
        CONSTRAINT fk_repair_asset FOREIGN KEY (asset_id) REFERENCES assets(id) ON DELETE CASCADE,
        CONSTRAINT fk_repair_ticket FOREIGN KEY (ticket_id) REFERENCES tickets(id) ON DELETE SET NULL
      )`,
      `CREATE TABLE IF NOT EXISTS asset_set_aside (
        kind       VARCHAR(12) NOT NULL,
        ref        INT NOT NULL,
        value      VARCHAR(100) NOT NULL DEFAULT '',
        until_on   DATE DEFAULT NULL,
        actor_tag  VARCHAR(100) NOT NULL,
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (kind, ref)
      )`,
    ],
  },
  {
    version: 179,
    name: 'Parc : imports et lectures des sources gardés (v19.4)', // utils/assetImport.js, utils/assetSources.js
    statements: [
      `CREATE TABLE IF NOT EXISTS asset_imports (
        id         INT AUTO_INCREMENT PRIMARY KEY,
        file_name  VARCHAR(150) DEFAULT NULL,
        actor_tag  VARCHAR(100) NOT NULL,
        created    INT NOT NULL DEFAULT 0,
        updated    INT NOT NULL DEFAULT 0,
        unchanged  INT NOT NULL DEFAULT 0,
        errors     INT NOT NULL DEFAULT 0,
        undone_at  DATETIME DEFAULT NULL,
        undone_by  VARCHAR(100) DEFAULT NULL,
        removed    INT NOT NULL DEFAULT 0,
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
      )`,
      // history_id: the last line of the element's history when the import was done with it
      `CREATE TABLE IF NOT EXISTS asset_import_items (
        import_id  INT NOT NULL,
        asset_id   INT NOT NULL,
        created    TINYINT(1) NOT NULL DEFAULT 0,
        history_id INT DEFAULT NULL,
        PRIMARY KEY (import_id, asset_id),
        INDEX idx_import_asset (asset_id),
        CONSTRAINT fk_import_item FOREIGN KEY (import_id) REFERENCES asset_imports(id) ON DELETE CASCADE,
        CONSTRAINT fk_import_asset FOREIGN KEY (asset_id) REFERENCES assets(id) ON DELETE CASCADE
      )`,
      `CREATE TABLE IF NOT EXISTS asset_source_runs (
        id          INT AUTO_INCREMENT PRIMARY KEY,
        source_id   INT NOT NULL,
        result      JSON DEFAULT NULL,
        error       VARCHAR(250) DEFAULT NULL,
        finished_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_source_run (source_id, id),
        CONSTRAINT fk_source_run FOREIGN KEY (source_id) REFERENCES asset_sources(id) ON DELETE CASCADE
      )`,
    ],
  },
  {
    version: 182,
    name: 'Incidents reliés aux problèmes et aux changements (v19.5)', // utils/serviceLinks.js
    statements: [
      // kind: problem (its cause) | cause (a change that made it) | fix (a change that repairs it)
      `CREATE TABLE IF NOT EXISTS incident_links (
        incident_id INT NOT NULL,
        kind        VARCHAR(8) NOT NULL,
        target_id   INT NOT NULL,
        linked_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (incident_id, kind, target_id),
        INDEX idx_il_target (kind, target_id),
        CONSTRAINT fk_il_incident FOREIGN KEY (incident_id) REFERENCES incidents(id) ON DELETE CASCADE
      )`,
    ],
  },
  {
    version: 183,
    name: 'Services : délais après lesquels un incident ou un problème attend une action (v19.5)', // utils/serviceOverview.js
    statements: [
      'ALTER TABLE guild_config ADD COLUMN IF NOT EXISTS incident_silence_minutes INT NOT NULL DEFAULT 60',
      'ALTER TABLE guild_config ADD COLUMN IF NOT EXISTS problem_cause_days INT NOT NULL DEFAULT 7',
    ],
  },
  {
    version: 184,
    name: 'Services : modèles de l\'espace pour les incidents, problèmes, changements et mises en production (v19.5)', // utils/serviceTemplates.js
    statements: [
      `CREATE TABLE IF NOT EXISTS service_templates (
        id             INT AUTO_INCREMENT PRIMARY KEY,
        kind           VARCHAR(8) NOT NULL,
        name           VARCHAR(120) NOT NULL,
        data           JSON NOT NULL,
        created_by_tag VARCHAR(100) DEFAULT NULL,
        created_at     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_st_kind (kind)
      )`,
    ],
  },
  {
    version: 190,
    name: 'Contacts : fiches qui ne sont pas des doublons (v20.1)', // utils/clientCare.js
    statements: [
      `CREATE TABLE IF NOT EXISTS contact_not_duplicates (
        contact_a  INT NOT NULL,
        contact_b  INT NOT NULL,
        by_id      VARCHAR(32) DEFAULT NULL,
        by_tag     VARCHAR(100) DEFAULT NULL,
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (contact_a, contact_b),
        KEY idx_cnd_b (contact_b),
        CONSTRAINT fk_cnd_a FOREIGN KEY (contact_a) REFERENCES contacts(id) ON DELETE CASCADE,
        CONSTRAINT fk_cnd_b FOREIGN KEY (contact_b) REFERENCES contacts(id) ON DELETE CASCADE
      )`,
    ],
  },
  {
    version: 194,
    name: 'Journal des échanges avec les autres outils (v20.3)', // utils/exchanges.js
    statements: [
      `CREATE TABLE IF NOT EXISTS integration_exchanges (
        id BIGINT AUTO_INCREMENT PRIMARY KEY,
        connector VARCHAR(16) NOT NULL,
        ref_id INT DEFAULT NULL,
        direction CHAR(3) NOT NULL,
        what VARCHAR(16) NOT NULL,
        result VARCHAR(10) NOT NULL,
        reason VARCHAR(16) DEFAULT NULL,
        ticket_id INT DEFAULT NULL,
        times INT NOT NULL DEFAULT 1,
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        last_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        KEY idx_ie_connector (connector, ref_id, id),
        KEY idx_ie_last (last_at),
        CONSTRAINT fk_ie_ticket FOREIGN KEY (ticket_id) REFERENCES tickets(id) ON DELETE SET NULL
      )`,
    ],
  },
  {
    version: 195,
    name: 'Sauvegardes relues',
    statements: [
      `ALTER TABLE backup_runs ADD COLUMN IF NOT EXISTS checked_at DATETIME DEFAULT NULL, ADD COLUMN IF NOT EXISTS check_ok TINYINT(1) DEFAULT NULL,
        ADD COLUMN IF NOT EXISTS check_rows INT DEFAULT NULL, ADD COLUMN IF NOT EXISTS check_files INT DEFAULT NULL, ADD COLUMN IF NOT EXISTS check_error VARCHAR(500) DEFAULT NULL`,
      `ALTER TABLE backup_schedule ADD COLUMN IF NOT EXISTS verify_monthly TINYINT(1) NOT NULL DEFAULT 0`,
    ],
  },
  {
    version: 196,
    name: 'Imports faits',
    statements: [
      `CREATE TABLE IF NOT EXISTS import_runs (
        id            INT AUTO_INCREMENT PRIMARY KEY,
        source        VARCHAR(20) NOT NULL,
        kind          VARCHAR(20) NOT NULL,
        format        VARCHAR(10) DEFAULT NULL,
        with_update   TINYINT(1) NOT NULL DEFAULT 0,
        by_id         VARCHAR(80) DEFAULT NULL,
        by_tag        VARCHAR(100) DEFAULT NULL,
        started_at    DATETIME NOT NULL,
        finished_at   DATETIME DEFAULT NULL,
        rows_read     INT NOT NULL DEFAULT 0,
        created       INT NOT NULL DEFAULT 0,
        updated       INT NOT NULL DEFAULT 0,
        skipped       INT NOT NULL DEFAULT 0,
        refused       INT NOT NULL DEFAULT 0,
        refused_lines TEXT DEFAULT NULL,
        error         VARCHAR(200) DEFAULT NULL
      )`,
    ],
  },
  {
    version: 197,
    name: 'Mise en route : étapes qui ne concernent pas l\'espace',
    statements: [
      `CREATE TABLE IF NOT EXISTS setup_skipped (
        item       VARCHAR(30) PRIMARY KEY,
        by_tag     VARCHAR(100) DEFAULT NULL,
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
      )`,
    ],
  },
  {
    version: 200,
    name: 'Mon activité : objectif du mois choisi par la personne, index des messages par auteur',
    statements: [
      'ALTER TABLE dashboard_users ADD COLUMN IF NOT EXISTS monthly_target SMALLINT UNSIGNED DEFAULT NULL',
      // One's own figures read the messages of one person over a period, never those of the whole space
      'ALTER TABLE ticket_notes ADD INDEX IF NOT EXISTS idx_tn_author (author_id, created_at)',
    ],
  },
  {
    version: 201,
    name: 'Recherche : dernières recherches de chaque personne',
    statements: [
      `CREATE TABLE IF NOT EXISTS recent_searches (
        user_id VARCHAR(32)  NOT NULL,
        q       VARCHAR(100) NOT NULL,
        used_at DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        PRIMARY KEY (user_id, q), INDEX idx_rs_used (used_at)
      )`,
    ],
  },
  {
    version: 206,
    name: 'Appels du même numéro',
    statements: ['ALTER TABLE calls ADD INDEX IF NOT EXISTS idx_call_phone (phone)'],
  },
  {
    // v21.3 (utils/newsletters.js): a message to the team, and one row per person it goes to
    version: 207,
    name: 'Messages à l\'équipe : programmation, historique et destinataires',
    statements: [
      `CREATE TABLE IF NOT EXISTS newsletters (
        id               INT AUTO_INCREMENT PRIMARY KEY,
        subject          VARCHAR(100) DEFAULT NULL,
        message          TEXT NOT NULL,
        status           VARCHAR(12) NOT NULL,
        send_at          DATETIME DEFAULT NULL,
        created_by_id    VARCHAR(80) NOT NULL,
        created_by_tag   VARCHAR(100) NOT NULL,
        created_at       DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        started_at       DATETIME DEFAULT NULL,
        finished_at      DATETIME DEFAULT NULL,
        cancelled_at     DATETIME DEFAULT NULL,
        cancelled_by_tag VARCHAR(100) DEFAULT NULL,
        INDEX idx_nl_status (status, send_at)
      ) ENGINE=InnoDB`,
      `CREATE TABLE IF NOT EXISTS newsletter_recipients (
        newsletter_id INT NOT NULL,
        user_id       VARCHAR(80) NOT NULL,
        username      VARCHAR(100) NOT NULL,
        status        VARCHAR(10) NOT NULL DEFAULT 'waiting',
        error         VARCHAR(20) DEFAULT NULL,
        attempts      INT NOT NULL DEFAULT 0,
        claimed_at    DATETIME DEFAULT NULL,
        done_at       DATETIME DEFAULT NULL,
        PRIMARY KEY (newsletter_id, user_id), INDEX idx_nr_status (newsletter_id, status),
        CONSTRAINT fk_nr_newsletter FOREIGN KEY (newsletter_id) REFERENCES newsletters(id) ON DELETE CASCADE
      ) ENGINE=InnoDB`,
    ],
  },
  {
    version: 212,
    name: 'Tableaux : description, écrans muraux et versions',
    statements: [
      `ALTER TABLE dashboards ADD COLUMN IF NOT EXISTS kind VARCHAR(8) NOT NULL DEFAULT 'board', ADD COLUMN IF NOT EXISTS description VARCHAR(200) DEFAULT NULL,
        ADD COLUMN IF NOT EXISTS settings JSON DEFAULT NULL, ADD COLUMN IF NOT EXISTS updated_at DATETIME DEFAULT NULL`,
      `CREATE TABLE IF NOT EXISTS dashboard_versions (
        id             INT AUTO_INCREMENT PRIMARY KEY,
        dashboard_id   INT NOT NULL,
        data           MEDIUMTEXT NOT NULL,
        created_by_tag VARCHAR(100) DEFAULT NULL,
        created_at     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        KEY idx_dv_board (dashboard_id, id),
        CONSTRAINT fk_dv_board FOREIGN KEY (dashboard_id) REFERENCES dashboards(id) ON DELETE CASCADE
      )`,
    ],
  },
  {
    version: 213,
    name: 'Historique des taux de coûts',
    statements: [
      `CREATE TABLE IF NOT EXISTS cost_rate_history (
        id         INT AUTO_INCREMENT PRIMARY KEY,
        settings   MEDIUMTEXT NOT NULL,
        changes    MEDIUMTEXT NOT NULL,
        by_id      VARCHAR(80) DEFAULT NULL,
        by_tag     VARCHAR(100) DEFAULT NULL,
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
      )`,
    ],
  },
  {
    // v22.1: what a message said before, and who wrote it (utils/outgoingEdit.js)
    version: 222,
    name: 'Versions des messages envoyés',
    statements: [
      `CREATE TABLE IF NOT EXISTS message_versions (
        id         INT AUTO_INCREMENT PRIMARY KEY,
        message_id VARCHAR(40) NOT NULL,
        actor_id   VARCHAR(80) DEFAULT NULL,
        actor_tag  VARCHAR(100) DEFAULT NULL,
        state      MEDIUMTEXT NOT NULL,
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        KEY idx_message (message_id, id)
      )`,
    ],
  },
  {
    version: 224,
    name: 'Satisfaction : versions de l\'enquête et suivi des notes',
    statements: [
      // The number of the survey in force: 0 until it is saved for the first time with its history
      'ALTER TABLE guild_config ADD COLUMN IF NOT EXISTS survey_version INT NOT NULL DEFAULT 0',
      // created_at NULL: the survey of before the history, whose date is not known
      `CREATE TABLE IF NOT EXISTS survey_versions (
        number     INT PRIMARY KEY,
        settings   MEDIUMTEXT NOT NULL,
        by_id      VARCHAR(80) DEFAULT NULL,
        by_tag     VARCHAR(100) DEFAULT NULL,
        created_at DATETIME DEFAULT NULL
      )`,
      // The questions a requester was sent stay theirs, whatever is changed afterwards
      'ALTER TABLE survey_requests ADD COLUMN IF NOT EXISTS version INT DEFAULT NULL',
      `CREATE TABLE IF NOT EXISTS rating_followups (
        rating_id    INT PRIMARY KEY,
        assignee_id  VARCHAR(80) DEFAULT NULL,
        assignee_tag VARCHAR(100) DEFAULT NULL,
        note         TEXT DEFAULT NULL,
        done_at      DATETIME DEFAULT NULL,
        done_by_tag  VARCHAR(100) DEFAULT NULL,
        rev          INT NOT NULL DEFAULT 0,
        updated_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        INDEX idx_rf_assignee (assignee_id),
        CONSTRAINT fk_rf_rating FOREIGN KEY (rating_id) REFERENCES ticket_ratings(id) ON DELETE CASCADE
      )`,
      'CREATE INDEX IF NOT EXISTS idx_tr_rated ON ticket_ratings (rated_at)',
    ],
  },
  {
    version: 226,
    name: 'Planning : une occurrence à part, heures à couvrir, historique (v22.3)',
    statements: [
      // tz: a slot repeated each week keeps its wall-clock time there (NULL: exactly 7 days apart, as before v22.3)
      'ALTER TABLE planning_slots ADD COLUMN IF NOT EXISTS tz VARCHAR(64) DEFAULT NULL',
      'ALTER TABLE planning_slots ADD COLUMN IF NOT EXISTS version INT NOT NULL DEFAULT 1',
      'ALTER TABLE planning_slots ADD COLUMN IF NOT EXISTS batch VARCHAR(24) DEFAULT NULL',
      'ALTER TABLE shared_plannings ADD COLUMN IF NOT EXISTS cover VARCHAR(10) NOT NULL DEFAULT \'none\'',
      'ALTER TABLE shared_plannings ADD COLUMN IF NOT EXISTS calendar_id INT DEFAULT NULL',
      'ALTER TABLE shared_plannings ADD COLUMN IF NOT EXISTS max_hours SMALLINT NOT NULL DEFAULT 40',
      'ALTER TABLE shared_plannings ADD COLUMN IF NOT EXISTS version INT NOT NULL DEFAULT 1',
      // One occurrence of a repeated slot: skipped, or with its own values
      `CREATE TABLE IF NOT EXISTS planning_slot_exceptions (
        slot_id    INT NOT NULL,
        occurrence INT NOT NULL,
        skipped    TINYINT(1) NOT NULL DEFAULT 0,
        title      VARCHAR(120) DEFAULT NULL,
        user_id    VARCHAR(32) DEFAULT NULL,
        skill_id   INT DEFAULT NULL,
        starts_at  DATETIME DEFAULT NULL,
        ends_at    DATETIME DEFAULT NULL,
        PRIMARY KEY (slot_id, occurrence),
        INDEX idx_pse_user (user_id),
        CONSTRAINT fk_pse_slot FOREIGN KEY (slot_id) REFERENCES planning_slots(id) ON DELETE CASCADE
      )`,
      `CREATE TABLE IF NOT EXISTS planning_events (
        id          INT AUTO_INCREMENT PRIMARY KEY,
        planning_id INT NOT NULL,
        slot_id     INT DEFAULT NULL,
        kind        VARCHAR(20) NOT NULL,
        detail      TEXT DEFAULT NULL,
        by_id       VARCHAR(80) DEFAULT NULL,
        by_tag      VARCHAR(100) DEFAULT NULL,
        created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        KEY idx_ple_planning (planning_id, id), KEY idx_ple_slot (slot_id),
        CONSTRAINT fk_ple_planning FOREIGN KEY (planning_id) REFERENCES shared_plannings(id) ON DELETE CASCADE
      )`,
    ],
  },
  {
    version: 227,
    name: 'Semaines types des plannings communs (v22.3)',
    statements: [
      `CREATE TABLE IF NOT EXISTS planning_weeks (
        id          INT AUTO_INCREMENT PRIMARY KEY,
        planning_id INT NOT NULL,
        name        VARCHAR(80) NOT NULL,
        slots       MEDIUMTEXT NOT NULL,
        version     INT NOT NULL DEFAULT 1,
        updated_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        KEY idx_plw_planning (planning_id),
        CONSTRAINT fk_plw_planning FOREIGN KEY (planning_id) REFERENCES shared_plannings(id) ON DELETE CASCADE
      )`,
    ],
  },
  {
    version: 230,
    name: 'pages vues par les clients : pourquoi un lien ne marche plus (utils/closedLinks.js)',
    statements: [
      `CREATE TABLE IF NOT EXISTS closed_links (
        token_hash   CHAR(64) PRIMARY KEY,
        kind         VARCHAR(20) NOT NULL,
        reason       VARCHAR(20) NOT NULL,
        attempt_hash CHAR(64) DEFAULT NULL,
        created_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_cl_created (created_at)
      )`,
    ],
  },
  {
    version: 231,
    name: 'Discord pour l\'équipe : la carte du ticket (utils/ticketCard.js)',
    statements: ['ALTER TABLE tickets ADD COLUMN IF NOT EXISTS card_message_id VARCHAR(20) DEFAULT NULL'],
  },
  {
    version: 232,
    name: 'Discord pour l\'équipe : les boutons montrés, NULL = tous (utils/ticketCard.js)',
    statements: ['ALTER TABLE guild_config ADD COLUMN IF NOT EXISTS ticket_buttons TEXT DEFAULT NULL'],
  },
  {
    version: 235,
    name: 'Chat du site : apparence du widget, horaires, conversation retrouvée, réponses lues (utils/liveChat.js)',
    statements: [
      `ALTER TABLE guild_config ADD COLUMN IF NOT EXISTS widget_look TEXT DEFAULT NULL, ADD COLUMN IF NOT EXISTS widget_chat_calendar_id INT DEFAULT NULL,
        ADD COLUMN IF NOT EXISTS widget_chat_keep_hours SMALLINT NOT NULL DEFAULT 24`,
      `ALTER TABLE chat_sessions ADD COLUMN IF NOT EXISTS read_note_id INT NOT NULL DEFAULT 0, ADD COLUMN IF NOT EXISTS mailed_note_id INT NOT NULL DEFAULT 0,
        ADD INDEX IF NOT EXISTS idx_chat_seen (last_seen_at)`,
      // What was said before is not sent again
      'UPDATE chat_sessions SET mailed_note_id = (SELECT COALESCE(MAX(id), 0) FROM ticket_notes)',
      // The people who are available learn that a visitor waits; removed or changed in Réglages → Notifications
      `INSERT INTO notification_rules (event, recipients, channels) SELECT 'chat_waiting', '["available"]', '["dashboard"]' FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM notification_rules WHERE event = 'chat_waiting')`,
    ],
  },
  {
    version: 237,
    name: 'Page de statut : groupes, états tenus par un incident, maintenances programmées (utils/statusMaintenance.js)',
    statements: [
      // base_status: the state set by hand; status: what is shown, the worst of it, the published incidents and the maintenances
      'ALTER TABLE status_components ADD COLUMN IF NOT EXISTS group_name VARCHAR(80) DEFAULT NULL, ADD COLUMN IF NOT EXISTS base_status VARCHAR(16) DEFAULT NULL',
      'UPDATE status_components SET base_status = status WHERE base_status IS NULL',
      'ALTER TABLE status_component_events ADD COLUMN IF NOT EXISTS source VARCHAR(12) DEFAULT NULL, ADD COLUMN IF NOT EXISTS source_id INT DEFAULT NULL, ADD COLUMN IF NOT EXISTS by_tag VARCHAR(100) DEFAULT NULL, ADD INDEX IF NOT EXISTS idx_sce_at (at)',
      `CREATE TABLE IF NOT EXISTS status_component_holds (
        component_id INT NOT NULL,
        incident_id  INT NOT NULL,
        status       VARCHAR(16) NOT NULL,
        PRIMARY KEY (component_id, incident_id),
        CONSTRAINT fk_sch_comp FOREIGN KEY (component_id) REFERENCES status_components(id) ON DELETE CASCADE,
        CONSTRAINT fk_sch_inc FOREIGN KEY (incident_id) REFERENCES incidents(id) ON DELETE CASCADE
      )`,
      `CREATE TABLE IF NOT EXISTS status_maintenances (
        id             INT AUTO_INCREMENT PRIMARY KEY,
        title          VARCHAR(120) NOT NULL,
        message        TEXT DEFAULT NULL,
        starts_at      DATETIME NOT NULL,
        ends_at        DATETIME NOT NULL,
        status         VARCHAR(10) NOT NULL DEFAULT 'draft',
        component_ids  TEXT DEFAULT NULL,
        change_id      INT DEFAULT NULL,
        tell           TINYINT(1) NOT NULL DEFAULT 1,
        remind_minutes INT DEFAULT NULL,
        reminded_at    DATETIME DEFAULT NULL,
        started_at     DATETIME DEFAULT NULL,
        ended_at       DATETIME DEFAULT NULL,
        end_message    TEXT DEFAULT NULL,
        version        INT NOT NULL DEFAULT 1,
        created_by_tag VARCHAR(100) DEFAULT NULL,
        created_at     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_sm_status (status, starts_at)
      )`,
      `CREATE TABLE IF NOT EXISTS status_maintenance_events (
        id             INT AUTO_INCREMENT PRIMARY KEY,
        maintenance_id INT NOT NULL,
        kind           VARCHAR(12) NOT NULL,
        detail         TEXT DEFAULT NULL,
        by_tag         VARCHAR(100) DEFAULT NULL,
        at             DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_sme_at (at),
        CONSTRAINT fk_sme_m FOREIGN KEY (maintenance_id) REFERENCES status_maintenances(id) ON DELETE CASCADE
      )`,
    ],
  },
  {
    version: 238,
    name: 'Page de statut : composants suivis par un abonné, file des envois (utils/statusNotices.js)',
    statements: [
      // null: everything, as every subscription before
      'ALTER TABLE status_subscribers ADD COLUMN IF NOT EXISTS component_ids TEXT DEFAULT NULL',
      `CREATE TABLE IF NOT EXISTS status_notices (
        id         INT AUTO_INCREMENT PRIMARY KEY,
        kind       VARCHAR(12) NOT NULL,
        source     VARCHAR(12) DEFAULT NULL,
        source_id  INT DEFAULT NULL,
        dedupe     VARCHAR(80) DEFAULT NULL,
        vars       TEXT NOT NULL,
        recipients INT NOT NULL DEFAULT 0,
        by_tag     VARCHAR(100) DEFAULT NULL,
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        UNIQUE KEY uq_sn_dedupe (dedupe), INDEX idx_sn_created (created_at)
      )`,
      `CREATE TABLE IF NOT EXISTS status_deliveries (
        id            INT AUTO_INCREMENT PRIMARY KEY,
        notice_id     INT NOT NULL,
        subscriber_id INT NOT NULL,
        state         VARCHAR(8) NOT NULL DEFAULT 'queued',
        tries         TINYINT NOT NULL DEFAULT 0,
        next_at       DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        claimed_at    DATETIME DEFAULT NULL,
        done_at       DATETIME DEFAULT NULL,
        UNIQUE KEY uq_sd (notice_id, subscriber_id), INDEX idx_sd_state (state, next_at),
        CONSTRAINT fk_sd_notice FOREIGN KEY (notice_id) REFERENCES status_notices(id) ON DELETE CASCADE,
        CONSTRAINT fk_sd_sub FOREIGN KEY (subscriber_id) REFERENCES status_subscribers(id) ON DELETE CASCADE
      )`,
    ],
  },
  {
    version: 239,
    name: 'Tâches qui en attendent une autre (v23.4)',
    statements: [
      // after_id: the task it waits for; after_days: due that many days after its end; ready_told_at: its person was told
      `ALTER TABLE ticket_tasks ADD COLUMN IF NOT EXISTS after_id INT DEFAULT NULL, ADD COLUMN IF NOT EXISTS after_days SMALLINT DEFAULT NULL,
        ADD COLUMN IF NOT EXISTS ready_told_at DATETIME DEFAULT NULL, ADD COLUMN IF NOT EXISTS version INT NOT NULL DEFAULT 1, ADD INDEX IF NOT EXISTS idx_tk_after (after_id), ADD INDEX IF NOT EXISTS idx_tk_state (state, due_at)`,
      'ALTER TABLE task_templates ADD COLUMN IF NOT EXISTS version INT NOT NULL DEFAULT 1',
    ],
  },
  {
    version: 240,
    name: 'Contrats : version et historique (v23.4)',
    statements: [
      'ALTER TABLE contracts ADD COLUMN IF NOT EXISTS version INT NOT NULL DEFAULT 1',
      'CREATE INDEX IF NOT EXISTS idx_contract_renewal ON contracts (renewal_of)',
      `CREATE TABLE IF NOT EXISTS contract_events (
        id          INT AUTO_INCREMENT PRIMARY KEY,
        contract_id INT NOT NULL,
        kind        VARCHAR(20) NOT NULL,
        detail      TEXT DEFAULT NULL,
        by_id       VARCHAR(80) DEFAULT NULL,
        by_tag      VARCHAR(100) DEFAULT NULL,
        created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        KEY idx_cte_contract (contract_id, id),
        CONSTRAINT fk_cte_contract FOREIGN KEY (contract_id) REFERENCES contracts(id) ON DELETE CASCADE
      )`,
    ],
  },
  {
    version: 241,
    name: 'Données personnelles : demandes des personnes (v23.5)',
    statements: [
      'ALTER TABLE guild_config ADD COLUMN IF NOT EXISTS privacy_settings LONGTEXT DEFAULT NULL',
      `CREATE TABLE IF NOT EXISTS privacy_requests (
        id               INT AUTO_INCREMENT PRIMARY KEY,
        kind             VARCHAR(20) NOT NULL,
        origin           VARCHAR(10) NOT NULL DEFAULT 'manual',
        received_on      DATE NOT NULL,
        due_on           DATE NOT NULL,
        extended_months  TINYINT DEFAULT NULL,
        extension_reason VARCHAR(1000) DEFAULT NULL,
        extended_at      DATETIME DEFAULT NULL,
        subject_id       VARCHAR(80) DEFAULT NULL,
        subject_name     VARCHAR(150) DEFAULT NULL,
        subject_ref      CHAR(16) DEFAULT NULL,
        ticket_id        INT DEFAULT NULL,
        message          TEXT DEFAULT NULL,
        identity_at      DATETIME DEFAULT NULL,
        identity_how     VARCHAR(500) DEFAULT NULL,
        identity_by_id   VARCHAR(80) DEFAULT NULL,
        identity_by_tag  VARCHAR(100) DEFAULT NULL,
        handled_at       DATETIME DEFAULT NULL,
        handled_note     TEXT DEFAULT NULL,
        assignee_id      VARCHAR(80) DEFAULT NULL,
        state            VARCHAR(12) NOT NULL DEFAULT 'open',
        answer           TEXT DEFAULT NULL,
        answer_channel   VARCHAR(12) DEFAULT NULL,
        answered_on      DATE DEFAULT NULL,
        proof            VARCHAR(500) DEFAULT NULL,
        closed_at        DATETIME DEFAULT NULL,
        erased_at        DATETIME DEFAULT NULL,
        cleared_at       DATETIME DEFAULT NULL,
        alerted_at       DATETIME DEFAULT NULL,
        late_alerted_at  DATETIME DEFAULT NULL,
        version          INT NOT NULL DEFAULT 1,
        created_at       DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        KEY idx_pr_state (state, due_on),
        KEY idx_pr_subject (subject_id),
        CONSTRAINT fk_pr_ticket FOREIGN KEY (ticket_id) REFERENCES tickets(id) ON DELETE SET NULL
      )`,
      `CREATE TABLE IF NOT EXISTS privacy_request_events (
        id         INT AUTO_INCREMENT PRIMARY KEY,
        request_id INT NOT NULL,
        kind       VARCHAR(20) NOT NULL,
        detail     TEXT DEFAULT NULL,
        by_id      VARCHAR(80) DEFAULT NULL,
        by_tag     VARCHAR(100) DEFAULT NULL,
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        KEY idx_pre_request (request_id, id),
        CONSTRAINT fk_pre_request FOREIGN KEY (request_id) REFERENCES privacy_requests(id) ON DELETE CASCADE
      )`,
    ],
  },
  {
    version: 242,
    name: 'Registre des traitements : historique (v23.5)',
    statements: [
      `CREATE TABLE IF NOT EXISTS gdpr_register_events (
        id         INT AUTO_INCREMENT PRIMARY KEY,
        kind       VARCHAR(12) NOT NULL,
        detail     MEDIUMTEXT DEFAULT NULL,
        by_id      VARCHAR(80) DEFAULT NULL,
        by_tag     VARCHAR(100) DEFAULT NULL,
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
      )`,
    ],
  },
];

const LATEST_VERSION = MIGRATIONS[MIGRATIONS.length - 1].version;

// conn: mysql2 connection already switched to the guild database (USE)
async function runTenantMigrations(conn, guildId) {
  await conn.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
    version INT PRIMARY KEY, name VARCHAR(255) NOT NULL, applied_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP)`);
  const [[{ db }]] = await conn.query('SELECT DATABASE() AS db');
  const [[{ locked }]] = await conn.query('SELECT GET_LOCK(?, 60) AS locked', [`migrate:${db}`]);
  if (!locked) throw new Error(`Migration de ${db} déjà en cours ailleurs`);
  try {
    const [rows] = await conn.query('SELECT version FROM schema_migrations');
    const applied = new Set(rows.map(r => r.version));
    for (const m of MIGRATIONS) {
      if (applied.has(m.version)) continue;
      for (const sql of m.statements) {
        try {
          await conn.query(sql);
        } catch (err) {
          if (m.tolerant) continue;
          logger.error('Migration échouée', { guildId, version: m.version, err: err.message });
          throw new Error(`Migration ${m.version} échouée : ${err.message}`);
        }
      }
      await conn.query('INSERT INTO schema_migrations (version, name) VALUES (?, ?)', [m.version, m.name.slice(0, 255)]);
      logger.info('Migration appliquée', { guildId, version: m.version, name: m.name });
    }
  } finally {
    await conn.query('SELECT RELEASE_LOCK(?)', [`migrate:${db}`]);
  }
}

// Version of a guild database (query function from utils/tenantDb.js)
async function schemaVersion(db) {
  const [row] = await db('SELECT MAX(version) AS v FROM schema_migrations').catch(() => []);
  return row?.v ?? 0;
}

module.exports = { runTenantMigrations, schemaVersion, MIGRATIONS, LATEST_VERSION };

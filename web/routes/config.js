const express = require('express');
const router = express.Router();
const { parseJsonField } = require('../../utils/jsonField');
const { logAudit } = require('../../utils/gradePermissions');
const { foreignChannels, foreignRoles } = require('../../utils/discordGuard');
const { diffConfig, recordHistory, listHistory, restorePlan } = require('../../utils/configHistory');
const guard = require('../../utils/configGuard'); // two people on the same settings (v22.0)

const CHANNEL_FIELDS = ['ticketCategoryId', 'waitingCategoryId', 'inProgressCategoryId', 'threadParentChannelId', 'closeLogChannelId', 'claimLogChannelId', 'moveLogChannelId', 'addUserLogChannelId',
  'removeUserLogChannelId', 'weeklyReportChannelId', 'monthlyReportChannelId', 'spamAlertChannelId', 'escalationAlertChannelId', 'publicStatsChannelId', 'ecoWatchChannelId'];
const ROLE_FIELDS = ['supportRoleIds', 'chiefRoleIds'];
// Never written to the audit log in clear
// Never written to the history in clear (the logo: too large to keep every version)
const SECRET_FIELDS = new Set(['webhookSecret', 'portalLogo', 'portalFavicon']);

// Allowed fields and their DB column names (all stored in guild_config table)
const FIELD_MAP = {
  ticketPrefix:              'ticket_prefix',
  welcomeMessage:            'welcome_message',
  closeMessage:              'close_message',
  ticketSubjects:            'ticket_subjects',
  maxTicketsPerDay:          'max_tickets_per_day',
  inactiveWarningHours:      'inactive_warning_hours',
  inactiveHours:             'inactive_hours',
  replyRateLimitSeconds:     'reply_rate_limit_seconds',
  ticketCategoryId:          'ticket_category_id',
  waitingCategoryId:         'waiting_category_id',
  inProgressCategoryId:      'in_progress_category_id',
  ticketMode:                'ticket_mode',
  threadParentChannelId:     'thread_parent_channel_id',
  healthAlertsEnabled:       'health_alerts_enabled',
  idleTimeoutMinutes:        'idle_timeout_minutes',
  offlineReadingEnabled:     'offline_reading_enabled',
  idleTimeoutFounderMinutes: 'idle_timeout_founder_minutes',
  slaOpenHours:              'sla_open_hours',
  slaWaitingHours:           'sla_waiting_hours',
  slaInProgressHours:        'sla_in_progress_hours',
  supportRoleIds:            'support_role_ids',
  chiefRoleIds:              'chief_role_ids',
  supportGradeId:            'support_grade_id',
  chiefGradeId:              'chief_grade_id',
  closeLogChannelId:         'close_log_channel_id',
  claimLogChannelId:         'claim_log_channel_id',
  moveLogChannelId:          'move_log_channel_id',
  addUserLogChannelId:       'add_user_log_channel_id',
  removeUserLogChannelId:    'remove_user_log_channel_id',
  weeklyReportChannelId:     'weekly_report_channel_id',
  monthlyReportChannelId:    'monthly_report_channel_id',
  spamAlertChannelId:        'spam_alert_channel_id',
  escalationAlertChannelId:  'escalation_alert_channel_id',
  escalationAlertHours:      'escalation_alert_hours',
  escalationCloseHours:      'escalation_close_hours',
  botLanguage:               'bot_language',
  staffLanguage:             'staff_language',
  require2fa:                'require_2fa',
  memberReopenDays:          'member_reopen_days',
  notifyMemberStage:         'notify_member_stage',
  lowRatingThreshold:        'low_rating_threshold',
  memberPortalEnabled:       'member_portal_enabled',
  portalEmailOpen:           'portal_email_open',
  portalLogo:                'portal_logo',
  portalColor:               'portal_color',
  portalWelcome:             'portal_welcome',
  // v12 (ROADMAP 2.8): name, favicon, links, terms and privacy policy of the portal (utils/portalBranding.js)
  portalName:                'portal_name',
  portalFavicon:             'portal_favicon',
  portalLinks:               'portal_links',
  portalTermsText:           'portal_terms_text',
  portalTermsUrl:            'portal_terms_url',
  portalPrivacyText:         'portal_privacy_text',
  portalPrivacyUrl:          'portal_privacy_url',
  publicStatsChannelId:      'public_stats_channel_id',
  publicStatsTargetHours:    'public_stats_target_hours',
  webhookUrl:                'webhook_url',
  webhookSecret:             'webhook_secret',
  // Phase 1 — feature flags
  intakeFormEnabled:        'intake_form_enabled',
  staffReminderEnabled:     'staff_reminder_enabled',
  staffReminderHours:       'staff_reminder_hours',
  userInactiveEnabled:      'user_inactive_enabled',
  userInactiveWarnHours:    'user_inactive_warn_hours',
  userInactiveCloseHours:   'user_inactive_close_hours',
  internalNotesEnabled:     'internal_notes_enabled',
  monthlyGoalsEnabled:      'monthly_goals_enabled',
  leaderboardEnabled:       'leaderboard_enabled',
  webhooksEnabled:          'webhooks_enabled',
  webhookEvents:            'webhook_events',
  apiKeysEnabled:           'api_keys_enabled',
  // Phase 3
  subjectWelcomeMessages:   'subject_welcome_messages',
  subjectSla:               'subject_sla',
  ipAllowlist:              'ip_allowlist',
  // v5.1 — types of tickets (utils/ticketTypes.js)
  ticketTypesEnabled:       'ticket_types_enabled',
  ticketTypeLabels:         'ticket_type_labels',
  subjectTypes:             'subject_types',
  // v5.1 — resolution and closing (utils/resolution.js)
  resolutionEnabled:        'resolution_enabled',
  closeChildrenWithParent:  'close_children_with_parent',
  resolutionAutocloseDays:  'resolution_autoclose_days',
  secretMode:               'secret_mode', // v12 (utils/ticketSecrets.js)
  aiEnabled:                'ai_enabled', // v12 (utils/aiAssist.js)
  aiInstructions:           'ai_instructions',
  aiTranslate:              'ai_translate', // v12.4 (utils/aiTranslate.js)
  kbSemantic:               'kb_semantic', // v12 (utils/kbSemantic.js)
  messageColors:            'message_colors', // v12.1 (utils/messageColors.js)
  ticketButtons:            'ticket_buttons', // v23.0 (utils/ticketCard.js)
  // v5.1 — priority matrix (utils/priorityMatrix.js)
  priorityMatrixEnabled:    'priority_matrix_enabled',
  priorityMatrix:           'priority_matrix',
  calendarId:               'calendar_id',
  // OVH Eco stock watch (utils/ecoWatch.js)
  ecoWatchEnabled:          'eco_watch_enabled',
  ecoWatchChannelId:        'eco_watch_channel_id',
};

const SNOWFLAKE = v => v === null || v === '' || (typeof v === 'string' && /^\d{17,20}$/.test(v));
const SNOWFLAKE_ARRAY = v => Array.isArray(v) && v.every(id => typeof id === 'string' && /^\d{17,20}$/.test(id));

const VALIDATORS = {
  ticketPrefix:             v => typeof v === 'string' && v.length >= 1 && v.length <= 50,
  welcomeMessage:           v => v === null || (typeof v === 'string' && v.length <= 2000),
  closeMessage:             v => v === null || (typeof v === 'string' && v.length <= 2000),
  // Categories and sub-categories « Parent › Enfant » (utils/subjectTree.js); checked in full below
  ticketSubjects:           v => Array.isArray(v) && v.length <= 60 && v.every(s => typeof s === 'string' && s.length <= 100),
  subjectSla:               v => v === null || (typeof v === 'object' && !Array.isArray(v) && Object.keys(v).length <= 60 && Object.values(v).every(h => Number.isInteger(h) && h >= 0 && h <= 720)),
  maxTicketsPerDay:         v => Number.isInteger(v) && v >= 1 && v <= 100,
  ticketTypesEnabled:       v => v === 0 || v === 1 || v === true || v === false,
  resolutionEnabled:        v => v === 0 || v === 1 || v === true || v === false,
  closeChildrenWithParent:  v => v === 0 || v === 1 || v === true || v === false,
  secretMode:               v => require('../../utils/ticketSecrets').MODES.includes(v),
  aiEnabled:                v => v === 0 || v === 1 || v === true || v === false,
  aiTranslate:              v => v === 0 || v === 1 || v === true || v === false,
  kbSemantic:               v => v === 0 || v === 1 || v === true || v === false,
  messageColors:            v => v === null || require('../../utils/messageColors').valid(v),
  ticketButtons:            v => v === null || require('../../utils/ticketCard').validButtons(v),
  aiInstructions:           v => v === null || (typeof v === 'string' && v.length <= require('../../utils/aiAssist').INSTRUCTIONS_MAX),
  resolutionAutocloseDays:  v => Number.isInteger(v) && v >= 0 && v <= 90,
  priorityMatrixEnabled:    v => v === 0 || v === 1 || v === true || v === false,
  calendarId:               v => v === null || (Number.isInteger(v) && v > 0),
  priorityMatrix:           v => v === null || require('../../utils/priorityMatrix').validMatrix(v),
  ticketTypeLabels:         v => !require('../../utils/ticketTypes').labelsProblem(v),
  subjectTypes:             v => !require('../../utils/ticketTypes').subjectTypesProblem(v),
  ecoWatchEnabled:          v => v === 0 || v === 1 || v === true || v === false,
  ecoWatchChannelId:        SNOWFLAKE,
  inactiveWarningHours:     v => Number.isInteger(v) && v >= 1 && v <= 720,
  inactiveHours:            v => Number.isInteger(v) && v >= 1 && v <= 720,
  replyRateLimitSeconds:    v => Number.isInteger(v) && v >= 0 && v <= 300,
  ticketCategoryId:         SNOWFLAKE,
  waitingCategoryId:        SNOWFLAKE,
  inProgressCategoryId:     SNOWFLAKE,
  ticketMode:               v => ['channel', 'auto', 'thread', 'database'].includes(v),
  threadParentChannelId:    SNOWFLAKE,
  healthAlertsEnabled:      v => v === 0 || v === 1 || v === true || v === false,
  idleTimeoutMinutes:       v => Number.isInteger(v) && (v === 0 || (v >= 5 && v <= 1440)),
  offlineReadingEnabled:    v => v === 0 || v === 1 || v === true || v === false,
  idleTimeoutFounderMinutes: v => Number.isInteger(v) && (v === 0 || (v >= 5 && v <= 1440)),
  slaOpenHours:             v => Number.isInteger(v) && v >= 0 && v <= 720,
  slaWaitingHours:          v => Number.isInteger(v) && v >= 0 && v <= 720,
  slaInProgressHours:       v => Number.isInteger(v) && v >= 0 && v <= 720,
  supportRoleIds:           SNOWFLAKE_ARRAY,
  chiefRoleIds:             SNOWFLAKE_ARRAY,
  supportGradeId:           v => v === null || (Number.isInteger(v) && v > 0),
  chiefGradeId:             v => v === null || (Number.isInteger(v) && v > 0),
  closeLogChannelId:        SNOWFLAKE,
  claimLogChannelId:        SNOWFLAKE,
  moveLogChannelId:         SNOWFLAKE,
  addUserLogChannelId:      SNOWFLAKE,
  removeUserLogChannelId:   SNOWFLAKE,
  weeklyReportChannelId:    SNOWFLAKE,
  monthlyReportChannelId:   SNOWFLAKE,
  spamAlertChannelId:       SNOWFLAKE,
  escalationAlertChannelId: SNOWFLAKE,
  publicStatsChannelId:     SNOWFLAKE,
  publicStatsTargetHours:   v => Number.isInteger(v) && v >= 1 && v <= 168,
  escalationAlertHours:     v => Number.isInteger(v) && v >= 1 && v <= 48,
  escalationCloseHours:     v => Number.isInteger(v) && v >= 1 && v <= 168,
  botLanguage:              v => ['fr', 'en', 'es', 'de', 'it', 'pt', 'auto'].includes(v),
  staffLanguage:            v => ['fr', 'en', 'es', 'de', 'it', 'pt', 'auto'].includes(v),
  require2fa:               v => ['none', 'founders', 'staff'].includes(v),
  memberReopenDays:         v => Number.isInteger(v) && v >= 0 && v <= 90,
  notifyMemberStage:        v => v === 0 || v === 1 || v === true || v === false,
  lowRatingThreshold:       v => Number.isInteger(v) && v >= 0 && v <= 4,
  memberPortalEnabled:      v => v === 0 || v === 1 || v === true || v === false,
  portalEmailOpen:          v => v === 0 || v === 1 || v === true || v === false,
  // Member space branding: a small image embedded as a data URL (resized in the browser), so no
  // external host is needed and the CSP stays closed
  portalLogo:               v => v === null || (typeof v === 'string' && v.length <= 200_000 && /^data:image\/(png|webp|jpeg);base64,[A-Za-z0-9+/=]+$/.test(v)),
  portalColor:              v => v === null || (typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v)),
  portalWelcome:            v => v === null || (typeof v === 'string' && v.length <= 500),
  // Already cleaned by utils/portalBranding.js (normalizeConfigUpdates): checked again here
  portalName:               v => v === null || (typeof v === 'string' && v.length <= 80),
  portalFavicon:            v => v === null || require('../../utils/portalBranding').validFavicon(v),
  portalLinks:              v => Array.isArray(v) && !require('../../utils/portalBranding').cleanLinks(v).error,
  portalTermsText:          v => v === null || (typeof v === 'string' && v.length <= 20000),
  portalTermsUrl:           v => v === null || !!require('../../utils/portalBranding').cleanUrl(v),
  portalPrivacyText:        v => v === null || (typeof v === 'string' && v.length <= 20000),
  portalPrivacyUrl:         v => v === null || !!require('../../utils/portalBranding').cleanUrl(v),
  webhookUrl:               v => v === null || (typeof v === 'string' && v.length <= 500 && /^https:\/\/.{3,}/.test(v)),
  webhookSecret:            v => v === null || (typeof v === 'string' && v.length >= 16 && v.length <= 255),
  // Phase 1 — feature flags
  intakeFormEnabled:        v => v === 0 || v === 1 || v === true || v === false,
  staffReminderEnabled:     v => v === 0 || v === 1 || v === true || v === false,
  staffReminderHours:       v => Number.isInteger(v) && v >= 1 && v <= 168,
  userInactiveEnabled:      v => v === 0 || v === 1 || v === true || v === false,
  userInactiveWarnHours:    v => Number.isInteger(v) && v >= 1 && v <= 720,
  userInactiveCloseHours:   v => Number.isInteger(v) && v >= 1 && v <= 720,
  internalNotesEnabled:     v => v === 0 || v === 1 || v === true || v === false,
  monthlyGoalsEnabled:      v => v === 0 || v === 1 || v === true || v === false,
  leaderboardEnabled:       v => v === 0 || v === 1 || v === true || v === false,
  webhooksEnabled:          v => v === 0 || v === 1 || v === true || v === false,
  webhookEvents:            v => Array.isArray(v) && v.every(e => typeof e === 'string' && e.length <= 50),
  apiKeysEnabled:           v => v === 0 || v === 1 || v === true || v === false,
  // Phase 3
  subjectWelcomeMessages:   v => typeof v === 'object' && v !== null && !Array.isArray(v) &&
                                 Object.entries(v).every(([k, msg]) =>
                                   typeof k === 'string' && k.length <= 100 &&
                                   (msg === null || (typeof msg === 'string' && msg.length <= 2000))
                                 ),
  ipAllowlist:              v => Array.isArray(v) && v.length <= 50 && v.every(cidr =>
                                   typeof cidr === 'string' && cidr.length <= 50
                                 ),
};

// Fields stored as JSON in the DB
const JSON_FIELDS = new Set(['ticket_subjects', 'support_role_ids', 'chief_role_ids', 'webhook_events', 'subject_welcome_messages', 'ip_allowlist', 'subject_sla', 'ticket_type_labels', 'subject_types', 'priority_matrix', 'portal_links', 'message_colors', 'ticket_buttons']);

function dbRow2Api(row) {
  const out = {};
  for (const [apiKey, dbCol] of Object.entries(FIELD_MAP)) {
    if (dbCol in row) {
      let val = row[dbCol];
      // Nothing chosen: every button, said as such (an empty list is a choice too: none)
      if (dbCol === 'ticket_buttons') val = parseJsonField(val, null) || require('../../utils/ticketCard').BUTTONS;
      else if (JSON_FIELDS.has(dbCol)) val = parseJsonField(val, ['subject_welcome_messages', 'subject_sla', 'ticket_type_labels', 'subject_types'].includes(dbCol) ? {} : ['priority_matrix', 'message_colors'].includes(dbCol) ? null : []);
      out[apiKey] = val;
    }
  }
  // v6: inactivity and escalation are rules (read only here, migration 82)
  out.timersInRules = Number(row.timers_in_rules) === 1;
  return out;
}

// GET /api/config/export — the whole configuration as a JSON file (no secrets)
router.get('/export', async (req, res) => {
  try {
    const data = await require('../../utils/configTransfer').exportConfig(req.guildDb);
    data.guildName = req.guild?.guild_name || null;
    await logAudit(req.session.user.id, req.session.user.username, 'config_export', 'guild', req.guildId, null, req.guildDb);
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="configuration-${req.guildId}.json"`);
    res.send(JSON.stringify(data, null, 2));
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

// POST /api/config/import { data, includeDiscordIds } — merges by name, never deletes
// v20.4: the same file, read and compared with the space; nothing is written
router.post('/import/preview', async (req, res) => {
  if (!canManage(req)) return res.status(403).json({ error: 'Permission insuffisante' });
  try {
    const T = require('../../utils/configTransfer'), data = req.body?.data;
    T.checkFile(data);
    res.json({ from: String(data.guildName || '').slice(0, 100) || null, items: require('../../utils/testSpace').incoming(data, await T.exportConfig(req.guildDb)) });
  } catch (err) {
    if (err.status === 400 || err instanceof TypeError) return res.status(400).json({ error: err.status ? err.message : 'Ce fichier n\'est pas une configuration exportée' });
    console.error(err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});
router.post('/import', async (req, res) => {
  try {
    // Imported settings go through the same checks as the Settings page: valid values, channels
    // and roles of this server only (a file could otherwise point the bot at another server)
    const byColumn = Object.fromEntries(Object.entries(FIELD_MAP).map(([api, col]) => [col, api]));
    const applyConfig = async cols => {
      const updates = {};
      for (const [col, v] of Object.entries(cols)) if (byColumn[col] && byColumn[col] !== 'require2fa') updates[byColumn[col]] = v;
      if (!Object.keys(updates).length) return { ok: true, count: 0 };
      const r = await applyConfigUpdates(req, updates, { source: 'import' });
      return r.error ? r : { ok: true, count: Object.keys(updates).length };
    };
    const report = await require('../../utils/configTransfer').importConfig(req.guildDb, req.body?.data, {
      includeDiscordIds: !!req.body?.includeDiscordIds, actor: req.session.user, applyConfig,
    });
    require('../../utils/i18n').clearGuildLanguageCache(req.guildId); require('../../utils/staffI18n').clearStaffLangCache(req.guildId);
    require('../../utils/idleTimeout').clearIdleCache(req.guildId);
    await logAudit(req.session.user.id, req.session.user.username, 'config_import', 'guild', req.guildId, { report, includeDiscordIds: !!req.body?.includeDiscordIds }, req.guildDb);
    res.json({ ok: true, report });
  } catch (err) {
    if (err.status === 400) return res.status(400).json({ error: err.message });
    console.error(err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

router.get('/', async (req, res) => {
  try {
    res.json(await shown(req.guildDb));
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

// What the pages receive
async function shown(db) {
  const [cfg] = await db('SELECT * FROM guild_config LIMIT 1');
  // v20.3: the secret stays on the server, the page only learns that there is one (and, v22.0, the number of its last change)
  return cfg ? { ...dbRow2Api(cfg), webhookSecret: null, webhookSecretSet: !!cfg.webhook_secret, webhookSecretRev: await guard.secretRev(db, 'webhookSecret') } : {};
}

async function snapshot(db) {
  const [cfg] = await db('SELECT * FROM guild_config WHERE id = 1');
  return cfg ? dbRow2Api(cfg) : {};
}

// Validates and writes settings, then records the change in the history and the audit log.
// Returns { error, status } on refusal, { ok, historyId } otherwise. One writing at a time per space;
// expected (v22.0): the values the page showed, compared under the same lock (utils/configGuard.js).
const applyConfigUpdates = (req, updates, opts = {}) => guard.alone(req.guildId, lock => writeUpdates(req, updates, opts, lock));
async function writeUpdates(req, updates, { source = 'settings', restoredFrom = null, expected } = {}, lock) {
  const changed = await guard.conflictOf(req.guildDb, { expected, updates: Object.fromEntries(Object.entries(updates).filter(([k]) => k in FIELD_MAP)), current: expected === undefined ? {} : await snapshot(req.guildDb), secrets: ['webhookSecret'] });
  if (changed) return changed;
  const setClauses = [];
  const params = [];

  // v16: who gets in — the person confirms who they are first (utils/identityCheck.js)
  const identity = require('../../utils/identityCheck');
  if (source !== 'import' && identity.touchesAccess(await snapshot(req.guildDb), updates)) {
    const no = await identity.refusal(req);
    if (no) return { status: 403, ...no };
  }

  // Requiring 2FA: the founder setting it must have it, or they would lock themselves out
  if (updates.require2fa && updates.require2fa !== 'none'
      && !(await require('../../utils/twoFactorPolicy').hasTotp(req.session.user.id))) {
    return { status: 400, error: 'Active d\'abord la double authentification sur ton compte (Profil)' };
  }

  // The tree of subjects, and deadlines only for subjects of that tree. A configuration export
  // carries an empty deadline map as a string or an empty list
  if ('subjectSla' in updates) {
    if (typeof updates.subjectSla === 'string') updates.subjectSla = parseJsonField(updates.subjectSla, null);
    if (Array.isArray(updates.subjectSla) || (updates.subjectSla && typeof updates.subjectSla === 'object' && !Object.keys(updates.subjectSla).length)) updates.subjectSla = null;
  }
  // The calendar of the space must exist (utils/calendars.js)
  if (updates.calendarId && !(await require('../../utils/calendars').calendarOf(req.guildDb, updates.calendarId))) return { status: 400, error: 'Calendrier introuvable' };
  // Types per subject: only subjects of the tree; those of removed subjects go with them
  for (const k of ['subjectTypes', 'ticketTypeLabels']) {
    if (typeof updates[k] === 'string') updates[k] = parseJsonField(updates[k], null);
    if (Array.isArray(updates[k]) || (updates[k] && typeof updates[k] === 'object' && !Object.keys(updates[k]).length)) updates[k] = null;
  }
  if ('ticketSubjects' in updates || 'subjectTypes' in updates) {
    const tt = require('../../utils/ticketTypes');
    let list = updates.ticketSubjects;
    if (list === undefined) list = parseJsonField((await req.guildDb('SELECT ticket_subjects FROM guild_config WHERE id = 1'))[0]?.ticket_subjects, []);
    if ('ticketSubjects' in updates && !('subjectTypes' in updates) && Array.isArray(list)) {
      const cur = parseJsonField((await req.guildDb('SELECT subject_types FROM guild_config WHERE id = 1'))[0]?.subject_types, {}) || {};
      const kept = Object.fromEntries(Object.entries(cur).filter(([k]) => list.includes(k)));
      if (Object.keys(kept).length !== Object.keys(cur).length) updates.subjectTypes = Object.keys(kept).length ? kept : null;
    }
    if (updates.subjectTypes && Array.isArray(list)) {
      const p = tt.subjectTypesProblem(updates.subjectTypes, list);
      if (p) return { status: 400, error: p };
    }
  }
  if ('ticketSubjects' in updates || 'subjectSla' in updates) {
    const tree = require('../../utils/subjectTree');
    let list = updates.ticketSubjects;
    if (list === undefined) list = parseJsonField((await req.guildDb('SELECT ticket_subjects FROM guild_config WHERE id = 1'))[0]?.ticket_subjects, []);
    if (Array.isArray(list)) {
      const p = tree.problem(list);
      if (p) return { status: 400, error: p };
      // Deadlines of removed subjects are dropped with them
      if ('ticketSubjects' in updates && !('subjectSla' in updates)) {
        const cur = parseJsonField((await req.guildDb('SELECT subject_sla FROM guild_config WHERE id = 1'))[0]?.subject_sla, {});
        const kept = Object.fromEntries(Object.entries(cur || {}).filter(([k]) => list.includes(k)));
        if (Object.keys(kept).length !== Object.keys(cur || {}).length) updates.subjectSla = kept;
      }
      if (updates.subjectSla && typeof updates.subjectSla === 'object') {
        const sp = tree.slaMapProblem(updates.subjectSla, list);
        if (sp) return { status: 400, error: sp };
      }
    }
  }

  // Portal (v12): plain text, https addresses, checked images; the cleaned values are written
  const portalProblem = require('../../utils/portalBranding').normalizeConfigUpdates(updates);
  if (portalProblem) return { status: 400, error: portalProblem };

  for (const [apiKey, dbCol] of Object.entries(FIELD_MAP)) {
    if (!(apiKey in updates)) continue;
    const validator = VALIDATORS[apiKey];
    if (validator && !validator(updates[apiKey])) {
      return { status: 400, error: `Valeur invalide pour le champ "${apiKey}"` };
    }
    const val = JSON_FIELDS.has(dbCol) ? JSON.stringify(updates[apiKey]) : (updates[apiKey] ?? null);
    setClauses.push(`${dbCol} = ?`);
    params.push(val);
  }

  if (!setClauses.length) return { ok: true, historyId: null };

  for (const k of ['supportGradeId', 'chiefGradeId']) {
    if (updates[k] && !(await req.guildDb('SELECT 1 FROM grades WHERE id = ?', [updates[k]])).length) {
      return { status: 400, error: 'Grade introuvable' };
    }
  }

  // Channel/role IDs must belong to this guild (the bot would otherwise post in another server)
  const client = req.app.locals.client;
  if (client) {
    const channelIds = CHANNEL_FIELDS.filter(k => k in updates).map(k => updates[k]).filter(Boolean);
    if ((await foreignChannels(client, req.guildId, channelIds)).length) {
      return { status: 400, error: 'Un des salons choisis n\'appartient pas à ce serveur' };
    }
    const roleIds = ROLE_FIELDS.filter(k => k in updates).flatMap(k => updates[k]);
    if ((await foreignRoles(client, req.guildId, roleIds)).length) {
      return { status: 400, error: 'Un des rôles choisis n\'appartient pas à ce serveur' };
    }
  }

  // Thread modes: tickets are (or may become) private threads of a text channel, chosen here
  if ('ticketMode' in updates || 'threadParentChannelId' in updates) {
    const [cur] = await req.guildDb('SELECT ticket_mode, thread_parent_channel_id FROM guild_config WHERE id = 1');
    const mode = updates.ticketMode ?? cur?.ticket_mode;
    const parentId = 'threadParentChannelId' in updates ? updates.threadParentChannelId : cur?.thread_parent_channel_id;
    if (mode === 'thread' && !parentId) return { status: 400, error: 'Choisis le salon dans lequel les fils de tickets seront créés' };
    // 'auto': optional, only used once the server has no room left for a channel
    if (parentId && mode !== 'channel' && mode !== 'database') {
      const parent = client ? await require('../../utils/discordGuard').fetchGuildChannel(client, req.guildId, parentId) : null;
      if (client && parent?.type !== require('discord.js').ChannelType.GuildText) return { status: 400, error: 'Le salon des fils doit être un salon textuel' };
    }
  }

  const before = await snapshot(req.guildDb);
  if (!(await lock.held())) return guard.BUSY; // Discord answered too slowly: someone else may be writing
  params.push(1); // WHERE id = 1
  await req.guildDb(`UPDATE guild_config SET ${setClauses.join(', ')} WHERE id = ?`, params);
  require('../../utils/i18n').clearGuildLanguageCache(req.guildId); require('../../utils/staffI18n').clearStaffLangCache(req.guildId);
  require('../../utils/idleTimeout').clearIdleCache(req.guildId);
  const changes = diffConfig(before, await snapshot(req.guildDb), SECRET_FIELDS);
  const historyId = await recordHistory(req.guildDb, req.session.user, changes, { source, restoredFrom });

  await logAudit(
    req.session.user.id, req.session.user.username,
    source === 'restore' ? 'config_restore' : 'config_update', 'guild_config', req.guildId,
    Object.fromEntries(Object.keys(updates).filter(k => k in FIELD_MAP)
      .map(k => [k, SECRET_FIELDS.has(k) && updates[k] ? '[modifié]' : updates[k]])),
    req.guildDb
  );
  // The buttons and the language show on every card in the channels (utils/ticketCard.js)
  if (['ticketButtons', 'staffLanguage', 'internalNotesEnabled', 'priorityMatrixEnabled'].some(k => k in changes)) require('../../utils/ticketCard').touchAll(req.guildId).catch(() => null);
  // Another calendar for the space: the deadlines in business hours move (utils/slaPolicies.js)
  if ('calendarId' in updates) await require('../../utils/slaPolicies').refreshOpenTickets(req.guildDb).catch(() => null);
  // The OVH watch commands appear on the server when it is turned on, and leave when it is off
  if ('ecoWatchEnabled' in updates) {
    require('../../utils/ecoWatch').syncCommands(client, req.guildId, !!updates.ecoWatchEnabled)
      .catch(err => console.error('Veille OVH, commandes :', err.message));
  }
  return { ok: true, historyId };
}

// v22.0: settings kept in a table of their own, whose changes are in the same history: { read, write }
const APART = {
  notificationRules: {
    read: async db => (await require('../../utils/notifications').listRules(db)).map(({ id, ...x }) => x),
    write: (db, v) => require('../../utils/notifications').saveRules(db, v || []),
  },
};
// Puts back the settings kept apart → { restored: [fields] } or { error }
async function restoreApart(req, plan, only, id) {
  const restored = [];
  for (const [k, a] of Object.entries(APART)) {
    if (!(k in plan.updates) || (only && !only.includes(k))) continue;
    const r = await guard.alone(req.guildId, async () => {
      const before = await a.read(req.guildDb);
      if (guard.same(before, plan.updates[k])) return { same: true };
      const w = await a.write(req.guildDb, plan.updates[k]);
      if (!w.error) await recordHistory(req.guildDb, req.session.user, diffConfig({ [k]: before }, { [k]: await a.read(req.guildDb) }), { source: 'restore', restoredFrom: id });
      return w;
    });
    if (r.error) return r;
    if (!r.same) restored.push(k);
  }
  if (restored.length) await logAudit(req.session.user.id, req.session.user.username, 'config_restore', 'guild_config', req.guildId, { fields: restored }, req.guildDb);
  return { restored };
}

const canManage = req => req.userIsFondateur || req.userPermissions?.has('manage_settings');

router.patch('/', async (req, res) => {
  if (!canManage(req)) return res.status(403).json({ error: 'Permission insuffisante' });
  try {
    const { expected, ...updates } = req.body || {};
    const r = await applyConfigUpdates(req, updates, { expected });
    if (r.error) return res.status(r.status).json({ error: r.error, ...(r.conflict ? { conflict: r.conflict } : {}), ...(r.code ? { code: r.code, methods: r.methods } : {}) });
    res.json({ ok: true, config: await shown(req.guildDb) });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

// GET /api/config/attention — what deserves a look in the settings, by page and part (v22.0, utils/settingsAttention.js)
router.get('/attention', async (req, res) => {
  if (!canManage(req)) return res.status(403).json({ error: 'Permission insuffisante' });
  try {
    res.json({ items: await require('../../utils/settingsAttention').attention(req.guildDb, { client: req.app.locals.client, guildId: req.guildId }) });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

// GET /api/config/setup-status — the setting-up checklist of Réglages (v11), from the real state
const SETUP_ITEMS = ['discord', 'subjects', 'email', 'portal', 'team', 'sla', 'kb', 'backup', 'security'];
router.get('/setup-status', (req, res) => setupStatus(req, res));
async function setupStatus(req, res) {
  if (!canManage(req)) return res.status(403).json({ error: 'Permission insuffisante' });
  try {
    const db = req.guildDb;
    const one = async (sql, params = []) => (await db(sql, params).catch(() => [{}]))[0] || {};
    const cfg = await one('SELECT support_role_ids, ticket_category_id, require_2fa, sla_open_hours, ticket_subjects, member_portal_enabled FROM guild_config WHERE id = 1');
    const discord = await require('../../utils/spaces').hasDiscord(req.guildId);
    const roles = (() => { try { return JSON.parse(cfg.support_role_ids || '[]').length > 0; } catch { return false; } })();
    const email = !!Number((await one('SELECT enabled FROM email_settings WHERE id = 1')).enabled);
    const staff = Number((await one("SELECT COUNT(*) AS n FROM dashboard_users WHERE role IN ('support','fondateur')")).n) || 0;
    const sla = Number((await one('SELECT COUNT(*) AS n FROM sla_policies')).n) > 0 || Number(cfg.sla_open_hours) > 0;
    const subjects = (() => { try { return JSON.parse(cfg.ticket_subjects || '[]').length > 0; } catch { return false; } })();
    const kb = Number((await one("SELECT COUNT(*) AS n FROM faq_entries WHERE status = 'published'")).n) > 0;
    const backup = !!Number((await one('SELECT enabled FROM backup_schedule WHERE id = 1')).enabled);
    const items = [
      discord ? { id: 'discord', label: 'Discord : rôles du staff et catégorie des tickets', done: roles && !!cfg.ticket_category_id, page: 'salons' } : null,
      { id: 'subjects', label: 'Sujets des tickets', done: subjects, page: 'sujets' },
      { id: 'email', label: 'Tickets par e-mail', done: email, page: 'integrations' },
      { id: 'portal', label: 'Espace client sur le web', done: !!Number(cfg.member_portal_enabled), page: 'fonctions' },
      { id: 'team', label: 'Au moins deux personnes dans l\'équipe', done: staff >= 2, page: 'equipe' },
      { id: 'sla', label: 'Délais de traitement (SLA)', done: sla, page: 'tickets' },
      { id: 'kb', label: 'Un article dans la base de connaissances', done: kb, page: null, href: '/faq' },
      { id: 'backup', label: 'Sauvegarde planifiée hors du serveur', done: backup, page: 'sauvegarde' },
      { id: 'security', label: 'Double authentification exigée', done: (cfg.require_2fa || 'none') !== 'none', page: 'acces' },
    ].filter(Boolean);
    // v20.4: a step that does not concern the space no longer counts, unless it is done anyway
    const out = new Set((await db('SELECT item FROM setup_skipped').catch(() => [])).map(x => x.item));
    for (const i of items) if (out.has(i.id)) i.skipped = true;
    const counted = items.filter(i => i.done || !i.skipped);
    res.json({ items, done: counted.filter(i => i.done).length, total: counted.length });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
}

// PUT /api/config/setup-status/:item { skipped } — « pas pour nous », or back in the list (v20.4)
router.put('/setup-status/:item', async (req, res) => {
  if (!canManage(req)) return res.status(403).json({ error: 'Permission insuffisante' });
  try {
    if (!SETUP_ITEMS.includes(req.params.item)) return res.status(404).json({ error: 'Étape inconnue' });
    if (req.body?.skipped === true) await req.guildDb('INSERT IGNORE INTO setup_skipped (item, by_tag) VALUES (?, ?)', [req.params.item, String(req.session.user.username || '').slice(0, 100) || null]);
    else await req.guildDb('DELETE FROM setup_skipped WHERE item = ?', [req.params.item]);
    await setupStatus(req, res);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

// GET /api/config/history?page= — who changed which setting, with before/after values
router.get('/history', async (req, res) => {
  if (!canManage(req)) return res.status(403).json({ error: 'Permission insuffisante' });
  try {
    const page = Math.max(1, Math.min(100, parseInt(req.query.page) || 1));
    const fields = typeof req.query.fields === 'string' ? req.query.fields.split(',').filter(f => f in FIELD_MAP || f in APART).slice(0, 100) : null; // v11: one page
    res.json(await listHistory(req.guildDb, { page, fields }));
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

// POST /api/config/history/:id/restore — back to the state just before that change (undoes it
// and every later change); secret fields are left as they are
router.post('/history/:id/restore', async (req, res) => {
  if (!canManage(req)) return res.status(403).json({ error: 'Permission insuffisante' });
  try {
    const id = parseInt(req.params.id);
    const plan = id > 0 && await restorePlan(req.guildDb, id);
    if (!plan) return res.status(404).json({ error: 'Version introuvable' });
    const current = await snapshot(req.guildDb);
    // v11: restored from one settings page → only its fields
    const only = Array.isArray(req.body?.fields) ? req.body.fields.filter(f => f in FIELD_MAP || f in APART) : null;
    const updates = Object.fromEntries(Object.entries(plan.updates).filter(([k, v]) => k in FIELD_MAP && (!only || only.includes(k)) && JSON.stringify(current[k] ?? null) !== JSON.stringify(v ?? null)));
    const apart = await restoreApart(req, plan, only, id);
    if (apart.error) return res.status(apart.status || 400).json({ error: `Restauration impossible : ${apart.error}` });
    if (!Object.keys(updates).length) return res.json(apart.restored.length ? { ok: true, restored: apart.restored, skipped: plan.skipped } : { ok: true, restored: [], skipped: plan.skipped, message: 'Les paramètres sont déjà dans cet état' });
    const r = await applyConfigUpdates(req, updates, { source: 'restore', restoredFrom: id });
    if (r.code) return res.status(r.status).json({ error: r.error, code: r.code, methods: r.methods });
    if (r.error) return res.status(r.status).json({ error: `Restauration impossible : ${r.error}` });
    res.json({ ok: true, restored: [...apart.restored, ...Object.keys(updates)], skipped: plan.skipped });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

// ─── Public statistics (utils/publicStats.js) ──────────────────────────────────

// GET /api/config/public-stats — figures that the message shows, and a link to it
router.get('/public-stats', async (req, res, next) => {
  try {
    const ps = require('../../utils/publicStats');
    const [cfg] = await req.guildDb('SELECT public_stats_channel_id, public_stats_message_id, public_stats_target_hours FROM guild_config WHERE id = 1');
    const stats = await ps.computePublicStats(req.guildDb, { targetHours: cfg?.public_stats_target_hours || 2 });
    const url = cfg?.public_stats_channel_id && cfg?.public_stats_message_id
      ? `https://discord.com/channels/${req.guildId}/${cfg.public_stats_channel_id}/${cfg.public_stats_message_id}` : null;
    res.json({ stats, messageUrl: url });
  } catch (err) { next(err); }
});

// POST /api/config/public-stats/publish — publishes or refreshes the message now
router.post('/public-stats/publish', async (req, res) => {
  try {
    const r = await require('../../utils/publicStats').publishPublicStats(req.app.locals.client, req.guildId);
    if (r.error) return res.status(400).json({ error: r.error });
    await logAudit(req.session.user.id, req.session.user.username, 'public_stats_publish', 'guild', req.guildId, { channelId: r.channelId }, req.guildDb);
    res.json(r);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Publication impossible' });
  }
});

router.get('/bot-identity', async (req, res) => {
  if (!req.userIsFondateur) return res.status(403).json({ error: 'Réservé au fondateur' });
  const client = req.app.get('botClient');
  if (!client?.isReady()) return res.status(503).json({ error: 'Bot non connecté' });
  try {
    const guild = await client.guilds.fetch(req.guildId).catch(() => null);
    if (!guild) return res.status(404).json({ error: 'Serveur Discord introuvable' });
    // Not cached yet right after startup: fetched
    const me = guild.members.me || await guild.members.fetchMe().catch(() => null);
    if (!me) return res.status(503).json({ error: 'Bot introuvable sur ce serveur' });
    res.json({
      username:    client.user.username,
      nickname:    me.nickname || null,
      displayName: me.displayName,
      avatarUrl:   me.displayAvatarURL({ size: 256, extension: 'png' }),
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

// PATCH /api/config/bot-identity — change le pseudo et/ou l'avatar per-guild (fondateur)
router.patch('/bot-identity', async (req, res) => {
  if (!req.userIsFondateur) return res.status(403).json({ error: 'Réservé au fondateur' });
  const client = req.app.get('botClient');
  if (!client?.isReady()) return res.status(503).json({ error: 'Bot non connecté' });

  const { nickname, avatarDataUrl } = req.body;
  if (nickname !== undefined && typeof nickname !== 'string' && nickname !== null)
    return res.status(400).json({ error: 'nickname doit être une chaîne ou null' });
  if (nickname !== undefined && nickname !== null && nickname.length > 32)
    return res.status(400).json({ error: 'nickname trop long (max 32 caractères)' });
  if (avatarDataUrl !== undefined && avatarDataUrl !== null) {
    if (typeof avatarDataUrl !== 'string' || !/^data:image\/(png|jpeg|gif|webp);base64,/.test(avatarDataUrl))
      return res.status(400).json({ error: 'avatarDataUrl invalide (data URI attendu)' });
    // Limite ~2 Mo base64
    if (avatarDataUrl.length > 2_800_000)
      return res.status(400).json({ error: 'Image trop lourde (max 2 Mo)' });
  }

  try {
    const guild = await client.guilds.fetch(req.guildId).catch(() => null);
    if (!guild) return res.status(404).json({ error: 'Serveur Discord introuvable' });

    const errors  = {};
    const results = {};

    if (nickname !== undefined) {
      try {
        await guild.members.me.setNickname(nickname || null, 'Changement via dashboard');
        results.nickname = nickname || null;
      } catch (err) {
        errors.nickname = err.message;
      }
    }

    if (avatarDataUrl !== undefined) {
      try {
        const { Routes } = require('discord.js');
        await client.rest.patch(Routes.guildMember(req.guildId, '@me'), {
          body: { avatar: avatarDataUrl || null },
        });
        results.avatarUpdated = true;
      } catch (err) {
        errors.avatar = err.message;
      }
    }

    if (Object.keys(errors).length) {
      return res.status(400).json({ errors, results });
    }

    await logAudit(
      req.session.user.id, req.session.user.username,
      'bot_identity_update', 'guild', req.guildId,
      { nickname: results.nickname, avatarUpdated: results.avatarUpdated },
      req.guildDb
    );

    res.json({ ok: true, ...results });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

module.exports = router;
module.exports.applyConfigUpdates = applyConfigUpdates;
module.exports.FIELD_MAP = FIELD_MAP;
module.exports.dbRow2Api = dbRow2Api;

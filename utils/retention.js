// Data retention: purges old logs (global + per guild) and old transcripts. Runs daily
// (utils/jobQueue.js). Durations (days) come from config.json → "retention" or, for transcripts,
// TRANSCRIPT_RETENTION_DAYS; 0 disables a purge (transcripts are kept forever by default).
const { globalQuery } = require('./globalDb');
const { getTenantDb } = require('./tenantDb');
const logger = require('./logger');

const DEFAULTS = {
  loginLogsDays: 90,    // dashboard logins (contain IP addresses)
  errorLogsDays: 30,
  auditLogDays: 365,    // per-guild activity journal
  sessionsDays: 7,      // session tracking rows (sessions themselves expire after 24 h)
  instanceAuditDays: 730, // journal of the instance section
  transcriptDays: 0,    // closed tickets' transcripts
};

function retentionSettings() {
  const { config } = require('./config');
  return { ...DEFAULTS, ...(config.retention || {}) };
}

async function purge(query, table, column, days) {
  if (!days || days <= 0) return 0;
  const r = await query(`DELETE FROM ${table} WHERE ${column} < DATE_SUB(NOW(), INTERVAL ? DAY)`, [days]);
  return r.affectedRows || 0;
}

async function runRetentionPurge() {
  const s = retentionSettings();
  const report = {
    login_logs:   await purge(globalQuery, 'login_logs', 'created_at', s.loginLogsDays),
    error_logs:   await purge(globalQuery, 'error_logs', 'created_at', s.errorLogsDays),
    // v21.5: « dealt with » outlives the rows, so that an error coming back months later is said to be back
    error_handled: await purge(globalQuery, 'error_handled', 'handled_at', s.errorLogsDays && Math.max(s.errorLogsDays, 365)),
    user_sessions: await purge(globalQuery, 'user_sessions', 'last_seen_at', s.sessionsDays),
    instance_audit_log: await purge(globalQuery, 'instance_audit_log', 'created_at', s.instanceAuditDays),
    audit_log: 0,
    transcripts: 0,
    email_attachments: 0,
    tickets_anonymized: 0,
    tickets_deleted: 0,
    secrets: 0,
    privacy_requests: 0,
  };

  const stored = []; // what the cleaning of the files did, per space (v12)
  const guilds = await globalQuery('SELECT guild_id FROM guilds WHERE status IN ("active", "suspended")');
  for (const g of guilds) {
    try {
      const db = getTenantDb(g.guild_id);
      report.audit_log += await require('./auditChain').purge(db, s.auditLogDays);
      report.transcripts += await purge(db, 'transcript_snapshots', 'created_at', s.transcriptDays);
      // Closed tickets: each space's own setting (Paramètres → Tickets → Rétention), before the
      // attachments so the files of deleted tickets go in the same run
      const t = await require('./ticketRetention').applyAll(db, g.guild_id, { maxBatches: 10, maxMs: 60000 });
      report.tickets_anonymized += t.anonymized; report.tickets_deleted += t.deleted;
      report.secrets += await require('./ticketSecrets').purge(db); // v12: links never opened, tickets closed long ago
      await require('./closedLinks').purge(db); // v22.5: why a link no longer works, 90 days
      report.privacy_requests += await require('./privacyRequests').clearOld(db); // v23.5: names and texts of the requests closed long ago
      // Attachments of the e-mails: each server's own setting (Paramètres → Intégrations)
      report.email_attachments += (await require('./emailAttachments').runAttachmentRetention(g.guild_id, db)).files;
      stored.push(await require('./fileStore').sweepSpace(db, g.guild_id));
    } catch (err) {
      logger.error('retention purge error', { guildId: g.guild_id, err: err.message });
    }
  }
  try {
    const files = require('./fileStore');
    report.files = await files.saveReport(stored, await files.sweepUnknown());
  } catch (err) { logger.error('retention purge error', { files: true, err: err.message }); }
  logger.info('Purge de rétention', report);
  return report;
}

module.exports = { runRetentionPurge, retentionSettings, DEFAULTS };

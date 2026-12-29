// Every recurring automation runs as a BullMQ job scheduler: the schedule lives in Redis, so each
// run happens once even with several bot instances, and survives restarts.
const { Queue, Worker, DelayedError } = require('bullmq');
const logger = require('./logger');

const QUEUE = 'bot-jobs';
const TZ = 'Europe/Paris';

// name → schedule (every: ms, or pattern: cron) + runner
const JOBS = {
  'pending-expiry':      { every: 15 * 1000,      run: client => require('../events/messageCreate').runPendingExpiry(client) },
  'ticket-reminders':    { every: 60 * 1000,      run: client => require('./ticketReminders').sendDueReminders(client) },
  // OVH Eco stock: only reads OVH when a space has turned the watch on
  'eco-watch':           { discord: true, every: 60 * 1000, run: client => require('./ecoWatch').runEcoWatch(client) },
  'scheduled-messages':  { every: 60 * 1000,      run: client => require('./scheduledMessages').processPending(client) },
  'chat-catchup':        { every: 60 * 1000,      run: client => require('./liveChat').runCatchUp(client) }, // v23.2
  'status-page':         { every: 60 * 1000,      run: () => require('./statusMaintenance').run() }, // v23.3
  'newsletters':         { discord: true, every: 60 * 1000, run: client => require('./newsletters').run(client) }, // v21.3
  'email-fetch':         { every: 60 * 1000,      run: client => require('./emailTickets').runEmailFetch(client) },
  'email-outbox':        { every: 60 * 1000,      run: () => require('./emailOutbox').runOutbox() },
  'webhook-retry':       { every: 60 * 1000,      run: () => require('./webhookDeliveries').runRetries() },
  'ticket-cards':        { discord: true, every: 60 * 1000, run: client => require('./ticketCard').flush(client) }, // v23.0
  'ticket-wake':         { every: 60 * 1000,      run: client => require('./snooze').runWakeups(client) },
  'trash-purge':         { every: 6 * 3600 * 1000, run: () => require('./ticketTrash').runPurge() },
  'draft-purge':         { every: 24 * 3600 * 1000, run: () => require('./ticketDrafts').runPurge() },
  'escalation-check':    { every: 30 * 60 * 1000, run: client => require('./escalationChecker').runEscalationCheck(client) },
  'sla-escalation':      { every: 5 * 60 * 1000,  run: client => require('./slaEscalation').runSlaEscalation(client) },
  'rule-flows':          { every: 60 * 1000,      run: client => require('./ruleFlows').runRuleFlows(client) }, // v14.7
  'rule-timers':         { every: 5 * 60 * 1000,  run: client => require('./ruleTimers').runRuleTimers(client) },
  'recurring-tickets':   { every: 60 * 1000,      run: client => require('./recurring').runRecurring(client) },
  'scheduled-reports':   { every: 10 * 60 * 1000, run: () => require('./scheduledReports').runScheduledReports() },
  'satisfaction-surveys': { every: 60 * 1000,     run: client => require('./surveys').runSurveys(client) },
  'inactive-check':      { every: 60 * 60 * 1000, run: client => require('./inactiveTicketChecker').runInactiveCheck(client) },
  'user-inactive-check': { every: 60 * 60 * 1000, run: client => require('./userInactiveChecker').runUserInactiveCheck(client) },
  'staff-reminder':      { every: 60 * 60 * 1000, run: client => require('./staffReminderChecker').runStaffReminderCheck(client) },
  'siem-forward':        { every: 60 * 1000, run: () => require('./siem').forward() },
  'org-reports':         { pattern: '0 9 1 * *', run: () => require('./orgReport').sendOrgReports() },
  'monthly-report':      { discord: true, pattern: '0 9 1 * *',  run: client => require('./monthlyReport').sendMonthlyReports(client) },
  'weekly-report':       { discord: true, pattern: '0 9 * * 1',  run: client => require('./weeklyReport').sendWeeklyReport(client) },
  'error-alert':         { every: 5 * 60 * 1000,  run: client => require('./errorAlert').runErrorAlertCheck(client) },
  'discord-watch':       { discord: true, every: 60 * 1000,      run: client => require('./discordWatch').runDiscordWatch(client) },
  'guild-health':        { discord: true, every: 15 * 60 * 1000, run: client => require('./guildHealth').runGuildHealthCheck(client) },
  'staff-absences':      { every: 5 * 60 * 1000,  run: () => require('./absences').runAbsenceCheck() },
  // Resolved tickets without an answer from their requester are closed after N days (utils/resolution.js)
  'resolution-autoclose': { every: 60 * 60 * 1000, run: client => require('./resolution').runResolutionAutoClose(client) },
  'ldap-sync':           { every: 15 * 60 * 1000, run: () => require('./ldapDirectory').runLdapSync() },
  'approval-reminders':  { every: 60 * 60 * 1000, run: client => require('./approvals').runApprovalReminders(client) },
  // Contracts of the organisations: thresholds, ends and renewals (utils/contracts.js, v7)
  'contract-check':      { pattern: '10 7 * * *', run: () => require('./contracts').runContractCheck() },
  // Knowledge base articles to review: their owner is told, once per review date (utils/kbAccess.js, v12)
  'kb-review':           { pattern: '30 7 * * *', run: () => require('./kbAccess').runReviewReminders() },
  // Search by meaning: the vectors follow the articles (utils/kbSemantic.js, v12, ROADMAP 5.2)
  'kb-vectors':          { every: 10 * 60 * 1000, run: () => require('./kbSemantic').runSync() },
  'api-key-expiry':      { pattern: '0 8 * * *', run: () => require('./apiKeys').runExpiryWarnings() }, // v12 (ROADMAP 4.4): 14 days, then 1 day before
  // Tamper-evident journal (utils/auditChain.js, v12, ROADMAP 4.5): seals what was missed, then checks after the retention
  'audit-seal':          { every: 60 * 1000, run: () => require('./auditChain').runSealing() },
  'audit-check':         { pattern: '15 5 * * *', run: () => require('./auditChain').runDailyCheck() },
  // Notification centre (utils/notificationCenter.js, v12): the digests at each person's hour, the 90-day purge
  'notification-digest': { pattern: '*/10 * * * *', run: () => require('./notificationCenter').runDigests() },
  'notification-purge':  { pattern: '45 4 * * *', run: () => require('./notificationCenter').runPurge() },
  // Warranties, vendor support and licences ending in 30 and 7 days (utils/assetLifecycle.js, v8)
  // DKIM keys still in the DNS, S/MIME certificates about to end (utils/emailSigning.js, v12.4)
  'email-signing':       { pattern: '35 7 * * *', run: () => require('./emailSigning').runCheck() },
  'asset-expiry':        { pattern: '20 7 * * *', run: () => require('./assetLifecycle').runExpiryCheck() },
  'asset-loans':         { pattern: '30 7 * * *', run: () => require('./assetLoans').runReminders() }, // v14.2
  'asset-sources':       { pattern: '10 */6 * * *', run: () => require('./assetSources').runSources() }, // v14.8: Intune
  'incident-actions':    { pattern: '40 7 * * *', run: () => require('./incidentReviews').runReminders() }, // v14.8
  'privacy-requests':    { pattern: '50 7 * * *', run: () => require('./privacyRequests').runDueCheck() }, // v23.5
  'crm-sync':            { pattern: '50 3 * * *', run: () => require('./crm').runCrmSync() },
  'retention-purge':     { pattern: '30 4 * * *', run: () => require('./retention').runRetentionPurge() },
  'public-stats':        { discord: true, pattern: '5 * * * *',  run: client => require('./publicStats').refreshAllPublicStats(client) },
  'update-check':        { pattern: '40 6 * * *', run: client => require('./updates').runUpdateCheck(client) },
  'backup-watch':        { pattern: '20 * * * *', run: client => require('./backupStatus').runBackupWatch(client) },
  // Scheduled backups of the spaces (v9): each one at its own hour, checked every 10 minutes
  'space-backup':        { pattern: '*/10 * * * *', run: client => require('./scheduledBackup').runDueBackups(new Date(), client) },
  'demo-reset':          { pattern: '15 4 * * *', run: async () => { if (await require('./demo').demoEnabled()) await require('./demo').seedDemo(); } },
};

// Last run of each job (Redis hash jobs:last), shown on the Instance « Santé » page
const LAST_RUNS = 'jobs:last';
async function recordRun(name, started, ok, error = null) {
  await require('./redis').getRedis().hset(LAST_RUNS, name, JSON.stringify({ at: Date.now(), durationMs: Date.now() - started, ok, error })).catch(() => {});
}
async function jobsStatus() {
  const q = getQueue();
  const [schedulers, counts, lastRaw] = await Promise.all([
    q.getJobSchedulers(), q.getJobCounts('waiting', 'active', 'delayed', 'failed'), require('./redis').getRedis().hgetall(LAST_RUNS),
  ]);
  const byName = new Map(schedulers.map(s => [s.key || s.id || s.name, s]));
  return {
    counts,
    jobs: Object.entries(JOBS).map(([name, def]) => {
      const s = byName.get(name);
      const last = lastRaw?.[name] ? JSON.parse(lastRaw[name]) : null;
      return { name, schedule: def.every ? `toutes les ${Math.round(def.every / 1000)} s` : def.pattern, next: s?.next || null, last };
    }),
  };
}

// BullMQ gets its own connections: closing it must not cut the shared client (sessions, pending states)
let queue = null;
const connection = () => ({
  host: process.env.REDIS_HOST || 'redis',
  port: parseInt(process.env.REDIS_PORT || '6379', 10),
  password: process.env.REDIS_PASSWORD || undefined,
  maxRetriesPerRequest: null,
});
// A closed queue (shutdown, tests) is recreated on the next use
const getQueue = () => { if (queue?.closing) queue = null; return (queue ||= new Queue(QUEUE, { connection: connection() })); };

async function startWorkers(client) {
  const q = getQueue();
  // Upsert the schedules and drop the ones that no longer exist (renamed/removed jobs)
  for (const [name, job] of Object.entries(JOBS)) {
    const repeat = job.every ? { every: job.every } : { pattern: job.pattern, tz: TZ };
    await q.upsertJobScheduler(name, repeat, { name, opts: { removeOnComplete: 50, removeOnFail: 100 } });
  }
  for (const s of await q.getJobSchedulers()) {
    if (!JOBS[s.key] && !JOBS[s.id] && !JOBS[s.name]) await q.removeJobScheduler(s.key || s.id).catch(() => null);
  }

  const worker = new Worker(QUEUE, async (job, token) => {
    // v13 (HA_MODE=active): this container no longer leads — left for the one that does
    if (!require('./haActive').mayWork()) { await job.moveToDelayed(Date.now() + 2000, token); throw new DelayedError(); }
    const def = JOBS[job.name];
    if (!def) return;
    const started = Date.now();
    // Without the Discord bot (no DISCORD_TOKEN), the jobs that only talk to Discord skip themselves
    if (def.discord && !client?.isReady?.()) return recordRun(job.name, started, true);
    try {
      await def.run(client);
      await recordRun(job.name, started, true);
    } catch (err) {
      await recordRun(job.name, started, false, err.message);
      throw err;
    }
  }, { connection: connection(), concurrency: 3 });

  // Without an 'error' listener, a Redis disconnect would crash the whole process
  worker.on('error', err => logger.error('job worker error', { err: err.message }));
  q.on('error', err => logger.error('job queue error', { err: err.message }));

  worker.on('failed', (job, err) => {
    logger.error('job failed', { job: job?.name, err: err.message });
    try { require('./errorLog').logError(null, `job:${job?.name}`, err); } catch {}
  });
  logger.info('Automatismes planifiés (BullMQ)', { jobs: Object.keys(JOBS) });
  return worker;
}

module.exports = { startWorkers, JOBS, getQueue, jobsStatus };

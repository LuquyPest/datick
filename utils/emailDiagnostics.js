// E-mail diagnostic (v12, ROADMAP 1.3): what came in, what went out, what failed, at a glance, in
// Réglages → E-mail. Read from the tables already kept (messages handled, quarantine, outbox): no
// new storage. Checks are plain facts with a level (ok / warn / bad), never a guess.
const n = rows => Number(rows?.[0]?.n || 0);

async function report(db, s) {
  const q = (sql, params = []) => db(sql, params).catch(() => [{ n: 0 }]);
  const webhook = s.inbound_mode === 'webhook';
  const [received24h, received7d, quarantined7d, quarantineNow, created7d] = await Promise.all([
    q('SELECT COUNT(*) AS n FROM email_inbound_seen WHERE created_at >= NOW() - INTERVAL 1 DAY').then(n),
    q('SELECT COUNT(*) AS n FROM email_inbound_seen WHERE created_at >= NOW() - INTERVAL 7 DAY').then(n),
    q('SELECT COUNT(*) AS n FROM email_quarantine WHERE received_at >= NOW() - INTERVAL 7 DAY').then(n),
    q('SELECT COUNT(*) AS n FROM email_quarantine').then(n),
    q("SELECT COUNT(*) AS n FROM tickets WHERE owner_id LIKE 'mail:%' AND created_at >= NOW() - INTERVAL 7 DAY").then(n),
  ]);
  const byStatus = Object.fromEntries((await db(`SELECT status, COUNT(*) AS n FROM email_outbox WHERE created_at >= NOW() - INTERVAL 7 DAY GROUP BY status`).catch(() => []))
    .map(r => [r.status, Number(r.n)]));
  const [sent24h, pendingNow, oldestPending, lastSent, lastFailed] = await Promise.all([
    q("SELECT COUNT(*) AS n FROM email_outbox WHERE status = 'sent' AND sent_at >= NOW() - INTERVAL 1 DAY").then(n),
    q("SELECT COUNT(*) AS n FROM email_outbox WHERE status IN ('pending', 'sending')").then(n),
    db("SELECT TIMESTAMPDIFF(MINUTE, MIN(created_at), NOW()) AS m FROM email_outbox WHERE status IN ('pending', 'sending')").then(r => (r[0]?.m == null ? null : Number(r[0].m))).catch(() => null),
    db("SELECT MAX(sent_at) AS at FROM email_outbox WHERE status = 'sent'").then(r => r[0]?.at || null).catch(() => null),
    db("SELECT updated_at AS at, last_error FROM email_outbox WHERE status = 'failed' ORDER BY updated_at DESC LIMIT 1").then(r => r[0] || null).catch(() => null),
  ]);
  // The most frequent errors of the week (sending), for « what is wrong »
  const topErrors = (await db(`SELECT LEFT(last_error, 160) AS error, COUNT(*) AS n FROM email_outbox
    WHERE last_error IS NOT NULL AND updated_at >= NOW() - INTERVAL 7 DAY GROUP BY LEFT(last_error, 160) ORDER BY n DESC LIMIT 3`).catch(() => []))
    .map(r => ({ error: r.error, count: Number(r.n) }));

  const lastIn = webhook ? s.last_inbound_at || null : s.last_fetch_at || null;
  const minutesSince = at => (at ? Math.round((Date.now() - new Date(at).getTime()) / 60000) : null);
  const checks = [];
  if (!s.enabled) checks.push({ key: 'disabled', level: 'warn', label: 'Tickets par e-mail désactivés' });
  else if (webhook) checks.push({ key: 'inbound', level: lastIn ? 'ok' : 'warn', label: lastIn ? 'Réception par webhook : dernier message reçu' : 'Réception par webhook : aucun message reçu pour l\'instant', at: lastIn });
  else {
    const m = minutesSince(lastIn);
    checks.push({ key: 'inbound', level: m === null ? 'warn' : m <= 10 ? 'ok' : 'bad', label: m === null ? 'Boîte jamais lue' : m <= 10 ? 'Boîte lue récemment' : 'La boîte n\'est plus lue depuis plus de 10 minutes', at: lastIn });
  }
  if (s.last_error) checks.push({ key: 'last_error', level: 'bad', label: 'Dernière erreur', detail: s.last_error });
  checks.push(byStatus.failed
    ? { key: 'failed', level: 'bad', label: 'Messages abandonnés sur 7 jours (voir la file d\'envoi)', count: byStatus.failed }
    : { key: 'failed', level: 'ok', label: 'Aucun message abandonné sur 7 jours' });
  checks.push(oldestPending !== null && oldestPending > 60
    ? { key: 'pending', level: 'warn', label: 'Un message attend d\'être envoyé depuis plus d\'une heure', count: pendingNow }
    : { key: 'pending', level: 'ok', label: 'File d\'envoi à jour', count: pendingNow });
  if (quarantined7d) checks.push({ key: 'quarantine', level: 'warn', label: 'Messages mis en quarantaine sur 7 jours', count: quarantined7d });
  checks.push(...await require('./emailSigning').problems(db)); // v12.4: DKIM key, S/MIME certificate

  return {
    inbound: { mode: webhook ? 'webhook' : 'imap', lastAt: lastIn, received24h, received7d, created7d, quarantined7d, quarantineNow },
    outbound: { sent24h, sent7d: byStatus.sent || 0, failed7d: byStatus.failed || 0, cancelled7d: byStatus.cancelled || 0, pendingNow, oldestPendingMinutes: oldestPending, lastSentAt: lastSent, lastFailure: lastFailed ? { at: lastFailed.at, error: lastFailed.last_error } : null, topErrors },
    checks,
    level: checks.some(c => c.level === 'bad') ? 'bad' : checks.some(c => c.level === 'warn') ? 'warn' : 'ok',
  };
}

module.exports = { report };

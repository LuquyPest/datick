// v20.3 (conception/v20-integrations.md): everything the space is connected to, in one list. Read only:
// each connection keeps its table, its engine and its page (href). An item:
//   { id, kind, group, name, state, at, okAt, week, failed, problem, note, href }
//   group    requesters | team | data
//   name     typed by a person (a source, an extension), or null: the dashboard names the kind
//   state    off       nothing entered
//            paused    entered, not turned on
//            waiting   on, nothing exchanged yet
//            ok
//            watch     works, something to look at: note { code, n }, or a refusal that is not the connection's fault
//            failed    the last exchange failed: problem { reason, at }
// No address, number, key nor text of an error leaves from here: a reason is one word (utils/exchanges.js).
const X = require('./exchanges');

const rows = (db, sql, params) => db(sql, params).catch(() => []);
const time = d => (d ? new Date(d).getTime() : 0);
// A failure about one message or one person says nothing against the connection
const ONE_OFF = ['recipient', 'window', 'size', 'format', 'signature'];

async function overview(db, guildId) {
  const seen = await X.summary(db);
  const list = [];
  // on, set: turned on, entered · error: the last one kept by the engine, for what happened before this journal
  const add = async ({ id, kind = id, group, name = null, set, on, href, error = null, at = null, okAt = null, note = null, broken = null, count }) => {
    const s = seen.get(id) || { at: null, okAt: null, badAt: null, week: 0, failed: 0 };
    const good = time(okAt) > time(s.okAt) ? okAt : s.okAt, lastAt = time(at) > time(s.at) ? at : s.at;
    let problem = broken ? { reason: broken, at: null } : null, refused = false;
    if (!problem && s.badAt && time(s.badAt) >= time(good)) {
      // Dates hold to the second: within one, the last line written tells
      const [bad] = (await Promise.all(['failed', 'refused', 'ok'].map(result => X.list(db, { connector: id, result, limit: 1 })))).flatMap(r => r.rows).sort((a, b) => time(b.at) - time(a.at) || Number(b.id.replace(/\D/g, '')) - Number(a.id.replace(/\D/g, '')));
      if (bad && bad.result !== 'ok') { problem = { reason: bad.reason || 'other', at: bad.at }; refused = bad.result === 'refused' || ONE_OFF.includes(bad.reason); }
    }
    if (!problem && error && !s.at) problem = { reason: X.reasonOf(0, error), at: null };
    const state = !set ? 'off' : broken ? 'failed' : !on ? 'paused' : problem ? (refused ? 'watch' : 'failed') : note ? 'watch' : lastAt || good ? 'ok' : 'waiting';
    list.push({ id, kind, group, name, state, at: lastAt || null, okAt: good || null, week: s.week, failed: s.failed, problem: ['failed', 'watch'].includes(state) ? problem : null, note: state === 'watch' && !problem ? note : null, href, ...(count === undefined ? {} : { count }) });
  };

  // ── Where the requesters write ──
  const [e] = await rows(db, 'SELECT enabled, address, inbound_mode, last_fetch_at, last_inbound_at, last_error FROM email_settings WHERE id = 1');
  const [late] = await rows(db, "SELECT COUNT(*) AS n FROM email_outbox WHERE status = 'pending' AND created_at < NOW() - INTERVAL 1 HOUR"), [held] = await rows(db, 'SELECT COUNT(*) AS n FROM email_quarantine');
  const webhook = e?.inbound_mode === 'webhook', read = webhook ? e.last_inbound_at : e?.last_fetch_at;
  const stale = !!Number(e?.enabled) && !webhook && !!read && Date.now() - time(read) > 3600000;
  await add({ id: 'email', group: 'requesters', set: !!e?.address, on: !!Number(e?.enabled), href: '/reglages/integrations', error: e?.last_error, at: read, okAt: e?.last_error ? null : read, broken: stale ? 'stale' : null,
    note: Number(late?.n) ? { code: 'mailLate', n: Number(late.n) } : Number(held?.n) ? { code: 'quarantine', n: Number(held.n) } : null });

  const messaging = require('./messaging');
  for (const c of messaging.CHANNELS) {
    const s = await messaging.load(db, c);
    await add({ id: c, group: 'requesters', set: Object.values(s.secrets).some(Boolean) || s.enabled, on: s.enabled, href: `/reglages/canaux?branchement=${c}`, error: s.lastError, at: s.lastInboundAt, okAt: s.lastError ? null : s.lastInboundAt });
  }
  const t = await require('./telephony').load(db);
  await add({ id: 'phone', group: 'requesters', set: !!t.token, on: t.enabled, href: '/reglages/telephonie', error: t.lastError, at: t.lastCallAt, okAt: t.lastError ? null : t.lastCallAt });
  const [g] = await rows(db, 'SELECT widget_enabled, widget_token, webhooks_enabled, webhook_url, api_keys_enabled FROM guild_config WHERE id = 1');
  const widget = !!Number(g?.widget_enabled), mail = widget && !(await require('./instanceMail').mailSettings().catch(() => ({}))).enabled;
  await add({ id: 'widget', group: 'requesters', set: !!g?.widget_token, on: widget, href: '/reglages/widget', broken: mail ? 'instanceMail' : null });

  // ── The tools of the team ──
  const chat = await require('./chatIntegrations').view(db, guildId), dev = await require('./devIntegrations').settings(db, guildId), crm = await require('./crm').settings(db);
  for (const k of ['slack', 'teams']) await add({ id: k, group: 'team', set: chat[k].configured, on: chat[k].active, href: `/reglages/messageries?branchement=${k}` });
  for (const k of ['github', 'gitlab', 'jira']) await add({ id: k, group: 'team', set: dev[k].hasToken, on: dev[k].enabled, href: `/reglages/outils?branchement=${k}` });
  await add({ id: 'crm', group: 'team', name: null, set: !!crm.provider, on: !!crm.provider, href: '/reglages/outils?branchement=crm', okAt: crm.lastSync?.at || null, at: crm.lastSync?.at || null });

  // ── What tools send and receive ──
  for (const m of await require('./monitoringAlerts').listSources(db, guildId)) await add({ id: `monitoring:${m.id}`, kind: 'monitoring', group: 'data', name: m.name, set: true, on: m.active, href: `/reglages/supervision?branchement=${m.id}`, at: m.lastAt, okAt: m.lastAt });
  const last = await rows(db, "SELECT status FROM webhook_deliveries WHERE target = 'space' AND status IN ('delivered', 'failed') ORDER BY id DESC LIMIT ?", [require('./webhookDeliveries').DISABLE_AFTER]);
  const cut = !Number(g?.webhooks_enabled) && !!g?.webhook_url && last.length === require('./webhookDeliveries').DISABLE_AFTER && last.every(r => r.status === 'failed');
  const [waits] = await rows(db, "SELECT COUNT(*) AS n FROM webhook_deliveries WHERE target = 'space' AND status = 'pending'");
  await add({ id: 'webhook', group: 'data', set: !!g?.webhook_url, on: !!Number(g?.webhooks_enabled), href: '/reglages/extensions?branchement=webhook', broken: cut ? 'stopped' : null, note: Number(waits?.n) ? { code: 'deliveries', n: Number(waits.n) } : null });
  for (const x of await require('./extensions').list(db)) await add({ id: `extension:${x.id}`, kind: 'extension', group: 'data', name: x.name, set: true, on: x.active, href: `/reglages/extensions?branchement=${x.id}`, okAt: x.webhook ? null : x.installedAt });
  const [k] = await rows(db, `SELECT COUNT(*) AS n, MAX(last_used_at) AS used, SUM(expires_at > NOW() AND expires_at <= NOW() + INTERVAL 14 DAY) AS soon FROM api_keys
    WHERE active = 1 AND (expires_at IS NULL OR expires_at > NOW()) AND id NOT IN (SELECT api_key_id FROM extensions WHERE api_key_id IS NOT NULL)`);
  await add({ id: 'api', group: 'data', set: Number(k?.n) > 0, on: !!Number(g?.api_keys_enabled), href: '/reglages/api', at: k?.used, okAt: k?.used, count: Number(k?.n) || 0, note: Number(k?.soon) ? { code: 'keys', n: Number(k.soon) } : null });
  return list;
}

module.exports = { overview };

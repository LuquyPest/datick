// What the subscribers of the status page receive (v23.3, conception/v23-statut.md): a notice is written
// once (its « dedupe » key), with one delivery for each subscriber concerned. The first ones leave at once,
// the others with the « status-page » job; a server that refuses for a while is tried again. Before each
// e-mail what it says is checked: page taken down, incident no longer published or maintenance moved on,
// nothing leaves.
const { parseJsonField } = require('./jsonField');

const TEMPLATE = { opened: 'statusIncident', updated: 'statusUpdate', resolved: 'statusResolved', component: 'statusComponent' };
const MAINTENANCE = ['planned', 'reminder', 'changed', 'started', 'done', 'cancelled'];
const templateOf = kind => TEMPLATE[kind] || (MAINTENANCE.includes(kind) ? 'statusMaintenance' : TEMPLATE.opened);
const BACKOFF_MIN = [1, 5, 15, 60];
const TOO_OLD_HOURS = 24, AT_ONCE = 20, KEEP_DAYS = 30;

const base = () => String(require('./config').config.webServerBaseUrl || '').replace(/\/$/, '');
const idsOf = v => { const a = parseJsonField(v, null); return Array.isArray(a) ? a.map(Number).filter(n => Number.isInteger(n) && n > 0) : []; };
const TEXTS = require('./locales/statusPage');
const textsOf = lang => TEXTS[lang] || TEXTS.en;
// A date read far from the space: with its time zone
const whenIn = (lang, d) => new Date(d).toLocaleString(textsOf(lang).locale, { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZoneName: 'short', timeZone: 'Europe/Paris' });

// The e-mail of one subscriber. v: what the notice holds { title, body, components (names), status, startsAt, endsAt }
function mailOf({ space, guildId }, kind, v, { lang = 'fr', token = null } = {}) {
  const T = textsOf(lang), at = path => `${base()}/statut/${guildId}${path}`;
  const vars = { space, title: v.title, body: v.body || '', link: at(`?lang=${lang}`),
    unsubscribe: token ? at(`/desabonner?t=${token}&lang=${lang}`) : '…', choose: token ? at(`/abonnement?t=${token}&lang=${lang}`) : '…',
    touched: v.components?.length ? `\n\n${T.touched.replace('{n}', v.components.join(', '))}` : '' };
  if (kind === 'component') vars.state = T[`s_${v.status}`];
  if (MAINTENANCE.includes(kind)) Object.assign(vars, { what: T[`m_${kind}`], begins: whenIn(lang, v.startsAt), ends: whenIn(lang, v.endsAt) });
  if (kind === 'component' || MAINTENANCE.includes(kind)) vars.text = v.body ? `\n\n${v.body}` : '';
  return { template: templateOf(kind), vars };
}
function render(ctx, kind, v, lang) {
  const m = mailOf(ctx, kind, v, { lang }), { subject, text } = require('./instanceMail').renderMail(m.template, lang, m.vars);
  return { subject, text };
}

// Made-up values, for the page of the messages sent (utils/outgoing.js)
const sample = (lang, day, link) => ({ what: textsOf(lang).m_planned, state: textsOf(lang).s_degraded, begins: whenIn(lang, day), ends: whenIn(lang, day.getTime() + 2 * 3600e3), touched: '', text: '\n\n…', choose: link });

// The confirmed subscribers who follow one of these components; none named: everybody
async function concerned(q, componentIds = []) {
  const subs = await q('SELECT id, component_ids FROM status_subscribers WHERE confirmed_at IS NOT NULL ORDER BY id LIMIT 10000');
  if (!componentIds.length) return subs.map(s => s.id);
  return subs.filter(s => { const own = idsOf(s.component_ids); return !own.length || own.some(id => componentIds.includes(id)); }).map(s => s.id);
}
const countFor = async (db, componentIds = []) => (await concerned(db, componentIds).catch(() => [])).length;

// Writes the notice and its deliveries (q: a query function, bound to a transaction when there is one).
// → the number of people it is for; 0 when the page is not online or when it was already written
async function queue(q, { kind, source = null, sourceId = null, dedupe = null, vars, componentIds = [], by = null }) {
  const [c] = await q('SELECT status_page_enabled AS e FROM guild_config WHERE id = 1');
  if (Number(c?.e) !== 1) return 0;
  const people = await concerned(q, componentIds);
  const r = await q('INSERT IGNORE INTO status_notices (kind, source, source_id, dedupe, vars, recipients, by_tag) VALUES (?, ?, ?, ?, ?, ?, ?)', [kind, source, sourceId, dedupe, JSON.stringify(vars), people.length, by]);
  if (!r.affectedRows) return 0;
  for (let i = 0; i < people.length; i += 1000) await q('INSERT IGNORE INTO status_deliveries (notice_id, subscriber_id) VALUES ?', [people.slice(i, i + 1000).map(id => [r.insertId, id])]);
  return people.length;
}

// Is it still true, and still public?
async function stillTrue(db, n) {
  if (!Number(n.fresh)) return false;
  if (n.source === 'incident') {
    const [i] = await db('SELECT public, resolved_at FROM incidents WHERE id = ?', [n.source_id]);
    return !!i && Number(i.public) === 1 && (n.kind === 'resolved' || !i.resolved_at);
  }
  if (n.source === 'maintenance') {
    const [m] = await db('SELECT status FROM status_maintenances WHERE id = ?', [n.source_id]);
    const ok = { planned: ['planned'], reminder: ['planned'], changed: ['planned', 'running'], started: ['running'], done: ['done'], cancelled: ['cancelled'] }[n.kind] || [];
    return ok.includes(m?.status);
  }
  return true;
}

// Sends what waits. Each delivery is claimed first: two runs at once never send it twice.
async function flush(db, guildId, { limit = AT_ONCE, until = Infinity } = {}) {
  const rows = await db(`SELECT d.id, d.tries, n.id AS notice_id, n.kind, n.source, n.source_id, n.vars, n.created_at >= NOW() - INTERVAL ${TOO_OLD_HOURS} HOUR AS fresh, s.email, s.unsub_token, s.lang
    FROM status_deliveries d JOIN status_notices n ON n.id = d.notice_id JOIN status_subscribers s ON s.id = d.subscriber_id
    WHERE d.state = 'queued' AND d.next_at <= NOW() AND s.confirmed_at IS NOT NULL ORDER BY d.id LIMIT ?`, [limit]);
  if (!rows.length) return 0;
  const S = require('./statusPage'), online = (await S.settings(db)).enabled, space = await S.spaceName(db, guildId), truth = new Map();
  let sent = 0;
  for (const d of rows) {
    if (Date.now() > until) break;
    const claim = await db("UPDATE status_deliveries SET state = 'sending', tries = tries + 1, claimed_at = NOW() WHERE id = ? AND state = 'queued'", [d.id]);
    if (!claim.affectedRows) continue;
    if (!truth.has(d.notice_id)) truth.set(d.notice_id, online && await stillTrue(db, d));
    const end = state => db('UPDATE status_deliveries SET state = ?, done_at = NOW() WHERE id = ?', [state, d.id]);
    if (!truth.get(d.notice_id)) { await end('dropped'); continue; }
    try {
      await require('./instanceMail').sendInstanceMail({ to: d.email, lang: d.lang, ...mailOf({ space, guildId }, d.kind, parseJsonField(d.vars, {}), { lang: d.lang, token: d.unsub_token }) });
      await end('sent'); sent++;
    } catch (err) {
      console.error('statut: envoi', err.message);
      const wait = BACKOFF_MIN[d.tries];
      // Refused for good (no e-mail set on the instance, wrong address, 5xx) or tried enough
      if (!wait || err.status === 409 || err.status === 400 || Number(err.responseCode) >= 500) await end('failed');
      else await db("UPDATE status_deliveries SET state = 'queued', next_at = NOW() + INTERVAL ? MINUTE WHERE id = ?", [wait, d.id]);
    }
  }
  return sent;
}

// Left half-way by a stop: tried again. Old deliveries are deleted, the notices stay for the history.
async function tidy(db) {
  await db("UPDATE status_deliveries SET state = 'queued', next_at = NOW() WHERE state = 'sending' AND claimed_at < NOW() - INTERVAL 10 MINUTE");
  await db(`DELETE FROM status_deliveries WHERE state NOT IN ('queued', 'sending') AND done_at < NOW() - INTERVAL ${KEEP_DAYS} DAY`);
}
// Those that failed in the last day, on request
async function retryFailed(db, guildId) {
  const r = await db("UPDATE status_deliveries d JOIN status_notices n ON n.id = d.notice_id SET d.state = 'queued', d.tries = 0, d.next_at = NOW() WHERE d.state = 'failed' AND n.created_at >= NOW() - INTERVAL 1 DAY");
  await flush(db, guildId);
  return Number(r.affectedRows) || 0;
}
// The last sendings, with where each stands
async function recent(db, limit = 20) {
  return (await db(`SELECT n.*, SUM(d.state = 'sent') AS sent, SUM(d.state = 'failed') AS failed, SUM(d.state = 'dropped') AS dropped, SUM(d.state IN ('queued', 'sending')) AS waiting
    FROM (SELECT * FROM status_notices ORDER BY id DESC LIMIT ?) n LEFT JOIN status_deliveries d ON d.notice_id = n.id GROUP BY n.id ORDER BY n.id DESC`, [limit]))
    .map(n => ({ id: n.id, kind: n.kind, source: n.source, sourceId: n.source_id, title: parseJsonField(n.vars, {}).title || '', recipients: Number(n.recipients), sent: Number(n.sent || 0), failed: Number(n.failed || 0), dropped: Number(n.dropped || 0), waiting: Number(n.waiting || 0), by: n.by_tag, at: n.created_at }));
}

module.exports = { MAINTENANCE, base, idsOf, whenIn, sample, mailOf, render, concerned, countFor, queue, flush, tidy, retryFailed, recent };

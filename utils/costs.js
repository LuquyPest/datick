// Costs (v5.4, conception/v5.md §3.16): what a ticket costs — the time spent (utils/ticketTime.js)
// at an hourly rate (the person's, else the ticket team's, else the space's), a fixed amount per
// ticket, and the costs added to a ticket (travel, a part…). Reports by ticket, organisation,
// person, team and period: what the support costs, never an invoice nor a price. Amounts in cents.
// v21.4: each amount says which rate was taken and why; time that no rate covers is reported; rates are
// tried on real tickets before they are saved, and every change is kept (cost_rate_history).

const MAX_CENTS = 100000000; // 1 000 000.00
const CURRENCIES = ['EUR', 'USD', 'GBP', 'CHF', 'CAD'];

async function settings(db) {
  const [c] = await db('SELECT cost_currency, cost_default_rate_cents, cost_fixed_cents FROM guild_config WHERE id = 1').catch(() => []);
  const rates = await db('SELECT scope, target_id, hourly_cents FROM cost_rates').catch(() => []);
  return {
    currency: CURRENCIES.includes(c?.cost_currency) ? c.cost_currency : 'EUR',
    defaultRateCents: Number(c?.cost_default_rate_cents) || 0, fixedCents: Number(c?.cost_fixed_cents) || 0,
    userRates: Object.fromEntries(rates.filter(r => r.scope === 'user').map(r => [String(r.target_id), Number(r.hourly_cents)])),
    teamRates: Object.fromEntries(rates.filter(r => r.scope === 'team').map(r => [String(r.target_id), Number(r.hourly_cents)])),
  };
}
const cents = v => { const n = Math.round(Number(v)); return Number.isInteger(n) && n >= 0 && n <= MAX_CENTS ? n : null; };
async function cleanSettings(db, input = {}) {
  const currency = CURRENCIES.includes(input.currency) ? input.currency : 'EUR';
  const def = cents(input.defaultRateCents ?? 0), fixed = cents(input.fixedCents ?? 0);
  if (def === null || fixed === null) return { error: 'Montant invalide' };
  const users = Object.entries(input.userRates || {}), teams = Object.entries(input.teamRates || {});
  if (users.length > 500 || teams.length > 100) return { error: 'Trop de taux' };
  for (const [, v] of [...users, ...teams]) if (v === null || v === '' || cents(v) === null) return { error: 'Taux horaire invalide' };
  // A rate already there stays allowed for somebody who left: their past hours keep it
  const there = await settings(db);
  const staff = users.length ? (await db("SELECT user_id FROM dashboard_users WHERE user_id IN (?) AND role IN ('support', 'fondateur')", [users.map(([k]) => k)])).map(r => String(r.user_id)) : [];
  if (users.some(([k]) => !staff.includes(String(k)) && there.userRates[String(k)] === undefined)) return { error: 'Un taux par personne ne vaut que pour le staff' };
  const teamIds = teams.length ? (await db('SELECT id FROM teams WHERE id IN (?)', [teams.map(([k]) => Number(k))])).map(r => String(r.id)) : [];
  if (teams.some(([k]) => !teamIds.includes(String(k)) && there.teamRates[String(k)] === undefined)) return { error: 'Équipe introuvable' };
  const amounts = list => Object.fromEntries(list.map(([k, v]) => [String(k), cents(v)]));
  return { value: { currency, defaultRateCents: def, fixedCents: fixed, userRates: amounts(users), teamRates: amounts(teams) } };
}
// What differs between two settings: [{ what: currency | default | fixed | user | team, id?, name?, from, to }]
async function differences(db, a, b) {
  const out = [];
  for (const [what, key] of [['currency', 'currency'], ['default', 'defaultRateCents'], ['fixed', 'fixedCents']]) if (a[key] !== b[key]) out.push({ what, from: a[key], to: b[key] });
  const names = { team: new Map((await db('SELECT id, name FROM teams')).map(t => [String(t.id), t.name])), user: new Map((await db('SELECT user_id, username FROM dashboard_users')).map(u => [String(u.user_id), u.username])) };
  for (const [what, key] of [['team', 'teamRates'], ['user', 'userRates']]) {
    for (const id of new Set([...Object.keys(a[key]), ...Object.keys(b[key])])) if (a[key][id] !== b[key][id]) out.push({ what, id, name: names[what].get(id) || null, from: a[key][id] ?? null, to: b[key][id] ?? null });
  }
  return out;
}
async function saveSettings(db, input = {}, actor = null) {
  const r = await cleanSettings(db, input);
  if (r.error) return r;
  const v = r.value, before = await settings(db), changes = await differences(db, before, v);
  await db('UPDATE guild_config SET cost_currency = ?, cost_default_rate_cents = ?, cost_fixed_cents = ? WHERE id = 1', [v.currency, v.defaultRateCents, v.fixedCents]);
  await db('DELETE FROM cost_rates');
  const rows = [...Object.entries(v.userRates).map(([k, c]) => ['user', k, c]), ...Object.entries(v.teamRates).map(([k, c]) => ['team', k, c])];
  for (const row of rows) await db('INSERT INTO cost_rates (scope, target_id, hourly_cents) VALUES (?, ?, ?)', row);
  if (changes.length) await db('INSERT INTO cost_rate_history (settings, changes, by_id, by_tag) VALUES (?, ?, ?, ?)', [JSON.stringify(v), JSON.stringify(changes), actor?.id || null, actor?.username || null]);
  return { ok: true };
}
// The last changes; « before » is what was in place just before, to be taken back into the form
async function settingsHistory(db) {
  const rows = await db('SELECT id, settings, changes, by_tag, created_at FROM cost_rate_history ORDER BY id DESC LIMIT 50');
  const read = v => require('./jsonField').parseJsonField(v, null);
  return rows.map(r => ({ id: r.id, by: r.by_tag || null, at: r.created_at, changes: read(r.changes) || [], settings: read(r.settings) }));
}
// The hourly rate of a time entry: the person's, else the ticket team's, else the space's. source « none »:
// nobody set one (a rate of 0 given to a person or a team is a choice, and is not reported)
function rateFor(s, userId, teamId) {
  const user = s.userRates[String(userId)], team = teamId ? s.teamRates[String(teamId)] : undefined;
  if (user !== undefined) return { cents: user, source: 'user' };
  if (team !== undefined) return { cents: team, source: 'team' };
  return { cents: s.defaultRateCents, source: s.defaultRateCents ? 'space' : 'none' };
}
const rateOf = (s, userId, teamId) => rateFor(s, userId, teamId).cents;
const secondsOf = e => Number(e.seconds ?? Math.min(Math.max(0, (Date.now() - new Date(e.started_at).getTime()) / 1000), 8 * 3600));

// ── Costs added to a ticket ──
async function listExtras(db, ticketId) {
  return (await db('SELECT id, label, amount_cents, created_by_tag, created_at FROM ticket_costs WHERE ticket_id = ? ORDER BY id', [ticketId]).catch(() => []))
    .map(x => ({ id: x.id, label: x.label, amountCents: Number(x.amount_cents), by: x.created_by_tag, createdAt: x.created_at }));
}
async function addExtra(db, ticketId, input, actor) {
  const label = typeof input.label === 'string' ? input.label.replace(/\s+/g, ' ').trim().slice(0, 120) : '';
  const amount = cents(input.amountCents);
  if (!label) return { error: 'Libellé requis' };
  if (!amount) return { error: 'Montant invalide' };
  const [n] = await db('SELECT COUNT(*) AS n FROM ticket_costs WHERE ticket_id = ?', [ticketId]);
  if (Number(n.n) >= 100) return { error: '100 frais au plus par ticket' };
  const ins = await db('INSERT INTO ticket_costs (ticket_id, label, amount_cents, created_by_id, created_by_tag) VALUES (?, ?, ?, ?, ?)', [ticketId, label, amount, actor?.id || null, actor?.username || null]);
  await require('./audit').recordEvent(db, { actor, action: 'ticket_cost_add', ticketId, details: { label, amountCents: amount } });
  return { ok: true, id: ins.insertId };
}
async function removeExtra(db, ticketId, id, actor) {
  const r = await db('DELETE FROM ticket_costs WHERE id = ? AND ticket_id = ?', [id, ticketId]);
  if (!r.affectedRows) return { error: 'Frais introuvable', status: 404 };
  await require('./audit').recordEvent(db, { actor, action: 'ticket_cost_delete', ticketId, details: { id } });
  return { ok: true };
}

// The cost of one ticket: { time: [{ userTag, seconds, rateCents, source, rates, entries, cents }], fixedCents,
// extras, totalCents }. rates: the three levels looked at, in order, with null where none is set.
async function ticketCost(db, ticketId, s = null) {
  s = s || await settings(db);
  const [t] = await db('SELECT t.id, t.subject, t.status, t.team_id, t.created_at, tm.name AS team FROM tickets t LEFT JOIN teams tm ON tm.id = t.team_id WHERE t.id = ?', [ticketId]);
  const entries = await db('SELECT id, user_id, user_tag, seconds, started_at, source, note FROM ticket_time WHERE ticket_id = ? ORDER BY started_at, id', [ticketId]);
  const byUser = new Map();
  for (const e of entries) {
    const k = String(e.user_id), rate = rateFor(s, k, t?.team_id);
    const x = byUser.get(k) || { userId: k, userTag: e.user_tag, seconds: 0, rateCents: rate.cents, source: rate.source, entries: [],
      rates: { user: s.userRates[k] ?? null, team: t?.team_id ? s.teamRates[String(t.team_id)] ?? null : null, space: s.defaultRateCents || null } };
    x.seconds += secondsOf(e);
    if (x.entries.length < 100) x.entries.push({ id: e.id, at: e.started_at, seconds: Math.round(secondsOf(e)), running: e.seconds === null, manual: e.source === 'manual', note: e.note || null });
    byUser.set(k, x);
  }
  const time = [...byUser.values()].map(x => ({ ...x, seconds: Math.round(x.seconds), cents: Math.round(x.seconds / 3600 * x.rateCents) }));
  const extras = await listExtras(db, ticketId);
  const totalCents = time.reduce((n, x) => n + x.cents, 0) + s.fixedCents + extras.reduce((n, x) => n + x.amountCents, 0);
  return { currency: s.currency, ticket: t ? { id: t.id, subject: t.subject, status: t.status, team: t.team || null, createdAt: t.created_at } : null, time, fixedCents: s.fixedCents, extras, totalCents };
}

// Report over a period: time by its date, costs added by their date, the fixed amount per ticket
// opened in the period. by: ticket | organization | user | team. vis: the reader's visibility filter.
// within: { by, key } keeps one line of another report (the tickets of one organisation); s: other rates, to try
async function report(db, { from, to, by = 'organization', vis: all, within = null, s = null }) {
  s = s || await settings(db);
  const inside = { organization: 't.organization_id', team: 't.team_id' }[within?.by];
  const vis = inside ? { sql: `${all.sql} AND ${within.key ? `${inside} = ?` : `${inside} IS NULL`}`, params: [...all.params, ...(within.key ? [Number(within.key) || 0] : [])] } : all;
  const mine = who => within?.by !== 'user' || String(who || '') === String(within.key);
  const time = await db(`SELECT tt.ticket_id, tt.user_id, tt.user_tag, tt.seconds, tt.started_at, t.team_id, t.organization_id, t.subject
    FROM ticket_time tt JOIN tickets t ON t.id = tt.ticket_id WHERE tt.started_at >= ? AND tt.started_at < ? AND ${vis.sql}`, [from, to, ...vis.params]);
  const extras = await db(`SELECT c.ticket_id, c.amount_cents, c.created_by_id, t.team_id, t.organization_id, t.subject
    FROM ticket_costs c JOIN tickets t ON t.id = c.ticket_id WHERE c.created_at >= ? AND c.created_at < ? AND ${vis.sql}`, [from, to, ...vis.params]);
  const opened = s.fixedCents ? await db(`SELECT t.id AS ticket_id, t.team_id, t.organization_id, t.subject FROM tickets t WHERE t.created_at >= ? AND t.created_at < ? AND ${vis.sql}`, [from, to, ...vis.params]) : [];
  const names = {
    organization: Object.fromEntries((await db('SELECT id, name FROM organizations').catch(() => [])).map(o => [String(o.id), o.name])),
    team: Object.fromEntries((await db('SELECT id, name FROM teams').catch(() => [])).map(o => [String(o.id), o.name])),
    user: Object.fromEntries((await db('SELECT user_id, username FROM dashboard_users')).map(u => [String(u.user_id), u.username])),
  };
  const rows = new Map();
  const keyOf = (r, who) => (by === 'ticket' ? String(r.ticket_id) : by === 'user' ? String(who || '') : by === 'team' ? String(r.team_id || '') : String(r.organization_id || ''));
  const label = (k, r) => (by === 'ticket' ? `#${k}${r.subject ? ` ${r.subject}` : ''}` : k ? (names[by][k] || k) : by === 'user' ? '(personne)' : by === 'team' ? 'Sans équipe' : 'Sans organisation');
  const row = (k, r) => { if (!rows.has(k)) rows.set(k, { key: k, label: label(k, r), seconds: 0, timeCents: 0, fixedCents: 0, extraCents: 0, unratedSeconds: 0, tickets: new Set() }); return rows.get(k); };
  const gaps = new Map(); // who worked without any rate
  for (const e of time) {
    if (!mine(e.user_id)) continue;
    const x = row(keyOf(e, e.user_id), e), sec = secondsOf(e), rate = rateFor(s, e.user_id, e.team_id);
    x.seconds += sec; x.timeCents += sec / 3600 * rate.cents; x.tickets.add(e.ticket_id);
    if (rate.source !== 'none') continue;
    x.unratedSeconds += sec;
    const g = gaps.get(String(e.user_id)) || { userId: String(e.user_id), name: names.user[String(e.user_id)] || e.user_tag, seconds: 0, tickets: new Set() };
    g.seconds += sec; g.tickets.add(e.ticket_id); gaps.set(g.userId, g);
  }
  for (const c of extras) { if (!mine(c.created_by_id)) continue; const x = row(keyOf(c, c.created_by_id), c); x.extraCents += Number(c.amount_cents); x.tickets.add(c.ticket_id); }
  if (by !== 'user' && within?.by !== 'user') for (const o of opened) { const x = row(keyOf(o), o); x.fixedCents += s.fixedCents; x.tickets.add(o.ticket_id); }
  const out = [...rows.values()].map(x => ({ key: x.key, label: x.label, tickets: x.tickets.size, seconds: Math.round(x.seconds), timeCents: Math.round(x.timeCents), fixedCents: x.fixedCents, extraCents: x.extraCents, unratedSeconds: Math.round(x.unratedSeconds),
    totalCents: Math.round(x.timeCents) + x.fixedCents + x.extraCents })).sort((a, b) => b.totalCents - a.totalCents);
  const sum = k => out.reduce((n, x) => n + x[k], 0);
  return { currency: s.currency, by, rows: out, totalCents: sum('totalCents'), sums: { seconds: sum('seconds'), timeCents: sum('timeCents'), fixedCents: sum('fixedCents'), extraCents: sum('extraCents'), unratedSeconds: sum('unratedSeconds') },
    unrated: [...gaps.values()].map(g => ({ ...g, seconds: Math.round(g.seconds), tickets: g.tickets.size })).sort((a, b) => b.seconds - a.seconds) };
}
// Rates tried before they are saved: the same period with the ones in place and with the ones written.
// ticketId: this ticket too, line by line. Nothing is written.
async function trySettings(db, input, { from, to, vis, ticketId = null }) {
  const c = await cleanSettings(db, input);
  if (c.error) return c;
  const now = await settings(db), read = (by, s) => report(db, { from, to, by, vis, s });
  const [b, a, ub, ua] = [await read('ticket', now), await read('ticket', c.value), await read('user', now), await read('user', c.value)];
  const pair = (x, y, only) => {
    const old = new Map(x.rows.map(r => [r.key, r])), next = new Map(y.rows.map(r => [r.key, r]));
    return [...new Set([...old.keys(), ...next.keys()])].map(k => ({ key: k, label: (next.get(k) || old.get(k)).label, before: old.get(k)?.[only] || 0, after: next.get(k)?.[only] || 0 }))
      .filter(r => r.before !== r.after).sort((p, q) => Math.abs(q.after - q.before) - Math.abs(p.after - p.before));
  };
  const tickets = pair(b, a, 'totalCents');
  return { value: { currency: { before: now.currency, after: c.value.currency }, before: { totalCents: b.totalCents, unratedSeconds: b.sums.unratedSeconds }, after: { totalCents: a.totalCents, unratedSeconds: a.sums.unratedSeconds },
    people: pair(ub, ua, 'timeCents').slice(0, 20), tickets: tickets.slice(0, 5), changed: tickets.length, read: new Set([...b.rows, ...a.rows].map(r => r.key)).size, changes: await differences(db, now, c.value),
    ticket: ticketId ? { before: await ticketCost(db, ticketId, now), after: await ticketCost(db, ticketId, c.value) } : null } };
}
function reportCsv(r) {
  const { csvCell } = require('./csv');
  const money = c => (c / 100).toFixed(2);
  const lines = [['Groupe', 'Tickets', 'Heures', `Temps (${r.currency})`, `Forfait (${r.currency})`, `Frais (${r.currency})`, `Total (${r.currency})`],
    ...r.rows.map(x => [x.label, x.tickets, (x.seconds / 3600).toFixed(2), money(x.timeCents), money(x.fixedCents), money(x.extraCents), money(x.totalCents)])];
  return `\uFEFF${lines.map(l => l.map(csvCell).join(';')).join('\r\n')}\r\n`;
}

module.exports = { CURRENCIES, settings, saveSettings, settingsHistory, trySettings, rateFor, rateOf, listExtras, addExtra, removeExtra, ticketCost, report, reportCsv };

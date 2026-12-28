// Contracts of the organisations (v7, conception/v7.md §3.3): a block of hours, a number of tickets,
// or unlimited support, from a start date to an optional end date, with an optional SLA objective
// that its organisation's tickets get (utils/slaPolicies.js). Consumption is computed: the time
// spent on the organisation's tickets (sub-organisations included) during the contract, or the
// tickets opened during it. The founders and the account manager are told once at the threshold
// and once before the end; a contract that renews itself is followed by the next one.
// v12 (ROADMAP 2.4): the contract's SLA objective, and optionally the calendar its deadlines are
// counted on, apply to the tickets opened while the contract is in force (contractForTicket) — the
// order of the choice is documented in utils/slaPolicies.js (refreshSla).
// v23.4: all of them on one page (board, record), a renewal seen before it is made (planRenewal, renew),
// what was done on each (contract_events) and the version expected when one is changed. Never a price.
const { recordEvent, SYSTEM } = require('./audit');

const KINDS = ['hours', 'tickets', 'unlimited'];
const MAX_PER_ORG = 50;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const ymd = d => (d instanceof Date ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` : (d ? String(d).slice(0, 10) : null));
const today = () => ymd(new Date());

const shape = (c, used) => {
  const quota = c.kind === 'unlimited' ? null : Number(c.quota || 0);
  const start = ymd(c.starts_on), end = ymd(c.ends_on);
  const now = today();
  const state = start > now ? 'upcoming' : end && end < now ? 'ended' : 'active';
  return {
    id: c.id, organizationId: c.organization_id, name: c.name, kind: c.kind, quota, startsOn: start, endsOn: end,
    slaPolicyId: c.sla_policy_id || null, calendarId: c.calendar_id || null, alertPercent: Number(c.alert_percent ?? 80), alertDays: Number(c.alert_days ?? 30), autoRenew: !!Number(c.auto_renew),
    renewalOf: c.renewal_of || null, version: Number(c.version || 1), notes: c.notes || '', state,
    used, remaining: quota === null ? null : Math.max(0, quota - used), percent: quota ? Math.round((100 * used) / quota) : null,
  };
};

// The organisation and its sub-organisations
async function orgFamily(db, orgId) {
  const rows = await db('SELECT id FROM organizations WHERE id = ? OR parent_id = ?', [orgId, orgId]).catch(() => []);
  return rows.map(r => r.id);
}
// What counts in a contract: { from, where, params, sum, day } — the same rows for its total, its months and
// its tickets. Hours are the time spent, tickets those opened in its dates
const counted = (orgs, c) => {
  const between = [orgs, ymd(c.starts_on), ymd(c.ends_on) || '9999-12-31'];
  return c.kind === 'tickets'
    ? { from: 'tickets t', where: 't.organization_id IN (?) AND t.merged_into IS NULL AND DATE(t.created_at) BETWEEN ? AND ?', params: between, sum: 'COUNT(*)', day: 't.created_at' }
    : { from: 'ticket_time tt JOIN tickets t ON t.id = tt.ticket_id', where: 't.organization_id IN (?) AND DATE(tt.started_at) BETWEEN ? AND ?', params: between, sum: 'COALESCE(SUM(COALESCE(tt.seconds, 0)), 0)', day: 'tt.started_at' };
};
const unit = (c, n) => (c.kind === 'tickets' ? Number(n) : Math.round(Number(n) / 60));
// Hours (in minutes) or tickets used by a contract
async function usage(db, c) {
  if (c.kind === 'unlimited' && !c.forceCount) return 0;
  const orgs = await orgFamily(db, c.organization_id);
  if (!orgs.length) return 0;
  const k = counted(orgs, c), [r] = await db(`SELECT ${k.sum} AS n FROM ${k.from} WHERE ${k.where}`, k.params);
  return unit(c, r.n);
}

async function listContracts(db, orgId) {
  const rows = await db('SELECT * FROM contracts WHERE organization_id = ? ORDER BY starts_on DESC, id DESC', [orgId]).catch(() => []);
  return Promise.all(rows.map(async c => shape(c, await usage(db, c))));
}
// Those of every organisation, a page at a time (API v3)
async function listEvery(db, { limit, offset }) {
  const rows = await db('SELECT * FROM contracts ORDER BY starts_on DESC, id DESC LIMIT ? OFFSET ?', [limit, offset]);
  return Promise.all(rows.map(async c => shape(c, await usage(db, c))));
}
// The contract in force for an organisation (or its parent): the latest started, or null
async function activeFor(db, orgId) {
  if (!orgId) return null;
  const [o] = await db('SELECT id, parent_id FROM organizations WHERE id = ?', [orgId]).catch(() => []);
  if (!o) return null;
  const now = today();
  for (const id of [o.id, o.parent_id].filter(Boolean)) {
    const [c] = await db('SELECT * FROM contracts WHERE organization_id = ? AND starts_on <= ? AND (ends_on IS NULL OR ends_on >= ?) ORDER BY starts_on DESC, id DESC LIMIT 1', [id, now, now]).catch(() => []);
    if (c) return shape(c, await usage(db, c));
  }
  return null;
}

async function clean(db, input = {}) {
  const name = typeof input.name === 'string' ? input.name.replace(/\s+/g, ' ').trim().slice(0, 100) : '';
  if (!name) return { error: 'Nom du contrat requis' };
  if (!KINDS.includes(input.kind)) return { error: 'Type : forfait d\'heures, nombre de tickets ou illimité' };
  let quota = null;
  if (input.kind !== 'unlimited') {
    quota = Number(input.quota);
    if (!Number.isInteger(quota) || quota <= 0 || quota > 10000000) return { error: input.kind === 'hours' ? 'Forfait : un nombre de minutes positif' : 'Nombre de tickets positif' };
  }
  if (!DATE_RE.test(String(input.startsOn || ''))) return { error: 'Date de début requise (AAAA-MM-JJ)' };
  const endsOn = input.endsOn ? String(input.endsOn) : null;
  if (endsOn && (!DATE_RE.test(endsOn) || endsOn < input.startsOn)) return { error: 'La fin doit suivre le début' };
  const slaPolicyId = input.slaPolicyId ? Number(input.slaPolicyId) : null;
  if (slaPolicyId && !(await db('SELECT 1 FROM sla_policies WHERE id = ?', [slaPolicyId])).length) return { error: 'Objectif SLA introuvable' };
  // v12: the hours the contract's objective is counted on (none: the usual calendar of the ticket)
  const calendarId = input.calendarId ? Number(input.calendarId) : null;
  if (calendarId && !slaPolicyId) return { error: 'Un calendrier de contrat va avec un objectif SLA du contrat' };
  if (calendarId && !(await db('SELECT 1 FROM calendars WHERE id = ?', [calendarId])).length) return { error: 'Calendrier introuvable' };
  const alertPercent = input.alertPercent === undefined ? 80 : Number(input.alertPercent);
  if (!Number.isInteger(alertPercent) || alertPercent < 0 || alertPercent > 100) return { error: 'Seuil d\'alerte : de 0 à 100 % (0 : jamais)' };
  const alertDays = input.alertDays === undefined ? 30 : Number(input.alertDays);
  if (!Number.isInteger(alertDays) || alertDays < 0 || alertDays > 365) return { error: 'Alerte avant la fin : de 0 à 365 jours (0 : jamais)' };
  const autoRenew = !!input.autoRenew;
  if (autoRenew && !endsOn) return { error: 'Un contrat qui se renouvelle a une date de fin' };
  return { value: { name, kind: input.kind, quota, startsOn: input.startsOn, endsOn, slaPolicyId, calendarId, alertPercent, alertDays, autoRenew, notes: typeof input.notes === 'string' ? input.notes.slice(0, 2000) : '' } };
}

async function saveContract(db, orgId, id, input, actor) {
  if (!(await db('SELECT 1 FROM organizations WHERE id = ?', [orgId])).length) return { error: 'Organisation introuvable', status: 404 };
  const r = await clean(db, input);
  if (r.error) return r;
  const v = r.value;
  let changes = null;
  if (id) {
    const [cur] = await db('SELECT * FROM contracts WHERE id = ? AND organization_id = ?', [id, orgId]);
    if (!cur) return { error: 'Contrat introuvable', status: 404 };
    changes = await changesOf(db, cur, v);
    // The alerts start again when what they watch changes, not when a note is written
    const again = changes.some(c => ['kind', 'quota', 'startsOn', 'endsOn', 'alertPercent', 'alertDays', 'autoRenew'].includes(c.field));
    const known = input.version !== undefined;
    const res = await db(`UPDATE contracts SET name = ?, kind = ?, quota = ?, starts_on = ?, ends_on = ?, sla_policy_id = ?, calendar_id = ?, alert_percent = ?, alert_days = ?, auto_renew = ?, notes = ?,
      ${again ? 'quota_alerted_at = NULL, end_alerted_at = NULL, ' : ''}version = version + 1 WHERE id = ? AND organization_id = ?${known ? ' AND version = ?' : ''}`,
    [v.name, v.kind, v.quota, v.startsOn, v.endsOn, v.slaPolicyId, v.calendarId, v.alertPercent, v.alertDays, v.autoRenew ? 1 : 0, v.notes || null, id, orgId, ...(known ? [Number(input.version) || 0] : [])]);
    if (!res.affectedRows) return known ? { error: 'Ce contrat a été modifié entre-temps', status: 409, conflict: { field: 'contract' } } : { error: 'Contrat introuvable', status: 404 };
  } else {
    const [{ n }] = await db('SELECT COUNT(*) AS n FROM contracts WHERE organization_id = ?', [orgId]);
    if (Number(n) >= MAX_PER_ORG) return { error: `${MAX_PER_ORG} contrats au plus par organisation` };
    id = await insert(db, orgId, v);
  }
  if (!changes) await logEvent(db, id, 'created', null, actor);
  else if (changes.length) await logEvent(db, id, 'changed', { changes }, actor);
  await recordEvent(db, { actor, action: 'contract_save', targetType: 'organization', targetId: orgId, details: { id, name: v.name } });
  await refreshOrgSla(db, orgId);
  return { ok: true, id };
}
async function insert(q, orgId, v, renewalOf = null) {
  return Number((await q('INSERT INTO contracts (organization_id, name, kind, quota, starts_on, ends_on, sla_policy_id, calendar_id, alert_percent, alert_days, auto_renew, notes, renewal_of) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
    [orgId, v.name, v.kind, v.quota, v.startsOn, v.endsOn, v.slaPolicyId, v.calendarId, v.alertPercent, v.alertDays, v.autoRenew ? 1 : 0, v.notes || null, renewalOf])).insertId);
}
// ── What was done on a contract ──
const logEvent = (db, id, kind, detail, actor) => db('INSERT INTO contract_events (contract_id, kind, detail, by_id, by_tag) VALUES (?, ?, ?, ?, ?)',
  [id, kind, detail ? JSON.stringify(detail) : null, actor?.id ? String(actor.id).slice(0, 80) : null, String(actor?.username || actor?.tag || '').slice(0, 100) || null]).catch(err => console.error('contrat, historique:', err.message));
// Each value before and after; the notes are only said to have changed
async function changesOf(db, cur, v) {
  const before = { name: cur.name, kind: cur.kind, quota: cur.quota === null ? null : Number(cur.quota), startsOn: ymd(cur.starts_on), endsOn: ymd(cur.ends_on), slaPolicyId: cur.sla_policy_id || null, calendarId: cur.calendar_id || null,
    alertPercent: Number(cur.alert_percent), alertDays: Number(cur.alert_days), autoRenew: !!Number(cur.auto_renew), notes: cur.notes || '' };
  const named = async (table, id) => (id ? (await db(`SELECT name FROM ${table} WHERE id = ?`, [id]).catch(() => []))[0]?.name || `#${id}` : null);
  const out = [];
  for (const [field, was] of Object.entries(before)) {
    const now = v[field] ?? null;
    if (String(was ?? '') === String(now ?? '')) continue;
    const table = { slaPolicyId: 'sla_policies', calendarId: 'calendars' }[field];
    out.push(field === 'notes' ? { field } : table ? { field, from: await named(table, was), to: await named(table, now) } : { field, from: was, to: now });
  }
  // A quota is read with its kind: hours or tickets
  if (out.some(c => c.field === 'quota')) out.push({ field: 'units', from: before.kind, to: v.kind });
  return out;
}
async function historyOf(db, id) {
  return (await db('SELECT id, kind, detail, by_id, by_tag, created_at FROM contract_events WHERE contract_id = ? ORDER BY id DESC LIMIT 200', [id]))
    .map(e => ({ id: e.id, kind: e.kind, detail: JSON.parse(e.detail || 'null'), by: e.by_tag || null, auto: e.by_id === SYSTEM.id, at: e.created_at }));
}

// ── Every contract, and what waits for someone (v23.4) ──
// ending: its own alert before the end, nothing planned after it; low: past its own threshold; over: past its quota
const daysTo = (end, from = today()) => Math.round((new Date(`${end}T00:00:00`) - new Date(`${from}T00:00:00`)) / 864e5);
const flagsOf = (s, renewed) => (s.state !== 'active' ? [] : [
  s.endsOn && !s.autoRenew && !renewed && s.alertDays > 0 && daysTo(s.endsOn) <= s.alertDays && 'ending',
  s.quota && s.used > s.quota ? 'over' : s.quota && s.alertPercent > 0 && s.percent >= s.alertPercent && 'low',
].filter(Boolean));
const LINKED = 'SELECT c.*, o.name AS org_name, (SELECT MIN(n.id) FROM contracts n WHERE n.renewal_of = c.id) AS next_id FROM contracts c JOIN organizations o ON o.id = c.organization_id';
const linked = async (db, c) => { const s = shape(c, await usage(db, c)); return { ...s, organizationName: c.org_name, nextId: c.next_id || null, daysLeft: s.state === 'active' && s.endsOn ? daysTo(s.endsOn) : null, flags: flagsOf(s, !!c.next_id) }; };
const MAX_BOARD = 1000;
// manage: the notes of a contract are for who may write them
const open = ({ notes, ...c }, manage) => (manage ? { ...c, notes } : c);
async function board(db, { manage = false } = {}) {
  const rows = await db(`${LINKED} ORDER BY c.starts_on DESC, c.id DESC LIMIT ${MAX_BOARD}`);
  return (await Promise.all(rows.map(c => linked(db, c)))).map(c => open(c, manage));
}
// One contract: what it used month by month, and the tickets that make it up. A ticket the reader cannot see is
// never named: it only stays in the total (« hidden »)
const MONTHS = 24, MAX_TICKETS = 200;
async function record(db, id, { vis, manage = false }) {
  const [c] = await db(`${LINKED} WHERE c.id = ?`, [id]);
  if (!c) return null;
  const s = await linked(db, c), orgs = await orgFamily(db, c.organization_id), out = { contract: open(s, manage), months: [], tickets: [], hidden: 0, runsOut: null, previous: null, next: null, history: manage ? await historyOf(db, id) : null };
  const name = async x => (x ? (await db('SELECT id, name, starts_on, ends_on FROM contracts WHERE id = ?', [x])).map(r => ({ id: r.id, name: r.name, startsOn: ymd(r.starts_on), endsOn: ymd(r.ends_on) }))[0] || null : null);
  [out.previous, out.next] = [await name(c.renewal_of), await name(c.next_id)];
  const names = { sla: c.sla_policy_id && 'sla_policies', calendar: c.calendar_id && 'calendars' };
  for (const [k, table] of Object.entries(names)) out[k] = table ? (await db(`SELECT name FROM ${table} WHERE id = ?`, [k === 'sla' ? c.sla_policy_id : c.calendar_id]))[0]?.name || null : null;
  if (s.state === 'upcoming' || !orgs.length) return out;
  const k = counted(orgs, c), used = new Map((await db(`SELECT DATE_FORMAT(${k.day}, '%Y-%m') AS m, ${k.sum} AS n FROM ${k.from} WHERE ${k.where} GROUP BY m`, k.params)).map(r => [r.m, unit(c, r.n)]));
  const last = s.endsOn && s.endsOn < today() ? s.endsOn : today();
  for (let [y, m] = s.startsOn.split('-').map(Number); `${y}-${String(m).padStart(2, '0')}` <= last.slice(0, 7); m === 12 ? (y++, m = 1) : m++) { const key = `${y}-${String(m).padStart(2, '0')}`; out.months.push({ month: key, used: used.get(key) || 0 }); }
  out.months = out.months.slice(-MONTHS);
  const list = await db(`SELECT t.id, t.subject, t.owner_tag, t.status, t.created_at, ${k.sum} AS n FROM ${k.from} WHERE ${k.where} AND ${vis.sql} GROUP BY t.id, t.subject, t.owner_tag, t.status, t.created_at ORDER BY ${c.kind === 'tickets' ? 't.created_at DESC' : 'n DESC'}, t.id DESC`, [...k.params, ...vis.params]);
  out.ticketCount = list.length;
  out.tickets = list.slice(0, MAX_TICKETS).map(t => ({ id: t.id, subject: t.subject, owner: t.owner_tag, status: t.status, createdAt: t.created_at, used: unit(c, t.n) }));
  const [all] = await db(`SELECT ${k.sum} AS n, COUNT(DISTINCT t.id) AS tickets FROM ${k.from} WHERE ${k.where}`, k.params);
  out.total = unit(c, all.n);
  out.hidden = Number(all.tickets) - list.length;
  // At this pace: said only after a week, and when it falls before the end
  const since = -daysTo(s.startsOn);
  if (s.state === 'active' && s.quota && s.used > 0 && s.used < s.quota && since >= 7) {
    const d = new Date(); d.setDate(d.getDate() + Math.ceil((s.quota - s.used) / (s.used / since)));
    if (d.getFullYear() < 2100 && (!s.endsOn || ymd(d) < s.endsOn)) out.runsOut = ymd(d);
  }
  return out;
}

// ── Renewal ──
const after = (day, n) => { const d = new Date(`${day}T00:00:00`); d.setDate(d.getDate() + n); return ymd(d); };
const REFUSED = { gone: ['Contrat introuvable', 404], done: ['Ce contrat est déjà renouvelé', 409], open: ['Un contrat sans date de fin n\'a pas à être renouvelé', 400], changed: ['Ce contrat a été modifié entre-temps', 409] };
const refuse = why => ({ error: REFUSED[why][0], status: REFUSED[why][1], ...(REFUSED[why][1] === 409 ? { conflict: { field: 'contract', why } } : {}) });
// The contract that would follow: the same, from the day after, as long; what is given replaces it
const nextOf = (c, input = {}) => {
  const end = ymd(c.ends_on), start = input.startsOn || after(end, 1), length = daysTo(end, ymd(c.starts_on));
  return { name: c.name, kind: c.kind, quota: c.quota, slaPolicyId: c.sla_policy_id, calendarId: c.calendar_id, alertPercent: Number(c.alert_percent), alertDays: Number(c.alert_days), autoRenew: !!Number(c.auto_renew), notes: c.notes || '',
    ...Object.fromEntries(['name', 'quota', 'autoRenew'].filter(k => input[k] !== undefined).map(k => [k, input[k]])),
    startsOn: start, endsOn: input.endsOn === undefined ? (DATE_RE.test(start) ? after(start, length) : null) : input.endsOn };
};
// An objective or a calendar deleted since is left out: it must not stop the renewal
async function kept(db, c) {
  const there = async (table, id) => !!id && (await db(`SELECT 1 FROM ${table} WHERE id = ?`, [id])).length > 0;
  const sla = await there('sla_policies', c.sla_policy_id);
  return { ...c, sla_policy_id: sla ? c.sla_policy_id : null, calendar_id: sla && await there('calendars', c.calendar_id) ? c.calendar_id : null };
}
async function planRenewal(db, id, input = {}, { manage = true } = {}) {
  const [c] = await db(`${LINKED} WHERE c.id = ?`, [id]);
  if (!c) return refuse('gone');
  if (c.next_id) return refuse('done');
  if (!c.ends_on) return refuse('open');
  const r = await clean(db, nextOf(await kept(db, c), input));
  if (r.error) return r;
  const v = r.value, row = { ...c, kind: v.kind, starts_on: v.startsOn, ends_on: v.endsOn };
  const others = await db(`SELECT id, name, starts_on, ends_on FROM contracts WHERE organization_id = ? AND starts_on <= ? AND (ends_on IS NULL OR ends_on >= ?) ORDER BY starts_on LIMIT 10`, [c.organization_id, v.endsOn || '9999-12-31', v.startsOn]);
  const { notes, ...next } = v; // eslint-disable-line no-unused-vars
  return { from: open(await linked(db, c), manage), next, already: v.startsOn <= today() ? await usage(db, row) : 0, gap: Math.max(0, daysTo(v.startsOn, ymd(c.ends_on)) - 1), overlaps: others.map(o => ({ id: o.id, name: o.name, startsOn: ymd(o.starts_on), endsOn: ymd(o.ends_on) })) };
}
// One renewal per contract: two clicks, two servers or the daily task at the same moment make a single one
async function renew(db, id, input, actor) {
  const [seen] = await db('SELECT * FROM contracts WHERE id = ?', [id]);
  if (!seen) return refuse('gone');
  if (!seen.ends_on) return refuse('open');
  const r = await clean(db, nextOf(await kept(db, seen), input));
  if (r.error) return r;
  const out = await db.transaction(async q => {
    const [c] = await q('SELECT * FROM contracts WHERE id = ? FOR UPDATE', [id]);
    if (!c) return refuse('gone');
    if ((await q('SELECT id FROM contracts WHERE renewal_of = ?', [id])).length) return refuse('done');
    if (Number(c.version) !== Number(input.version ?? seen.version)) return refuse('changed');
    return { id: await insert(q, c.organization_id, r.value, id), orgId: c.organization_id };
  });
  if (out.error) return out;
  await logEvent(db, id, 'renewed', { to: out.id }, actor);
  await logEvent(db, out.id, 'renewal', { from: id }, actor);
  await recordEvent(db, { actor, action: 'contract_renew', targetType: 'organization', targetId: out.orgId, details: { from: id, id: out.id } });
  // v12: the tickets opened since the end take the next contract's objective
  if (r.value.slaPolicyId) await refreshOrgSla(db, out.orgId);
  return { ok: true, id: out.id };
}

async function deleteContract(db, orgId, id, actor) {
  const r = await db('DELETE FROM contracts WHERE id = ? AND organization_id = ?', [id, orgId]);
  if (!r.affectedRows) return { error: 'Contrat introuvable', status: 404 };
  await recordEvent(db, { actor, action: 'contract_delete', targetType: 'organization', targetId: orgId, details: { id } });
  await refreshOrgSla(db, orgId);
  return { ok: true };
}
// The SLA of the open tickets of the organisation follows its contracts (a contract created, edited
// or deleted: its dates, objective or calendar may now cover a ticket, or no longer)
async function refreshOrgSla(db, orgId) {
  const ids = await orgFamily(db, orgId);
  if (!ids.length) return;
  for (const t of await db("SELECT id FROM tickets WHERE organization_id IN (?) AND status = 'open'", [ids]).catch(() => [])) await require('./slaPolicies').refreshQuietly(db, t.id);
}
// v12 (ROADMAP 2.4): the contract that gives a ticket its SLA objective, or null. It is the contract
// in force ON THE DAY THE TICKET WAS OPENED (dates included, the server's day, like the state of the
// contracts) that carries an active SLA objective: the organisation's own first, else its parent's;
// between several, the latest started. Taken at the opening, it stays for the ticket's whole life: a
// contract that ends while the ticket is open does not change its deadlines (what was promised when it
// was opened is kept), and a contract that starts later does not apply to it. A ticket opened before
// a contract's start, or after its end, follows the usual choice.
async function contractForTicket(db, t) {
  if (!t?.organization_id) return null;
  const [o] = await db('SELECT id, parent_id FROM organizations WHERE id = ?', [t.organization_id]).catch(() => []);
  if (!o) return null;
  const day = ymd(t.created_at ? new Date(t.created_at) : new Date());
  for (const id of [o.id, o.parent_id].filter(Boolean)) {
    const [c] = await db(`SELECT c.id, c.name, c.organization_id, c.sla_policy_id, c.calendar_id FROM contracts c JOIN sla_policies p ON p.id = c.sla_policy_id AND p.active = 1
      WHERE c.organization_id = ? AND c.starts_on <= ? AND (c.ends_on IS NULL OR c.ends_on >= ?) ORDER BY c.starts_on DESC, c.id DESC LIMIT 1`, [id, day, day]).catch(() => []);
    if (c) return { id: c.id, name: c.name, organizationId: c.organization_id, slaPolicyId: c.sla_policy_id, calendarId: c.calendar_id || null };
  }
  return null;
}
// The SLA objective a ticket gets from a contract, or null
async function policyForTicket(db, t) {
  return (await contractForTicket(db, t))?.slaPolicyId || null;
}
// Every contract of the space, for the filter of the compliance report (no consumption: light)
async function listAll(db) {
  return (await db(`SELECT c.id, c.name, c.organization_id, c.sla_policy_id, c.starts_on, c.ends_on, o.name AS organization FROM contracts c
    LEFT JOIN organizations o ON o.id = c.organization_id ORDER BY o.name, c.starts_on DESC, c.id DESC LIMIT 2000`).catch(() => []))
    .map(c => ({ id: c.id, name: c.name, organizationId: c.organization_id, organization: c.organization || null, slaPolicyId: c.sla_policy_id || null, startsOn: ymd(c.starts_on), endsOn: ymd(c.ends_on) }));
}

// ── Daily job: thresholds, ends and renewals ──
async function tell(db, guildId, c, title, body) {
  const [o] = await db('SELECT name, manager_id FROM organizations WHERE id = ?', [c.organization_id]).catch(() => []);
  const founders = (await db("SELECT user_id FROM dashboard_users WHERE role = 'fondateur'").catch(() => [])).map(r => r.user_id);
  const who = [...new Set([...founders, o?.manager_id].filter(Boolean).map(String))];
  for (const uid of who) require('./sse').sendToUser(guildId, uid, 'followed', { ticketId: null, kind: 'contract', link: `/contrats/${c.id}`, title: `${title} · ${o?.name || ''}`.slice(0, 120), body: body.slice(0, 160) });
}
async function checkContracts(db, guildId) {
  const now = today();
  let alerts = 0, renewed = 0;
  for (const c of await db('SELECT * FROM contracts WHERE starts_on <= ?', [now]).catch(() => [])) {
    const s = shape(c, await usage(db, c));
    // Claimed first: of two servers running this at the same moment, one tells
    const claim = async column => !!(await db(`UPDATE contracts SET ${column} = NOW() WHERE id = ? AND ${column} IS NULL`, [c.id])).affectedRows;
    if (s.state === 'active' && s.quota && s.alertPercent && s.percent >= s.alertPercent && !c.quota_alerted_at && await claim('quota_alerted_at')) {
      await logEvent(db, c.id, 'alert', { percent: s.percent }, SYSTEM);
      await recordEvent(db, { actor: SYSTEM, action: 'contract_alert', targetType: 'organization', targetId: c.organization_id, details: { id: c.id, percent: s.percent } });
      await tell(db, guildId, c, `Contrat « ${c.name} » consommé à ${s.percent} %`, s.kind === 'hours' ? `${Math.round(s.used / 6) / 10} h sur ${Math.round(s.quota / 6) / 10} h` : `${s.used} tickets sur ${s.quota}`);
      alerts++;
    }
    if (s.state === 'active' && s.endsOn && s.alertDays && !c.end_alerted_at && !s.autoRenew) {
      const days = daysTo(s.endsOn, now);
      // v23.4: nothing to say once it is renewed
      if (days <= s.alertDays && !(await db('SELECT 1 FROM contracts WHERE renewal_of = ?', [c.id])).length && await claim('end_alerted_at')) {
        await logEvent(db, c.id, 'alert', { days }, SYSTEM);
        await recordEvent(db, { actor: SYSTEM, action: 'contract_alert', targetType: 'organization', targetId: c.organization_id, details: { id: c.id, days } });
        await tell(db, guildId, c, `Contrat « ${c.name} » : fin le ${s.endsOn}`, `Dans ${days} jour(s)`);
        alerts++;
      }
    }
    // Ended and renewing itself: the next contract, same length, from the day after (once)
    if (s.state === 'ended' && s.autoRenew && !(await db('SELECT 1 FROM contracts WHERE renewal_of = ?', [c.id])).length) {
      const r = await renew(db, c.id, {}, SYSTEM);
      if (r.error) continue;
      renewed++;
    }
  }
  return { alerts, renewed };
}
async function runContractCheck() {
  const { getActiveGuilds } = require('./guildScan');
  const { getTenantDb } = require('./tenantDb');
  for (const { guild_id } of await getActiveGuilds()) {
    await checkContracts(getTenantDb(guild_id), guild_id).catch(err => console.error('contrats:', guild_id, err.message));
  }
}

module.exports = { KINDS, board, record, planRenewal, renew, flagsOf, listContracts, listEvery, activeFor, saveContract, deleteContract, policyForTicket, contractForTicket, listAll, ymd, checkContracts, runContractCheck, usage };

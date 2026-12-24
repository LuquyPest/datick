// Equipment loans (v14.2): an element of the inventory marked « loanable » is booked for a person
// (a contact or a member of the staff) from one day to another, handed over, then given back.
// - Booked → out → given back; a booking can be cancelled, a loan extended. Two loans of the same
//   element never cover the same day; an element that was not given back stays taken.
// - The status of the element follows: in use while it is out, back in stock (or in maintenance).
// - Every morning, the borrower gets an e-mail the day before the end and when it is over (then once
//   a week); the person who lent it, or else the founders, get a notification when it is over.
const { recordEvent } = require('./audit');

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_DAYS = 730;
const SYSTEM = { id: 'system', tag: 'Parc', username: 'Parc', source: 'system' };
const ymd = d => (d instanceof Date ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` : d ? String(d).slice(0, 10) : null);
const today = () => ymd(new Date());
const days = (from, to) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 864e5);
const realDate = s => typeof s === 'string' && DATE_RE.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`)) && new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s;
const note = v => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, 500) || null : null);
const who = actor => String(actor?.username || actor?.tag || 'Système').slice(0, 100);

// booked | out | late | returned | cancelled
const stateOf = l => (l.cancelled_at ? 'cancelled' : l.returned_at ? 'returned' : !l.out_at ? 'booked' : ymd(l.due_on) < today() ? 'late' : 'out');
const shape = l => ({
  id: l.id, assetId: l.asset_id, assetName: l.asset_name, typeIcon: l.type_icon || '', state: stateOf(l),
  contactId: l.contact_id || null, staffId: l.staff_id || null, borrower: l.contact_name || l.staff_name || null, ticketId: l.ticket_id || null,
  startsOn: ymd(l.starts_on), dueOn: ymd(l.due_on), outAt: l.out_at || null, returnedAt: l.returned_at || null, note: l.note || '', returnNote: l.return_note || '', by: l.created_by_tag || '',
});
const SELECT = `SELECT l.*, a.name AS asset_name, t.icon AS type_icon, c.display_name AS contact_name, c.email AS contact_email, u.username AS staff_name
  FROM asset_loans l JOIN assets a ON a.id = l.asset_id JOIN asset_types t ON t.id = a.type_id
  LEFT JOIN contacts c ON c.id = l.contact_id LEFT JOIN dashboard_users u ON u.user_id = l.staff_id`;
const ACTIVE = 'l.returned_at IS NULL AND l.cancelled_at IS NULL';
const VIEWS = {
  active: [ACTIVE, 'l.due_on, l.id'], late: [`${ACTIVE} AND l.out_at IS NOT NULL AND l.due_on < ?`, 'l.due_on, l.id'], past: ['(l.returned_at IS NOT NULL OR l.cancelled_at IS NOT NULL)', 'COALESCE(l.returned_at, l.cancelled_at) DESC, l.id DESC'],
};

async function list(db, { view = 'active', assetId = null } = {}) {
  const [where, order] = VIEWS[view] || VIEWS.active;
  const params = view === 'late' ? [today()] : [];
  return (await db(`${SELECT} WHERE ${where}${assetId ? ' AND l.asset_id = ?' : ''} ORDER BY ${order} LIMIT 300`, [...params, ...(assetId ? [Number(assetId)] : [])])).map(shape);
}
const ofAsset = async (db, assetId) => [...await list(db, { assetId }), ...(await list(db, { view: 'past', assetId })).slice(0, 20)];
async function get(db, id) { const [l] = await db(`${SELECT} WHERE l.id = ?`, [Number(id) || 0]); return l || null; }

// What can be lent, and whether it is free on these days
async function available(db, { from, to } = {}) {
  const a = realDate(from) ? from : today(), b = realDate(to) && to >= a ? to : a;
  const rows = await db(`SELECT a.id, a.name, a.status, t.name AS type_name, t.icon AS type_icon,
      EXISTS (SELECT 1 FROM asset_loans l WHERE l.asset_id = a.id AND ${ACTIVE} AND l.starts_on <= ? AND (l.due_on >= ? OR (l.out_at IS NOT NULL AND ? <= ?))) AS taken
    FROM assets a JOIN asset_types t ON t.id = a.type_id WHERE a.loanable = 1 AND a.status IN ('in_use', 'in_stock') ORDER BY t.name, a.name LIMIT 500`, [b, a, a, today()]);
  return rows.map(r => ({ id: r.id, name: r.name, typeName: r.type_name, typeIcon: r.type_icon || '', free: !Number(r.taken) }));
}
// People to lend to: contacts and staff, by name or address
async function people(db, q) {
  const term = typeof q === 'string' ? q.trim().slice(0, 100) : '';
  if (term.length < 2) return [];
  const like = `%${term.replace(/[\\%_]/g, m => `\\${m}`)}%`;
  const staff = await db("SELECT user_id, username FROM dashboard_users WHERE role IN ('support', 'fondateur') AND username LIKE ? ORDER BY username LIMIT 5", [like]);
  const contacts = await db('SELECT id, display_name, email FROM contacts WHERE display_name LIKE ? OR email LIKE ? ORDER BY display_name LIMIT 10', [like, like]);
  return [...staff.map(s => ({ staffId: String(s.user_id), name: s.username, detail: 'staff' })), ...contacts.map(c => ({ contactId: c.id, name: c.display_name || c.email || `#${c.id}`, detail: c.email || '' }))];
}

async function history(db, assetId, actor, changes) {
  await db('INSERT INTO asset_history (asset_id, actor_tag, changes) VALUES (?, ?, ?)', [assetId, who(actor), JSON.stringify(changes)]);
}
const TAKEN = `l.asset_id = ? AND l.id <> ? AND ${ACTIVE} AND l.starts_on <= ? AND (l.due_on >= ? OR (l.out_at IS NOT NULL AND ? <= ?))`;
// The loan that already covers one of these days (a late one still holds the element today)
async function conflict(db, assetId, from, to, except = 0) {
  const [l] = await db(`${SELECT} WHERE ${TAKEN} ORDER BY l.starts_on LIMIT 1`, [assetId, except, to, from, from, today()]);
  return l ? { error: `Déjà prêté ou réservé du ${ymd(l.starts_on)} au ${ymd(l.due_on)}`, status: 409, loanId: l.id } : null;
}
function period(from, to) {
  if (!realDate(from) || !realDate(to)) return { error: 'Date au format AAAA-MM-JJ' };
  if (to < from) return { error: 'Le retour doit suivre le début du prêt' };
  if (days(from, to) > MAX_DAYS) return { error: 'Un prêt dure deux ans au plus' };
  return null;
}
// One element at a time: two people booking the same days at the same moment get one loan. Everything
// is undone when it is refused; the journal is written once it is done.
async function locked(db, assetId, actor, run) {
  const events = [];
  const step = async (q, l, name, change, details = {}) => {
    await history(q, l.asset_id, actor, { prêt: change });
    events.push({ actor, action: 'asset_loan', ticketId: l.ticket_id || null, targetType: 'asset', targetId: l.asset_id, details: { loan: l.id, step: name, ...details } });
    return { ok: true, id: l.id };
  };
  try {
    const out = await db.transaction(async q => {
      await q('SELECT id FROM assets WHERE id = ? FOR UPDATE', [assetId]);
      const r = await run(q, step);
      if (r.error) throw Object.assign(new Error(r.error), { refused: r });
      return r;
    });
    for (const e of events) await recordEvent(db, e);
    return out;
  } catch (err) { if (err.refused) return err.refused; throw err; }
}

// input: { contactId | staffId, startsOn, dueOn, note, ticketId, handOver }
async function create(db, assetId, input = {}, actor) {
  const [a] = await db('SELECT id, name, status, loanable FROM assets WHERE id = ?', [Number(assetId) || 0]);
  if (!a) return { error: 'Élément introuvable', status: 404 };
  if (!Number(a.loanable)) return { error: 'Cet élément ne se prête pas' };
  if (['maintenance', 'retired'].includes(a.status)) return { error: 'Cet élément est en maintenance ou retiré', status: 409 };
  const from = input.startsOn || today(), to = input.dueOn;
  const bad = period(from, to);
  if (bad) return bad;
  if (to < today()) return { error: 'La date de retour est déjà passée' };
  if (input.handOver && from > today()) return { error: 'Un prêt à venir se remet le jour venu' };
  const contactId = Number(input.contactId) || null, staffId = !contactId && input.staffId ? String(input.staffId) : null;
  if (contactId ? !(await db('SELECT 1 FROM contacts WHERE id = ?', [contactId])).length
    : !staffId || !(await db("SELECT 1 FROM dashboard_users WHERE user_id = ? AND role IN ('support', 'fondateur')", [staffId])).length) return { error: 'Choisis la personne qui emprunte' };
  const ticketId = Number(input.ticketId) || null;
  return locked(db, a.id, actor, async (q, step) => {
    const c = await conflict(q, a.id, from, to);
    if (c) return c;
    const { insertId } = await q('INSERT INTO asset_loans (asset_id, contact_id, staff_id, ticket_id, starts_on, due_on, note, created_by, created_by_tag) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [a.id, contactId, staffId, ticketId, from, to, note(input.note), actor?.id || null, who(actor)]);
    const l = await get(q, insertId);
    const r = await step(q, l, 'booked', `réservé du ${from} au ${to}`, { from, to });
    return input.handOver ? handOverNow(q, l, step) : r;
  });
}
async function handOverNow(q, l, step) {
  const [a] = await q('SELECT status FROM assets WHERE id = ?', [l.asset_id]);
  if (['maintenance', 'retired'].includes(a?.status)) return { error: 'Cet élément est en maintenance ou retiré', status: 409 };
  const r = await q('UPDATE asset_loans SET out_at = NOW() WHERE id = ? AND out_at IS NULL AND returned_at IS NULL AND cancelled_at IS NULL', [l.id]);
  if (!r.affectedRows) return { error: 'Ce prêt n\'est plus à remettre', status: 409 };
  await q("UPDATE assets SET status = 'in_use', status_since = NOW() WHERE id = ? AND status = 'in_stock'", [l.asset_id]);
  return step(q, l, 'out', `remis, retour le ${ymd(l.due_on)}`);
}
async function withLoan(db, id, actor, run) {
  const l = await get(db, id);
  return l ? locked(db, l.asset_id, actor, async (q, step) => run(q, await get(q, id), step)) : { error: 'Prêt introuvable', status: 404 };
}
const handOver = (db, id, actor) => withLoan(db, id, actor, async (q, l, step) => {
  if (ymd(l.starts_on) > today()) {
    // Handed over before the day: the days in between must be free
    const c = await conflict(q, l.asset_id, today(), ymd(l.due_on), l.id);
    if (c) return c;
    await q('UPDATE asset_loans SET starts_on = ? WHERE id = ? AND out_at IS NULL', [today(), l.id]);
  } else {
    const [other] = await q('SELECT id FROM asset_loans l WHERE l.asset_id = ? AND l.id <> ? AND l.out_at IS NOT NULL AND l.returned_at IS NULL', [l.asset_id, l.id]);
    if (other) return { error: 'Le prêt précédent n\'est pas encore rendu', status: 409 };
  }
  return handOverNow(q, l, step);
});
// { note, maintenance }: the element comes back in stock, or goes to maintenance
const giveBack = (db, id, input = {}, actor) => withLoan(db, id, actor, async (q, l, step) => {
  const r = await q('UPDATE asset_loans SET returned_at = NOW(), return_note = ? WHERE id = ? AND out_at IS NOT NULL AND returned_at IS NULL', [note(input.note), l.id]);
  if (!r.affectedRows) return { error: 'Ce prêt n\'est pas en cours', status: 409 };
  await q("UPDATE assets SET status = ?, status_since = NOW() WHERE id = ? AND status <> 'retired'", [input.maintenance ? 'maintenance' : 'in_stock', l.asset_id]);
  return step(q, l, 'returned', input.maintenance ? 'rendu, en maintenance' : 'rendu');
});
const extend = (db, id, dueOn, actor) => withLoan(db, id, actor, async (q, l, step) => {
  if (l.returned_at || l.cancelled_at) return { error: 'Ce prêt est terminé', status: 409 };
  const bad = period(ymd(l.starts_on), dueOn);
  if (bad) return bad;
  if (dueOn < today()) return { error: 'La date de retour est déjà passée' };
  const c = await conflict(q, l.asset_id, ymd(l.starts_on), dueOn, l.id);
  if (c) return c;
  await q('UPDATE asset_loans SET due_on = ?, reminded_on = NULL WHERE id = ?', [dueOn, l.id]);
  return step(q, l, 'extended', `retour le ${dueOn}`, { to: dueOn });
});
const cancel = (db, id, actor) => withLoan(db, id, actor, async (q, l, step) => {
  const r = await q('UPDATE asset_loans SET cancelled_at = NOW() WHERE id = ? AND out_at IS NULL AND cancelled_at IS NULL', [l.id]);
  return r.affectedRows ? step(q, l, 'cancelled', 'réservation annulée') : { error: 'Seule une réservation s\'annule', status: 409 };
});

// ── Reminders ──
// The day before the end, then when it is over, then every 7 days → number of loans reminded
async function remind(db, guildId) {
  const now = today(), tomorrow = ymd(new Date(Date.now() + 864e5));
  const rows = await db(`${SELECT} WHERE ${ACTIVE} AND l.out_at IS NOT NULL AND l.due_on <= ? ORDER BY l.id LIMIT 500`, [tomorrow]);
  const founders = (await db("SELECT user_id FROM dashboard_users WHERE role = 'fondateur'")).map(r => String(r.user_id));
  let sent = 0;
  for (const l of rows) {
    const due = ymd(l.due_on), last = ymd(l.reminded_on), late = due < now;
    if (last && (!late || (last > due && days(last, now) < 7))) continue; // once before the end, then once a week
    // Taken before sending: another process does not send it twice
    const r = await db('UPDATE asset_loans SET reminded_on = ? WHERE id = ? AND reminded_on <=> ? AND returned_at IS NULL', [now, l.id, last]);
    if (!r.affectedRows) continue;
    sent++;
    if (late) {
      const title = `Prêt en retard : ${l.asset_name}`.slice(0, 120), body = `${l.contact_name || l.staff_name || '—'} · retour prévu le ${due}`;
      const lender = l.created_by && (await db("SELECT 1 FROM dashboard_users WHERE user_id = ? AND role IN ('support', 'fondateur')", [l.created_by])).length ? [String(l.created_by)] : founders;
      for (const uid of lender) require('./sse').sendToUser(guildId, uid, 'followed', { ticketId: null, kind: 'asset', title, body });
    }
    await mailBorrower(guildId, l, late, due).catch(err => console.error('prêt rappel:', guildId, err.message));
    await recordEvent(db, { actor: SYSTEM, action: 'asset_loan', targetType: 'asset', targetId: l.asset_id, details: { loan: l.id, step: late ? 'late' : 'reminder', to: due } });
  }
  return sent;
}
async function mailBorrower(guildId, l, late, due) {
  const im = require('./instanceMail');
  if (!(await im.mailSettings().catch(() => ({}))).enabled) return;
  const { globalQuery } = require('./globalDb');
  let to = l.contact_id ? l.contact_email : null;
  if (l.staff_id) [{ email: to } = {}] = await globalQuery('SELECT email FROM accounts WHERE id = ? AND email_verified = 1', [l.staff_id]).catch(() => []);
  if (!to) return;
  const [space] = await globalQuery('SELECT guild_name FROM guilds WHERE guild_id = ?', [guildId]).catch(() => []);
  await im.sendInstanceMail({ to, template: late ? 'loanLate' : 'loanReminder', lang: require('./i18n').lang(), vars: { space: space?.guild_name || 'Support', name: l.asset_name, date: due } });
}
async function runReminders() {
  const { getTenantDb } = require('./tenantDb');
  for (const { guild_id } of await require('./guildScan').getActiveGuilds()) {
    const db = getTenantDb(guild_id);
    if (!(await require('./assets').enabled(db).catch(() => false))) continue;
    await remind(db, guild_id).catch(err => console.error('prêts:', guild_id, err.message));
  }
}

module.exports = { today, realDate, list, ofAsset, get, available, people, create, handOver, giveBack, extend, cancel, remind, runReminders, stateOf };

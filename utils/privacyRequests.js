// Requests of people about their personal data (v23.5, conception/v23-donnees-personnelles.md): received on,
// due within a month, extended by two months at most with a reason, identity checked, person in charge,
// what was done, answer and proof. The gestures are those of the space (utils/memberData.js): nothing is
// ever exported or erased by itself. The register keeps the strict minimum: once a person is erased, their
// requests keep dates, kind and figures, and nothing of the person (forget); the others lose the names and
// texts some months after they are closed (clearOld). A help to keep track, not legal advice.
//   state: open | answered | refused | withdrawn · origin: manual | ticket | profile | portal
const { parseJsonField } = require('./jsonField');
const { recordEvent, SYSTEM } = require('./audit');
const { VALUE_RE } = require('./requesterKinds');

const KINDS = ['access', 'rectification', 'erasure', 'objection', 'restriction', 'portability'];
const ORIGINS = ['manual', 'ticket', 'profile', 'portal'];
const CLOSED = ['answered', 'refused', 'withdrawn'];
const CHANNELS = ['ticket', 'email', 'portal', 'post', 'other'];
const DEFAULTS = { memberRequests: false, alertDays: 7, keepMonths: 36 };
const DAY = /^\d{4}-\d{2}-\d{2}$/;

const today = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' });
const ymd = v => (!v ? null : v instanceof Date ? new Date(v.getTime() - v.getTimezoneOffset() * 60000).toISOString().slice(0, 10) : String(v).slice(0, 10));
const realDay = s => { const d = DAY.test(String(s || '')) ? new Date(`${s}T00:00:00Z`) : new Date(NaN); return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s; };
const days = (from, to) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 864e5);
// The same day n months later, or the last day of a shorter month (31 January → 28 February)
function plusMonths(day, n) {
  const [y, m, d] = day.split('-').map(Number), last = new Date(Date.UTC(y, m - 1 + n + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m - 1 + n, Math.min(d, last))).toISOString().slice(0, 10);
}
const text = (v, n) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, n) : null);
const bad = (error, status = 400, more = {}) => ({ error, status, ...more });

// ── Settings of the space ──
async function settings(db) {
  const [c] = await db('SELECT privacy_settings FROM guild_config WHERE id = 1').catch(() => []);
  return { ...DEFAULTS, ...(parseJsonField(c?.privacy_settings, {}) || {}) };
}
function cleanSettings(input, cur) {
  const v = { ...cur }, i = input && typeof input === 'object' ? input : {};
  if (i.memberRequests !== undefined) { if (typeof i.memberRequests !== 'boolean') return bad('Réglage invalide'); v.memberRequests = i.memberRequests; }
  for (const [k, max, error] of [['alertDays', 30, 'Alerte : de 0 (le jour même) à 30 jours avant l\'échéance'], ['keepMonths', 240, 'Conservation des demandes : de 0 (toujours) à 240 mois']]) {
    if (i[k] === undefined) continue;
    if (!['number', 'string'].includes(typeof i[k]) || i[k] === '' || !Number.isInteger(Number(i[k])) || Number(i[k]) < 0 || Number(i[k]) > max) return bad(error);
    v[k] = Number(i[k]);
  }
  return { value: v };
}
async function saveSettings(db, input) {
  const r = cleanSettings(input, await settings(db));
  if (r.error) return r;
  await db('UPDATE guild_config SET privacy_settings = ? WHERE id = 1', [JSON.stringify(r.value)]);
  return { settings: r.value };
}

// ── Reading ──
const shape = (r, now = today()) => {
  const dueOn = ymd(r.due_on), receivedOn = ymd(r.received_on);
  return {
    id: r.id, kind: r.kind, origin: r.origin, state: r.state, receivedOn, dueOn, daysLeft: r.state === 'open' ? days(now, dueOn) : null,
    late: r.state === 'open' ? dueOn < now : !!r.answered_on && ymd(r.answered_on) > dueOn,
    extendedMonths: r.extended_months || null, extensionReason: r.extension_reason, extendedAt: r.extended_at,
    subjectId: r.subject_id, subjectName: r.subject_name, subjectRef: r.subject_ref, ticketId: r.ticket_id, message: r.message,
    identity: r.identity_at ? { at: r.identity_at, how: r.identity_how, by: r.identity_by_tag } : null,
    handledAt: r.handled_at, handledNote: r.handled_note, assigneeId: r.assignee_id, assignee: r.assignee_name || null,
    answer: r.answer, answerChannel: r.answer_channel, answeredOn: ymd(r.answered_on), proof: r.proof,
    closedAt: r.closed_at, erasedAt: r.erased_at, clearedAt: r.cleared_at, version: r.version, createdAt: r.created_at,
  };
};
const SELECT = 'SELECT p.*, u.username AS assignee_name FROM privacy_requests p LEFT JOIN dashboard_users u ON u.user_id = p.assignee_id';

async function list(db) {
  const s = await settings(db), now = today();
  const rows = (await db(`${SELECT} ORDER BY p.state = 'open' DESC, IF(p.state = 'open', p.due_on, NULL), p.id DESC LIMIT 2000`)).map(r => shape(r, now));
  // The texts are on the page of the request, not in the list
  const requests = rows.map(({ message, answer, proof, handledNote, extensionReason, identity, ...r }) => ({ ...r, identityChecked: !!identity, soon: r.state === 'open' && !r.late && r.daysLeft <= s.alertDays }));
  const n = f => requests.filter(f).length;
  return { requests, counts: { open: n(r => r.state === 'open'), soon: n(r => r.soon), late: n(r => r.state === 'open' && r.late), nobody: n(r => r.state === 'open' && !r.assigneeId), closed: n(r => r.state !== 'open'), all: requests.length } };
}
async function get(db, id) {
  const [r] = await db(`${SELECT} WHERE p.id = ?`, [id]);
  return r ? shape(r) : null;
}
const founders = db => db("SELECT user_id AS id, username AS name FROM dashboard_users WHERE role = 'fondateur' ORDER BY username");
async function history(db, id) {
  return (await db('SELECT id, kind, detail, by_id, by_tag, created_at FROM privacy_request_events WHERE request_id = ? ORDER BY id DESC LIMIT 200', [id]))
    .map(e => ({ id: e.id, kind: e.kind, detail: parseJsonField(e.detail, null), by: e.by_tag, auto: e.by_id === SYSTEM.id, at: e.created_at }));
}
async function detail(db, id) {
  const request = await get(db, id);
  if (!request) return null;
  const others = request.subjectId ? (await db('SELECT id, kind, state, received_on FROM privacy_requests WHERE subject_id = ? AND id <> ? ORDER BY id DESC LIMIT 10', [request.subjectId, id])).map(o => ({ id: o.id, kind: o.kind, state: o.state, receivedOn: ymd(o.received_on) })) : [];
  return { request, soon: request.state === 'open' && !request.late && request.daysLeft <= (await settings(db)).alertDays, history: await history(db, id), founders: await founders(db), others };
}

// The name a person goes by: their card, else their last ticket
async function nameOf(db, userId) {
  const [c] = await db('SELECT c.display_name AS name FROM contact_identities ci JOIN contacts c ON c.id = ci.contact_id WHERE ci.value = ?', [userId]).catch(() => []);
  if (c?.name) return c.name;
  const [t] = await db('SELECT owner_tag AS name FROM tickets WHERE owner_id = ? ORDER BY id DESC LIMIT 1', [userId]);
  return t?.name || null;
}
// What a request starts from: a ticket gives its requester, a person their name
async function start(db, { ticket, person }) {
  if (ticket) {
    const [t] = await db('SELECT id, owner_id, owner_tag, subject, created_at FROM tickets WHERE id = ? AND deleted_at IS NULL', [Number(ticket) || 0]);
    if (!t) return bad('Ticket introuvable', 404);
    const known = VALUE_RE.test(t.owner_id);
    return { origin: 'ticket', ticketId: t.id, ticketSubject: t.subject, receivedOn: ymd(t.created_at), subjectId: known ? t.owner_id : null, subjectName: known ? await nameOf(db, t.owner_id) || t.owner_tag : null };
  }
  if (!VALUE_RE.test(String(person || ''))) return bad('Personne invalide');
  return { origin: 'profile', ticketId: null, receivedOn: today(), subjectId: person, subjectName: await nameOf(db, person) };
}

// ── Writing ──
// What is written in the history is about the request, never about the person
const logEvent = (db, id, kind, by, detailOf = null) => db('INSERT INTO privacy_request_events (request_id, kind, detail, by_id, by_tag) VALUES (?, ?, ?, ?, ?)', [id, kind, detailOf ? JSON.stringify(detailOf) : null, by?.id || null, by?.tag || null]);
const isFounder = async (db, id) => (await db("SELECT 1 FROM dashboard_users WHERE user_id = ? AND role = 'fondateur'", [id])).length > 0;

function cleanReceived(v) {
  if (!realDay(v)) return bad('Date de réception invalide');
  if (v > today()) return bad('La date de réception est dans le futur');
  if (v < plusMonths(today(), -120)) return bad('Date de réception trop ancienne');
  return { value: v };
}

async function create(db, guildId, input, by) {
  const i = input && typeof input === 'object' ? input : {};
  if (!KINDS.includes(i.kind)) return bad('Choisis la nature de la demande');
  const on = cleanReceived(i.receivedOn ?? today());
  if (on.error) return on;
  const subjectId = i.subjectId ? String(i.subjectId) : null;
  if (subjectId && !VALUE_RE.test(subjectId)) return bad('Personne invalide');
  const subjectName = text(i.subjectName, 150) || (subjectId ? await nameOf(db, subjectId) : null);
  if (!subjectId && !subjectName) return bad('Indique la personne qui fait la demande');
  let ticketId = null;
  if (i.ticketId) {
    ticketId = Number(i.ticketId);
    if (!Number.isInteger(ticketId) || !(await db('SELECT 1 FROM tickets WHERE id = ?', [ticketId])).length) return bad('Ticket introuvable', 404);
  }
  const assigneeId = i.assigneeId ? String(i.assigneeId) : null;
  if (assigneeId && !await isFounder(db, assigneeId)) return bad('La personne en charge doit être un fondateur : seuls les fondateurs ouvrent cette page');
  const origin = ORIGINS.includes(i.origin) ? i.origin : 'manual';
  const { insertId: id } = await db(`INSERT INTO privacy_requests (kind, origin, received_on, due_on, subject_id, subject_name, ticket_id, message, assignee_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [i.kind, origin, on.value, plusMonths(on.value, 1), subjectId, subjectName, ticketId, text(i.message, 5000), assigneeId]);
  // The person themselves, from their space, is not named in the history
  await logEvent(db, id, 'created', origin === 'portal' ? null : by, { origin });
  await recordEvent(db, { actor: origin === 'portal' ? SYSTEM : by, action: 'privacy_request', targetType: 'privacy_request', targetId: String(id), details: { kind: i.kind, origin } });
  if (assigneeId && assigneeId !== by?.id) tellOne(guildId, assigneeId, id, `Demande sur les données personnelles n° ${id} : elle t'est confiée`, `Réponse attendue le ${plusMonths(on.value, 1)}`);
  return { id };
}

// One change at a time on a request, from the version the page showed. fn(q, row) → { set, event, detail } or an error
async function change(db, id, version, fn) {
  return db.transaction(async q => {
    const [row] = await q('SELECT * FROM privacy_requests WHERE id = ? FOR UPDATE', [id]);
    if (!row) return bad('Demande introuvable', 404);
    if (version !== undefined && Number(version) !== row.version) return bad('Cette demande a changé entre-temps', 409, { conflict: { field: 'request', version: row.version } });
    const r = await fn(q, row);
    if (r.error) return r;
    if (!r.set || !Object.keys(r.set).length) return { ok: true, row };
    const set = { ...r.set, version: row.version + 1 };
    await q(`UPDATE privacy_requests SET ${Object.keys(set).map(k => `${k} = ?`).join(', ')} WHERE id = ?`, [...Object.values(set), id]);
    if (r.event) await logEvent(q, id, r.event, r.by, r.detail);
    return { ok: true, row, set };
  });
}
const OPEN = row => (row.state === 'open' ? null : bad('Cette demande est terminée : rouvre-la d\'abord', 409));
const GONE = row => (row.erased_at || row.cleared_at ? bad('Les données de cette personne ont été retirées de la demande : aucun texte sur elle ne peut y revenir', 409) : null);

// The person, the date, the ticket, what was asked, who takes care of it, what was done
async function update(db, guildId, id, input, by) {
  const i = input && typeof input === 'object' ? input : {};
  let named = null;
  const r = await change(db, id, i.version, async (q, row) => {
    const closed = OPEN(row);
    if (closed) return closed;
    const set = {}, fields = [];
    const put = (column, value, field) => { if ((row[column] ?? null) !== value) { set[column] = value; fields.push(field); } };
    if (['subjectId', 'subjectName', 'message', 'handledNote', 'ticketId'].some(k => i[k])) { const gone = GONE(row); if (gone) return gone; }
    if (i.kind !== undefined) { if (!KINDS.includes(i.kind)) return bad('Nature de la demande inconnue'); put('kind', i.kind, 'kind'); }
    if (i.receivedOn !== undefined) {
      const on = cleanReceived(i.receivedOn);
      if (on.error) return on;
      if (on.value !== ymd(row.received_on)) Object.assign(set, { received_on: on.value, due_on: plusMonths(on.value, 1 + (row.extended_months || 0)), alerted_at: null, late_alerted_at: null }), fields.push('receivedOn');
    }
    if (i.subjectId !== undefined) {
      const v = i.subjectId ? String(i.subjectId) : null;
      if (v && !VALUE_RE.test(v)) return bad('Personne invalide');
      // Another person: what was checked, or done, was for the first one
      if (v !== (row.subject_id || null)) { put('subject_id', v, 'subject'); Object.assign(set, { identity_at: null, identity_how: null, identity_by_id: null, identity_by_tag: null, handled_at: null, handled_note: null }); if (v && i.subjectName === undefined) set.subject_name = await nameOf(q, v) || row.subject_name; }
    }
    if (i.subjectName !== undefined) put('subject_name', text(i.subjectName, 150), 'subject');
    if (!row.erased_at && !row.cleared_at && !('subject_id' in set ? set.subject_id : row.subject_id) && !('subject_name' in set ? set.subject_name : row.subject_name)) return bad('Indique la personne qui fait la demande');
    if (i.message !== undefined) put('message', text(i.message, 5000), 'message');
    if (i.ticketId !== undefined) {
      const t = i.ticketId ? Number(i.ticketId) : null;
      if (t !== null && (!Number.isInteger(t) || !(await q('SELECT 1 FROM tickets WHERE id = ?', [t])).length)) return bad('Ticket introuvable', 404);
      put('ticket_id', t, 'ticket');
    }
    if (i.assigneeId !== undefined) {
      const a = i.assigneeId ? String(i.assigneeId) : null;
      if (a && !await isFounder(q, a)) return bad('La personne en charge doit être un fondateur : seuls les fondateurs ouvrent cette page');
      if (a !== (row.assignee_id || null)) { put('assignee_id', a, 'assignee'); if (a && a !== by.id) named = a; }
    }
    if (i.handledNote !== undefined) {
      const v = text(i.handledNote, 5000);
      put('handled_note', v, 'handled');
      if (v && !row.handled_at) set.handled_at = new Date();
      if (!v && row.handled_note) set.handled_at = null;
    }
    return { set, event: fields.length === 1 && fields[0] === 'handled' && i.handledNote ? 'handled' : 'changed', by, detail: { fields: [...new Set(fields)] } };
  });
  if (named && r.ok) tellOne(guildId, named, id, `Demande sur les données personnelles n° ${id} : elle t'est confiée`, `Réponse attendue le ${ymd(r.set.due_on || r.row.due_on)}`);
  return r;
}

const setIdentity = (db, id, { version, how, verified }, by) => change(db, id, version, async (q, row) => {
  const no = OPEN(row) || GONE(row);
  if (no) return no;
  if (verified === false) return row.identity_at ? { set: { identity_at: null, identity_how: null, identity_by_id: null, identity_by_tag: null }, event: 'identity_undone', by } : {};
  const v = text(how, 500);
  if (!v) return bad('Écris comment l\'identité a été vérifiée');
  return { set: { identity_at: new Date(), identity_how: v, identity_by_id: by.id, identity_by_tag: by.tag }, event: 'identity', by };
});

const extend = (db, id, { version, months, reason }, by) => change(db, id, version, async (q, row) => {
  const no = OPEN(row) || GONE(row);
  if (no) return no;
  if (row.extended_months) return bad('Cette demande a déjà été prolongée', 409);
  if (![1, 2].includes(months)) return bad('Une prolongation dure un ou deux mois');
  const why = text(reason, 1000);
  if (!why) return bad('Écris le motif de la prolongation');
  if (ymd(row.due_on) < today()) return bad('L\'échéance est passée : une prolongation se décide avant', 409);
  const dueOn = plusMonths(ymd(row.received_on), 1 + months);
  return { set: { extended_months: months, extension_reason: why, extended_at: new Date(), due_on: dueOn, alerted_at: null, late_alerted_at: null }, event: 'extended', by, detail: { months, dueOn } };
});

async function close(db, id, input, by) {
  const i = input && typeof input === 'object' ? input : {};
  const r = await change(db, id, i.version, async (q, row) => {
    const closed = OPEN(row);
    if (closed) return closed;
    if (!CLOSED.includes(i.state)) return bad('Choisis comment la demande se termine');
    const forgotten = !!GONE(row), answer = text(i.answer, 5000), proof = text(i.proof, 500), channel = i.channel || null;
    if (channel && !CHANNELS.includes(channel)) return bad('Moyen de réponse inconnu');
    if (forgotten && (answer || proof)) return GONE(row);
    if (channel === 'portal' && row.origin !== 'portal') return bad('Cette demande n\'a pas été faite depuis l\'espace client : la réponse ne peut pas y être lue');
    if (channel === 'portal' && !answer) return bad('Écris la réponse que la personne lira dans son espace');
    const on = i.answeredOn ?? today();
    if (i.state !== 'withdrawn') {
      if (!realDay(on) || on > today() || on < ymd(row.received_on)) return bad('Date de réponse invalide');
      if (!channel) return bad('Indique comment la réponse est partie');
      if (i.state === 'refused' && !answer && !forgotten) return bad('Écris le motif du refus');
      // Said as done only once it is: nobody answers to an erasure that never took place
      if (i.state === 'answered' && !row.handled_at) return bad('Rien n\'est encore fait pour cette demande : fais-le, ou note ce qui a été fait', 409);
      if (i.state === 'answered' && !row.identity_at && !forgotten) return bad('Vérifie d\'abord l\'identité de la personne', 409);
    }
    return { set: { state: i.state, answer, answer_channel: channel, answered_on: i.state === 'withdrawn' ? null : on, proof, closed_at: new Date() }, event: i.state, by, detail: { channel } };
  });
  if (r.ok) await recordEvent(db, { actor: by, action: 'privacy_request_close', targetType: 'privacy_request', targetId: String(id), details: { kind: r.row.kind, state: i.state } });
  return r;
}
const reopen = (db, id, { version }, by) => change(db, id, version, async (q, row) => {
  if (row.state === 'open') return {};
  return { set: { state: 'open', closed_at: null, answered_on: null, answer_channel: null }, event: 'reopened', by };
});

// ── The gestures: what they would touch, then the same export and erasure as « Données d'une personne » ──
const ERASED = ['tickets', 'openTickets', 'messages', 'transcripts', 'ratings', 'participations', 'journalEntries'];
async function preview(db, id) {
  const r = await get(db, id);
  if (!r) return bad('Demande introuvable', 404);
  if (!r.subjectId) return bad('Relie d\'abord la demande à une personne connue de l\'espace', 409);
  const Data = require('./memberData'), { kindOf } = require('./requesterKinds'), identities = [];
  for (const userId of [r.subjectId, ...await Data.siblings(db, r.subjectId)]) {
    const s = await Data.summary(db, userId), [label] = await db('SELECT label FROM contact_identities WHERE value = ?', [userId]);
    identities.push({ id: userId, kind: kindOf(userId), label: label?.label || s.tag || null, staff: await Data.isStaff(db, userId), counts: Object.fromEntries(ERASED.map(k => [k, s[k]])) });
  }
  return { identities };
}
async function ready(db, id) {
  const r = await get(db, id);
  if (!r) return bad('Demande introuvable', 404);
  if (r.state !== 'open') return bad('Cette demande est terminée : rouvre-la d\'abord', 409);
  if (!r.subjectId) return bad('Relie d\'abord la demande à une personne connue de l\'espace', 409);
  if (!r.identity) return bad('Vérifie d\'abord l\'identité de la personne', 409);
  return { request: r };
}
async function exportData(db, guildId, id, by) {
  const r = await ready(db, id);
  if (r.error) return r;
  const data = await require('./memberData').exportOf(db, guildId, r.request.subjectId);
  await recordEvent(db, { actor: by, action: 'member_data_export', targetType: 'user', targetId: r.request.subjectId });
  // Prepared for a request of access or portability: that is what was asked. For another kind, it settles nothing
  if (['access', 'portability'].includes(r.request.kind)) await db('UPDATE privacy_requests SET handled_at = COALESCE(handled_at, NOW()), version = version + 1 WHERE id = ?', [id]);
  await logEvent(db, id, 'exported', by);
  return { data, userId: r.request.subjectId };
}
// input: { confirm: the identity of the request, ids: identities chosen, expected: { id: counts shown } }
async function eraseData(db, guildId, id, input, { client, actor }) {
  const i = input && typeof input === 'object' ? input : {};
  const r = await ready(db, id);
  if (r.error) return r;
  if (r.request.kind !== 'erasure') return bad('Seule une demande d\'effacement permet d\'effacer', 409);
  if (i.version !== undefined && Number(i.version) !== r.request.version) return bad('Cette demande a changé entre-temps', 409, { conflict: { field: 'request', version: r.request.version } });
  if (i.confirm !== r.request.subjectId) return bad('Confirmation requise : recopie l\'identifiant de la personne');
  const { identities } = await preview(db, id), ids = Array.isArray(i.ids) ? [...new Set(i.ids.map(String))] : [];
  const chosen = identities.filter(x => ids.includes(x.id));
  if (!chosen.length || chosen.length !== ids.length || !ids.includes(r.request.subjectId)) return bad('Choisis les identités à effacer, dont celle de la demande');
  if (chosen.some(x => x.staff)) return bad('Ce compte fait partie du staff : retire-le d\'abord depuis la page Équipe');
  const { same } = require('./configGuard');
  if (chosen.some(x => !same(x.counts, i.expected?.[x.id]))) return bad('Les données de cette personne ont changé depuis l\'aperçu : relis-le avant de confirmer', 409, { conflict: { field: 'preview', identities } });
  // One at a time, the identity of the request last: stopped halfway, the request still says whose data remains
  const Data = require('./memberData'), total = {};
  for (const x of [...chosen.filter(c => c.id !== r.request.subjectId), ...chosen.filter(c => c.id === r.request.subjectId)]) {
    const counts = await Data.erase(db, guildId, x.id, { client, actor });
    for (const [k, n] of Object.entries(counts)) if (typeof n === 'number') total[k] = (total[k] || 0) + n;
  }
  await db('UPDATE privacy_requests SET handled_at = NOW(), version = version + 1 WHERE id = ?', [id]);
  await logEvent(db, id, 'erased', actor, { tickets: total.ticketsDeleted || 0, messages: total.messagesElsewhere || 0, files: total.files || 0, identities: chosen.length });
  return { ok: true, ...total, identities: chosen.length, left: identities.length - chosen.length };
}

// ── What the register gives up ──
const TEXTS = ['subject_id', 'subject_name', 'message', 'identity_how', 'handled_note', 'extension_reason', 'answer', 'proof', 'ticket_id'];
const EMPTY = TEXTS.map(c => `${c} = NULL`).join(', ');
// Called by every erasure (utils/memberData.js), whoever starts it. ref: the trace the journal keeps too
async function forget(db, userIds, ref) {
  const rows = await db('SELECT id FROM privacy_requests WHERE subject_id IN (?)', [userIds]);
  for (const { id } of rows) {
    await db(`UPDATE privacy_requests SET ${EMPTY}, subject_ref = ?, erased_at = NOW(), handled_at = COALESCE(handled_at, NOW()), version = version + 1 WHERE id = ?`, [ref, id]);
    await logEvent(db, id, 'forgotten', SYSTEM);
  }
  return rows.length;
}
const OLD = "state <> 'open' AND cleared_at IS NULL AND erased_at IS NULL AND closed_at < DATE_SUB(NOW(), INTERVAL ? MONTH)";
const dueToClear = async (db, months) => (months ? Number((await db(`SELECT COUNT(*) AS n FROM privacy_requests WHERE ${OLD}`, [months]))[0].n) : 0);
async function clearOld(db) {
  const { keepMonths } = await settings(db);
  if (!keepMonths) return 0;
  const rows = await db(`SELECT id FROM privacy_requests WHERE ${OLD}`, [keepMonths]);
  for (const { id } of rows) {
    await db(`UPDATE privacy_requests SET ${EMPTY}, cleared_at = NOW(), version = version + 1 WHERE id = ?`, [id]);
    await logEvent(db, id, 'cleared', SYSTEM);
  }
  return rows.length;
}
// In the export of a person: their own requests
async function exportFor(db, userId) {
  return (await db('SELECT * FROM privacy_requests WHERE subject_id = ? ORDER BY id', [userId])).map(r => shape(r)).map(r => ({
    id: r.id, kind: r.kind, receivedOn: r.receivedOn, dueOn: r.dueOn, state: r.state, message: r.message, extensionReason: r.extensionReason, identityChecked: r.identity?.how || null,
    done: r.handledNote, answer: r.answer, answeredOn: r.answeredOn, proof: r.proof }));
}

// ── Alerts: before the end of the month, then once it is passed. No name in what is sent ──
function tellOne(guildId, userId, id, title, body) {
  require('./sse').sendToUser(guildId, userId, 'followed', { ticketId: null, kind: 'privacy', link: `/reglages/donnees-personnelles/demandes/${id}`, title: title.slice(0, 120), body: body.slice(0, 160) });
}
async function tellFounders(db, guildId, id, title, body) {
  for (const f of await founders(db)) tellOne(guildId, String(f.id), id, title, body);
}
async function checkDue(db, guildId) {
  const s = await settings(db), now = today();
  let alerts = 0;
  for (const row of await db("SELECT * FROM privacy_requests WHERE state = 'open' AND (alerted_at IS NULL OR late_alerted_at IS NULL)").catch(() => [])) {
    const dueOn = ymd(row.due_on), left = days(now, dueOn), column = left < 0 ? 'late_alerted_at' : left <= s.alertDays ? 'alerted_at' : null;
    if (!column || row[column]) continue;
    // Claimed first: of two servers running this at the same moment, one tells
    if (!(await db(`UPDATE privacy_requests SET ${column} = NOW() WHERE id = ? AND ${column} IS NULL AND state = 'open'`, [row.id])).affectedRows) continue;
    await logEvent(db, row.id, 'alert', SYSTEM, { daysLeft: left });
    await tellFounders(db, guildId, row.id, left < 0 ? `Demande sur les données personnelles n° ${row.id} : échéance dépassée` : `Demande sur les données personnelles n° ${row.id} : réponse attendue le ${dueOn}`,
      left < 0 ? `La réponse était attendue le ${dueOn}` : left ? `Dans ${left} jour(s)` : 'C\'est aujourd\'hui');
    alerts++;
  }
  return alerts;
}
async function runDueCheck() {
  const logger = require('./logger');
  for (const { guild_id: g } of await require('./guildScan').getActiveGuilds()) {
    try { await checkDue(require('./tenantDb').getTenantDb(g), g); } catch (err) { logger.error('privacy requests', { guildId: g, err: err.message }); }
  }
}
const lateCount = async db => Number((await db("SELECT COUNT(*) AS n FROM privacy_requests WHERE state = 'open' AND due_on < ?", [today()]).catch(() => [{ n: 0 }]))[0].n);

// ── The member space: one's own requests, when the space offers it ──
async function memberList(db, ids) {
  return (await db("SELECT * FROM privacy_requests WHERE subject_id IN (?) AND origin = 'portal' ORDER BY id DESC LIMIT 50", [ids])).map(r => shape(r)).map(r => ({
    id: r.id, kind: r.kind, receivedOn: r.receivedOn, dueOn: r.dueOn, state: r.state, message: r.message, extensionReason: r.extensionReason,
    answer: r.answerChannel === 'portal' ? r.answer : null, answeredOn: r.answeredOn }));
}
async function memberCreate(db, guildId, member, ids, { kind, message }) {
  if (!KINDS.includes(kind)) return { status: 400, key: 'portal.privacy.badKind' };
  // One at a time of each kind, even with two clicks at the same moment
  const name = `privacy:${guildId}:${ids[0]}`.slice(0, 64), redis = require('./redis').getRedis();
  if (!(await redis.set(name, '1', 'PX', 10000, 'NX').catch(() => 'OK'))) return { status: 409, key: 'portal.privacy.already' };
  try {
    if ((await db("SELECT 1 FROM privacy_requests WHERE subject_id IN (?) AND kind = ? AND state = 'open' AND origin = 'portal' LIMIT 1", [ids, kind])).length) return { status: 409, key: 'portal.privacy.already' };
    // Signed in by e-mail, a person has two identities: the one the space knows something about
    let me = ids[0];
    for (const id of ids) if ((await db('SELECT 1 FROM contact_identities WHERE value = ? UNION SELECT 1 FROM tickets WHERE owner_id = ? LIMIT 1', [id, id])).length) { me = id; break; }
    const r = await create(db, guildId, { kind, message, origin: 'portal', subjectId: me, subjectName: await nameOf(db, me) || member.username || member.email }, null);
    if (r.error) return { status: 400, key: 'portal.privacy.badKind' };
    await tellFounders(db, guildId, r.id, `Nouvelle demande sur les données personnelles : n° ${r.id}`, 'Faite depuis l\'espace client');
    return r;
  } finally { await redis.del(name).catch(() => null); }
}

module.exports = { KINDS, CLOSED, CHANNELS, DEFAULTS, today, plusMonths, settings, cleanSettings, saveSettings, list, get, detail, start, create, update, setIdentity, extend, close, reopen, preview, exportData, eraseData,
  forget, clearOld, dueToClear, exportFor, checkDue, runDueCheck, lateCount, memberList, memberCreate, founders };

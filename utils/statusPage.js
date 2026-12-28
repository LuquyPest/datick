// Public status page of a space (v7, conception/v7.md §3.6), off until the space turns it on:
// components (« Site web », « Messagerie »…) with their state, the incidents the staff published
// (Incidents, « publier sur la page de statut »), the history and the availability over 90 days,
// and an e-mail subscription (confirmed by a link) told when a published incident opens or ends.
// Only what was published is shown: never a ticket, a requester or an internal note.
const crypto = require('crypto');
const { recordEvent } = require('./audit');
const { parseJsonField } = require('./jsonField');
const N = require('./statusNotices');

const STATES = ['operational', 'degraded', 'partial_outage', 'major_outage', 'maintenance'];
const RANK = { operational: 0, maintenance: 1, degraded: 2, partial_outage: 3, major_outage: 4 };
const MAX_COMPONENTS = 30, DAYS = 90;
const sha = s => crypto.createHash('sha256').update(String(s)).digest('hex');

async function settings(db) {
  const [c] = await db('SELECT status_page_enabled, status_page_title FROM guild_config WHERE id = 1').catch(() => []);
  return { enabled: Number(c?.status_page_enabled) === 1, title: c?.status_page_title || '' };
}
async function saveSettings(db, input = {}) {
  const title = typeof input.title === 'string' ? input.title.replace(/\s+/g, ' ').trim().slice(0, 120) : '';
  const cur = await settings(db), seen = input.expected;
  if (seen && typeof seen === 'object' && ((seen.title !== undefined && seen.title !== cur.title) || (seen.enabled !== undefined && !!seen.enabled !== cur.enabled))) return { error: CHANGED, status: 409 };
  await db('UPDATE guild_config SET status_page_enabled = ?, status_page_title = ? WHERE id = 1', [input.enabled ? 1 : 0, title || null]);
  return { ok: true };
}
const CHANGED = 'Quelqu\'un vient de changer cela : relis la page, puis recommence';

// ── Components ──
// status: what people see; base_status: what was set by hand (null: never changed since v23.3)
const shape = c => ({ id: c.id, name: c.name, description: c.description || '', status: c.status, updatedAt: c.updated_at, group: c.group_name || '' });
const readAll = db => db('SELECT * FROM status_components ORDER BY position, id').catch(() => []);
async function listComponents(db) { return (await readAll(db)).map(shape); }
// For the team: the state set by hand, and what holds another one
async function teamComponents(db) {
  const list = await readAll(db);
  const holds = await db(`SELECT h.component_id, h.status, i.id, i.title FROM status_component_holds h JOIN incidents i ON i.id = h.incident_id WHERE i.public = 1 AND i.resolved_at IS NULL ORDER BY i.id`).catch(() => []);
  const running = await db("SELECT id, title, component_ids FROM status_maintenances WHERE status = 'running'").catch(() => []);
  return list.map(c => ({ ...shape(c), base: c.base_status || c.status,
    held: [...holds.filter(h => h.component_id === c.id).map(h => ({ type: 'incident', id: h.id, title: h.title, status: h.status })),
      ...running.filter(m => N.idsOf(m.component_ids).includes(c.id)).map(m => ({ type: 'maintenance', id: m.id, title: m.title, status: 'maintenance' }))] }));
}
const text = (v, max) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');
async function saveComponent(db, id, input = {}) {
  const name = text(input.name, 80);
  if (!name) return { error: 'Nom du composant requis' };
  const description = typeof input.description === 'string' ? input.description.trim().slice(0, 300) : '', group = text(input.group, 80);
  if (id) {
    const [cur] = await db('SELECT * FROM status_components WHERE id = ?', [id]);
    if (!cur) return { error: 'Composant introuvable', status: 404 };
    const seen = input.expected, now = shape(cur);
    if (seen && typeof seen === 'object' && ['name', 'description', 'group'].some(k => seen[k] !== undefined && seen[k] !== now[k])) return { error: CHANGED, status: 409 };
    // A page that does not know the description or the group (before v23.3) erases neither
    await db('UPDATE status_components SET name = ?, description = ?, group_name = ? WHERE id = ?', [name, input.description === undefined ? cur.description : description || null, input.group === undefined ? cur.group_name : group || null, id]);
    return { ok: true, id };
  }
  const [{ n, last }] = await db('SELECT COUNT(*) AS n, COALESCE(MAX(position) + 1, 0) AS last FROM status_components');
  if (Number(n) >= MAX_COMPONENTS) return { error: `${MAX_COMPONENTS} composants au plus` };
  const ins = await db("INSERT INTO status_components (name, description, position, group_name, base_status) VALUES (?, ?, ?, ?, 'operational')", [name, description || null, Math.max(Number(n), Number(last)), group || null]);
  await db("INSERT INTO status_component_events (component_id, status) VALUES (?, 'operational')", [ins.insertId]);
  return { ok: true, id: ins.insertId };
}
// The whole list, in its new order; a component added or removed meanwhile: to read again
async function orderComponents(db, ids) {
  const have = (await readAll(db)).map(c => c.id), list = Array.isArray(ids) ? ids.map(Number) : [];
  if (list.length !== have.length || new Set(list).size !== list.length || !list.every(id => have.includes(id))) return { error: CHANGED, status: 409 };
  if (list.length) await db(`UPDATE status_components SET position = CASE id ${list.map(() => 'WHEN ? THEN ?').join(' ')} END, updated_at = updated_at WHERE id IN (?)`, [...list.flatMap((id, i) => [id, i]), list]);
  return { ok: true };
}
async function deleteComponent(db, id) {
  const r = await db('DELETE FROM status_components WHERE id = ?', [id]);
  if (!r.affectedRows) return { error: 'Composant introuvable', status: 404 };
  // Taken off the choices of the subscribers (one who followed nothing else follows everything again) and off the maintenances
  for (const table of ['status_subscribers', 'status_maintenances']) {
    for (const x of await db(`SELECT id, component_ids FROM ${table} WHERE component_ids IS NOT NULL`)) {
      const own = N.idsOf(x.component_ids);
      if (own.includes(id)) await db(`UPDATE ${table} SET component_ids = ? WHERE id = ?`, [own.length > 1 ? JSON.stringify(own.filter(k => k !== id)) : null, x.id]);
    }
  }
  return { ok: true };
}

// What is shown = the worst of the state set by hand, those held by the published incidents still open and
// the maintenances in progress. Called in a transaction, right after what changed: the components are locked
// first, so that two changes at once each see the other. An event is written only when the state changes.
async function refresh(q, ids, { source = null, sourceId = null, by = null } = {}) {
  const list = [...new Set((ids || []).map(Number))].filter(n => n > 0);
  if (!list.length) return [];
  const comps = await q('SELECT id, name, status, base_status FROM status_components WHERE id IN (?) ORDER BY id FOR UPDATE', [list]);
  const holds = await q('SELECT h.component_id, h.status FROM status_component_holds h JOIN incidents i ON i.id = h.incident_id WHERE i.public = 1 AND i.resolved_at IS NULL AND h.component_id IN (?)', [list]);
  const under = new Set((await q("SELECT component_ids FROM status_maintenances WHERE status = 'running'")).flatMap(m => N.idsOf(m.component_ids)));
  const changed = [];
  for (const c of comps) {
    const all = [c.base_status || c.status, ...holds.filter(h => h.component_id === c.id).map(h => h.status), ...(under.has(c.id) ? ['maintenance'] : [])];
    const next = all.reduce((w, s) => (RANK[s] > RANK[w] ? s : w), 'operational');
    if (!c.base_status) await q('UPDATE status_components SET base_status = ? WHERE id = ?', [c.status, c.id]);
    if (next === c.status) continue;
    await q('UPDATE status_components SET status = ? WHERE id = ?', [next, c.id]);
    await q('INSERT INTO status_component_events (component_id, status, source, source_id, by_tag) VALUES (?, ?, ?, ?, ?)', [c.id, next, source, sourceId, by]);
    changed.push({ id: c.id, name: c.name, from: c.status, status: next });
  }
  return changed;
}

const tagOf = actor => String(actor?.username || actor?.tag || '').slice(0, 100) || null;
// By hand. expected: the state the person saw; tell: the subscribers of this component get an e-mail
async function setComponentStatus(db, id, status, actor, { expected, tell = false, message = '', guildId = null } = {}) {
  if (!STATES.includes(status)) return { error: `État : ${STATES.join(', ')}` };
  const [c] = await db('SELECT name, status, base_status FROM status_components WHERE id = ?', [id]);
  if (!c) return { error: 'Composant introuvable', status: 404 };
  if (expected !== undefined && expected !== c.status) return { error: CHANGED, status: 409 };
  if ((c.base_status || c.status) === status && c.status === status) return { ok: true, sent: 0 };
  const body = typeof message === 'string' ? message.trim().slice(0, 1500) : '';
  const done = await db.transaction(async q => {
    await q('UPDATE status_components SET base_status = ?, updated_at = updated_at WHERE id = ?', [status, id]);
    const [ch] = await refresh(q, [id], { source: 'hand', by: tagOf(actor) });
    // Nothing to tell when an incident or a maintenance still holds another state
    const sent = tell && ch?.status === status ? await N.queue(q, { kind: 'component', source: 'component', sourceId: id, vars: { title: c.name, body, status }, componentIds: [id], by: tagOf(actor) }) : 0;
    return { sent, shown: ch?.status || c.status };
  });
  if (done.sent && guildId) await N.flush(db, guildId).catch(() => null);
  await recordEvent(db, { actor, action: 'status_component', details: { component: c.name, status } });
  return { ok: true, ...done };
}

// ── The state given by an incident ── { componentId: state }, kept only for the components it touches
const HOLDABLE = ['operational', 'degraded', 'partial_outage', 'major_outage'];
function holdsOf(input, componentIds) {
  if (input === undefined || input === null) return { value: null };
  const list = typeof input === 'object' && !Array.isArray(input) ? Object.entries(input).map(([k, v]) => [Number(k), v]) : null;
  if (!list || !list.every(([k, v]) => componentIds.includes(k) && HOLDABLE.includes(v))) return { error: 'États des composants invalides' };
  return { value: list };
}
// Called after the incident itself was written (opened, changed, published or not, resolved)
//   holds: [[componentId, state]] to set; after: at its end, the state to leave by hand
async function applyIncident(db, incident, { holds = null, resolved = false, touched = [], actor = null } = {}) {
  const now = N.idsOf(incident.component_ids);
  return db.transaction(async q => {
    const lock = [...new Set([...now, ...touched])];
    if (lock.length) await q('SELECT id FROM status_components WHERE id IN (?) ORDER BY id FOR UPDATE', [lock]);
    const had = await q('SELECT component_id FROM status_component_holds WHERE incident_id = ? FOR UPDATE', [incident.id]);
    if (resolved) {
      await q('DELETE FROM status_component_holds WHERE incident_id = ?', [incident.id]);
      for (const [id, status] of holds || []) await q('UPDATE status_components SET base_status = ?, updated_at = updated_at WHERE id = ?', [status, id]);
    } else {
      const gone = had.map(h => h.component_id).filter(id => !now.includes(id));
      if (gone.length) await q('DELETE FROM status_component_holds WHERE incident_id = ? AND component_id IN (?)', [incident.id, gone]);
      for (const [id, status] of holds || []) {
        if (status === 'operational') await q('DELETE FROM status_component_holds WHERE incident_id = ? AND component_id = ?', [incident.id, id]);
        else await q('INSERT INTO status_component_holds (component_id, incident_id, status) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE status = VALUES(status)', [id, incident.id, status]);
      }
    }
    return refresh(q, [...now, ...touched, ...had.map(h => h.component_id)], { source: 'incident', sourceId: incident.id, by: tagOf(actor) });
  });
}
// Before it is done: what each component touched will show ({ name, from, to, by: what keeps it so })
async function foreseen(db, incident, holds, resolve = false) {
  const given = new Map(holds || []);
  return (await statesOf(db, incident)).map(c => {
    const own = given.has(c.id) ? given.get(c.id) : resolve ? null : c.hold;
    const all = [{ status: resolve && own ? own : c.base }, ...(resolve || !own ? [] : [{ status: own }]), ...c.others];
    const top = all.reduce((w, x) => (RANK[x.status] > RANK[w.status] ? x : w));
    return { id: c.id, name: c.name, from: c.status, to: top.status, by: top.title || null };
  });
}
// The components an incident touches, with the state each has, the one it holds, and who else holds one
async function statesOf(db, incident) {
  const ids = N.idsOf(incident.component_ids);
  if (!ids.length) return [];
  const own = await db('SELECT component_id, status FROM status_component_holds WHERE incident_id = ?', [incident.id || 0]);
  return (await teamComponents(db)).filter(c => ids.includes(c.id)).map(c => ({ id: c.id, name: c.name, status: c.status, base: c.base,
    hold: own.find(h => h.component_id === c.id)?.status || null, others: c.held.filter(h => !(h.type === 'incident' && h.id === incident.id)) }));
}

// Availability per day over 90 days: the share of each day the component was not down
// (« degraded » and « maintenance » count as available, partial and major outages do not)
async function availability(db, componentId, now = Date.now()) {
  const from = now - DAYS * 864e5;
  const events = await db('SELECT status, at FROM status_component_events WHERE component_id = ? ORDER BY at, id', [componentId]);
  const before = [...events].reverse().find(e => new Date(e.at).getTime() <= from);
  const timeline = [{ status: before?.status || 'operational', at: from }, ...events.filter(e => new Date(e.at).getTime() > from).map(e => ({ status: e.status, at: new Date(e.at).getTime() }))];
  const down = s => s === 'partial_outage' || s === 'major_outage';
  const days = [];
  let total = 0, downTotal = 0;
  for (let d = 0; d < DAYS; d++) {
    const start = from + d * 864e5, end = Math.min(start + 864e5, now);
    let dn = 0;
    for (let i = 0; i < timeline.length; i++) {
      const a = Math.max(timeline[i].at, start), b = Math.min(i + 1 < timeline.length ? timeline[i + 1].at : now, end);
      if (b > a && down(timeline[i].status)) dn += b - a;
    }
    const len = Math.max(1, end - start);
    total += len; downTotal += dn;
    days.push({ day: new Date(start).toISOString().slice(0, 10), pct: Math.round((1 - dn / len) * 10000) / 100, down: dn > 0 });
  }
  return { days, pct: Math.round((1 - downTotal / Math.max(1, total)) * 10000) / 100 };
}

// What the public sees
// draft (the preview of the team): shown even when the page is off, with { title, maintenance } being written
async function publicView(db, draft = null) {
  const s = { ...(await settings(db)), ...(draft?.title !== undefined ? { title: text(draft.title, 120) } : {}) };
  if (!s.enabled && !draft) return null;
  const components = await listComponents(db);
  const withUptime = await Promise.all(components.map(async c => ({ ...c, availability: await availability(db, c.id) })));
  const worst = components.reduce((w, c) => (RANK[c.status] > RANK[w] ? c.status : w), 'operational');
  const rows = await db(`SELECT id, title, message, resolved_message, created_at, resolved_at, state, component_ids FROM incidents WHERE public = 1
    AND (resolved_at IS NULL OR resolved_at >= NOW() - INTERVAL ${DAYS} DAY) ORDER BY resolved_at IS NULL DESC, created_at DESC LIMIT 50`).catch(() => []);
  // v12 (ROADMAP 3.2): the updates published on the page and the components the incident touches
  const ups = rows.length ? await db("SELECT incident_id, state, message, created_at FROM incident_updates WHERE public = 1 AND kind = 'update' AND incident_id IN (?) ORDER BY id DESC", [rows.map(r => r.id)]).catch(() => []) : [];
  const names = new Map(components.map(c => [c.id, c.name]));
  const incidents = rows.map(i => ({ id: i.id, title: i.title, message: i.message, resolvedMessage: i.resolved_message || '', createdAt: i.created_at, resolvedAt: i.resolved_at,
    state: i.resolved_at ? 'resolved' : (i.state || 'investigating'),
    components: parseJsonField(i.component_ids, []).map(id => names.get(Number(id))).filter(Boolean),
    updates: ups.filter(u => u.incident_id === i.id).map(u => ({ state: u.state, message: u.message, at: u.created_at })) }));
  const maintenances = await publicMaintenances(db, names, draft?.maintenance);
  const shown = incidents.some(i => !i.resolvedAt) && worst === 'operational' ? 'degraded' : worst;
  return { title: s.title, status: shown === 'operational' && maintenances.some(m => m.status === 'running') ? 'maintenance' : shown, components: withUptime, incidents, maintenances };
}

// Announced, in progress, then those of the last 90 days; never a draft
async function publicMaintenances(db, names, written = null) {
  const list = await db(`SELECT * FROM status_maintenances WHERE status IN ('planned', 'running') OR (status IN ('done', 'cancelled') AND COALESCE(ended_at, ends_at) >= NOW() - INTERVAL ${DAYS} DAY)
    ORDER BY status = 'running' DESC, status = 'planned' DESC, IF(status = 'planned', starts_at, NULL), starts_at DESC LIMIT 50`).catch(() => []);
  const all = written ? [written, ...list.filter(m => m.id !== written.id)] : list;
  return all.map(m => ({ id: m.id || 0, title: m.title, message: m.message || '', status: m.status, startsAt: m.started_at || m.starts_at, endsAt: m.ended_at || m.ends_at, endMessage: m.end_message || '',
    components: N.idsOf(m.component_ids).map(id => names.get(id)).filter(Boolean) }));
}

// The short version, for the home page of the member space (v14): null while the page is not online
async function summary(db) {
  const s = await settings(db).catch(() => null);
  if (!s?.enabled) return null;
  const components = (await listComponents(db)).map(({ id, name, status }) => ({ id, name, status }));
  const incidents = await db('SELECT id, title FROM incidents WHERE public = 1 AND resolved_at IS NULL ORDER BY created_at DESC LIMIT 5').catch(() => []);
  const worst = components.reduce((w, c) => (RANK[c.status] > RANK[w] ? c.status : w), 'operational');
  return { status: incidents.length && worst === 'operational' ? 'degraded' : worst, components, incidents };
}

// ── Subscriptions ──
// componentIds: what the person follows; empty = everything
async function known(db, componentIds) {
  const ids = [...new Set((Array.isArray(componentIds) ? componentIds : componentIds === undefined ? [] : [componentIds]).map(Number).filter(n => Number.isInteger(n) && n > 0))].slice(0, MAX_COMPONENTS);
  if (!ids.length) return null;
  const have = (await readAll(db)).map(c => c.id), own = ids.filter(id => have.includes(id));
  return own.length && own.length < have.length ? JSON.stringify(own) : null;
}
async function subscribe(db, guildId, email, lang = 'fr', componentIds = []) {
  const address = String(email || '').trim().toLowerCase().slice(0, 254);
  const { EMAIL_RE } = require('./emailTickets');
  if (!EMAIL_RE.test(address)) return { error: 'Adresse e-mail invalide', code: 'badEmail' };
  const [{ n }] = await db('SELECT COUNT(*) AS n FROM status_subscribers');
  const [cur] = await db('SELECT confirmed_at, unsub_token FROM status_subscribers WHERE email = ?', [address]);
  if (!cur && Number(n) >= 10000) return { error: 'Trop d\'abonnés', code: 'full' };
  const send = (template, vars) => require('./instanceMail').sendInstanceMail({ to: address, template, lang, vars }).catch(err => console.error('statut: confirmation', err.message));
  const space = await spaceName(db, guildId), l = encodeURIComponent(lang);
  // Already subscribed: the page says the same, the person alone receives the link to their choices
  if (cur?.confirmed_at) {
    if (await require('./rateLimit').allowBurst(`statusmanage:${guildId}:${sha(address)}`, 1, 3600 * 1000)) await send('statusManage', { space, link: `${base()}/statut/${guildId}/abonnement?t=${cur.unsub_token}&lang=${l}`, unsubscribe: `${base()}/statut/${guildId}/desabonner?t=${cur.unsub_token}&lang=${l}` });
    return { ok: true };
  }
  const token = crypto.randomBytes(24).toString('base64url');
  await db(`INSERT INTO status_subscribers (email, token_hash, unsub_token, lang, component_ids) VALUES (?, ?, ?, ?, ?)
    ON DUPLICATE KEY UPDATE token_hash = VALUES(token_hash), lang = VALUES(lang), component_ids = VALUES(component_ids), created_at = NOW()`,
  [address, sha(token), crypto.randomBytes(24).toString('base64url'), require('./i18n').LANGS.includes(lang) ? lang : 'fr', await known(db, componentIds)]);
  await send('statusConfirm', { space, link: `${base()}/statut/${guildId}/confirmer?t=${token}&lang=${l}` });
  return { ok: true };
}
async function confirm(db, token) {
  const r = await db('UPDATE status_subscribers SET confirmed_at = COALESCE(confirmed_at, NOW()) WHERE token_hash = ? AND created_at >= NOW() - INTERVAL 7 DAY', [sha(token)]);
  return !!r.affectedRows;
}
const TOKEN_RE = /^[A-Za-z0-9_-]{20,64}$/;
// What a subscriber follows, by the link of their e-mails
async function choiceOf(db, token) {
  if (!TOKEN_RE.test(String(token || ''))) return null;
  const [s] = await db('SELECT id, component_ids FROM status_subscribers WHERE unsub_token = ? AND confirmed_at IS NOT NULL', [String(token)]);
  return s ? { id: s.id, componentIds: N.idsOf(s.component_ids) } : null;
}
async function choose(db, token, componentIds) {
  const s = await choiceOf(db, token);
  if (!s) return false;
  await db('UPDATE status_subscribers SET component_ids = ? WHERE id = ?', [await known(db, componentIds), s.id]);
  return true;
}
async function unsubscribe(db, token) {
  if (!TOKEN_RE.test(String(token || ''))) return false;
  const r = await db('DELETE FROM status_subscribers WHERE unsub_token = ?', [String(token)]);
  return !!r.affectedRows;
}
const base = N.base;
async function spaceName(db, guildId) {
  const s = await settings(db);
  if (s.title) return s.title;
  const [g] = await require('./globalDb').globalQuery('SELECT guild_name FROM guilds WHERE guild_id = ?', [guildId]).catch(() => []);
  return g?.guild_name || 'Datick';
}
// What a notice about an incident holds, the same for the sending and for its preview (v19.5)
async function incidentVars(db, incident, kind) {
  const ids = N.idsOf(incident.component_ids), names = new Map((await readAll(db)).map(c => [c.id, c.name]));
  return { ids: ids.filter(id => names.has(id)), vars: { title: incident.title, body: kind === 'resolved' ? (incident.resolved_message || incident.message) : incident.message, components: ids.map(id => names.get(id)).filter(Boolean) } };
}
async function mailOf(db, guildId, incident, kind, lang) {
  return N.render({ space: await spaceName(db, guildId), guildId }, kind, (await incidentVars(db, incident, kind)).vars, lang);
}
// A published incident opened, has an update (v12) or ended: the subscribers concerned get an e-mail (with a
// link to leave). → how many; the first ones have it already, the others follow with the job
async function notify(db, guildId, incident, kind, actor = null) {
  const { ids, vars } = await incidentVars(db, incident, kind);
  const n = await N.queue(db, { kind, source: incident.id ? 'incident' : null, sourceId: incident.id || null, dedupe: kind === 'resolved' && incident.id ? `i${incident.id}:resolved` : null, vars, componentIds: ids, by: tagOf(actor) });
  if (n) await N.flush(db, guildId).catch(err => console.error('statut: envoi', err.message));
  return n;
}
async function subscriberCount(db) {
  const [r] = await db('SELECT COUNT(*) AS n, COALESCE(SUM(confirmed_at IS NOT NULL), 0) AS ok, COALESCE(SUM(confirmed_at IS NOT NULL AND component_ids IS NOT NULL), 0) AS chosen FROM status_subscribers').catch(() => [{ n: 0, ok: 0, chosen: 0 }]);
  return { total: Number(r.n), confirmed: Number(r.ok), chosen: Number(r.chosen) };
}

// ── History ── the states, the maintenances and the sendings, the last first. before: the date of the last
// one read (included: several can bear the same second, the page drops those it has by their key)
async function history(db, before = null) {
  const at = before && !Number.isNaN(new Date(before).getTime()) ? new Date(before) : new Date(Date.now() + 864e5), MAX = 40;
  const [events, plans, sent] = await Promise.all([
    db(`SELECT e.id, e.status, e.source, e.source_id, e.by_tag, e.at, c.name, IF(e.source = 'incident', (SELECT title FROM incidents WHERE id = e.source_id), (SELECT title FROM status_maintenances WHERE id = e.source_id)) AS title
      FROM status_component_events e JOIN status_components c ON c.id = e.component_id WHERE e.at <= ? ORDER BY e.at DESC, e.id DESC LIMIT ?`, [at, MAX]),
    db('SELECT e.id, e.kind, e.detail, e.by_tag, e.at, e.maintenance_id, m.title FROM status_maintenance_events e JOIN status_maintenances m ON m.id = e.maintenance_id WHERE e.at <= ? ORDER BY e.at DESC, e.id DESC LIMIT ?', [at, MAX]),
    db('SELECT id, kind, vars, recipients, by_tag, created_at AS at FROM status_notices WHERE created_at <= ? ORDER BY created_at DESC, id DESC LIMIT ?', [at, MAX]),
  ]);
  const all = [...events.map(e => ({ key: `e${e.id}`, what: 'state', component: e.name, status: e.status, source: e.source || null, sourceId: e.source_id, title: ['incident', 'maintenance'].includes(e.source) ? e.title : null, by: e.by_tag, at: e.at })),
    ...plans.map(e => ({ key: `m${e.id}`, what: 'maintenance', kind: e.kind, detail: parseJsonField(e.detail, null), sourceId: e.maintenance_id, title: e.title, by: e.by_tag, at: e.at })),
    ...sent.map(n => ({ key: `n${n.id}`, what: 'sent', kind: n.kind, title: parseJsonField(n.vars, {}).title || '', recipients: Number(n.recipients), by: n.by_tag, at: n.at }))]
    .sort((a, b) => new Date(b.at) - new Date(a.at));
  return { items: all.slice(0, MAX), more: all.length > MAX };
}

module.exports = { STATES, settings, saveSettings, listComponents, teamComponents, saveComponent, orderComponents, deleteComponent, setComponentStatus, refresh, holdsOf, applyIncident, statesOf, foreseen, availability, publicView, summary,
  subscribe, confirm, choiceOf, choose, unsubscribe, notify, mailOf, spaceName, subscriberCount, history, tagOf, CHANGED };

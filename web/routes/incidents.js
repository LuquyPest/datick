// Incident announcements (see utils/incidents.js). Reading: whole staff (banner in the ticket
// list); creating, editing, resolving, posting an update and linking tickets: manage_settings.
// v12 (ROADMAP 3.2): state, scope (organisations, services, components), timeline, propagated updates.
const express = require('express');
const router = express.Router();
const I = require('../../utils/incidents');
const { recordEvent, dashboardActor } = require('../../utils/audit');

const canView = req => req.userIsFondateur || req.userPermissions?.has('view_tickets');
const canManage = req => req.userIsFondateur || req.userPermissions?.has('manage_settings');
const vis = req => require('../../utils/gradePermissions').visibilityFilter(req, 't.visibility_grade_id');

// The ids of a scope list exist in their table (organisations, catalogue services, status components)
async function scopeIds(db, value, table, label) {
  if (value === null) return { value: null };
  if (!Array.isArray(value) || value.length > I.MAX_SCOPE) return { error: `${label} invalides` };
  const list = [...new Set(value.map(Number).filter(n => Number.isInteger(n) && n > 0))];
  if (list.length !== value.length) return { error: `${label} invalides` };
  if (!list.length) return { value: null };
  const found = (await db(`SELECT id FROM ${table} WHERE id IN (?)`, [list])).length;
  return found === list.length ? { value: JSON.stringify(list) } : { error: `${label} introuvables` };
}

async function parseBody(db, body, partial = false) {
  const out = {};
  if (!partial || body.title !== undefined) {
    const title = typeof body.title === 'string' ? body.title.trim() : '';
    if (!title || title.length > 120) return { error: 'Titre requis (120 caractères max)' };
    out.title = title;
  }
  if (!partial || body.message !== undefined) {
    const message = typeof body.message === 'string' ? body.message.trim() : '';
    if (!message || message.length > 1500) return { error: 'Message requis (1500 caractères max)' };
    out.message = message;
  }
  if (body.subjects !== undefined) {
    if (body.subjects !== null && (!Array.isArray(body.subjects) || body.subjects.length > 25 || !body.subjects.every(s => typeof s === 'string' && s.length <= 100))) {
      return { error: 'Sujets invalides' };
    }
    out.subjects = body.subjects?.length ? JSON.stringify(body.subjects) : null;
  }
  if (body.notifyOnResolve !== undefined) out.notify_on_resolve = body.notifyOnResolve ? 1 : 0;
  // v7: shown on the public status page (utils/statusPage.js)
  if (body.public !== undefined) out.public = body.public ? 1 : 0;
  // v12: the state, and the organisations, services and components touched
  if (body.state !== undefined) {
    if (!I.STATES.includes(body.state)) return { error: 'État invalide' };
    out.state = body.state;
  }
  for (const [k, col, table, label] of [['organizationIds', 'organization_ids', 'organizations', 'Organisations'], ['serviceIds', 'service_ids', 'catalog_services', 'Services'], ['componentIds', 'component_ids', 'status_components', 'Composants']]) {
    if (body[k] === undefined) continue;
    const r = await scopeIds(db, body[k], table, label);
    if (r.error) return { error: r.error };
    out[col] = r.value;
  }
  return out;
}

const getInc = async (req, res) => {
  const [inc] = await req.guildDb('SELECT * FROM incidents WHERE id = ?', [parseInt(req.params.id) || 0]);
  if (!inc) res.status(404).json({ error: 'Incident introuvable' });
  return inc || null;
};

router.get('/', async (req, res) => {
  if (!canView(req)) return res.status(403).json({ error: 'Permission insuffisante' });
  try {
    const all = await I.listIncidents(req.guildDb);
    res.json(req.query.active ? all.filter(i => !i.resolved_at) : all);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

// GET /api/incidents/of-ticket/:ticketId — the incidents of a ticket the person sees (ticket view)
router.get('/of-ticket/:ticketId', async (req, res, next) => {
  try {
    if (!canView(req)) return res.status(403).json({ error: 'Permission insuffisante' });
    const v = await vis(req);
    const [tk] = await req.guildDb(`SELECT t.id FROM tickets t WHERE t.id = ? AND ${v.sql}`, [parseInt(req.params.ticketId) || 0, ...v.params]);
    if (!tk) return res.status(404).json({ error: 'Ticket introuvable' });
    res.json(await I.ofTicket(req.guildDb, tk.id));
  } catch (err) { next(err); }
});

// GET /api/incidents/:id — the incident, its timeline and the linked tickets the person sees
router.get('/:id', async (req, res, next) => {
  try {
    if (!canView(req)) return res.status(403).json({ error: 'Permission insuffisante' });
    const inc = await I.getIncident(req.guildDb, parseInt(req.params.id) || 0, await vis(req), { canManage: canManage(req) });
    if (!inc) return res.status(404).json({ error: 'Incident introuvable' });
    // v19.5: what to do next (utils/serviceNext.js)
    const last = inc.updates.find(u => u.kind === 'update'), actions = inc.updates.filter(u => u.kind === 'action').length - inc.updates.filter(u => u.kind === 'action_done').length;
    const [rev] = await req.guildDb('SELECT published_at FROM incident_reviews WHERE incident_id = ?', [inc.id]);
    const { silence } = await require('../../utils/serviceOverview').settings(req.guildDb);
    res.json({ ...inc, componentStates: await S.statesOf(req.guildDb, inc), next: require('../../utils/serviceNext').ofIncident({ ...inc, lastUpdate: last ? { at: last.createdAt } : null, reviewed: !!rev?.published_at }, { silence, actions }) });
  } catch (err) { next(err); }
});

// v23.3: componentStates { componentId: state } — what the published incident gives to the components it touches, on the
// opening, a change, an update and the end (there: the state left afterwards). Checked before anything is written.
const S = require('../../utils/statusPage');
const statesFor = (body, componentIds) => S.holdsOf(body?.componentStates, componentIds);
const listOf = json => require('../../utils/statusNotices').idsOf(json);
// v19.5: POST /api/incidents/preview { title, message, public, scope } · POST /api/incidents/:id/preview { kind:
// update | resolve, message, state, toTickets, toStatusPage } — what people will read, and how many; nothing is sent
const showPreview = async (req, res, incident, kind) => {
  const b = req.body || {};
  const r = await I.preview({ db: req.guildDb, client: req.app.locals.client, guildId: req.guildId, incident, kind, message: b.message, state: b.state ?? null, toTickets: !!b.toTickets, toStatusPage: !!b.toStatusPage, vis: await vis(req), componentStates: b.componentStates });
  return r.error ? res.status(400).json({ error: r.error }) : res.json(r);
};
router.post('/preview', async (req, res, next) => {
  try {
    if (!canManage(req)) return res.status(403).json({ error: 'Permission insuffisante' });
    const b = await parseBody(req.guildDb, req.body || {});
    if (b.error) return res.status(400).json({ error: b.error });
    await showPreview(req, res, { ...b, state: b.state || 'investigating' }, 'open');
  } catch (err) { next(err); }
});
router.post('/:id/preview', async (req, res, next) => {
  try {
    if (!canManage(req)) return res.status(403).json({ error: 'Permission insuffisante' });
    const inc = await getInc(req, res);
    if (!inc) return;
    if (inc.resolved_at) return res.status(400).json({ error: 'Incident déjà résolu' });
    await showPreview(req, res, inc, req.body?.kind === 'resolve' ? 'resolve' : 'update');
  } catch (err) { next(err); }
});
// v19.5: POST /api/incidents/:id/links { relation: problem | cause | fix, targetId } · DELETE …/links/:relation/:targetId
// (resolved or not: the cause is often known afterwards)
const L = require('../../utils/serviceLinks');
const changeLink = run => async (req, res, next) => {
  try {
    if (!canManage(req)) return res.status(403).json({ error: 'Permission insuffisante' });
    const inc = await getInc(req, res);
    if (!inc) return;
    const relation = req.params.relation || req.body?.relation, who = await L.reader(req);
    if (!L.reads(who, relation === 'problem' ? 'problem' : 'change')) return res.status(404).json({ error: 'Fiche introuvable' });
    const r = await run(req.guildDb, inc.id, relation, parseInt(req.params.targetId || req.body?.targetId) || 0, req.session.user);
    if (r.error) return res.status(r.status || 400).json({ error: r.error });
    res.json(await L.related(req.guildDb, 'incident', inc.id, who));
  } catch (err) { next(err); }
};
router.post('/:id/links', changeLink(L.linkIncident));
router.delete('/:id/links/:relation/:targetId', changeLink(L.unlinkIncident));

router.post('/', async (req, res) => {
  if (!canManage(req)) return res.status(403).json({ error: 'Permission insuffisante' });
  try {
    const b = await parseBody(req.guildDb, req.body || {});
    if (b.error) return res.status(400).json({ error: b.error });
    const states = statesFor(req.body, listOf(b.component_ids));
    if (states.error) return res.status(400).json({ error: states.error });
    const [{ n }] = await req.guildDb('SELECT COUNT(*) AS n FROM incidents WHERE resolved_at IS NULL');
    if (Number(n) >= 10) return res.status(400).json({ error: '10 incidents ouverts au maximum' });
    const { insertId } = await req.guildDb(
      `INSERT INTO incidents (title, message, subjects, notify_on_resolve, public, created_by_id, created_by_tag, state, organization_ids, service_ids, component_ids)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [b.title, b.message, b.subjects ?? null, b.notify_on_resolve ?? 1, b.public ?? 0, req.session.user.id, req.session.user.username,
        b.state || 'investigating', b.organization_ids ?? null, b.service_ids ?? null, b.component_ids ?? null]
    );
    if (states.value || b.public) await S.applyIncident(req.guildDb, { id: insertId, component_ids: b.component_ids }, { holds: states.value, actor: req.session.user });
    if (b.public) S.notify(req.guildDb, req.guildId, { id: insertId, component_ids: b.component_ids, title: b.title, message: b.message }, 'opened', req.session.user).catch(() => null);
    await I.addEvent(req.guildDb, insertId, { kind: 'opened', state: b.state || 'investigating', message: b.message, isPublic: !!b.public, actor: req.session.user });
    await recordEvent(req.guildDb, { actor: dashboardActor(req), action: 'incident_open', targetType: 'incident', targetId: insertId, details: { title: b.title } });
    // v19.5: who leads it, named from the start
    if (req.body?.leadId) await I.setRole(req.guildDb, req.guildId, { id: insertId, title: b.title }, 'lead', req.body.leadId, req.session.user);
    res.json((await I.listIncidents(req.guildDb)).find(i => i.id === insertId));
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

router.patch('/:id', async (req, res) => {
  if (!canManage(req)) return res.status(403).json({ error: 'Permission insuffisante' });
  try {
    const inc = await getInc(req, res);
    if (!inc) return;
    if (inc.resolved_at) return res.status(400).json({ error: 'Incident déjà résolu' });
    const b = await parseBody(req.guildDb, req.body || {}, true);
    if (b.error) return res.status(400).json({ error: b.error });
    const next = { ...inc, ...b }, states = statesFor(req.body, listOf(next.component_ids));
    if (states.error) return res.status(400).json({ error: states.error });
    const cols = Object.keys(b).filter(c => String(b[c] ?? '') !== String(inc[c] ?? ''));
    // Two people publishing it at once: one of them tells the subscribers
    const out = b.public && cols.includes('public') && (await req.guildDb('UPDATE incidents SET public = 1 WHERE id = ? AND public = 0', [inc.id])).affectedRows > 0;
    if (cols.length) await req.guildDb(`UPDATE incidents SET ${cols.map(c => `${c} = ?`).join(', ')} WHERE id = ?`, [...cols.map(c => b[c]), inc.id]);
    // v23.3: published or not, other components or states: what the page shows of them follows
    if (states.value || cols.includes('public') || cols.includes('component_ids')) await S.applyIncident(req.guildDb, next, { holds: states.value, touched: listOf(inc.component_ids), actor: req.session.user });
    // Published now: the subscribers learn it
    if (out) S.notify(req.guildDb, req.guildId, { id: inc.id, component_ids: next.component_ids, title: next.title, message: next.message }, 'opened', req.session.user).catch(() => null);
    // v12: the timeline (a state changed alone is its own line)
    if (cols.includes('state')) await I.addEvent(req.guildDb, inc.id, { kind: 'state', state: b.state, actor: req.session.user });
    const other = cols.filter(c => c !== 'state');
    if (other.length) await I.addEvent(req.guildDb, inc.id, { kind: 'edited', message: other.join(', '), actor: req.session.user });
    await recordEvent(req.guildDb, { actor: dashboardActor(req), action: 'incident_update', targetType: 'incident', targetId: inc.id, details: { fields: cols } });
    res.json((await I.listIncidents(req.guildDb)).find(i => i.id === inc.id));
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

// POST /api/incidents/:id/updates { message, state?, toTickets, toStatusPage } — an update, propagated
router.post('/:id/updates', async (req, res, next) => {
  try {
    if (!canManage(req)) return res.status(403).json({ error: 'Permission insuffisante' });
    const inc = await getInc(req, res);
    if (!inc) return;
    if (inc.resolved_at) return res.status(400).json({ error: 'Incident déjà résolu' });
    const b = req.body || {};
    const r = await I.postUpdate({ db: req.guildDb, client: req.app.locals.client, guildId: req.guildId, incident: inc, message: b.message, state: b.state ?? null,
      toTickets: !!b.toTickets, toStatusPage: !!b.toStatusPage, componentStates: b.componentStates, actor: req.session.user });
    if (r.error) return res.status(400).json({ error: r.error });
    await recordEvent(req.guildDb, { actor: dashboardActor(req), action: 'incident_post', targetType: 'incident', targetId: inc.id, details: { state: r.state, tickets: r.tickets, members: r.members, subscribers: r.subscribers } });
    res.json(r);
  } catch (err) { next(err); }
});

// PUT /api/incidents/:id/roles/:role { userId } — who leads it, repairs, writes to people, takes notes (v15.4)
router.put('/:id/roles/:role', async (req, res, next) => {
  try {
    if (!canManage(req)) return res.status(403).json({ error: 'Permission insuffisante' });
    const inc = await getInc(req, res);
    if (!inc) return;
    if (inc.resolved_at) return res.status(400).json({ error: 'Incident déjà résolu' });
    const r = await I.setRole(req.guildDb, req.guildId, inc, req.params.role, req.body?.userId || null, req.session.user);
    if (r.error) return res.status(400).json({ error: r.error });
    await recordEvent(req.guildDb, { actor: dashboardActor(req), action: 'incident_update', targetType: 'incident', targetId: inc.id, details: { role: req.params.role, userId: req.body?.userId || null } });
    res.json({ ok: true });
  } catch (err) { next(err); }
});

// POST /api/incidents/:id/tickets { ticketId } · DELETE /api/incidents/:id/tickets/:ticketId — by hand
router.post('/:id/tickets', async (req, res, next) => {
  try {
    if (!canManage(req)) return res.status(403).json({ error: 'Permission insuffisante' });
    const inc = await getInc(req, res);
    if (!inc) return;
    if (inc.resolved_at) return res.status(400).json({ error: 'Incident déjà résolu' });
    const v = await vis(req);
    const [tk] = await req.guildDb(`SELECT t.id FROM tickets t WHERE t.id = ? AND ${v.sql}`, [parseInt(req.body?.ticketId) || 0, ...v.params]);
    if (!tk) return res.status(404).json({ error: 'Ticket introuvable' });
    const r = await I.linkTicket(req.guildDb, inc, tk.id, req.session.user);
    if (r.error) return res.status(r.status || 400).json({ error: r.error });
    await recordEvent(req.guildDb, { actor: dashboardActor(req), action: 'incident_link', ticketId: tk.id, targetType: 'incident', targetId: inc.id });
    res.json({ ok: true });
  } catch (err) { next(err); }
});
router.delete('/:id/tickets/:ticketId', async (req, res, next) => {
  try {
    if (!canManage(req)) return res.status(403).json({ error: 'Permission insuffisante' });
    const inc = await getInc(req, res);
    if (!inc) return;
    const v = await vis(req);
    const [tk] = await req.guildDb(`SELECT t.id FROM tickets t WHERE t.id = ? AND ${v.sql}`, [parseInt(req.params.ticketId) || 0, ...v.params]);
    if (!tk) return res.status(404).json({ error: 'Ticket introuvable' });
    const r = await I.unlinkTicket(req.guildDb, inc, tk.id, req.session.user);
    if (r.error) return res.status(r.status || 400).json({ error: r.error });
    await recordEvent(req.guildDb, { actor: dashboardActor(req), action: 'incident_unlink', ticketId: tk.id, targetType: 'incident', targetId: inc.id });
    res.json({ ok: true });
  } catch (err) { next(err); }
});
// POST /api/incidents/:id/link-matching — the open tickets of its scope, linked at once (500 at most)
router.post('/:id/link-matching', async (req, res, next) => {
  try {
    if (!canManage(req)) return res.status(403).json({ error: 'Permission insuffisante' });
    const inc = await getInc(req, res);
    if (!inc) return;
    if (inc.resolved_at) return res.status(400).json({ error: 'Incident déjà résolu' });
    const r = await I.linkMatching(req.guildDb, inc, await vis(req), req.session.user);
    if (r.error) return res.status(400).json({ error: r.error });
    await recordEvent(req.guildDb, { actor: dashboardActor(req), action: 'incident_link', targetType: 'incident', targetId: inc.id, details: { matching: r.linked } });
    res.json(r);
  } catch (err) { next(err); }
});

// POST /api/incidents/:id/resolve { message } — closes the incident and tells the affected members
router.post('/:id/resolve', async (req, res) => {
  if (!canManage(req)) return res.status(403).json({ error: 'Permission insuffisante' });
  try {
    const inc = await getInc(req, res);
    if (!inc) return;
    if (inc.resolved_at) return res.status(400).json({ error: 'Incident déjà résolu' });
    const message = typeof req.body?.message === 'string' ? req.body.message.trim().slice(0, 1500) : '';
    const states = statesFor(req.body, listOf(inc.component_ids));
    if (states.error) return res.status(400).json({ error: states.error });
    const notified = await I.resolveIncident({ db: req.guildDb, client: req.app.locals.client, guildId: req.guildId, incident: inc, message, actor: req.session.user, holds: states.value });
    if (notified === null) return res.status(400).json({ error: 'Incident déjà résolu' });
    await recordEvent(req.guildDb, { actor: dashboardActor(req), action: 'incident_resolve', targetType: 'incident', targetId: inc.id, details: { title: inc.title, notified } });
    if (Number(inc.public)) S.notify(req.guildDb, req.guildId, { id: inc.id, component_ids: inc.component_ids, title: inc.title, message: inc.message, resolved_message: message }, 'resolved', req.session.user).catch(() => null);
    res.json({ ok: true, notified });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

// ── Review after the incident (utils/incidentReviews.js, v14.8) ──
//   GET /api/incidents/:id/review — a draft: manage_settings; published: the staff
//   PUT /api/incidents/:id/review { summary, impact, cause, good, bad, problemId, published }
//   POST /api/incidents/:id/actions · PATCH, DELETE /api/incidents/:id/actions/:actionId
const R = require('../../utils/incidentReviews');
const reviewId = req => parseInt(req.params.id) || 0;
const showReview = async (req, res) => {
  const r = await R.get(req.guildDb, reviewId(req), { canManage: canManage(req) });
  return r.error ? res.status(r.status || 400).json({ error: r.error }) : res.json(r);
};
router.get('/:id/review', async (req, res, next) => {
  try { return canView(req) ? await showReview(req, res) : res.status(403).json({ error: 'Permission insuffisante' }); } catch (err) { next(err); }
});
const reviewAct = (what, run) => async (req, res, next) => {
  try {
    if (!canManage(req)) return res.status(403).json({ error: 'Permission insuffisante' });
    const r = await run(req);
    if (r.error) return res.status(r.status || 400).json({ error: r.error });
    await recordEvent(req.guildDb, { actor: dashboardActor(req), action: 'incident_review', targetType: 'incident', targetId: reviewId(req), details: { what: r.justPublished ? 'published' : what } });
    await showReview(req, res);
  } catch (err) { next(err); }
};
router.put('/:id/review', reviewAct('review', req => R.save(req.guildDb, reviewId(req), req.body || {}, req.session.user)));
router.post('/:id/actions', reviewAct('action', req => R.saveAction(req.guildDb, reviewId(req), null, req.body || {})));
router.patch('/:id/actions/:actionId', reviewAct('action', req => R.saveAction(req.guildDb, reviewId(req), parseInt(req.params.actionId) || -1, req.body || {})));
router.delete('/:id/actions/:actionId', reviewAct('action', req => R.deleteAction(req.guildDb, reviewId(req), parseInt(req.params.actionId) || 0)));

module.exports = router;

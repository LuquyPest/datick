// The catalogue seen by those who write it (v19.2, conception/v19-catalogue.md): what each service receives,
// what waits for someone, the draft of a service and its published versions, and a try that opens nothing.
// What a requester sees and what a request becomes stay in utils/catalog.js.
const catalog = require('./catalog');
const { parseJsonField } = require('./jsonField');

const MAX_VERSIONS = 20;
const err = (error, status = 400) => ({ error, status });

// ── What is wrong with a service: codes, said by the page ──
// ctx: what the space has (contextOf); a service that names something gone still opens tickets, without it
async function contextOf(db) {
  const ids = async sql => new Set((await db(sql).catch(() => [])).map(r => String(r.id)));
  const [cfg] = await db('SELECT ticket_subjects, member_portal_enabled FROM guild_config WHERE id = 1');
  const mail = !!(await require('./instanceMail').mailSettings().catch(() => ({}))).enabled;
  return {
    portal: !!Number(cfg?.member_portal_enabled), mail,
    subjects: new Set(parseJsonField(cfg?.ticket_subjects, []).map(x => (typeof x === 'string' ? x : x?.label || x?.name)).filter(Boolean)),
    teams: await ids('SELECT id FROM teams'), tasks: await ids('SELECT id FROM task_templates'), sla: await ids('SELECT id FROM sla_policies WHERE active = 1'),
    staff: await ids("SELECT user_id AS id FROM dashboard_users WHERE role IN ('support', 'fondateur')"), organizations: await ids('SELECT id FROM organizations'), fields: await ids('SELECT id FROM ticket_fields WHERE active = 1'),
    // An organisation without anyone to ask lets its requests through: said once nobody can be asked at all
    managers: Number((await db("SELECT COUNT(*) AS n FROM contacts WHERE org_portal_manager = 1 AND email IS NOT NULL AND email <> '' AND organization_id IS NOT NULL").catch(() => [{ n: 0 }]))[0].n) > 0,
  };
}
function problemsOf(s, ctx) {
  const out = [], gone = (set, id) => !!id && !set.has(String(id));
  if (gone(ctx.subjects, s.template.subject)) out.push('subject');
  if (gone(ctx.teams, s.template.teamId) || s.extraTickets.some(x => gone(ctx.teams, x.teamId))) out.push('team');
  if (gone(ctx.tasks, s.taskTemplateId) || s.extraTickets.some(x => gone(ctx.tasks, x.taskTemplateId))) out.push('tasks');
  if (gone(ctx.sla, s.slaPolicyId)) out.push('sla');
  if (gone(ctx.staff, s.approverId)) out.push('approver');
  if (s.orgApproval && !(ctx.mail && ctx.managers)) out.push('managers');
  if (s.organizationIds.length && s.organizationIds.every(id => gone(ctx.organizations, id))) out.push('organizations');
  if (s.fields.some(f => gone(ctx.fields, f.fieldId))) out.push('field');
  if (s.address && s.addressOpen && !ctx.mail) out.push('mail');
  return out;
}

// ── What each service received ──
// A request that opened several tickets counts once: its other tickets are children of the first. A ticket
// opened by a schedule is not a request.
const REQUEST = `t.catalog_service_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM ticket_links l JOIN tickets p ON p.id = l.from_id
  WHERE l.kind = 'parent' AND l.from_id <> t.id AND (l.ticket_a = t.id OR l.ticket_b = t.id) AND p.catalog_service_id = t.catalog_service_id)`;
const scheduled = async (db, guildId) => { const R = require('./recurring'); return (await R.list(db)).map(r => R.ownerOf(guildId, r.id)); };
const TAKEN = '(t.claimed_by IS NOT NULL OR EXISTS (SELECT 1 FROM ticket_assignees a WHERE a.ticket_id = t.id))';
const ASKED = "EXISTS (SELECT 1 FROM ticket_approvals p WHERE p.ticket_id = t.id AND p.status = 'pending')";

async function requestsWhere(db, guildId, vis) {
  const owners = await scheduled(db, guildId);
  return { sql: `${vis.sql} AND ${REQUEST}${owners.length ? ' AND t.owner_id NOT IN (?)' : ''}`, params: [...vis.params, ...(owners.length ? [owners] : [])] };
}
async function usage(db, guildId, vis) {
  const w = await requestsWhere(db, guildId, vis);
  const rows = await db(`SELECT t.catalog_service_id AS id, COUNT(*) AS total, SUM(t.created_at > NOW() - INTERVAL 30 DAY) AS month,
      SUM(t.created_at <= NOW() - INTERVAL 30 DAY AND t.created_at > NOW() - INTERVAL 60 DAY) AS before_month, SUM(t.status = 'open') AS open,
      SUM(t.status = 'open' AND t.resolved_at IS NULL AND NOT ${TAKEN} AND NOT ${ASKED}) AS untaken, SUM(t.status = 'open' AND ${ASKED}) AS asked, MAX(t.created_at) AS last_at,
      AVG(CASE WHEN t.status = 'closed' AND t.closed_at > NOW() - INTERVAL 90 DAY THEN TIMESTAMPDIFF(MINUTE, t.created_at, t.closed_at) END) AS minutes,
      AVG((SELECT r.rating FROM ticket_ratings r WHERE r.ticket_id = t.id LIMIT 1)) AS rating
    FROM tickets t WHERE ${w.sql} GROUP BY t.catalog_service_id`, w.params);
  const n = v => (v === null || v === undefined ? null : Number(v));
  return new Map(rows.map(r => [r.id, { total: Number(r.total), month: Number(r.month), before: Number(r.before_month), open: Number(r.open), untaken: Number(r.untaken), asked: Number(r.asked), lastAt: r.last_at, hours: n(r.minutes) === null ? null : Math.round(n(r.minutes) / 6) / 10, rating: n(r.rating) === null ? null : Math.round(n(r.rating) * 10) / 10 }]));
}
const NOTHING = { total: 0, month: 0, before: 0, open: 0, untaken: 0, asked: 0, lastAt: null, hours: null, rating: null };
async function overview(db, guildId, vis) {
  const [list, ctx, used] = await Promise.all([catalog.listServices(db), contextOf(db), usage(db, guildId, vis)]);
  return { portal: ctx.portal, services: list.map(s => ({ id: s.id, ...(used.get(s.id) || NOTHING), problems: problemsOf(s, ctx) })) };
}

// The requests received, for the page of the catalogue
const like = s => `%${String(s).replace(/[\\%_]/g, '\\$&')}%`;
const STATES = { untaken: `t.status = 'open' AND t.resolved_at IS NULL AND NOT ${TAKEN} AND NOT ${ASKED}`, asked: `t.status = 'open' AND ${ASKED}`, open: "t.status = 'open'", closed: "t.status = 'closed'" };
async function requests(db, guildId, vis, { q = '', service = '', state = '', days = 0, limit = 50, offset = 0 } = {}) {
  const w = await requestsWhere(db, guildId, vis), where = [w.sql], params = [...w.params];
  if (parseInt(service) > 0) { where.push('t.catalog_service_id = ?'); params.push(parseInt(service)); }
  if (Object.hasOwn(STATES, state)) where.push(STATES[state]);
  if (Number(days) > 0) { where.push('t.created_at > NOW() - INTERVAL ? DAY'); params.push(Math.min(Number(days), 3650)); }
  const text = String(q).trim().slice(0, 100), number = /^#?(\d{1,9})$/.exec(text);
  if (number) { where.push('t.id = ?'); params.push(Number(number[1])); } else if (text) { where.push('(t.subject LIKE ? OR t.owner_tag LIKE ? OR s.name LIKE ?)'); params.push(like(text), like(text), like(text)); }
  const from = `FROM tickets t LEFT JOIN catalog_services s ON s.id = t.catalog_service_id WHERE ${where.join(' AND ')}`;
  const max = Math.min(Math.max(parseInt(limit) || 50, 1), 500), skip = Math.max(parseInt(offset) || 0, 0);
  const [{ n }] = await db(`SELECT COUNT(*) AS n ${from}`, params);
  const rows = await db(`SELECT t.id, t.subject, t.owner_tag, t.status, t.resolved_at, t.created_at, t.closed_at, t.catalog_service_id, s.name, s.icon, ${TAKEN} AS taken, ${ASKED} AS asked,
      (SELECT GROUP_CONCAT(COALESCE(u.username, a.user_id) ORDER BY a.assigned_at SEPARATOR ', ') FROM ticket_assignees a LEFT JOIN dashboard_users u ON u.user_id = a.user_id WHERE a.ticket_id = t.id) AS people
    ${from} ORDER BY t.id DESC LIMIT ${max} OFFSET ${skip}`, params);
  return { total: Number(n), rows: rows.map(r => ({ id: r.id, subject: r.subject || null, requester: r.owner_tag || null, service: r.name ? { id: r.catalog_service_id, name: r.name, icon: r.icon || '' } : null, people: r.people || null, createdAt: r.created_at, closedAt: r.closed_at,
    state: r.status === 'closed' ? 'closed' : r.resolved_at ? 'resolved' : Number(r.asked) ? 'asked' : Number(r.taken) ? 'taken' : 'untaken' })) };
}

// ── Draft and versions ──
const nameOf = actor => (actor ? String(actor.tag || actor.username || '').slice(0, 100) || null : null);
async function keepVersion(db, id, content, by) {
  await db('INSERT INTO catalog_service_versions (service_id, data, created_by_tag) VALUES (?, ?, ?)', [id, JSON.stringify(content), by]);
  const old = await db('SELECT id FROM catalog_service_versions WHERE service_id = ? ORDER BY id DESC LIMIT 1000 OFFSET ?', [id, MAX_VERSIONS]);
  if (old.length) await db('DELETE FROM catalog_service_versions WHERE id IN (?)', [old.map(r => r.id)]);
}
// Saved, and offered when « active »: the draft has done its time. Only what is offered makes a version;
// before the first one, what was offered until now is kept too.
async function publish(db, id, input, actor) {
  const before = id ? await catalog.serviceOf(db, id) : null;
  const r = await catalog.saveService(db, id, input);
  if (r.error) return r;
  await db('UPDATE catalog_services SET draft = NULL, draft_at = NULL, draft_by = NULL WHERE id = ?', [r.id]);
  const now = await catalog.serviceOf(db, r.id);
  if (!now.active) return r;
  if (before?.publishedAt && !(await db('SELECT 1 FROM catalog_service_versions WHERE service_id = ? LIMIT 1', [r.id])).length) await keepVersion(db, r.id, catalog.contentOf(before), null);
  await keepVersion(db, r.id, catalog.contentOf(now), nameOf(actor));
  return r;
}
async function saveDraft(db, id, input, actor) {
  const s = await catalog.serviceOf(db, id);
  if (!s) return err('Service introuvable', 404);
  const r = await catalog.checkService(db, id, { ...input, active: s.active });
  if (r.error) return r;
  await db('UPDATE catalog_services SET draft = ?, draft_at = NOW(), draft_by = ? WHERE id = ?', [JSON.stringify(r.content), nameOf(actor), id]);
  return { ok: true, id };
}
async function dropDraft(db, id) {
  const r = await db('UPDATE catalog_services SET draft = NULL, draft_at = NULL, draft_by = NULL WHERE id = ?', [id]);
  return r.affectedRows ? { ok: true, id } : err('Service introuvable', 404);
}
// Offered or withdrawn, as it was last written. A service never offered is published by this: checked again
async function setActive(db, id, active, actor) {
  const s = await catalog.serviceOf(db, id);
  if (!s) return err('Service introuvable', 404);
  if (s.active === active) return { ok: true, id };
  if (active) return publishAs(db, id, { ...catalog.contentOf(s), active: true }, actor, s);
  await db('UPDATE catalog_services SET active = 0 WHERE id = ?', [id]);
  return { ok: true, id };
}
// Publishing something else than the draft leaves the draft where it is
async function publishAs(db, id, input, actor, before) {
  const r = await publish(db, id, input, actor);
  if (!r.error && before.draft) await db('UPDATE catalog_services SET draft = ?, draft_at = ?, draft_by = ? WHERE id = ?', [JSON.stringify(before.draft), before.draftAt, before.draftBy, id]);
  return r;
}
async function versions(db, id) {
  return (await db('SELECT id, data, created_by_tag, created_at FROM catalog_service_versions WHERE service_id = ? ORDER BY id DESC', [id]))
    .map(r => ({ id: r.id, by: r.created_by_tag || null, at: r.created_at, service: parseJsonField(r.data, null) })).filter(v => v.service);
}
async function restore(db, id, versionId, actor) {
  const s = await catalog.serviceOf(db, id), v = (await versions(db, id)).find(x => x.id === versionId);
  if (!s || !v) return err('Version introuvable', 404);
  return publishAs(db, id, { ...v.service, active: s.active }, actor, s);
}

// The order of the services inside their category: every service, once
async function reorder(db, ids) {
  const known = (await catalog.listServices(db)).map(s => s.id), list = Array.isArray(ids) ? ids.map(Number) : [];
  if (list.length !== known.length || new Set(list).size !== list.length || list.some(id => !known.includes(id))) return err('La liste des services a changé entre-temps : recharge la page', 409);
  for (const [i, id] of list.entries()) await db('UPDATE catalog_services SET position = ? WHERE id = ?', [i + 1, id]);
  return { ok: true };
}

// ── A try: what this request would become, by the rules of a real opening. Nothing is written. ──
// The invented element and colleagues are those of the preview (components/forms/SitePreview.jsx)
const SAMPLE = { assets: [{ id: 1, name: 'PC-042' }], people: [{ id: 1, name: 'Camille' }, { id: 2, name: 'Sacha' }] };
async function attempt(db, input, answers) {
  const r = await catalog.checkService(db, Number(input?.id) || 0, input || {});
  if (r.error) return r;
  const { t: tr, withLang } = require('./i18n');
  const s = { ...r.content, id: 0 };
  const checked = catalog.checkAnswers(s, answers, SAMPLE);
  if (checked.error) return { ok: false, refused: withLang('fr', () => tr(catalog.REASONS[checked.error.reason], { label: checked.error.label })) };
  const name = async (table, id) => (id ? (await db(`SELECT name FROM ${table} WHERE id = ?`, [id]))[0]?.name || null : null);
  const ticket = async (subject, x) => ({ subject, type: x.type || null, priority: x.priority || 'normal', team: await name('teams', x.teamId), tasks: await tasksOf(db, x.taskTemplateId) });
  const copied = s.fields.filter(f => f.fieldId && checked.value.some(v => v.key === f.key));
  const known = new Map(copied.length ? (await db('SELECT * FROM ticket_fields WHERE id IN (?)', [copied.map(f => f.fieldId)])).map(f => [f.id, f]) : []);
  const holds = x => catalog.shown({ key: '', type: 'text', showIf: x.showIf }, answers && typeof answers === 'object' ? answers : {}, s.fields);
  const [person] = s.approverId ? await db('SELECT username FROM dashboard_users WHERE user_id = ?', [s.approverId]) : [];
  return {
    ok: true, content: checked.value.length ? catalog.summaryOf(s, checked.value) : '',
    ticket: await ticket((s.template.subject || s.name).slice(0, 100), { ...s.template, taskTemplateId: s.taskTemplateId }),
    extra: await Promise.all(s.extraTickets.filter(holds).map(x => ticket(x.title, x))),
    approval: s.orgApproval ? { kind: 'org', name: null } : s.approverId ? { kind: 'service', name: person?.username || null } : null,
    sla: await name('sla_policies', s.slaPolicyId), delayDays: s.delayDays,
    fields: copied.map(f => { const field = known.get(f.fieldId), v = catalog.fieldValue(field, checked.value.find(x => x.key === f.key).text); return { label: field.label, value: v.error ? null : v.value }; }),
  };
}
async function tasksOf(db, id) {
  const t = id ? (await require('./tasks').listTemplates(db)).find(x => x.id === Number(id)) : null;
  return t ? { name: t.name, titles: t.tasks.map(k => k.title) } : null;
}

// What uses each template of tasks (page « Modèles de tâches »): services, then rules
async function taskUses(db) {
  const out = new Map(), add = (id, x) => { if (id) out.set(Number(id), [...(out.get(Number(id)) || []).filter(y => y.kind !== x.kind || y.id !== x.id), x]); };
  for (const s of await catalog.listServices(db)) for (const id of [s.taskTemplateId, ...s.extraTickets.map(x => x.taskTemplateId)]) add(id, { kind: 'service', id: s.id, name: s.name });
  const inside = list => (list || []).flatMap(a => (a.type === 'tasks' ? [a.value] : a.type === 'parallel' ? (a.value?.branches || []).flatMap(b => inside(b.actions)) : []));
  for (const r of await require('./ruleEngine').listRules(db)) for (const id of inside([...(r.actions || []), ...(r.elseActions || [])])) add(id, { kind: 'rule', id: r.id, name: r.name });
  return out;
}

module.exports = { contextOf, problemsOf, overview, requests, publish, saveDraft, dropDraft, setActive, versions, restore, reorder, attempt, taskUses };

// Workflows (v12, ROADMAP 2.1 and 2.2): which status changes are allowed, and on what conditions.
// Off by default: every change is allowed, as before. On, a ticket goes from status A to status B
// only if a transition A → B (or * → B, from any status) is declared for it, and its conditions hold:
//   - permission: the person needs this grade permission (founders hold them all),
//   - require_assignee: someone is assigned,
//   - required_fields: these custom fields have a value.
// A transition can be kept for some tickets (scope, 2.2): types, subjects (and their sub-subjects),
// catalogue services, teams, organisations (and their sub-organisations). Each list given must hold the
// ticket's value; an empty list does not restrict. When several transitions fit, the most specific is
// used: from the exact status before « any status », then the one with the most kinds of scope.
// Applies to the changes made by a person (ticket view, bulk actions, macros, /moveticket) and by the
// API. Automatic moves (rules, snooze, approvals, the requester's reply) are not held back: they are
// the space's own settings, and a workflow must not leave a ticket stuck.
// 2.2 also adds: a draft kept on the server (guild_config.workflow_draft), a version for each publication
// (workflow_versions, the last 50), and a simulation of a draft on a real ticket.
const { PERMISSIONS } = require('./gradePermissions');
const { lineage } = require('./subjectTree');

const ANY = '*';
const MAX_TRANSITIONS = 200;
const MAX_VERSIONS = 50;
const MAX_SCOPE = 50;
const TYPES = ['incident', 'request'];
const SCOPE_KEYS = ['types', 'subjects', 'services', 'teams', 'orgs'];

const parse = v => { try { return typeof v === 'string' ? JSON.parse(v) : v; } catch { return null; } };

// { types, subjects, services, teams, orgs }, each a list (empty: no restriction)
function cleanScope(raw) {
  const s = raw && typeof raw === 'object' ? raw : {};
  return {
    types: [...new Set((Array.isArray(s.types) ? s.types : []).map(String))],
    subjects: [...new Set((Array.isArray(s.subjects) ? s.subjects : []).map(String))],
    services: [...new Set((Array.isArray(s.services) ? s.services : []).map(Number).filter(Boolean))],
    teams: [...new Set((Array.isArray(s.teams) ? s.teams : []).map(Number).filter(Boolean))],
    orgs: [...new Set((Array.isArray(s.orgs) ? s.orgs : []).map(Number).filter(Boolean))],
  };
}
const scopeSize = sc => SCOPE_KEYS.filter(k => sc[k].length).length;
const scopeKey = sc => JSON.stringify(SCOPE_KEYS.map(k => [...sc[k]].sort()));

const shapeRow = r => ({
  from: r.from_stage, to: r.to_stage, permission: r.permission || null,
  requireAssignee: !!r.require_assignee, requiredFields: (parse(r.required_fields) || []).map(Number).filter(Boolean),
  scope: cleanScope(parse(r.scope)),
});

async function settings(db) {
  const [cfg] = await db('SELECT workflow_enabled FROM guild_config WHERE id = 1').catch(() => [{}]);
  const rows = await db('SELECT from_stage, to_stage, permission, require_assignee, required_fields, scope FROM workflow_transitions ORDER BY id').catch(() => []);
  return { enabled: Number(cfg?.workflow_enabled) === 1, transitions: rows.map(shapeRow) };
}

// Statuses that no declared transition reaches from « Ouvert » (where every ticket starts).
// The scopes are not followed: a status reached for some tickets only counts as reached.
function unreachable(stages, transitions) {
  const seen = new Set(['open']);
  let grew = true;
  while (grew) {
    grew = false;
    for (const t of transitions) {
      if ((t.from === ANY || seen.has(t.from)) && !seen.has(t.to)) { seen.add(t.to); grew = true; }
    }
  }
  return stages.map(s => s.key).filter(k => !seen.has(k));
}

// What a scope may name in this space
async function scopeChoices(db) {
  const [cfg] = await db('SELECT ticket_subjects FROM guild_config WHERE id = 1').catch(() => [{}]);
  const subjects = (parse(cfg?.ticket_subjects) || []).filter(s => typeof s === 'string');
  const services = (await db('SELECT id, name FROM catalog_services ORDER BY name').catch(() => [])).map(s => ({ id: s.id, name: s.name }));
  const teams = (await db('SELECT id, name FROM teams ORDER BY name').catch(() => [])).map(t => ({ id: t.id, name: t.name }));
  const orgs = (await db('SELECT id, name, parent_id FROM organizations ORDER BY name').catch(() => [])).map(o => ({ id: o.id, name: o.name, parentId: o.parent_id || null }));
  return { types: TYPES, subjects, services, teams, orgs };
}

// → { error } or { enabled, transitions } (checked, not written)
async function validate(db, body, { requireExit = true } = {}) {
  const stages = await require('./stages').listStages(db);
  const keys = new Set(stages.map(s => s.key));
  const enabled = !!body?.enabled;
  const list = body?.transitions;
  if (!Array.isArray(list)) return { error: 'Transitions attendues' };
  if (list.length > MAX_TRANSITIONS) return { error: `${MAX_TRANSITIONS} transitions au plus` };
  const fields = new Set((await db('SELECT id FROM ticket_fields WHERE active = 1')).map(f => f.id));
  const choices = await scopeChoices(db);
  const known = {
    types: new Set(choices.types), subjects: new Set(choices.subjects), services: new Set(choices.services.map(s => s.id)),
    teams: new Set(choices.teams.map(t => t.id)), orgs: new Set(choices.orgs.map(o => o.id)),
  };
  const out = [], seen = new Set();
  for (const t of list) {
    const from = String(t?.from || ''), to = String(t?.to || '');
    if (!(from === ANY || keys.has(from)) || !keys.has(to)) return { error: `Statut inconnu dans une transition : ${from} → ${to}` };
    if (from === to) return { error: 'Une transition va vers un autre statut' };
    const scope = cleanScope(t.scope);
    for (const k of SCOPE_KEYS) {
      if (scope[k].length > MAX_SCOPE) return { error: `${MAX_SCOPE} éléments au plus par condition de rattachement` };
      if (scope[k].some(v => !known[k].has(v))) return { error: 'Rattachement inconnu (type, sujet, service, équipe ou organisation)' };
    }
    const sig = `${from}>${to}>${scopeKey(scope)}`;
    if (seen.has(sig)) return { error: `Transition en double : ${from} → ${to}` };
    seen.add(sig);
    const permission = t.permission ? String(t.permission) : null;
    if (permission && !PERMISSIONS.includes(permission)) return { error: `Permission inconnue : ${permission}` };
    const reqF = Array.isArray(t.requiredFields) ? [...new Set(t.requiredFields.map(Number))] : [];
    if (reqF.some(id => !fields.has(id))) return { error: 'Champ obligatoire inconnu ou désactivé' };
    out.push({ from, to, permission, requireAssignee: !!t.requireAssignee, requiredFields: reqF, scope });
  }
  // Turned on with no way out of « Ouvert »: every ticket would be stuck
  if (requireExit && enabled && !out.some(t => t.from === 'open' || t.from === ANY)) return { error: 'Aucune transition ne part de « Ouvert » : les tickets resteraient bloqués' };
  return { enabled, transitions: out };
}

const scopeJson = sc => (scopeSize(sc) ? JSON.stringify(sc) : null);

// Publish: the transitions in force, a new version, the draft dropped. → { ok } or { error }
async function save(db, body, actor = null) {
  const v = await validate(db, body);
  if (v.error) return v;
  await db('DELETE FROM workflow_transitions');
  if (v.transitions.length) {
    await db('INSERT INTO workflow_transitions (from_stage, to_stage, permission, require_assignee, required_fields, scope) VALUES ?',
      [v.transitions.map(t => [t.from, t.to, t.permission, t.requireAssignee ? 1 : 0, t.requiredFields.length ? JSON.stringify(t.requiredFields) : null, scopeJson(t.scope)])]);
  }
  await db('UPDATE guild_config SET workflow_enabled = ?, workflow_draft = NULL WHERE id = 1', [v.enabled ? 1 : 0]);
  const note = body?.note ? String(body.note).trim().slice(0, 120) : null;
  await db('INSERT INTO workflow_versions (enabled, transitions, note, created_by, created_by_tag) VALUES (?, ?, ?, ?, ?)',
    [v.enabled ? 1 : 0, JSON.stringify(v.transitions), note || null, actor?.id || null, actor?.tag || null]);
  const old = await db('SELECT id FROM workflow_versions ORDER BY id DESC LIMIT 1000 OFFSET ?', [MAX_VERSIONS]);
  if (old.length) await db('DELETE FROM workflow_versions WHERE id IN (?)', [old.map(r => r.id)]);
  return { ok: true };
}

// ── Draft ──
async function getDraft(db) {
  const [cfg] = await db('SELECT workflow_draft FROM guild_config WHERE id = 1').catch(() => [{}]);
  const d = parse(cfg?.workflow_draft);
  if (!d || !Array.isArray(d.transitions)) return null;
  return { enabled: !!d.enabled, transitions: d.transitions.map(t => ({ ...t, scope: cleanScope(t.scope) })), updatedAt: d.updatedAt || null, by: d.by || null, fromVersion: d.fromVersion || null };
}
// A draft is checked like a publication, except that it may not leave « Ouvert » yet
async function saveDraft(db, body, actor = null, fromVersion = null) {
  const v = await validate(db, body, { requireExit: false });
  if (v.error) return v;
  const draft = { enabled: v.enabled, transitions: v.transitions, updatedAt: new Date().toISOString(), by: actor?.tag || null, fromVersion };
  await db('UPDATE guild_config SET workflow_draft = ? WHERE id = 1', [JSON.stringify(draft)]);
  return { ok: true, draft };
}
const clearDraft = db => db('UPDATE guild_config SET workflow_draft = NULL WHERE id = 1');

// ── Versions ──
async function listVersions(db) {
  const rows = await db('SELECT id, enabled, transitions, note, created_by_tag, created_at FROM workflow_versions ORDER BY id DESC LIMIT ?', [MAX_VERSIONS]);
  return rows.map(r => ({ id: r.id, enabled: !!r.enabled, count: (parse(r.transitions) || []).length, note: r.note || null, by: r.created_by_tag || null, at: r.created_at }));
}
async function getVersion(db, id) {
  const [r] = await db('SELECT id, enabled, transitions, note, created_by_tag, created_at FROM workflow_versions WHERE id = ?', [Number(id) || 0]);
  if (!r) return null;
  return { id: r.id, enabled: !!r.enabled, transitions: (parse(r.transitions) || []).map(t => ({ ...t, scope: cleanScope(t.scope) })), note: r.note || null, by: r.created_by_tag || null, at: r.created_at };
}

// ── Checking a ticket ──
// What the scopes look at. A ticket given with _ctx (simulation) is used as it is.
async function contextOf(db, ticket) {
  let t = ticket;
  if (!ticket._ctx) {
    [t] = await db('SELECT id, stage, ticket_type, subject, catalog_service_id, team_id, organization_id FROM tickets WHERE id = ?', [ticket.id]);
    t = t || ticket;
  }
  let orgs = [];
  if (t.organization_id) {
    const [o] = await db('SELECT id, parent_id FROM organizations WHERE id = ?', [t.organization_id]).catch(() => []);
    orgs = o ? [o.id, ...(o.parent_id ? [o.parent_id] : [])] : [Number(t.organization_id)];
  }
  return { type: t.ticket_type || 'request', subjects: lineage(t.subject || ''), service: Number(t.catalog_service_id) || null, team: Number(t.team_id) || null, orgs };
}
function fits(scope, ctx) {
  if (scope.types.length && !scope.types.includes(ctx.type)) return false;
  if (scope.subjects.length && !ctx.subjects.some(s => scope.subjects.includes(s))) return false;
  if (scope.services.length && !scope.services.includes(ctx.service)) return false;
  if (scope.teams.length && !scope.teams.includes(ctx.team)) return false;
  if (scope.orgs.length && !ctx.orgs.some(o => scope.orgs.includes(o))) return false;
  return true;
}

const LABELS = { view_tickets: 'Voir les tickets', claim_ticket: 'Prendre en charge', reply_ticket: 'Répondre', create_ticket: 'Créer des tickets', close_ticket: 'Fermer', manage_participants: 'Gérer les participants', view_transcripts: 'Voir les transcripts', manage_users: 'Gérer les membres', manage_grades: 'Gérer les grades', manage_settings: 'Paramètres', view_audit: 'Voir le journal', manage_rules: 'Gérer les règles', manage_costs: 'Gérer les coûts', approve_kb: 'Valider les articles' };

// Can this ticket go to `to`? can(permission) tells what the person holds (null: no person, the API).
// → { ok: true, via } or { ok: false, error, status, via? } (via: index of the transition used)
async function check(db, ticket, to, can = null, cfg = null) {
  const s = cfg || await settings(db);
  if (!s.enabled) return { ok: true, via: null };
  const from = ticket.stage || 'open';
  if (from === to) return { ok: true, via: null };
  const cands = s.transitions.map((t, i) => ({ t, i })).filter(({ t }) => t.to === to && (t.from === from || t.from === ANY));
  if (!cands.length) return { ok: false, status: 409, error: 'Ce changement de statut n\'est pas prévu par le workflow' };
  const scoped = cands.some(({ t }) => scopeSize(t.scope || cleanScope()));
  const ctx = scoped ? await contextOf(db, ticket) : null;
  const fitting = cands.filter(({ t }) => !scopeSize(t.scope || cleanScope()) || fits(t.scope, ctx));
  if (!fitting.length) return { ok: false, status: 409, error: 'Ce changement de statut n\'est pas prévu par le workflow pour ce ticket' };
  fitting.sort((a, b) => (a.t.from === ANY) - (b.t.from === ANY) || scopeSize(b.t.scope || cleanScope()) - scopeSize(a.t.scope || cleanScope()) || a.i - b.i);
  const { t, i: via } = fitting[0];
  if (t.permission && can && !can(t.permission)) return { ok: false, via, status: 403, error: `Ce changement de statut demande la permission « ${LABELS[t.permission] || t.permission} »` };
  if (t.requireAssignee) {
    const assigned = ticket._ctx ? !!ticket.assigned : !!(await db('SELECT 1 AS x FROM ticket_assignees WHERE ticket_id = ? LIMIT 1', [ticket.id]))[0];
    if (!assigned) return { ok: false, via, status: 409, error: 'Ce changement de statut demande qu\'une personne soit assignée' };
  }
  if (t.requiredFields.length) {
    const rows = await db("SELECT f.id, f.label, f.type, f.view_access, fv.value FROM ticket_fields f LEFT JOIN ticket_field_values fv ON fv.field_id = f.id AND fv.ticket_id = ? WHERE f.id IN (?) AND f.active = 1", [ticket.id || 0, t.requiredFields]);
    // v12 (ROADMAP 2.6): a restricted field is not named (the person may not be allowed to see it)
    const missing = rows.filter(r => !require('./ticketFields').isFilled(r, r.value)).map(r => ((r.view_access || 'all') === 'all' ? r.label : 'champ restreint'));
    if (missing.length) return { ok: false, via, status: 409, error: `Champ(s) à remplir avant ce changement de statut : ${missing.join(', ')}` };
  }
  return { ok: true, via };
}

// The statuses the person can move this ticket to, each with the reason when it is refused
async function options(db, ticket, can, cfg = null) {
  const s = cfg || await settings(db);
  const stages = await require('./stages').listStages(db);
  const out = [];
  for (const st of stages) {
    if (st.key === (ticket.stage || 'open')) continue;
    const r = await check(db, ticket, st.key, can, s);
    out.push({ stage: st.key, allowed: r.ok, ...(r.ok ? {} : { reason: r.error }), ...(r.via != null ? { via: r.via } : {}) });
  }
  return { enabled: s.enabled, options: out };
}

// Simulation of transitions not published (draft) on a real ticket, as a person (can) or the API (null).
// → { error } or { from, options }
async function simulate(db, body, ticket, can) {
  const v = await validate(db, { ...body, enabled: true }, { requireExit: false });
  if (v.error) return v;
  const r = await options(db, ticket, can, { enabled: true, transitions: v.transitions });
  return { from: ticket.stage || 'open', options: r.options };
}

module.exports = {
  LABELS, ANY, MAX_TRANSITIONS, MAX_VERSIONS, SCOPE_KEYS, settings, validate, save, check, options, unreachable, scopeChoices,
  getDraft, saveDraft, clearDraft, listVersions, getVersion, simulate,
};

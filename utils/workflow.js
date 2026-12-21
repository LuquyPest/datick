// Workflows (v12, ROADMAP 2.1): which status changes are allowed, and on what conditions.
// Off by default: every change is allowed, as before. On, a ticket goes from status A to status B
// only if the transition A → B (or * → B, from any status) is declared, and its conditions hold:
//   - permission: the person needs this grade permission (founders hold them all),
//   - require_assignee: someone is assigned,
//   - required_fields: these custom fields have a value.
// Applies to the changes made by a person (ticket view, bulk actions, macros, /moveticket) and by the
// API. Automatic moves (rules, snooze, approvals, the requester's reply) are not held back: they are
// the space's own settings, and a workflow must not leave a ticket stuck.
const { PERMISSIONS } = require('./gradePermissions');

const ANY = '*';
const MAX_TRANSITIONS = 200;

const parse = v => { try { return typeof v === 'string' ? JSON.parse(v) : v; } catch { return null; } };

async function settings(db) {
  const [cfg] = await db('SELECT workflow_enabled FROM guild_config WHERE id = 1').catch(() => [{}]);
  const rows = await db('SELECT from_stage, to_stage, permission, require_assignee, required_fields FROM workflow_transitions ORDER BY from_stage, to_stage').catch(() => []);
  return {
    enabled: Number(cfg?.workflow_enabled) === 1,
    transitions: rows.map(r => ({
      from: r.from_stage, to: r.to_stage, permission: r.permission || null,
      requireAssignee: !!r.require_assignee, requiredFields: (parse(r.required_fields) || []).map(Number).filter(Boolean),
    })),
  };
}

// Statuses that no declared transition reaches from « Ouvert » (where every ticket starts)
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

// → { ok } or { error }
async function save(db, body) {
  const stages = await require('./stages').listStages(db);
  const keys = new Set(stages.map(s => s.key));
  const enabled = !!body?.enabled;
  const list = body?.transitions;
  if (!Array.isArray(list)) return { error: 'Transitions attendues' };
  if (list.length > MAX_TRANSITIONS) return { error: `${MAX_TRANSITIONS} transitions au plus` };
  const fields = new Set((await db('SELECT id FROM ticket_fields WHERE active = 1')).map(f => f.id));
  const out = [], pairs = new Set();
  for (const t of list) {
    const from = String(t?.from || ''), to = String(t?.to || '');
    if (!(from === ANY || keys.has(from)) || !keys.has(to)) return { error: `Statut inconnu dans une transition : ${from} → ${to}` };
    if (from === to) return { error: 'Une transition va vers un autre statut' };
    if (pairs.has(`${from}>${to}`)) return { error: `Transition en double : ${from} → ${to}` };
    pairs.add(`${from}>${to}`);
    const permission = t.permission ? String(t.permission) : null;
    if (permission && !PERMISSIONS.includes(permission)) return { error: `Permission inconnue : ${permission}` };
    const req = Array.isArray(t.requiredFields) ? [...new Set(t.requiredFields.map(Number))] : [];
    if (req.some(id => !fields.has(id))) return { error: 'Champ obligatoire inconnu ou désactivé' };
    out.push([from, to, permission, t.requireAssignee ? 1 : 0, req.length ? JSON.stringify(req) : null]);
  }
  // Turned on with no way out of « Ouvert »: every ticket would be stuck
  if (enabled && !out.some(([from]) => from === 'open' || from === ANY)) return { error: 'Aucune transition ne part de « Ouvert » : les tickets resteraient bloqués' };
  await db('DELETE FROM workflow_transitions');
  if (out.length) await db('INSERT INTO workflow_transitions (from_stage, to_stage, permission, require_assignee, required_fields) VALUES ?', [out]);
  await db('UPDATE guild_config SET workflow_enabled = ? WHERE id = 1', [enabled ? 1 : 0]);
  return { ok: true };
}

const LABELS = { view_tickets: 'Voir les tickets', claim_ticket: 'Prendre en charge', reply_ticket: 'Répondre', create_ticket: 'Créer des tickets', close_ticket: 'Fermer', manage_participants: 'Gérer les participants', view_transcripts: 'Voir les transcripts', manage_users: 'Gérer les membres', manage_grades: 'Gérer les grades', manage_settings: 'Paramètres', view_audit: 'Voir le journal', manage_rules: 'Gérer les règles', manage_costs: 'Gérer les coûts' };

// Can this ticket go to `to`? can(permission) tells what the person holds (null: no person, the API).
// → { ok: true } or { ok: false, error, status }
async function check(db, ticket, to, can = null, cfg = null) {
  const s = cfg || await settings(db);
  if (!s.enabled) return { ok: true };
  const from = ticket.stage || 'open';
  if (from === to) return { ok: true };
  const t = s.transitions.find(x => x.to === to && x.from === from) || s.transitions.find(x => x.to === to && x.from === ANY);
  if (!t) return { ok: false, status: 409, error: 'Ce changement de statut n\'est pas prévu par le workflow' };
  if (t.permission && can && !can(t.permission)) return { ok: false, status: 403, error: `Ce changement de statut demande la permission « ${LABELS[t.permission] || t.permission} »` };
  if (t.requireAssignee) {
    const [a] = await db('SELECT 1 AS x FROM ticket_assignees WHERE ticket_id = ? LIMIT 1', [ticket.id]);
    if (!a) return { ok: false, status: 409, error: 'Ce changement de statut demande qu\'une personne soit assignée' };
  }
  if (t.requiredFields.length) {
    const rows = await db("SELECT f.id, f.label, fv.value FROM ticket_fields f LEFT JOIN ticket_field_values fv ON fv.field_id = f.id AND fv.ticket_id = ? WHERE f.id IN (?) AND f.active = 1", [ticket.id, t.requiredFields]);
    const missing = rows.filter(r => !String(r.value ?? '').trim()).map(r => r.label);
    if (missing.length) return { ok: false, status: 409, error: `Champ(s) à remplir avant ce changement de statut : ${missing.join(', ')}` };
  }
  return { ok: true };
}

// The statuses the person can move this ticket to, each with the reason when it is refused
async function options(db, ticket, can) {
  const s = await settings(db);
  const stages = await require('./stages').listStages(db);
  const out = [];
  for (const st of stages) {
    if (st.key === (ticket.stage || 'open')) continue;
    const r = await check(db, ticket, st.key, can, s);
    out.push({ stage: st.key, allowed: r.ok, ...(r.ok ? {} : { reason: r.error }) });
  }
  return { enabled: s.enabled, options: out };
}

module.exports = { ANY, MAX_TRANSITIONS, settings, save, check, options, unreachable };

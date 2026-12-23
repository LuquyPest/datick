// Business rules (v5.2, conception/v5.md §3.8): one engine for what happens to a ticket on its own.
// WHEN a ticket is created, the requester writes, the staff replies, its status or priority
// changes; IF all (or any) of the conditions hold; THEN actions, rule after rule in order, with
// « stop after this rule ». Each rule applied is written in the ticket's journal.
// Guards: changes made by a rule never start the rules again (RULE_ACTOR), 50 actions at most
// per event, rules written by the founders or the manage_rules permission.
// The old rules by subject and by keywords are rules of this engine (origin « subject »,
// web/routes/subjectRules.js keeps their simple form).
// v12 (ROADMAP 2.5, conception/v12.md §3.20): conditions in nested groups (« all » or « at least
// one », 3 levels), a SINON branch (elseActions, run when the conditions do not hold), new triggers
// (a tag added or removed, someone assigned or unassigned, an SLA deadline close, an incoming
// webhook), a limit of runs per ticket (maxRuns) with an always-on guard against loops (20 runs of
// a rule on a ticket per hour), the versions of each rule and a simulation on recent tickets.
// v14.7: « Attendre » and « En parallèle » among the actions — the rule becomes a flow of the ticket
// (utils/ruleFlows.js).
// v16: a draft kept beside an active rule (saveDraft: the published rule goes on until the draft is
// published) and the failures of its actions (noteFailure), counted since the rule was last saved.
const { parseJsonField } = require('./jsonField');
const { recordEvent } = require('./audit');
const { matchesSubject, norm } = require('./subjectMatch');
const { CONFIDENTIAL } = require('./gradePermissions');
const logger = require('./logger');
const flows = require('./ruleFlows');
const journal = require('./automationJournal');

const TRIGGERS = ['created', 'member_reply', 'staff_reply', 'stage', 'priority', 'time', 'tag_added', 'tag_removed', 'assigned', 'unassigned', 'sla_warning', 'webhook'];
// Triggers that cannot be combined with another one (their own moment: a timer, a call)
const ALONE = ['time', 'webhook'];
// « When time passes » (utils/ruleTimers.js): so long after (or before) a moment of the ticket
// last_message (v6): the last message only — a ticket without any message never reaches it
const TIMER_BASES = ['created', 'stage', 'last_member', 'last_staff', 'last_activity', 'last_message', 'tto_due', 'ttr_due', 'nrt_due'];
const DUE_BASES = ['tto_due', 'ttr_due', 'nrt_due'];
const FIELDS = ['channel', 'address', 'type', 'subject', 'text', 'requester', 'priority', 'stage', 'tag', 'hours', 'language', 'organization', 'customField', 'assigned', 'resolved', 'eventTag', 'assignee', 'slaObjective'];
// v12: conditions on the event itself (the tag added or removed, the SLA objective close to its deadline)
const OBJECTIVES = ['tto', 'ttr', 'nrt'];
const ACTIONS = ['subject', 'type', 'urgency', 'impact', 'priority', 'team', 'assign', 'tagAdd', 'tagRemove', 'stage', 'grade', 'follower', 'reply', 'note', 'notify', 'webhook', 'close', 'tasks', 'sla', 'channelPost', 'skill', 'escalate', 'sideMail', 'approval', 'wait', 'parallel'];
const PRIORITIES = ['low', 'normal', 'urgent'];
const { KINDS: CHANNELS, kindOf: channelOf } = require('./requesterKinds');
const LANGS = ['fr', 'en', 'es', 'de', 'it', 'pt'];
const MAX_RULES = 100, MAX_CONDITIONS = 20, MAX_RULE_ACTIONS = 20, MAX_EVENT_ACTIONS = 50;
// v12: groups (10 at most, 3 levels counting the rule itself), runs per ticket, loop guard, versions kept
const MAX_GROUPS = 10, MAX_DEPTH = 3, MAX_RUNS = 1000, GUARD_RUNS = 20, GUARD_WINDOW_MIN = 60, MAX_VERSIONS = 20;
const RULE_ACTOR = { id: 'system', tag: 'Règle automatique', username: 'Règle automatique', source: 'rule' };

// Keywords: comma-separated words or phrases, from the start of a word, accents and case ignored
const keywordList = s => String(s || '').split(',').map(k => norm(k)).filter(Boolean);
function matchesKeywords(keywords, text) {
  const t = ` ${norm(text).replace(/[^\p{L}\p{N}]+/gu, ' ')} `;
  return keywordList(keywords).some(k => t.includes(` ${k.replace(/[^\p{L}\p{N}]+/gu, ' ').trim()}`));
}

const shape = r => ({
  id: r.id, name: r.name, position: r.position, active: !!Number(r.active), origin: r.origin || null,
  triggers: parseJsonField(r.triggers, []), match: r.match_mode === 'any' ? 'any' : 'all',
  conditions: parseJsonField(r.conditions, []), actions: parseJsonField(r.actions, []), stop: !!Number(r.stop_after),
  timer: parseJsonField(r.timer, null),
  elseActions: parseJsonField(r.else_actions, []) || [], maxRuns: r.max_runs ? Number(r.max_runs) : null,
  hookSecret: r.hook_secret || null,
  draft: parseJsonField(r.draft, null), failures: Number(r.failures || 0), lastFailure: parseJsonField(r.last_failure, null),
});
const isGroup = c => !!c && typeof c === 'object' && !c.field && Array.isArray(c.conditions);
async function listRules(db) {
  return (await db('SELECT * FROM ticket_rules ORDER BY position, id').catch(() => [])).map(shape);
}

// ── Validation ──
const str = (v, max) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');
const staffIds = async (db, ids) => (await db("SELECT user_id FROM dashboard_users WHERE user_id IN (?) AND role IN ('support', 'fondateur')", [ids])).map(r => String(r.user_id));
const subjectsOf = async db => {
  const [cfg] = await db('SELECT ticket_subjects FROM guild_config WHERE id = 1');
  return parseJsonField(cfg?.ticket_subjects, []).map(x => (typeof x === 'string' ? x : x?.label || x?.name)).filter(Boolean);
};

async function cleanCondition(db, c) {
  if (!c || !FIELDS.includes(c.field)) return { error: 'Condition inconnue' };
  const values = [...new Set((Array.isArray(c.values) ? c.values : [c.values]).filter(v => v !== undefined && v !== null && v !== '').map(v => String(v).trim()))].slice(0, 20);
  if (!values.length) return { error: 'Une condition sans valeur' };
  const only = list => (values.every(v => list.includes(v)) ? null : { error: 'Valeur de condition invalide' });
  const bad = {
    channel: () => only(CHANNELS), type: () => only(['incident', 'request']), priority: () => only(PRIORITIES), language: () => only(LANGS),
    hours: () => (values.length === 1 && ['open', 'closed'].includes(values[0]) ? null : { error: 'Horaires : ouvert ou fermé' }),
    assigned: () => (values.length === 1 && ['yes', 'no'].includes(values[0]) ? null : { error: 'Attribué : oui ou non' }),
    resolved: () => (values.length === 1 && ['yes', 'no'].includes(values[0]) ? null : { error: 'Résolu : oui ou non' }),
    stage: () => (values.every(v => /^(open|waiting|in_progress|s_\d{1,9})$/.test(v)) ? null : { error: 'Statut invalide' }),
    subject: () => (values.every(v => v.length <= 100) ? null : { error: 'Sujet trop long' }),
    text: () => (values.every(v => v.length <= 300 && keywordList(v).every(w => w.length >= 3 && w.length <= 60)) ? null : { error: 'Mots-clés : de 3 à 60 caractères, séparés par des virgules' }),
    requester: () => (values.every(v => v.length >= 3 && v.length <= 100) ? null : { error: 'Demandeur : de 3 à 100 caractères (adresse, domaine, nom)' }),
    address: () => (values.every(v => /^[^\s@]+@[^\s@]+$/.test(v) && v.length <= 254) ? null : { error: 'Adresse de réception invalide' }),
    tag: () => null, organization: () => null, eventTag: () => null,
    assignee: () => (values.every(v => /^\d{1,25}$/.test(v)) ? null : { error: 'Personne invalide' }),
    slaObjective: () => only(OBJECTIVES),
    customField: () => (values.every(v => v.length <= 200) ? null : { error: 'Valeur du champ : 200 caractères au plus' }),
  }[c.field]();
  if (bad) return bad;
  let out = values;
  if (c.field === 'tag' || c.field === 'eventTag') {
    out = values.map(Number).filter(Number.isInteger);
    if (out.length !== values.length || (await db('SELECT id FROM ticket_tags WHERE id IN (?)', [out])).length !== out.length) return { error: 'Tag introuvable' };
  }
  if (c.field === 'address') out = values.map(v => v.toLowerCase());
  if (c.field === 'assignee' && (await staffIds(db, values)).length !== values.length) return { error: 'Seul le staff de l\'espace peut être choisi' };
  if (c.field === 'organization') {
    out = values.map(Number).filter(Number.isInteger);
    if (out.length !== values.length || (await db('SELECT id FROM organizations WHERE id IN (?)', [out])).length !== out.length) return { error: 'Organisation introuvable' };
  }
  // A custom field (v6): one field, its value among these (letter case ignored)
  if (c.field === 'customField') {
    const fieldId = Number(c.fieldId);
    if (!Number.isInteger(fieldId) || !(await db('SELECT id FROM ticket_fields WHERE id = ?', [fieldId])).length) return { error: 'Champ personnalisé introuvable' };
    return { value: { field: c.field, fieldId, not: !!c.not, values: out } };
  }
  return { value: { field: c.field, not: !!c.not, values: out } };
}

async function cleanAction(db, a, { canGrade }) {
  if (!a || !ACTIONS.includes(a.type)) return { error: 'Action inconnue' };
  const v = a.value;
  const id = Number(v);
  const one = async (sql, msg) => ((await db(sql, [id])).length ? { value: { type: a.type, value: id } } : { error: msg });
  switch (a.type) {
    case 'subject': {
      const s = str(v, 100);
      return (await subjectsOf(db)).includes(s) ? { value: { type: a.type, value: s } } : { error: 'Sujet inconnu (Réglages → Sujets et priorités)' };
    }
    case 'type': return ['incident', 'request'].includes(v) ? { value: { type: a.type, value: v } } : { error: 'Type invalide' };
    case 'urgency': case 'impact': return Number.isInteger(id) && id >= 1 && id <= 5 ? { value: { type: a.type, value: id } } : { error: 'Urgence et impact : de 1 à 5' };
    case 'priority': return PRIORITIES.includes(v) ? { value: { type: a.type, value: v } } : { error: 'Priorité invalide' };
    case 'team': return one('SELECT id FROM teams WHERE id = ?', 'Équipe introuvable');
    case 'tasks': return one('SELECT id FROM task_templates WHERE id = ?', 'Modèle de tâches introuvable');
    case 'sla': return one('SELECT id FROM sla_policies WHERE id = ?', 'Objectif SLA introuvable');
    case 'skill': return one('SELECT id FROM skills WHERE id = ?', 'Compétence introuvable');
    case 'escalate': return { value: { type: a.type, value: 1 } };
    case 'tagAdd': case 'tagRemove': return one('SELECT id FROM ticket_tags WHERE id = ?', 'Tag introuvable');
    case 'grade':
      if (!canGrade) return { error: 'Restreindre à un grade demande la permission manage_grades', status: 403 };
      return one('SELECT id FROM grades WHERE id = ?', 'Grade introuvable');
    case 'stage': return (await require('./stages').stageOf(db, String(v))) ? { value: { type: a.type, value: String(v) } } : { error: 'Statut introuvable' };
    case 'assign': case 'follower': case 'notify': {
      const ids = [...new Set((Array.isArray(v) ? v : [v]).map(String))].slice(0, 10);
      if (!ids.length || (await staffIds(db, ids)).length !== ids.length) return { error: 'Seul le staff de l\'espace peut être choisi' };
      return { value: { type: a.type, value: a.type === 'assign' ? ids[0] : ids } };
    }
    case 'reply': case 'note': {
      const text = typeof v === 'string' ? v.trim().slice(0, 2000) : '';
      return text ? { value: { type: a.type, value: text } } : { error: 'Texte requis (2000 caractères au plus)' };
    }
    case 'webhook': case 'close': return { value: { type: a.type, value: true } };
    case 'channelPost': {
      // A message in a Discord channel (v6): the escalation alert channel when none is chosen
      const channelId = v && typeof v === 'object' && v.channelId ? String(v.channelId) : '';
      const text = v && typeof v === 'object' && typeof v.text === 'string' ? v.text.trim().slice(0, 1500) : '';
      if (channelId && !/^\d{17,20}$/.test(channelId)) return { error: 'Salon Discord invalide' };
      if (!text) return { error: 'Texte du message requis (1500 caractères au plus)' };
      return { value: { type: a.type, value: { channelId: channelId || null, text } } };
    }
    // An e-mail to a third party (v14.4, utils/sideConversations.js), in a thread the requester does not see
    case 'sideMail': {
      const r = require('./sideConversations').cleanRuleMail(v);
      return r.error ? r : { value: { type: a.type, value: r.value } };
    }
    // v14.7: an approval asked to someone of the staff (utils/approvals.js)
    case 'approval': {
      const approverId = v && typeof v === 'object' ? String(v.approverId || '') : '', reason = v && typeof v === 'object' && typeof v.reason === 'string' ? v.reason.trim().slice(0, 1000) : '';
      if (!approverId || !(await staffIds(db, [approverId])).length) return { error: 'Seul le staff de l\'espace peut être choisi' };
      return reason ? { value: { type: a.type, value: { approverId, reason } } } : { error: 'Explique ce qui doit être validé' };
    }
    case 'wait': { const r = flows.cleanWait(v); return r.error ? r : { value: { type: a.type, value: r.value } }; }
    default: return { error: 'Action inconnue' };
  }
}

// v12: a list of conditions and groups ({ match: all|any, conditions }), recursively
async function cleanConditions(db, list, depth, count) {
  const out = [];
  for (const c of (Array.isArray(list) ? list : []).slice(0, MAX_CONDITIONS + MAX_GROUPS + 1)) {
    if (isGroup(c)) {
      if (depth >= MAX_DEPTH) return { error: `Groupes : ${MAX_DEPTH - 1} niveaux au plus` };
      if (++count.groups > MAX_GROUPS) return { error: `${MAX_GROUPS} groupes au plus` };
      const inner = await cleanConditions(db, c.conditions, depth + 1, count);
      if (inner.error) return inner;
      if (!inner.value.length) return { error: 'Un groupe sans condition' };
      out.push({ match: c.match === 'any' ? 'any' : 'all', conditions: inner.value });
      continue;
    }
    if (++count.leaves > MAX_CONDITIONS) return { error: `${MAX_CONDITIONS} conditions au plus` };
    const r = await cleanCondition(db, c);
    if (r.error) return r;
    out.push(r.value);
  }
  return { value: out };
}
// v14.7: « En parallèle » holds lists of actions of its own (one level), counted with the others
async function cleanParallel(db, v, opts) {
  const list = Array.isArray(v?.branches) ? v.branches : [];
  if (list.length < 2 || list.length > flows.MAX_BRANCHES) return { error: `En parallèle : de 2 à ${flows.MAX_BRANCHES} branches` };
  const branches = [];
  for (const b of list) {
    const r = await cleanActions(db, b?.actions, { ...opts, inside: true });
    if (r.error) return r;
    if (!r.value.length) return { error: 'Une branche sans action' };
    branches.push({ name: str(b.name, 60), actions: r.value });
  }
  return { value: { type: 'parallel', value: { branches } } };
}
async function cleanActions(db, list, opts) {
  const { canGrade, inside = false, count = { n: 0 } } = opts;
  const out = [];
  for (const a of (Array.isArray(list) ? list : []).slice(0, MAX_RULE_ACTIONS + 1)) {
    if (++count.n > MAX_RULE_ACTIONS) return { error: `${MAX_RULE_ACTIONS} actions au plus` };
    if (inside && a?.type === 'parallel') return { error: 'Pas de blocs en parallèle l\'un dans l\'autre' };
    const r = a?.type === 'parallel' ? await cleanParallel(db, a.value, { canGrade, count }) : await cleanAction(db, a, { canGrade });
    if (r.error) return r;
    out.push(r.value);
  }
  return { value: out };
}

async function cleanRule(db, input = {}, { canGrade = false } = {}) {
  const name = str(input.name, 80);
  if (!name) return { error: 'Nom de la règle requis (80 caractères au plus)' };
  const triggers = [...new Set(Array.isArray(input.triggers) ? input.triggers : [])].filter(t => TRIGGERS.includes(t));
  if (!triggers.length) return { error: 'Choisis quand la règle s\'applique' };
  const alone = triggers.find(t => ALONE.includes(t));
  if (alone && triggers.length > 1) return { error: alone === 'time' ? '« Le temps passe » ne se combine pas avec un autre déclencheur' : '« Appel du webhook entrant » ne se combine pas avec un autre déclencheur' };
  let timer = null;
  if (triggers.includes('time')) {
    const t = input.timer || {};
    const minutes = Number(t.minutes);
    if (!TIMER_BASES.includes(t.basis)) return { error: 'Point de départ du délai invalide' };
    if (!Number.isInteger(minutes) || minutes < 1 || minutes > 365 * 24 * 60) return { error: 'Délai : de 1 minute à un an' };
    const direction = t.direction === 'before' ? 'before' : 'after';
    if (direction === 'before' && !DUE_BASES.includes(t.basis)) return { error: '« Avant » ne vaut que pour une échéance SLA' };
    timer = { basis: t.basis, minutes, direction, businessHours: t.businessHours !== false };
  }
  const count = { leaves: 0, groups: 0 };
  const cond = await cleanConditions(db, input.conditions, 1, count);
  if (cond.error) return cond;
  const conditions = cond.value;
  const actions = await cleanActions(db, input.actions, { canGrade });
  if (actions.error) return actions;
  const elseActions = await cleanActions(db, input.elseActions, { canGrade });
  if (elseActions.error) return elseActions;
  if (elseActions.value.length && !conditions.length) return { error: '« Sinon » demande au moins une condition' };
  if (!actions.value.length && !elseActions.value.length) return { error: 'Choisis au moins une action' };
  let maxRuns = null;
  if (input.maxRuns !== undefined && input.maxRuns !== null && input.maxRuns !== '') {
    maxRuns = Number(input.maxRuns);
    if (!Number.isInteger(maxRuns) || maxRuns < 1 || maxRuns > MAX_RUNS) return { error: `Nombre d'exécutions par ticket : de 1 à ${MAX_RUNS}` };
  }
  return { value: { name, triggers, timer, match: input.match === 'any' ? 'any' : 'all', conditions, actions: actions.value, elseActions: elseActions.value, maxRuns, stop: !!input.stop, active: input.active !== false } };
}

async function saveRule(db, id, input, opts = {}) {
  const r = await cleanRule(db, input, opts);
  if (r.error) return r;
  const v = r.value;
  const vals = [v.name, JSON.stringify(v.triggers), v.match, JSON.stringify(v.conditions), JSON.stringify(v.actions), v.stop ? 1 : 0, v.active ? 1 : 0, v.timer ? JSON.stringify(v.timer) : null,
    v.elseActions.length ? JSON.stringify(v.elseActions) : null, v.maxRuns];
  let ruleId = id;
  if (id) {
    const res = await db('UPDATE ticket_rules SET name = ?, triggers = ?, match_mode = ?, conditions = ?, actions = ?, stop_after = ?, active = ?, timer = ?, else_actions = ?, max_runs = ?, failures = 0, last_failure = NULL, draft = IF(?, draft, NULL) WHERE id = ?', [...vals, opts.keepDraft ? 1 : 0, id]);
    if (!res.affectedRows) return { error: 'Règle introuvable', status: 404 };
  } else {
    const [n] = await db('SELECT COUNT(*) AS n, COALESCE(MAX(position), 0) AS pos FROM ticket_rules');
    if (Number(n.n) >= MAX_RULES) return { error: `${MAX_RULES} règles au plus` };
    const ins = await db('INSERT INTO ticket_rules (name, triggers, match_mode, conditions, actions, stop_after, active, timer, else_actions, max_runs, position, origin, legacy) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [...vals, Number(n.pos) + 1, opts.origin || null, opts.legacy ? JSON.stringify(opts.legacy) : null]);
    ruleId = ins.insertId;
  }
  // v12: a rule called by an incoming webhook has its own secret (kept when the rule changes)
  if (v.triggers.includes('webhook')) await db('UPDATE ticket_rules SET hook_secret = ? WHERE id = ? AND hook_secret IS NULL', [newSecret(), ruleId]);
  // v12: each save is a version of the rule (the last MAX_VERSIONS kept)
  if (!opts.origin) await saveVersion(db, ruleId, v, opts.actor).catch(err => logger.error('Règle : version', { err: err.message }));
  return { ok: true, id: ruleId, value: v };
}

// The draft of a rule: checked like a rule, applied to nothing until it is published (saveRule)
async function saveDraft(db, id, input, opts = {}) {
  const r = await cleanRule(db, input, opts);
  if (r.error) return r;
  await db('UPDATE ticket_rules SET draft = ? WHERE id = ?', [JSON.stringify(r.value), id]);
  return { ok: true, value: r.value };
}
const dropDraft = (db, id) => db('UPDATE ticket_rules SET draft = NULL WHERE id = ?', [id]);
// Turning a rule off always works, even when something it names is gone since
const deactivate = (db, id) => db('UPDATE ticket_rules SET active = 0 WHERE id = ?', [id]);
// An action that failed: what, when, on which ticket. reason: a message written for people, never a raw error
async function noteFailure(db, ruleId, { action, ticketId, reason = null }) {
  if (!ruleId) return;
  await db('UPDATE ticket_rules SET failures = failures + 1, last_failure = ? WHERE id = ?', [JSON.stringify({ action, ticketId: Number(ticketId), at: new Date().toISOString(), reason: reason ? String(reason).slice(0, 200) : null }), ruleId]).catch(() => null);
}

const newSecret = () => require('crypto').randomBytes(24).toString('hex');
async function regenerateSecret(db, id) {
  const r = await db("UPDATE ticket_rules SET hook_secret = ? WHERE id = ? AND JSON_CONTAINS(triggers, '\"webhook\"')", [newSecret(), id]);
  return r.affectedRows ? { ok: true } : { error: 'Règle sans webhook entrant', status: 404 };
}

// ── Versions (v12) ──
async function saveVersion(db, ruleId, value, actor = null) {
  await db('INSERT INTO ticket_rule_versions (rule_id, data, created_by, created_by_tag) VALUES (?, ?, ?, ?)',
    [ruleId, JSON.stringify(value), actor?.id ? String(actor.id).slice(0, 32) : null, actor ? String(actor.tag || actor.username || '').slice(0, 100) || null : null]);
  const old = await db('SELECT id FROM ticket_rule_versions WHERE rule_id = ? ORDER BY id DESC LIMIT 1000 OFFSET ?', [ruleId, MAX_VERSIONS]);
  if (old.length) await db('DELETE FROM ticket_rule_versions WHERE id IN (?)', [old.map(r => r.id)]);
}
async function listVersions(db, ruleId) {
  return (await db('SELECT id, data, created_by_tag, created_at FROM ticket_rule_versions WHERE rule_id = ? ORDER BY id DESC', [ruleId]).catch(() => []))
    .map(r => ({ id: r.id, by: r.created_by_tag || null, at: r.created_at, rule: parseJsonField(r.data, null) })).filter(v => v.rule);
}
async function getVersion(db, ruleId, versionId) {
  const [r] = await db('SELECT data FROM ticket_rule_versions WHERE id = ? AND rule_id = ?', [versionId, ruleId]);
  return r ? parseJsonField(r.data, null) : null;
}

// ── Runs (v12): how many times a rule acted on a ticket, and the guard against loops ──
async function mayRun(db, rule, ticketId) {
  const [r] = await db('SELECT runs, window_runs, window_start > NOW() - INTERVAL ? MINUTE AS fresh FROM ticket_rule_runs WHERE rule_id = ? AND ticket_id = ?', [GUARD_WINDOW_MIN, rule.id, ticketId]).catch(() => []);
  if (!r) return { ok: true };
  if (rule.maxRuns && Number(r.runs) >= rule.maxRuns) return { ok: false, why: 'max' };
  if (Number(r.fresh) && Number(r.window_runs) >= GUARD_RUNS) return { ok: false, why: 'guard' };
  return { ok: true };
}
async function countRun(db, ruleId, ticketId) {
  await db(`INSERT INTO ticket_rule_runs (rule_id, ticket_id, runs, window_start, window_runs, last_run_at) VALUES (?, ?, 1, NOW(), 1, NOW())
    ON DUPLICATE KEY UPDATE runs = runs + 1, last_run_at = NOW(),
      window_runs = IF(window_start > NOW() - INTERVAL ? MINUTE, window_runs + 1, 1),
      window_start = IF(window_start > NOW() - INTERVAL ? MINUTE, window_start, NOW())`, [ruleId, ticketId, GUARD_WINDOW_MIN, GUARD_WINDOW_MIN]);
}
// For the list: runs of each rule (all tickets) and the last one
async function runStats(db) {
  const rows = await db('SELECT rule_id, SUM(runs) AS runs, COUNT(*) AS tickets, MAX(last_run_at) AS last_run_at FROM ticket_rule_runs GROUP BY rule_id').catch(() => []);
  return new Map(rows.map(r => [Number(r.rule_id), { runs: Number(r.runs), tickets: Number(r.tickets), lastRunAt: r.last_run_at }]));
}
async function deleteRule(db, id) {
  const r = await db('DELETE FROM ticket_rules WHERE id = ?', [id]);
  await db('DELETE FROM ticket_rule_versions WHERE rule_id = ?', [id]).catch(() => null);
  await db('DELETE FROM ticket_rule_runs WHERE rule_id = ?', [id]).catch(() => null);
  await db("UPDATE rule_flows SET status = 'stopped', reason = 'règle supprimée', ended_at = NOW() WHERE rule_id = ? AND status = 'running'", [id]).catch(() => null);
  return r.affectedRows ? { ok: true } : { error: 'Règle introuvable', status: 404 };
}
async function reorderRules(db, ids) {
  let pos = 1;
  for (const id of (Array.isArray(ids) ? ids : []).map(Number).filter(Number.isInteger).slice(0, MAX_RULES)) await db('UPDATE ticket_rules SET position = ? WHERE id = ?', [pos++, id]);
}

// ── Evaluation ──
async function contextOf(db, guildId, ticketId, extra = {}) {
  const [t] = await db('SELECT * FROM tickets WHERE id = ?', [ticketId]);
  if (!t) return null;
  const tags = new Set((await db('SELECT tag_id FROM ticket_tag_assignments WHERE ticket_id = ?', [t.id])).map(r => Number(r.tag_id)));
  let address = extra.address ? String(extra.address).toLowerCase() : null;
  if (!address) {
    const [row] = await db('SELECT a.address FROM email_threads th JOIN email_addresses a ON a.id = th.via_address_id WHERE th.ticket_id = ?', [t.id]).catch(() => []);
    address = row?.address ? String(row.address).toLowerCase() : null;
    // Came to the main mailbox
    if (!address && channelOf(t.owner_id) === 'email') {
      const [m] = await db('SELECT address, oauth_account FROM email_settings LIMIT 1').catch(() => []);
      address = (m?.oauth_account || m?.address) ? String(m.oauth_account || m.address).toLowerCase() : null;
    }
  }
  return { t, tags, address, message: extra.message || '', guildId, language: null, event: extra.event || null };
}

async function holds(db, c, ctx) {
  const { t } = ctx;
  let ok;
  switch (c.field) {
    case 'channel': ok = c.values.includes(channelOf(t.owner_id)); break;
    case 'address': ok = !!ctx.address && c.values.includes(ctx.address); break;
    case 'type': ok = c.values.includes(t.ticket_type || 'request'); break;
    case 'subject': ok = !!t.subject && c.values.some(v => matchesSubject(v, t.subject)); break;
    case 'text': ok = !!ctx.message && c.values.some(v => matchesKeywords(v, ctx.message)); break;
    case 'requester': ok = c.values.some(v => `${t.owner_tag || ''} ${t.owner_id || ''}`.toLowerCase().includes(v.toLowerCase())); break;
    case 'priority': ok = c.values.includes(t.priority || 'normal'); break;
    case 'stage': ok = c.values.includes(t.stage || 'open'); break;
    case 'tag': ok = c.values.some(id => ctx.tags.has(Number(id))); break;
    case 'organization': {
      // An organisation covers its sub-organisations
      const [o] = t.organization_id ? await db('SELECT parent_id FROM organizations WHERE id = ?', [t.organization_id]) : [];
      ok = c.values.some(id => Number(id) === Number(t.organization_id) || (o?.parent_id && Number(id) === Number(o.parent_id)));
      break;
    }
    case 'assigned': {
      const on = !!t.claimed_by || (await db('SELECT 1 AS x FROM ticket_assignees WHERE ticket_id = ? LIMIT 1', [t.id]).catch(() => [])).length > 0;
      ok = c.values[0] === 'yes' ? on : !on;
      break;
    }
    case 'resolved': ok = c.values[0] === 'yes' ? !!t.resolved_at : !t.resolved_at; break;
    // v12: the tag of the event (added or removed), the SLA objective close to its deadline
    case 'eventTag': ok = ctx.event?.tagId != null && c.values.some(id => Number(id) === Number(ctx.event.tagId)); break;
    case 'slaObjective': ok = !!ctx.event?.objective && c.values.includes(ctx.event.objective); break;
    case 'assignee': {
      if (!ctx.assignees) ctx.assignees = new Set((await db('SELECT user_id FROM ticket_assignees WHERE ticket_id = ?', [t.id]).catch(() => [])).map(r => String(r.user_id)));
      ok = c.values.some(v => ctx.assignees.has(String(v)));
      break;
    }
    case 'customField': {
      const [v] = await db('SELECT v.value, f.type FROM ticket_field_values v JOIN ticket_fields f ON f.id = v.field_id WHERE v.ticket_id = ? AND v.field_id = ?', [t.id, c.fieldId]).catch(() => []);
      const val = String(v?.value ?? '').trim().toLowerCase();
      const held = v?.type === 'multi' ? val.split(', ') : [val]; // v16.4: one of the choices ticked
      ok = !!val && c.values.some(x => held.includes(String(x).trim().toLowerCase()));
      break;
    }
    case 'hours': {
      const cal = require('./calendars');
      const k = await cal.calendarForTicket(db, t);
      const open = !k || cal.isOpen(cal.asCal(k));
      ok = c.values[0] === 'open' ? open : !open;
      break;
    }
    case 'language': {
      if (ctx.language === null) ctx.language = await require('./i18n').memberLang(t.owner_id, ctx.guildId).catch(() => 'fr');
      ok = c.values.includes(ctx.language);
      break;
    }
    default: ok = false;
  }
  return c.not ? !ok : ok;
}
// v12: groups nest; each result says if it held ({ field, ok } or { group: match, ok, results })
async function evalList(db, list, match, ctx) {
  const results = [];
  for (const c of list) {
    if (isGroup(c)) {
      const inner = await evalList(db, c.conditions, c.match, ctx);
      results.push({ group: c.match === 'any' ? 'any' : 'all', ok: inner.matched, results: inner.results });
    } else results.push({ field: c.field, ok: await holds(db, c, ctx) });
  }
  const matched = !results.length || (match === 'any' ? results.some(r => r.ok) : results.every(r => r.ok));
  return { matched, results };
}
const evaluate = (db, rule, ctx) => evalList(db, rule.conditions, rule.match, ctx);

// ── Actions ──
const PRIORITY_LABEL = { low: 'basse', normal: 'normale', urgent: 'urgente' };
async function apply(env, a, rule) {
  const { db, client, guildId } = env;
  const [t] = await db('SELECT * FROM tickets WHERE id = ?', [env.ticketId]);
  if (!t || t.status !== 'open') return null;
  const tm = env.tm || (env.tm = require('./ticketManager').createManager(db, client, guildId));
  const confidential = t.visibility_grade_id === CONFIDENTIAL;
  const { canUserSeeTicket } = require('./gradePermissions');
  const tagSync = id => require('./channelVisibility').syncAfterTagChange(db, client, guildId, t.id, id).catch(() => null);
  switch (a.type) {
    case 'subject':
      if (t.subject === a.value) return null;
      await tm.setSubject(t.id, a.value, RULE_ACTOR);
      await require('./slaPolicies').refreshQuietly(db, t.id);
      return `sujet ${a.value}`;
    case 'type':
      if ((t.ticket_type || 'request') === a.value) return null;
      await db('UPDATE tickets SET ticket_type = ? WHERE id = ?', [a.value, t.id]);
      await recordEvent(db, { actor: RULE_ACTOR, action: 'ticket_type', ticketId: t.id, details: { from: t.ticket_type, to: a.value, rule: rule.name } });
      await require('./slaPolicies').refreshQuietly(db, t.id);
      return `type ${a.value}`;
    case 'urgency': case 'impact': {
      const pm = require('./priorityMatrix');
      if (!(await pm.matrixSettings(db)).enabled) return null;
      const r = await pm.setMatrixPriority({ db, client, guildId, ticket: t, [a.type]: a.value, actor: RULE_ACTOR });
      return r?.error ? null : `${a.type === 'urgency' ? 'urgence' : 'impact'} ${a.value}`;
    }
    case 'priority':
      if (t.priority === a.value) return null;
      await tm.setPriority(t.id, a.value, RULE_ACTOR);
      return `priorité ${PRIORITY_LABEL[a.value]}`;
    case 'team': {
      if (t.team_id === a.value || confidential) return null;
      const r = await require('./teams').routeTicket({ db, tm, ticket: t, teamId: a.value, actor: RULE_ACTOR });
      return r.teamId ? 'équipe' : null;
    }
    case 'assign': {
      if (!(await canUserSeeTicket(db, a.value, t).catch(() => false))) return null;
      const [u] = await db('SELECT user_id, username FROM dashboard_users WHERE user_id = ?', [a.value]);
      if (!u) return null;
      return (await tm.addAssignee(t.id, { id: u.user_id, username: u.username, tag: u.username }, RULE_ACTOR)) ? `attribué à ${u.username}` : null;
    }
    case 'tagAdd':
      if (!(await db('INSERT IGNORE INTO ticket_tag_assignments (ticket_id, tag_id) SELECT ?, id FROM ticket_tags WHERE id = ?', [t.id, a.value])).affectedRows) return null;
      await recordEvent(db, { actor: RULE_ACTOR, action: 'ticket_tag_add', ticketId: t.id, targetType: 'tag', targetId: a.value, details: { rule: rule.name } });
      await tagSync(a.value);
      return 'tag ajouté';
    case 'tagRemove':
      if (!(await db('DELETE FROM ticket_tag_assignments WHERE ticket_id = ? AND tag_id = ?', [t.id, a.value])).affectedRows) return null;
      await recordEvent(db, { actor: RULE_ACTOR, action: 'ticket_tag_remove', ticketId: t.id, targetType: 'tag', targetId: a.value, details: { rule: rule.name } });
      await tagSync(a.value);
      return 'tag retiré';
    case 'stage': {
      if ((t.stage || 'open') === a.value) return null;
      const r = await tm.moveToStage(t.id, a.value, RULE_ACTOR);
      return r?.ok ? `statut ${r.label}` : null;
    }
    case 'grade':
      // A confidential ticket stays confidential (no rule widens or narrows it)
      if (confidential || t.visibility_grade_id === a.value) return null;
      await db('UPDATE tickets SET visibility_grade_id = ? WHERE id = ?', [a.value, t.id]);
      await recordEvent(db, { actor: RULE_ACTOR, action: 'ticket_visibility_change', ticketId: t.id, details: { visibility_grade_id: a.value, rule: rule.name } });
      await require('./channelVisibility').syncTicketChannel(db, client, guildId, { ...t, visibility_grade_id: a.value });
      return 'grade';
    case 'follower': {
      let n = 0;
      for (const uid of a.value) if (await canUserSeeTicket(db, uid, t).catch(() => false)) { await require('./followers').setFollowing(db, t.id, uid, true); n++; }
      return n ? `${n} observateur(s)` : null;
    }
    case 'notify': {
      const { sendToUser } = require('./sse');
      const title = `Règle « ${rule.name} » · #${t.id}`;
      const body = confidential ? '' : String(t.subject || '').slice(0, 120);
      let n = 0;
      for (const uid of a.value) {
        if (!(await canUserSeeTicket(db, uid, t).catch(() => false))) continue;
        sendToUser(guildId, uid, 'followed', { ticketId: t.id, subject: body || null, kind: 'rule', title, body });
        require('../web/routes/push').sendPushToUser(guildId, uid, { type: 'follow', title, body, ticketId: t.id }).catch(() => null);
        n++;
      }
      return n ? `${n} personne(s) prévenue(s)` : null;
    }
    case 'reply': {
      const { sendToMember } = require('./i18n');
      const { ticketNoticeDmEmbed } = require('./dmEmbeds');
      const sent = await sendToMember(client, t.owner_id, guildId, () => ({ embeds: [ticketNoticeDmEmbed(client, guildId, t, { title: `#${t.id}${t.subject ? ` · ${t.subject}` : ''}`, description: a.value, color: 'primary' })] }), { ticketId: t.id }).catch(() => null);
      await db("INSERT INTO ticket_notes (ticket_id, author_id, author_tag, content, source) VALUES (?, 'system', ?, ?, 'system')", [t.id, `Règle « ${rule.name} »`, `🤖 Réponse automatique envoyée au demandeur :\n${a.value}`]);
      return sent === null ? null : 'réponse automatique';
    }
    case 'note':
      await db("INSERT INTO ticket_notes (ticket_id, author_id, author_tag, content, source) VALUES (?, 'system', ?, ?, 'system')", [t.id, `Règle « ${rule.name} »`, a.value]);
      return 'note interne';
    case 'escalate': {
      if (confidential) return null;
      const r = await require('./supportLevels').escalate({ db, tm, ticket: t, reason: `Règle « ${rule.name} »`, actor: RULE_ACTOR });
      return r.ok ? `escalade au niveau ${r.team.level}` : null;
    }
    case 'sideMail': {
      const r = await require('./sideConversations').start({ db, client, guildId, ticket: t, actor: RULE_ACTOR, input: require('./sideConversations').ruleMail(a.value, t) });
      if (r.error) logger.warn('Règle : e-mail à un tiers', { guildId, ticketId: t.id, rule: rule.name, err: r.error });
      if (r.error) { await noteFailure(db, rule.id, { action: a.type, ticketId: t.id, reason: r.error }); env.failed?.push({ action: a.type, reason: r.error }); }
      if (!r.error) env.refs?.sides.push(r.id);
      return r.error ? null : `e-mail à ${a.value.address}`;
    }
    case 'approval': {
      const fill = s => s.replace(/\{(id|subject)\}/g, (m, k) => String(k === 'id' ? t.id : t.subject || '—'));
      const r = await require('./approvals').requestApproval({ db, client, guildId, ticket: t, actor: RULE_ACTOR, input: { approverId: a.value.approverId, reason: fill(a.value.reason) } }).catch(err => ({ error: err.message, raw: true }));
      if (r.error) {
        logger.warn('Règle : validation', { guildId, ticketId: t.id, rule: rule.name, err: r.error });
        await noteFailure(db, rule.id, { action: a.type, ticketId: t.id, reason: r.raw ? null : r.error });
        env.failed?.push({ action: a.type, reason: r.raw ? null : r.error });
        return null;
      }
      env.refs?.approvals.push(r.id);
      return 'validation demandée';
    }
    case 'skill': {
      // Asked for before the team assigns (at the opening, the team routes after the rules)
      if (!(await require('./skills').addTicketSkill(db, t.id, a.value))) return null;
      const [s] = await db('SELECT name FROM skills WHERE id = ?', [a.value]);
      return `compétence ${s?.name || a.value}`;
    }
    case 'tasks': {
      const r = await require('./tasks').applyTemplate(db, t.id, a.value, RULE_ACTOR, { guildId });
      env.refs?.tasks.push(...(r.ids || []));
      return r.added ? `${r.added} tâche(s)` : null;
    }
    case 'channelPost': {
      const [cfg] = await db('SELECT escalation_alert_channel_id, close_log_channel_id FROM guild_config WHERE id = 1').catch(() => []);
      const chId = a.value.channelId || cfg?.escalation_alert_channel_id || cfg?.close_log_channel_id;
      const ch = chId ? await require('./discordGuard').fetchGuildChannel(client, guildId, chId) : null;
      if (!ch?.isTextBased?.()) return null;
      const [as] = await db('SELECT GROUP_CONCAT(username SEPARATOR \', \') AS who FROM ticket_assignees a JOIN dashboard_users u ON u.user_id = a.user_id WHERE a.ticket_id = ?', [t.id]).catch(() => []);
      // A confidential ticket: neither its requester nor its subject in a shared channel
      const vars = { id: t.id, subject: confidential ? '(confidentiel)' : (t.subject || '—'), requester: confidential ? '—' : (t.owner_tag || '—'), assignee: as?.who || t.claimed_by || '—' };
      const text = a.value.text.replace(/\{(id|subject|requester|assignee)\}/g, (m, k) => String(vars[k])).slice(0, 2000);
      return (await ch.send({ content: text, allowedMentions: { parse: [] } }).catch(() => null)) ? 'message dans un salon' : null;
    }
    case 'sla': {
      // A chosen SLA objective (v6): kept by the ticket instead of the automatic choice
      const r = await require('./slaPolicies').forcePolicy(db, t.id, a.value);
      if (!r) return null;
      await recordEvent(db, { actor: RULE_ACTOR, action: 'ticket_sla_forced', ticketId: t.id, targetType: 'sla_policy', targetId: a.value, details: { rule: rule.name } });
      return `objectif SLA « ${r.name} »`;
    }
    case 'webhook':
      await require('./webhookEmitter').fireTicketWebhook(db, 'rule_applied', { ticketId: t.id, rule: rule.name, subject: t.subject || null });
      return 'webhook';
    case 'close': {
      const channel = await tm.channelOf(t);
      const closer = { ...RULE_ACTOR, reason: `règle « ${rule.name} »` };
      if (channel) await tm.closeTicketWithTranscript(channel, closer);
      else {
        await db("UPDATE tickets SET status = 'closed', closed_at = NOW(), closed_by_tag = ? WHERE id = ?", [RULE_ACTOR.tag, t.id]);
        await recordEvent(db, { actor: RULE_ACTOR, action: 'ticket_close', ticketId: t.id, details: { rule: rule.name } });
      }
      return 'fermé';
    }
    default: return null;
  }
}

// ── Running the rules for one event ──
// trigger: TRIGGERS; actor: who caused the event (a rule → nothing runs); message: the text written
// event (v12): what happened ({ tagId } for a tag, { userId } for an assignment, { objective } for an SLA deadline)
async function runRules({ db, client, guildId, ticketId, trigger, actor = null, message = '', address = null, tm = null, only = null, event = null }) {
  if (actor?.source === 'rule' || !TRIGGERS.includes(trigger)) return [];
  const rules = only || (await listRules(db)).filter(r => r.active && r.triggers.includes(trigger));
  if (!rules.length) return [];
  const env = { db, client, guildId, ticketId, tm };
  const applied = [], passages = [];
  // v18.3: the journal of the automations (utils/automationJournal.js). A simple rule by subject says what it
  // did, not the tickets it left alone.
  const say = (rule, result, detail, flowId) => { if (rule.id && !(rule.origin === 'subject' && result === 'skipped')) passages.push({ kind: rule.origin === 'subject' ? 'subjects' : 'rule', refId: rule.id, name: rule.name, ticketId, flowId, result, detail: { trigger, ...detail } }); };
  let budget = MAX_EVENT_ACTIONS;
  for (const rule of rules) {
    const ctx = await contextOf(db, guildId, ticketId, { message, address, event });
    if (!ctx || ctx.t.status !== 'open') break;
    const { matched, results } = await evaluate(db, rule, ctx);
    // v12: SINON — the other branch when the conditions do not hold
    const branch = matched ? rule.actions : (rule.elseActions || []);
    if (!branch.length) { if (!matched) say(rule, 'skipped', { why: 'conditions', unmet: journal.unmetOf(results) }); continue; }
    const side = matched ? 'then' : 'else';
    // v12: limit of runs per ticket, and the guard against loops
    const may = rule.id ? await mayRun(db, rule, ticketId) : { ok: true };
    if (!may.ok) {
      if (may.why === 'guard') logger.warn('Règle : limite anti-boucle atteinte', { guildId, ticketId, rule: rule.id });
      say(rule, 'skipped', { why: may.why, branch: side });
      continue;
    }
    // v14.7: a branch that waits goes on by itself, one flow at a time per rule and ticket
    const stepped = !!rule.id && flows.hasSteps(branch);
    const flow = stepped ? await flows.start({ db, client, guildId, ticketId, rule, actions: branch, trigger, branch: matched ? 'then' : 'else', tm }).catch(err => { logger.error('Règle : enchaînement', { guildId, ticketId, rule: rule.id, err: err.message }); return null; }) : null;
    if (stepped && !flow) { say(rule, 'skipped', { why: 'running', branch: side }); continue; }
    if (flow) await countRun(db, rule.id, ticketId).catch(() => null);
    const done = [], types = [], failed = [];
    for (const [i, a] of (flow ? [] : branch).entries()) {
      if (budget-- <= 0) break;
      env.failed = [];
      try {
        const r = await apply(env, a, rule);
        if (r) { done.push(r); types.push(a.type); }
      } catch (err) {
        env.failed.push({ action: a.type });
        logger.error('Règle : action', { guildId, ticketId, rule: rule.id, action: a.type, err: err.message });
        await noteFailure(db, rule.id, { action: a.type, ticketId });
      }
      failed.push(...env.failed.map(x => ({ ...x, step: `${matched ? 'actions' : 'elseActions'}:${i}` })));
    }
    if (flow) say(rule, flow.status === 'waiting' || flow.status === 'stopped' ? 'waiting' : flow.failed.length ? 'failed' : 'done', { branch: side, done: flow.types, failed: flow.failed }, flow.id);
    else if (failed.length || types.length) say(rule, failed.length ? 'failed' : 'done', { branch: side, done: types, failed });
    else say(rule, 'skipped', { why: 'nothing', branch: side });
    if (done.length) {
      await recordEvent(db, { actor: RULE_ACTOR, action: 'ticket_rule', ticketId, details: { rule: rule.name, trigger, actions: done, ...(matched ? {} : { branch: 'else' }) } });
      if (rule.id) await countRun(db, rule.id, ticketId).catch(() => null);
    }
    applied.push({ rule: rule.name, actions: flow ? flow.done : done, ...(flow ? { flow: flow.status } : {}), branch: matched ? 'then' : 'else' });
    if (rule.stop || budget <= 0) break;
  }
  await journal.write(db, passages);
  return applied;
}
// For the event hooks (reply, status, priority): never blocks nor fails the change itself
function emit(args) {
  if (args.actor?.source === 'rule') return;
  runRules(args).then(() => flows.wake(args)).catch(err => logger.error('Règles', { guildId: args.guildId, ticketId: args.ticketId, err: err.message }));
}

// v12: a tag added to or removed from a ticket (by a person, the API, a macro), for the triggers
function tagChanged({ db, client, guildId, ticketId, tagId, added, actor }) {
  emit({ db, client, guildId, ticketId: Number(ticketId), trigger: added ? 'tag_added' : 'tag_removed', actor, event: { tagId: Number(tagId) } });
}

// What a rule would do on an existing ticket, without doing it
const WAITING = { delay: v => `Attendre ${v.minutes} min`, reply: () => 'Attendre la réponse du demandeur', tasks: () => 'Attendre la fin des tâches', approval: () => 'Attendre la validation', side: () => 'Attendre la réponse du tiers' };
const DESCRIBE = {
  subject: v => `Sujet → ${v}`, type: v => `Type → ${v === 'incident' ? 'incident' : 'demande'}`, urgency: v => `Urgence → ${v}`, impact: v => `Impact → ${v}`,
  priority: v => `Priorité → ${PRIORITY_LABEL[v]}`, team: v => `Équipe #${v}`, assign: v => `Attribuer à ${v}`, tagAdd: v => `Ajouter le tag #${v}`, tagRemove: v => `Retirer le tag #${v}`,
  stage: v => `Statut → ${v}`, grade: v => `Restreindre au grade #${v}`, follower: v => `Observateurs : ${v.join(', ')}`, reply: v => `Répondre : « ${v.slice(0, 80)} »`,
  note: v => `Note interne : « ${v.slice(0, 80)} »`, tasks: v => `Modèle de tâches #${v}`, notify: v => `Prévenir : ${v.join(', ')}`, webhook: () => 'Webhook', close: () => 'Fermer le ticket',
  // v12: these actions had no description (the test failed on them)
  // v14.7
  approval: v => `Demander une validation à ${v.approverId}`, wait: v => WAITING[v.for](v),
  parallel: v => `En parallèle : ${v.branches.map((b, i) => `${b.name || `branche ${i + 1}`} (${b.actions.map(describe).join(', ')})`).join(' · ')}`,
  sla: v => `Objectif SLA #${v}`, skill: v => `Compétence #${v}`, escalate: () => 'Escalader au niveau supérieur', sideMail: v => `E-mail à un tiers : ${[v.address, ...v.copies].join(', ')}`, channelPost: v => `Message dans un salon : « ${String(v?.text || '').slice(0, 80)} »`,
};
const describe = a => (DESCRIBE[a.type] ? DESCRIBE[a.type](a.value) : a.type);
async function testRule(db, guildId, input, ticketId, { message = '' } = {}) {
  const r = await cleanRule(db, input, { canGrade: true });
  if (r.error) return r;
  const ctx = await contextOf(db, guildId, ticketId, { message });
  if (!ctx) return { error: 'Ticket introuvable', status: 404 };
  const { matched, results } = await evaluate(db, r.value, ctx);
  const branch = matched ? r.value.actions : r.value.elseActions;
  return { ok: true, matched, branch: matched ? 'then' : 'else', conditions: results, actions: branch.map(describe) };
}

// v12: the rule on the most recent tickets (no message, no event: those conditions do not hold)
async function simulateRule(db, guildId, input, ticketIds) {
  const r = await cleanRule(db, input, { canGrade: true });
  if (r.error) return r;
  let then = 0, other = 0, none = 0;
  const samples = [];
  for (const id of ticketIds) {
    const ctx = await contextOf(db, guildId, id);
    if (!ctx) continue;
    const { matched } = await evaluate(db, r.value, ctx);
    if (matched) then++; else if (r.value.elseActions.length) other++; else none++;
    if (samples.length < 20 && (matched || r.value.elseActions.length)) samples.push({ id, subject: ctx.t.subject || null, status: ctx.t.status, branch: matched ? 'then' : 'else' });
  }
  return { ok: true, total: then + other + none, then, else: other, none, samples };
}

// v12: an incoming webhook calls one rule on one ticket
async function receiveHook({ db, client, guildId, ruleId, secret, payload }) {
  const [row] = await db('SELECT * FROM ticket_rules WHERE id = ?', [ruleId]).catch(() => []);
  const rule = row ? shape(row) : null;
  const ok = !!rule?.hookSecret && require('./safeEqual').safeEqual(secret, rule.hookSecret);
  if (!ok || !rule.triggers.includes('webhook')) return { error: 'Introuvable', status: 404 };
  if (!rule.active) return { error: 'Règle désactivée', status: 409 };
  const ticketId = parseInt(payload?.ticket ?? payload?.ticketId) || 0;
  const [t] = ticketId ? await db('SELECT id, status, deleted_at FROM tickets WHERE id = ?', [ticketId]).catch(() => []) : [];
  if (!t || t.deleted_at) return { error: 'Ticket introuvable', status: 404 };
  if (t.status !== 'open') return { error: 'Ticket fermé', status: 409 };
  const message = typeof payload?.message === 'string' ? payload.message.slice(0, 4000) : '';
  const applied = await runRules({ db, client, guildId, ticketId: t.id, trigger: 'webhook', only: [rule], message, actor: { id: 'webhook', tag: 'Webhook entrant', source: 'webhook' } });
  return { ok: true, applied: applied.map(a => ({ branch: a.branch, actions: a.actions })) };
}

module.exports = { apply, TIMER_BASES, DUE_BASES, TRIGGERS, FIELDS, ACTIONS, RULE_ACTOR, MAX_RULES, MAX_EVENT_ACTIONS, GUARD_RUNS, matchesKeywords, listRules, cleanRule, saveRule, deleteRule, reorderRules, runRules, emit, testRule, evaluate, contextOf,
  simulateRule, receiveHook, tagChanged, regenerateSecret, listVersions, getVersion, runStats, isGroup, saveDraft, dropDraft, deactivate, noteFailure };

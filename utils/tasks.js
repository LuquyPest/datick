// Tasks of a ticket (v5.4, conception/v5.md §3.10): steps of work — a title, a description, a
// person and/or a team, a planned duration and the time spent (stopwatch and time added by hand,
// ticket_time.task_id), a planned date, a state (to do, done, not needed), private or visible to
// the requester. Task templates (« new employee » = 6 tasks) are applied by hand or by a rule.
// v7: a task may have sub-tasks (one level: a sub-task has none); it is done only once each of
// them is done or not needed, and « not needed » on it applies to its sub-tasks still to do.
// v23.4: a task may wait for the end of another one of its ticket (after_id), and be due a number of days
// after that end (after_days). It stays « to do » in the table; it is said to be blocked while the other one
// is still to do. When it no longer is, its person is told, once (ready_told_at). Every change that touches
// the chain is made under the lock of the ticket's row, so two changes at the same moment never make a loop
// nor tell somebody twice.
const { parseJsonField } = require('./jsonField');
const { recordEvent } = require('./audit');

const STATES = ['todo', 'done', 'na'];
const MAX_TASKS = 50, MAX_TEMPLATES = 50, MAX_TEMPLATE_TASKS = 30;

const DAY = 864e5;
const actorTag = a => a?.username || a?.tag || null;
// fn(q) alone on the tasks of this ticket
const alone = (db, ticketId, fn) => {
  const run = async q => { await q('SELECT id FROM tickets WHERE id = ? FOR UPDATE', [ticketId]); return fn(q); };
  return db.transaction ? db.transaction(run) : run(db);
};

const shape = t => ({
  id: t.id, ticketId: t.ticket_id, title: t.title, description: t.description || '', assigneeId: t.assignee_id || null, assigneeName: t.assignee_name || null,
  teamId: t.team_id || null, plannedMinutes: t.planned_minutes || null, spentSeconds: Number(t.spent_seconds || 0), dueAt: t.due_at || null,
  state: t.state, visible: !!Number(t.visible), position: t.position, doneAt: t.done_at || null, doneBy: t.done_by_tag || null, createdAt: t.created_at,
  parentId: t.parent_id || null,
  afterId: t.after_id || null, afterTitle: t.after_title || null, afterDays: t.after_days ?? null, blocked: t.state === 'todo' && t.after_state === 'todo', version: Number(t.version || 1),
});
async function listTasks(db, ticketId) {
  return (await db(`SELECT k.*, u.username AS assignee_name, p.title AS after_title, p.state AS after_state,
      (SELECT COALESCE(SUM(COALESCE(tt.seconds, LEAST(TIMESTAMPDIFF(SECOND, tt.started_at, NOW()), 28800))), 0) FROM ticket_time tt WHERE tt.task_id = k.id) AS spent_seconds
    FROM ticket_tasks k LEFT JOIN dashboard_users u ON u.user_id = k.assignee_id LEFT JOIN ticket_tasks p ON p.id = k.after_id WHERE k.ticket_id = ? ORDER BY k.position, k.id`, [ticketId]).catch(() => [])).map(shape);
}
const progress = tasks => {
  const counted = tasks.filter(t => t.state !== 'na');
  return { total: counted.length, done: counted.filter(t => t.state === 'done').length };
};

async function clean(db, input = {}, { partial = false } = {}) {
  const v = {};
  if (!partial || input.title !== undefined) {
    v.title = typeof input.title === 'string' ? input.title.replace(/\s+/g, ' ').trim().slice(0, 200) : '';
    if (!v.title) return { error: 'Intitulé de la tâche requis (200 caractères au plus)' };
  }
  if (input.description !== undefined) v.description = typeof input.description === 'string' ? input.description.slice(0, 2000) : '';
  if (input.assigneeId !== undefined) {
    v.assigneeId = input.assigneeId ? String(input.assigneeId) : null;
    if (v.assigneeId && !(await db("SELECT 1 FROM dashboard_users WHERE user_id = ? AND role IN ('support', 'fondateur')", [v.assigneeId])).length) return { error: 'Seul le staff peut recevoir une tâche' };
  }
  if (input.teamId !== undefined) {
    v.teamId = input.teamId ? Number(input.teamId) : null;
    if (v.teamId && !(await db('SELECT 1 FROM teams WHERE id = ?', [v.teamId])).length) return { error: 'Équipe introuvable' };
  }
  if (input.plannedMinutes !== undefined) {
    const n = input.plannedMinutes === null || input.plannedMinutes === '' ? null : Number(input.plannedMinutes);
    if (n !== null && !(Number.isInteger(n) && n > 0 && n <= 100000)) return { error: 'Durée prévue : en minutes' };
    v.plannedMinutes = n;
  }
  if (input.dueAt !== undefined) {
    v.dueAt = input.dueAt ? new Date(input.dueAt) : null;
    if (v.dueAt && Number.isNaN(v.dueAt.getTime())) return { error: 'Date planifiée invalide' };
  }
  if (input.state !== undefined) {
    if (!STATES.includes(input.state)) return { error: 'État invalide' };
    v.state = input.state;
  }
  if (input.visible !== undefined) v.visible = !!input.visible;
  if (input.afterDays !== undefined) {
    const n = input.afterDays === null || input.afterDays === '' ? null : Number(input.afterDays);
    if (n !== null && !(Number.isInteger(n) && n >= 0 && n <= 365)) return { error: 'Échéance après la tâche attendue : de 0 à 365 jours' };
    v.afterDays = n;
  }
  return { value: v };
}

// ── What waits for what ──
// next(id): what a task needs before it can end — the one it waits for, and its sub-tasks
const loops = (from, target, next) => {
  const seen = new Set(), todo = [from];
  while (todo.length) {
    const id = todo.pop();
    if (id === target) return true;
    if (seen.has(id)) continue;
    seen.add(id); todo.push(...next(id));
  }
  return false;
};
const LOOP = 'Ces tâches s\'attendraient l\'une l\'autre';
// taskId: the task that would wait (null: a new one, in parentId) → { row } or { error }
async function checkAfter(q, ticketId, afterId, { taskId = null, parentId = null } = {}) {
  const rows = await q('SELECT id, parent_id, after_id, state, title, done_at FROM ticket_tasks WHERE ticket_id = ?', [ticketId]);
  const row = rows.find(r => r.id === afterId);
  if (!row) return { error: 'Tâche attendue introuvable sur ce ticket', status: 404 };
  const next = id => [rows.find(r => r.id === id)?.after_id, ...rows.filter(r => r.parent_id === id).map(r => r.id)].filter(Boolean);
  if ([taskId, parentId].filter(Boolean).some(id => loops(afterId, id, next))) return { error: LOOP, status: 409 };
  return { row };
}
// Those that waited for these tasks no longer do: their date is counted from now, and → the ones to tell
// (never twice for the same wait, even when the first task is reopened then ended again)
async function release(q, ticketId, ids, { except = [] } = {}) {
  if (!ids.length) return [];
  const now = new Date(), out = [];
  for (const t of await q("SELECT id, title, assignee_id, after_id, after_days, ready_told_at FROM ticket_tasks WHERE ticket_id = ? AND after_id IN (?) AND state = 'todo' ORDER BY position, id", [ticketId, ids])) {
    if (except.includes(t.id)) continue;
    await q(`UPDATE ticket_tasks SET ready_told_at = COALESCE(ready_told_at, ?), version = version + 1${t.after_days === null ? '' : ', due_at = ?'} WHERE id = ?`,
      [now, ...(t.after_days === null ? [] : [new Date(now.getTime() + t.after_days * DAY)]), t.id]);
    if (!t.ready_told_at) out.push(t);
  }
  return out;
}
// The people of the tasks that can start: one message each, however many tasks
function tellReady(db, guildId, ticketId, ready, ended, actor) {
  const by = new Map();
  for (const t of ready) if (t.assignee_id && String(t.assignee_id) !== String(actor?.id)) by.set(String(t.assignee_id), [...(by.get(String(t.assignee_id)) || []), t.title]);
  for (const [uid, titles] of by) tell(db, guildId, ticketId, uid, `Tâche à faire · #${ticketId}`, `« ${ended} » est terminée : ${titles.join(', ')}`);
}

async function addTask(db, ticketId, input, actor, { guildId = null } = {}) {
  const r = await clean(db, input);
  if (r.error) return r;
  const v = r.value, afterId = input.afterId ? Number(input.afterId) : null;
  if (!afterId && (v.afterDays ?? null) !== null) return { error: 'Choisis d\'abord la tâche attendue' };
  const made = await alone(db, ticketId, async q => {
    const [n] = await q('SELECT COUNT(*) AS n, COALESCE(MAX(position), 0) AS pos FROM ticket_tasks WHERE ticket_id = ?', [ticketId]);
    if (Number(n.n) >= MAX_TASKS) return { error: `${MAX_TASKS} tâches au plus par ticket` };
    let parentId = null, after = null;
    if (input.parentId !== undefined && input.parentId !== null && input.parentId !== '') {
      parentId = Number(input.parentId);
      const [p] = Number.isInteger(parentId) && parentId > 0 ? await q('SELECT parent_id, state FROM ticket_tasks WHERE id = ? AND ticket_id = ?', [parentId, ticketId]) : [];
      if (!p) return { error: 'Tâche parente introuvable', status: 404 };
      if (p.parent_id) return { error: 'Une sous-tâche ne peut pas avoir de sous-tâches' };
    }
    if (afterId) {
      const c = await checkAfter(q, ticketId, afterId, { parentId });
      if (c.error) return c;
      after = c.row;
    }
    const blocked = after?.state === 'todo';
    const dueAt = (v.afterDays ?? null) === null ? v.dueAt || null : blocked ? null : new Date(new Date(after.done_at || Date.now()).getTime() + v.afterDays * DAY);
    const ins = await q('INSERT INTO ticket_tasks (ticket_id, title, description, assignee_id, team_id, planned_minutes, due_at, visible, position, created_by, parent_id, after_id, after_days, ready_told_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [ticketId, v.title, v.description || null, v.assigneeId || null, v.teamId || null, v.plannedMinutes || null, dueAt, v.visible ? 1 : 0, Number(n.pos) + 1, actor?.id || null, parentId, afterId, v.afterDays ?? null, after && !blocked ? new Date() : null]);
    // A new sub-task to do reopens its parent
    if (parentId) await q("UPDATE ticket_tasks SET state = 'todo', done_at = NULL, done_by_tag = NULL, version = version + 1 WHERE id = ? AND state = 'done'", [parentId]);
    return { id: ins.insertId, parentId, blocked };
  });
  if (made.error) return made;
  await recordEvent(db, { actor, action: 'task_add', ticketId, targetType: 'task', targetId: made.id, details: { title: v.title, ...(made.parentId ? { parent: made.parentId } : {}) } });
  if (v.assigneeId && !made.blocked && v.assigneeId !== String(actor?.id)) notifyAssignee(db, guildId, ticketId, v.assigneeId, v.title, actor);
  return { ok: true, id: made.id };
}
// input.version (v23.4): the version shown; another one in the table → 409 and nothing is written
async function updateTask(db, ticketId, taskId, input, actor, { guildId = null } = {}) {
  const r = await clean(db, input, { partial: true });
  const v = r.value;
  const out = await alone(db, ticketId, async q => {
    const [cur] = await q('SELECT * FROM ticket_tasks WHERE id = ? AND ticket_id = ?', [taskId, ticketId]);
    if (!cur) return { error: 'Tâche introuvable', status: 404 };
    if (r.error) return r;
    if (input.version !== undefined && Number(input.version) !== Number(cur.version)) return { error: 'Cette tâche a été modifiée entre-temps', status: 409, conflict: { field: 'task' } };
    const sets = [], params = [], put = (sql, ...p) => { sets.push(sql); params.push(...p); };
    const col = { title: 'title', description: 'description', assigneeId: 'assignee_id', teamId: 'team_id', plannedMinutes: 'planned_minutes', visible: 'visible' };
    for (const [k, c] of Object.entries(col)) if (k in v) put(`${c} = ?`, k === 'visible' ? (v[k] ? 1 : 0) : v[k] ?? null);
    // The task it waits for, and its date
    const moves = input.afterId !== undefined, afterId = moves ? Number(input.afterId) || null : cur.after_id;
    const changed = afterId !== cur.after_id;
    let after = null;
    if (changed && afterId) {
      const c = await checkAfter(q, ticketId, afterId, { taskId: cur.id });
      if (c.error) return c;
      after = c.row;
    } else if (afterId) [after] = await q('SELECT id, title, state, done_at FROM ticket_tasks WHERE id = ?', [afterId]);
    if (!afterId && (v.afterDays ?? null) !== null) return { error: 'Choisis d\'abord la tâche attendue' };
    const blocked = after?.state === 'todo';
    if (changed) put('after_id = ?, ready_told_at = ?', afterId, afterId && !blocked ? new Date() : null);
    // A date written by hand no longer follows the other task
    const days = !afterId ? null : 'afterDays' in v ? v.afterDays : 'dueAt' in v ? null : cur.after_days;
    if (days !== cur.after_days) put('after_days = ?', days);
    if (days !== null && (changed || days !== cur.after_days)) put('due_at = ?', blocked ? null : new Date(new Date(after.done_at || Date.now()).getTime() + days * DAY));
    else if ('dueAt' in v && days === null) put('due_at = ?', v.dueAt);
    const moved = 'state' in v && v.state !== cur.state;
    if (moved && v.state === 'done') {
      const [{ n }] = await q("SELECT COUNT(*) AS n FROM ticket_tasks WHERE parent_id = ? AND state = 'todo'", [taskId]);
      if (Number(n)) return { error: `Termine d'abord ses sous-tâches (${n} à faire)`, status: 409 };
      if (blocked) return { error: `Cette tâche attend la fin de « ${after.title} »`, status: 409 };
    }
    if (moved) put('state = ?, done_at = ?, done_by_tag = ?', v.state, v.state === 'todo' ? null : new Date(), v.state === 'todo' ? null : actorTag(actor));
    if (!sets.length) return { cur, moved, ready: [], blocked };
    await q(`UPDATE ticket_tasks SET ${sets.join(', ')}, version = version + 1 WHERE id = ?`, [...params, taskId]);
    const ended = moved && v.state !== 'todo' ? [taskId] : [];
    if (moved && v.state === 'na') {
      ended.push(...(await q("SELECT id FROM ticket_tasks WHERE parent_id = ? AND state = 'todo'", [taskId])).map(x => x.id));
      await q("UPDATE ticket_tasks SET state = 'na', done_at = NOW(), done_by_tag = ?, version = version + 1 WHERE parent_id = ? AND state = 'todo'", [actorTag(actor), taskId]);
    }
    // A sub-task back to do reopens its parent
    if (v.state === 'todo' && cur.parent_id) await q("UPDATE ticket_tasks SET state = 'todo', done_at = NULL, done_by_tag = NULL, version = version + 1 WHERE id = ? AND state = 'done'", [cur.parent_id]);
    return { cur, moved, blocked, ready: await release(q, ticketId, ended) };
  });
  if (out.error) return out;
  const { cur } = out;
  if (out.moved) await recordEvent(db, { actor, action: 'task_state', ticketId, targetType: 'task', targetId: taskId, details: { title: cur.title, state: v.state } });
  if (v.assigneeId && !out.blocked && v.assigneeId !== cur.assignee_id && v.assigneeId !== String(actor?.id)) notifyAssignee(db, guildId, ticketId, v.assigneeId, v.title || cur.title, actor);
  tellReady(db, guildId, ticketId, out.ready, v.title || cur.title, actor);
  return { ok: true };
}
async function deleteTask(db, ticketId, taskId, actor, { guildId = null } = {}) {
  const out = await alone(db, ticketId, async q => {
    const [cur] = await q('SELECT title FROM ticket_tasks WHERE id = ? AND ticket_id = ?', [taskId, ticketId]);
    if (!cur) return { error: 'Tâche introuvable', status: 404 };
    // The time stays on the ticket (also that of its sub-tasks, deleted with it)
    await q('UPDATE ticket_time SET task_id = NULL WHERE task_id = ? OR task_id IN (SELECT id FROM ticket_tasks WHERE parent_id = ?)', [taskId, taskId]);
    // Those that waited for it, or for one of its sub-tasks, wait for nothing now
    const gone = await q('SELECT id, state FROM ticket_tasks WHERE id = ? OR parent_id = ?', [taskId, taskId]), ids = gone.map(x => x.id);
    const ready = await release(q, ticketId, gone.filter(x => x.state === 'todo').map(x => x.id), { except: ids });
    await q('UPDATE ticket_tasks SET after_id = NULL, after_days = NULL, version = version + 1 WHERE ticket_id = ? AND after_id IN (?)', [ticketId, ids]);
    await q('DELETE FROM ticket_tasks WHERE id = ?', [taskId]);
    return { cur, ready };
  });
  if (out.error) return out;
  await recordEvent(db, { actor, action: 'task_delete', ticketId, targetType: 'task', targetId: taskId, details: { title: out.cur.title } });
  tellReady(db, guildId, ticketId, out.ready, out.cur.title, actor);
  return { ok: true };
}

// The person given a task is told in the dashboard (if they can see the ticket)
function tell(db, guildId, ticketId, userId, title, body) {
  if (!guildId) return;
  (async () => {
    const [t] = await db('SELECT * FROM tickets WHERE id = ?', [ticketId]);
    if (!t || !(await require('./gradePermissions').canUserSeeTicket(db, userId, t).catch(() => false))) return;
    require('./sse').sendToUser(guildId, userId, 'followed', { ticketId, subject: null, kind: 'task', title, body: body.slice(0, 160) });
  })().catch(() => null);
}
const notifyAssignee = (db, guildId, ticketId, userId, title, actor) => tell(db, guildId, ticketId, userId, `Tâche pour toi · #${ticketId}`, `${actorTag(actor) || 'Quelqu\'un'} : ${title}`);

// ── Templates ──
// A task of a template may name a person, and wait for another one: « after » is its place in the list (v23.4)
const shapeTpl = r => ({ id: r.id, name: r.name, tasks: parseJsonField(r.tasks, []) || [], version: Number(r.version || 1) });
async function listTemplates(db) { return (await db('SELECT * FROM task_templates ORDER BY name').catch(() => [])).map(shapeTpl); }
async function saveTemplate(db, id, input = {}) {
  const name = typeof input.name === 'string' ? input.name.replace(/\s+/g, ' ').trim().slice(0, 80) : '';
  if (!name) return { error: 'Nom du modèle requis' };
  const raw = Array.isArray(input.tasks) ? input.tasks : [];
  if (!raw.length || raw.length > MAX_TEMPLATE_TASKS) return { error: `De 1 à ${MAX_TEMPLATE_TASKS} tâches` };
  const tasks = [];
  for (const t of raw) {
    const r = await clean(db, { title: t.title, description: t.description, teamId: t.teamId, plannedMinutes: t.plannedMinutes, visible: t.visible, assigneeId: t.assigneeId, afterDays: t.afterDays });
    if (r.error) return r;
    const after = t.after === undefined || t.after === null || t.after === '' ? null : Number(t.after);
    if (after !== null && !(Number.isInteger(after) && after >= 0 && after < raw.length && after !== tasks.length)) return { error: 'Tâche attendue introuvable dans ce modèle' };
    if (after === null && (r.value.afterDays ?? null) !== null) return { error: 'Choisis d\'abord la tâche attendue' };
    const days = t.dueInDays === undefined || t.dueInDays === null || t.dueInDays === '' ? null : Number(t.dueInDays);
    if (days !== null && !(Number.isInteger(days) && days >= 0 && days <= 365)) return { error: 'Échéance : de 0 à 365 jours après l\'application' };
    tasks.push({ title: r.value.title, description: r.value.description || '', teamId: r.value.teamId || null, plannedMinutes: r.value.plannedMinutes || null, visible: !!r.value.visible, dueInDays: (r.value.afterDays ?? null) === null ? days : null,
      ...(r.value.assigneeId ? { assigneeId: r.value.assigneeId } : {}), ...(after !== null ? { after, afterDays: r.value.afterDays ?? null } : {}) });
  }
  if (tasks.some((t, i) => Number.isInteger(t.after) && loops(t.after, i, j => (Number.isInteger(tasks[j].after) ? [tasks[j].after] : [])))) return { error: LOOP };
  if (id) {
    const known = input.version !== undefined;
    const res = await db(`UPDATE task_templates SET name = ?, tasks = ?, version = version + 1 WHERE id = ?${known ? ' AND version = ?' : ''}`, [name, JSON.stringify(tasks), id, ...(known ? [Number(input.version) || 0] : [])]);
    if (res.affectedRows) return { ok: true, id };
    return known && (await db('SELECT 1 FROM task_templates WHERE id = ?', [id])).length ? { error: 'Ce modèle a été modifié entre-temps', status: 409, conflict: { field: 'template' } } : { error: 'Modèle introuvable', status: 404 };
  }
  const [n] = await db('SELECT COUNT(*) AS n FROM task_templates');
  if (Number(n.n) >= MAX_TEMPLATES) return { error: `${MAX_TEMPLATES} modèles au plus` };
  return { ok: true, id: (await db('INSERT INTO task_templates (name, tasks) VALUES (?, ?)', [name, JSON.stringify(tasks)])).insertId };
}
async function deleteTemplate(db, id) {
  const r = await db('DELETE FROM task_templates WHERE id = ?', [id]);
  return r.affectedRows ? { ok: true } : { error: 'Modèle introuvable', status: 404 };
}
// What a template would add to this ticket now. A person or a team that no longer exists is left out: the
// rest of the template still applies. → { template, tasks, room, last } or { error }
async function planTemplate(db, ticketId, templateId, { q = db } = {}) {
  const [row] = await q('SELECT * FROM task_templates WHERE id = ?', [templateId]);
  if (!row) return { error: 'Modèle introuvable', status: 404 };
  const tpl = shapeTpl(row), ids = k => [...new Set(tpl.tasks.map(t => t[k]).filter(Boolean))];
  const [people, teams] = [ids('assigneeId'), ids('teamId')];
  const staff = people.length ? await q("SELECT user_id, username FROM dashboard_users WHERE user_id IN (?) AND role IN ('support', 'fondateur')", [people]) : [];
  const known = teams.length ? await q('SELECT id, name FROM teams WHERE id IN (?)', [teams]) : [];
  const [n] = await q('SELECT COUNT(*) AS n, COALESCE(MAX(id), 0) AS last FROM ticket_tasks WHERE ticket_id = ?', [ticketId]);
  const tasks = tpl.tasks.map((t, i) => {
    const person = staff.find(u => String(u.user_id) === String(t.assigneeId)), team = known.find(x => x.id === t.teamId), after = Number.isInteger(t.after) && t.after !== i && tpl.tasks[t.after] ? t.after : null;
    return { title: t.title, description: t.description || '', plannedMinutes: t.plannedMinutes || null, visible: !!t.visible, assigneeId: person ? String(person.user_id) : null, assigneeName: person?.username || null, gone: !!t.assigneeId && !person,
      teamId: team?.id || null, teamName: team?.name || null, teamGone: !!t.teamId && !team, after, afterDays: after === null ? null : t.afterDays ?? null,
      dueAt: t.dueInDays !== null && t.dueInDays !== undefined && (after === null || (t.afterDays ?? null) === null) ? new Date(Date.now() + t.dueInDays * DAY) : null };
  });
  return { template: { id: tpl.id, name: tpl.name, version: tpl.version }, tasks, room: Math.max(0, MAX_TASKS - Number(n.n)), last: Number(n.last) };
}
// The same, for who is about to add it: is each person able to see this ticket?
async function previewTemplate(db, ticket, templateId) {
  const plan = await planTemplate(db, ticket.id, templateId);
  if (plan.error) return plan;
  const G = require('./gradePermissions'), sees = new Map();
  for (const id of new Set(plan.tasks.map(t => t.assigneeId).filter(Boolean))) sees.set(id, await G.canUserSeeTicket(db, id, ticket).catch(() => false));
  return { ...plan, tasks: plan.tasks.map(t => ({ ...t, unseen: !!t.assigneeId && !sees.get(t.assigneeId) })) };
}
// Adds the tasks of a template to a ticket: { added } or { error }
// opts.last (v23.4): the last task shown with the preview; another one now → 409 (two clicks, two people)
async function applyTemplate(db, ticketId, templateId, actor, { guildId = null, last, version } = {}) {
  const out = await alone(db, ticketId, async q => {
    const plan = await planTemplate(db, ticketId, templateId, { q });
    if (plan.error) return plan;
    if ((last !== undefined && Number(last) !== plan.last) || (version !== undefined && Number(version) !== plan.template.version)) return { error: 'Les tâches ou le modèle ont changé entre-temps : regarde à nouveau l\'aperçu', status: 409, conflict: { field: 'tasks' } };
    if (!plan.room) return { error: `${MAX_TASKS} tâches au plus par ticket` };
    const tasks = plan.tasks.slice(0, plan.room), ids = [];
    const [{ pos }] = await q('SELECT COALESCE(MAX(position), 0) AS pos FROM ticket_tasks WHERE ticket_id = ?', [ticketId]);
    for (const [i, t] of tasks.entries()) {
      ids.push(Number((await q('INSERT INTO ticket_tasks (ticket_id, title, description, assignee_id, team_id, planned_minutes, due_at, visible, position, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        [ticketId, t.title, t.description || null, t.assigneeId, t.teamId, t.plannedMinutes, t.dueAt, t.visible ? 1 : 0, Number(pos) + i + 1, actor?.id || null])).insertId));
    }
    for (const [i, t] of tasks.entries()) if (t.after !== null && ids[t.after]) await q('UPDATE ticket_tasks SET after_id = ?, after_days = ? WHERE id = ?', [ids[t.after], t.afterDays, ids[i]]);
    return { ids, tasks, name: plan.template.name, cut: plan.tasks.length - tasks.length };
  });
  if (out.error) return out;
  const { ids, tasks } = out;
  for (const [i, t] of tasks.entries()) await recordEvent(db, { actor, action: 'task_add', ticketId, targetType: 'task', targetId: ids[i], details: { title: t.title } });
  await recordEvent(db, { actor, action: 'task_template_apply', ticketId, details: { template: out.name, tasks: ids.length } });
  // One message per person, for what can start now; the rest is told when its turn comes
  const by = new Map();
  for (const t of tasks) if (t.assigneeId && !(t.after !== null && ids[t.after]) && t.assigneeId !== String(actor?.id)) by.set(t.assigneeId, [...(by.get(t.assigneeId) || []), t.title]);
  for (const [uid, titles] of by) notifyAssignee(db, guildId, ticketId, uid, titles.join(', '), actor);
  return { added: ids.length, ids, ...(out.cut ? { error: `${MAX_TASKS} tâches au plus par ticket` } : {}) };
}

// Tasks the requester may see (member space)
async function visibleTasks(db, ticketId) {
  return (await db("SELECT title, state, due_at FROM ticket_tasks WHERE ticket_id = ? AND visible = 1 ORDER BY position, id", [ticketId]).catch(() => []))
    .map(t => ({ title: t.title, state: t.state, dueAt: t.due_at }));
}

module.exports = { STATES, listTasks, progress, addTask, updateTask, deleteTask, listTemplates, saveTemplate, deleteTemplate, applyTemplate, previewTemplate, visibleTasks };

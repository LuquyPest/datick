// v19.5: the starts kept by the space (« En faire un modèle » on a record), beside those of Datick
// (dashboard/src/utils/serviceTemplates.js), and what a start adds once its record is created: tasks of a
// problem or a change, points of a release, links. A template never holds a person, a date nor a ticket.
const { parseJsonField } = require('./jsonField');

const KINDS = ['incident', 'problem', 'change', 'release'];
const MAX = 50, MAX_LINES = 50;
const text = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const pick = (o, keys, max = 5000) => Object.fromEntries(keys.map(k => [k, text(o[k], max)]).filter(([, v]) => v));

const shape = r => ({ id: r.id, kind: r.kind, name: r.name, data: parseJsonField(r.data, {}), by: r.created_by_tag || null });
const list = async db => (await db('SELECT * FROM service_templates ORDER BY name, id LIMIT 200')).map(shape);

const NOTHING = { sql: '1 = 0', params: [] }; // tickets are never read for a template
const FROM = {
  incident: async (db, id) => {
    const [i] = await db('SELECT title, message, subjects, notify_on_resolve, public FROM incidents WHERE id = ?', [id]);
    return i && { ...pick(i, ['title', 'message'], 1500), subjects: parseJsonField(i.subjects, null) || [], notifyOnResolve: !!i.notify_on_resolve, public: !!Number(i.public) };
  },
  // The cause and the solution are those of that problem alone
  problem: async (db, id) => { const p = await require('./problems').getProblem(db, id, NOTHING); return p && { ...pick(p, ['title', 'description', 'symptoms', 'workaround']), tasks: p.tasks.map(k => k.title) }; },
  change: async (db, id) => { const c = await require('./changes').getChange(db, id, NOTHING); return c && { ...pick(c, ['title', 'reason', 'description', 'impact', 'risks', 'deployPlan', 'rollbackPlan']), risk: c.risk, ...(c.riskAnswers ? { riskAnswers: c.riskAnswers } : {}), tasks: c.tasks.map(k => k.title) }; },
  release: async (db, id) => { const r = await require('./releases').getRelease(db, id); return r && { ...pick(r, ['title', 'description', 'rollbackPlan']), steps: r.steps.map(s => ({ stage: s.stage, title: s.title })) }; },
};
async function saveFrom(db, input = {}, actor) {
  if (!KINDS.includes(input.kind)) return { error: 'Modèle inconnu' };
  const name = text(input.name, 120).replace(/\s+/g, ' ');
  if (!name) return { error: 'Nom du modèle requis' };
  const data = await FROM[input.kind](db, parseInt(input.id) || 0);
  if (!data) return { error: 'Fiche introuvable', status: 404 };
  const [{ n }] = await db('SELECT COUNT(*) AS n FROM service_templates');
  if (Number(n) >= MAX) return { error: `${MAX} modèles au plus` };
  const r = await db('INSERT INTO service_templates (kind, name, data, created_by_tag) VALUES (?, ?, ?, ?)', [input.kind, name, JSON.stringify(data), String(actor?.username || '').slice(0, 100) || null]);
  return { ok: true, id: r.insertId };
}
async function remove(db, id) {
  const r = await db('DELETE FROM service_templates WHERE id = ?', [id]);
  return r.affectedRows ? { ok: true } : { error: 'Modèle introuvable', status: 404 };
}

// The lines given with a new record; one that is refused (too long, too many) stops there
async function addLines(db, kind, id, body = {}) {
  const lines = v => (Array.isArray(v) ? v : []).slice(0, MAX_LINES);
  if (kind === 'problem') for (const t of lines(body.tasks)) await require('./problems').addTask(db, id, t);
  if (kind === 'change') for (const t of lines(body.tasks)) await require('./changes').addTask(db, id, t);
  if (kind === 'release') for (const s of lines(body.steps)) await require('./releases').addStep(db, id, s?.stage, s?.title);
}

module.exports = { KINDS, list, saveFrom, remove, addLines };

// FAQ entries and articles of the knowledge base (utils/faq.js, utils/knowledgeBase.js).
// Read: any staff member; write: manage_settings; turning the public page on: founders.
const express = require('express');
const router = express.Router();
const { recordEvent, dashboardActor } = require('../../utils/audit');
const { findFaqMatches } = require('../../utils/faq');
const kb = require('../../utils/knowledgeBase');
const KA = require('../../utils/kbAccess');
const admin = require('../../utils/kbAdmin');

const ANSWER_MAX = 5000;
const VISIBILITIES = ['members', 'public', 'staff', 'organization', 'team', 'grades'];
const LANGS = ['fr', 'en', 'es', 'de', 'it', 'pt'];

const canManage = req => req.userIsFondateur || req.userPermissions?.has('manage_settings');

function clean(body, partial = false) {
  const out = {};
  const str = (k, max, required) => {
    if (body[k] === undefined) return partial ? null : (required ? `${k} requis` : null);
    if (typeof body[k] !== 'string' || (required && !body[k].trim())) return `${k} invalide`;
    if (body[k].length > max) return `${k} trop long (max ${max})`;
    out[k] = body[k].trim();
    return null;
  };
  const err = str('question', 200, true) || str('answer', ANSWER_MAX, true) || str('keywords', 500, false) || str('category', 255, false);
  if (err) return { error: err };
  if (out.category !== undefined) out.category = out.category.replace(/\s+/g, ' ');
  if (body.visibility !== undefined) {
    if (!VISIBILITIES.includes(body.visibility)) return { error: 'visibility invalide' };
    out.visibility = body.visibility;
  }
  if (out.keywords !== undefined) out.keywords = out.keywords.split(',').map(k => k.trim()).filter(Boolean).join(', ');
  if (body.active !== undefined) {
    if (typeof body.active !== 'boolean') return { error: 'active invalide' };
    out.active = body.active ? 1 : 0;
  }
  // v5.6: draft or published, the organisation or team of the visibility, review and expiry
  // dates, the language and the article it translates
  if (body.status !== undefined) {
    if (!['draft', 'published'].includes(body.status)) return { error: 'status invalide' };
    out.status = body.status;
  }
  for (const k of ['organization_id', 'team_id', 'translation_of']) {
    if (body[k] === undefined) continue;
    const v = body[k] === null || body[k] === '' ? null : Number(body[k]);
    if (v !== null && !Number.isInteger(v)) return { error: `${k} invalide` };
    out[k] = v;
  }
  for (const k of ['review_at', 'expires_at']) {
    if (body[k] === undefined) continue;
    if (body[k] && !/^\d{4}-\d{2}-\d{2}$/.test(body[k])) return { error: `${k} invalide (AAAA-MM-JJ)` };
    out[k] = body[k] || null;
  }
  if (body.lang !== undefined) {
    if (body.lang && !LANGS.includes(body.lang)) return { error: 'lang invalide' };
    out.lang = body.lang || null;
  }
  // v12 (ROADMAP 3.1): the grades of a « grades » article, its owner, how often it is reviewed
  if (body.view_grade_ids !== undefined) {
    if (body.view_grade_ids !== null && !Array.isArray(body.view_grade_ids)) return { error: 'view_grade_ids invalide' };
    out.view_grade_ids = body.view_grade_ids || [];
  }
  if (body.owner_id !== undefined) {
    if (body.owner_id !== null && body.owner_id !== '' && !/^\d{1,25}$/.test(String(body.owner_id))) return { error: 'owner_id invalide' };
    out.owner_id = body.owner_id ? String(body.owner_id) : null;
  }
  if (body.review_every_days !== undefined) {
    const n = body.review_every_days === null || body.review_every_days === '' ? null : Number(body.review_every_days);
    if (n !== null && (!Number.isInteger(n) || n < 7 || n > 730)) return { error: 'Relecture : tous les 7 à 730 jours' };
    out.review_every_days = n;
  }
  return { fields: out };
}

// The targets exist: an organisation for « organization », a team for « team », an original to translate
async function checkTargets(db, fields, current = {}) {
  const vis = fields.visibility ?? current.visibility;
  const org = fields.organization_id !== undefined ? fields.organization_id : current.organization_id;
  const team = fields.team_id !== undefined ? fields.team_id : current.team_id;
  if (vis === 'organization' && !(org && (await db('SELECT 1 FROM organizations WHERE id = ?', [org]).catch(() => [])).length)) return 'Choisis l\'organisation qui verra l\'article';
  if (vis === 'team' && !(team && (await db('SELECT 1 FROM teams WHERE id = ?', [team])).length)) return 'Choisis l\'équipe qui verra l\'article';
  // v12: the grades (existing), stored as JSON; the owner is a staff member of the space
  if (fields.view_grade_ids !== undefined) {
    const g = await KA.cleanGrades(db, fields.view_grade_ids);
    if (g.error) return g.error;
    fields.view_grade_ids = g.value.length ? JSON.stringify(g.value) : null;
  }
  const grades = fields.view_grade_ids !== undefined ? fields.view_grade_ids : current.view_grade_ids;
  if (vis === 'grades' && !KA.gradeList(grades).length) return 'Choisis les grades qui verront l\'article';
  if (fields.owner_id) {
    const [u] = await db("SELECT username FROM dashboard_users WHERE user_id = ? AND role IN ('support', 'fondateur')", [fields.owner_id]);
    if (!u) return 'Le responsable doit être un membre du staff';
    fields.owner_tag = u.username;
  } else if (fields.owner_id === null) fields.owner_tag = null;
  if (fields.translation_of) {
    if (fields.translation_of === current.id) return 'Un article ne traduit pas lui-même';
    const [o] = await db('SELECT id, translation_of FROM faq_entries WHERE id = ?', [fields.translation_of]);
    if (!o || o.translation_of) return 'L\'article traduit doit être un original';
  }
  return null;
}
// A team's articles: for its members; v12: a grades' article for those grades and the ones above (founders: all)
const teamFilter = req => KA.staffFilter(req);
const shapeEntry = r => {
  const draft = admin.draftOf(r);
  return { ...r, active: !!r.active, view_grade_ids: KA.gradeList(r.view_grade_ids), pending_changes: r.pending_changes ? JSON.parse(r.pending_changes) : null, draft: draft && { ...draft, ...(draft.view_grade_ids !== undefined ? { view_grade_ids: KA.gradeList(draft.view_grade_ids) } : {}) } };
};
// v19.3: the draft of a published article is for the people who write
const shapeFor = (req, r) => { const e = shapeEntry(r); return canManage(req) ? e : { ...e, draft: null, draft_at: null, draft_by_tag: null }; };
// The article, if this person reads it (404 otherwise, as if it did not exist)
async function entryFor(req, id) {
  const f = await teamFilter(req);
  const [e] = await req.guildDb(`SELECT * FROM faq_entries WHERE id = ? AND ${f.sql}`, [id, ...f.params]);
  return e || null;
}

router.get('/', async (req, res) => {
  const tf = await teamFilter(req);
  const rows = await req.guildDb(`SELECT * FROM faq_entries WHERE ${tf.sql} ORDER BY solved_count DESC, id ASC`, tf.params);
  const [cfg] = await req.guildDb('SELECT faq_enabled, kb_public, kb_approval FROM guild_config WHERE id = 1');
  res.json({
    enabled: !!cfg?.faq_enabled, kbPublic: !!Number(cfg?.kb_public), kbUrl: kb.kbUrl(req.guildId),
    // v12: validation before publication, and whether this person validates
    approval: !!Number(cfg?.kb_approval), canApprove: KA.canApprove(req),
    entries: rows.map(r => shapeFor(req, r)),
  });
});

// GET /api/faq/overview — of the articles this person reads: what is wrong, reads in 30 days, comments to handle (v19.3)
router.get('/overview', async (req, res, next) => {
  try { res.json({ articles: await admin.overview(req.guildDb, req.guildId, await teamFilter(req)), searches: await admin.openSearches(req.guildDb) }); } catch (err) { next(err); }
});

// GET /api/faq/search?q= — ids of the articles this person reads, the best first: by their words, and by
// meaning when the space allows it (v12, ROADMAP 5.2)
router.get('/search', async (req, res, next) => {
  try {
    const q = typeof req.query.q === 'string' ? req.query.q : '';
    res.json({ ids: await require('../../utils/kbSuggest').find(req.guildDb, req.guildId, q, { filter: await teamFilter(req) }) });
  } catch (err) { next(err); }
});

// ── The tree of categories (utils/kbTree.js, v8): read by the staff, changed with « Paramètres » ──
const T = () => require('../../utils/kbTree');
const treeOut = async (req, res, r) => (r?.error ? res.status(r.status || 400).json({ error: r.error }) : res.json(await T().tree(req.guildDb, await teamFilter(req))));
router.get('/tree', async (req, res, next) => { try { await treeOut(req, res); } catch (err) { next(err); } });
router.post('/categories', async (req, res, next) => {
  try { if (!canManage(req)) return res.status(403).json({ error: 'Permission insuffisante' }); await treeOut(req, res, await T().createCategory(req.guildDb, req.body || {})); } catch (err) { next(err); }
});
router.patch('/categories/:id', async (req, res, next) => {
  try { if (!canManage(req)) return res.status(403).json({ error: 'Permission insuffisante' }); await treeOut(req, res, await T().renameCategory(req.guildDb, parseInt(req.params.id) || 0, req.body?.name)); } catch (err) { next(err); }
});
router.delete('/categories/:id', async (req, res, next) => {
  try { if (!canManage(req)) return res.status(403).json({ error: 'Permission insuffisante' }); await treeOut(req, res, await T().deleteCategory(req.guildDb, parseInt(req.params.id) || 0)); } catch (err) { next(err); }
});
// POST /api/faq/move { kind: category | article, id, parentId, index }
router.post('/move', async (req, res, next) => {
  try {
    if (!canManage(req)) return res.status(403).json({ error: 'Permission insuffisante' });
    const r = await T().move(req.guildDb, req.body || {});
    if (r.ok) await recordEvent(req.guildDb, { actor: dashboardActor(req), action: 'faq_update', targetType: req.body.kind === 'article' ? 'faq' : 'kb_category', targetId: Number(req.body.id) || null, details: { moved: true } });
    await treeOut(req, res, r);
  } catch (err) { next(err); }
});

// PUT /api/faq/public { enabled } — the public page /aide/<space> (founders: it is visible to anyone)
router.put('/public', async (req, res) => {
  if (!req.userIsFondateur) return res.status(403).json({ error: 'Réservé aux fondateurs' });
  if (typeof req.body.enabled !== 'boolean') return res.status(400).json({ error: 'enabled invalide' });
  await req.guildDb('UPDATE guild_config SET kb_public = ? WHERE id = 1', [req.body.enabled ? 1 : 0]);
  await recordEvent(req.guildDb, { actor: dashboardActor(req), action: 'config_update', details: { kbPublic: req.body.enabled } });
  res.json({ ok: true, kbPublic: req.body.enabled });
});

// POST /api/faq/preview { message } — which entries a member's message would get
router.post('/preview', async (req, res) => {
  const message = typeof req.body.message === 'string' ? req.body.message.slice(0, 2000) : '';
  const matches = await findFaqMatches(req.guildDb, message);
  res.json(matches.map(m => ({ id: m.id, question: m.question, score: m.score })));
});

router.put('/enabled', async (req, res) => {
  if (!canManage(req)) return res.status(403).json({ error: 'Permission insuffisante' });
  if (typeof req.body.enabled !== 'boolean') return res.status(400).json({ error: 'enabled invalide' });
  await req.guildDb('UPDATE guild_config SET faq_enabled = ? WHERE id = 1', [req.body.enabled ? 1 : 0]);
  await recordEvent(req.guildDb, { actor: dashboardActor(req), action: 'config_update', details: { faqEnabled: req.body.enabled } });
  res.json({ ok: true, enabled: req.body.enabled });
});

// who: { db, guildId, actor, by: { id, name }, canApprove } — the dashboard, or an API key (v12.4). → { row } or { error }
async function createEntry({ db, guildId, actor, by, canApprove }, body) {
  const { fields, error } = clean(body);
  if (error) return { error };
  if (fields.owner_id === undefined && by.id) fields.owner_id = by.id; // v12: the author owns it by default
  const bad = await checkTargets(db, fields);
  if (bad) return { error: bad };
  // v12: with the validation on, someone who does not validate submits instead of publishing
  let status = fields.status || 'published';
  const submitted = status === 'published' && await KA.approvalOn(db) && !canApprove;
  if (submitted) status = 'review';
  const r = await db(
    `INSERT INTO faq_entries (question, answer, keywords, category, visibility, active, created_by_tag, status, organization_id, team_id, review_at, expires_at, lang, translation_of,
       view_grade_ids, owner_id, owner_tag, review_every_days, submitted_by_id, submitted_by_tag)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [fields.question, fields.answer, fields.keywords || '', fields.category || '', fields.visibility || 'members', fields.active ?? 1, by.name,
      status, fields.organization_id ?? null, fields.team_id ?? null, fields.review_at ?? null, fields.expires_at ?? null, fields.lang ?? null, fields.translation_of ?? null,
      fields.view_grade_ids ?? null, fields.owner_id ?? null, fields.owner_tag ?? null, fields.review_every_days ?? null,
      submitted ? by.id : null, submitted ? by.name : null]
  );
  await admin.signText(db, r.insertId, by.name, admin.cleanNote(body.note));
  if (submitted) KA.tell(guildId, await KA.approvers(db), `Article à valider : ${fields.question}`, `Proposé par ${by.name}`);
  if (fields.category) await require('../../utils/kbTree').syncArticle(db, r.insertId).catch(() => null); // v8: the tree
  await recordEvent(db, { actor: actor, action: 'faq_create', targetType: 'faq', targetId: r.insertId, details: { question: fields.question, visibility: fields.visibility || 'members', ...(submitted ? { submitted: true } : {}) } });
  const [row] = await db('SELECT * FROM faq_entries WHERE id = ?', [r.insertId]);
  return { row };
}

async function updateEntry({ db, guildId, actor, by, canApprove }, entry, body) {
  const { fields, error } = clean(body, true);
  if (error) return { error };
  const bad = await checkTargets(db, fields, entry);
  if (bad) return { error: bad };
  // v12: a new review date is reminded again
  if (fields.review_at !== undefined && String(fields.review_at || '') !== String(entry.review_at ? new Date(entry.review_at).toISOString().slice(0, 10) : '')) fields.review_notified_at = null;
  const note = admin.cleanNote(body.note); // v19.3: what this change is about, kept with the version
  // v12: validation — someone who does not validate never changes what readers see
  if (await KA.approvalOn(db) && !canApprove) {
    if (entry.status === 'published') {
      const changes = Object.fromEntries(KA.PENDING_KEYS.filter(k => fields[k] !== undefined && String(fields[k] ?? '') !== String(entry[k] ?? '')).map(k => [k, fields[k]]));
      for (const k of [...KA.PENDING_KEYS, 'status']) delete fields[k];
      if (Object.keys(changes).length) {
        const pending = { ...(entry.pending_changes ? JSON.parse(entry.pending_changes) : {}), ...changes, note, by: by.name, byId: by.id, at: new Date().toISOString() };
        fields.pending_changes = JSON.stringify(pending);
        fields.review_comment = null;
        KA.tell(guildId, await KA.approvers(db), `Modification à valider : ${entry.question}`, `Proposée par ${by.name}`);
      }
    } else if (fields.status === 'published') {
      fields.status = 'review';
      fields.submitted_by_id = by.id; fields.submitted_by_tag = by.name; fields.review_comment = null;
      KA.tell(guildId, await KA.approvers(db), `Article à valider : ${fields.question || entry.question}`, `Proposé par ${by.name}`);
    }
  }
  const keys = Object.keys(fields);
  // The text changes: the version before is kept (révisions)
  if (['question', 'answer', 'category'].some(k => fields[k] !== undefined && fields[k] !== entry[k])) {
    await admin.keepRevision(db, entry, by.name);
    await admin.signText(db, entry.id, by.name, note);
  }
  if (keys.length) {
    // v12: « updated » only when what readers see changes (not for a change waiting for validation, an owner, a date)
    const visible = keys.some(k => KA.PENDING_KEYS.includes(k) || k === 'status');
    await db(`UPDATE faq_entries SET ${keys.map(k => `${k} = ?`).join(', ')}${visible ? ', updated_at = NOW()' : ''} WHERE id = ?`, [...keys.map(k => fields[k]), entry.id]);
    if (fields.category !== undefined && fields.category !== entry.category) await require('../../utils/kbTree').syncArticle(db, entry.id).catch(() => null); // v8: the tree
    await recordEvent(db, { actor: actor, action: 'faq_update', targetType: 'faq', targetId: entry.id, details: { fields: keys, ...(fields.visibility ? { visibility: fields.visibility } : {}), ...(fields.pending_changes ? { pending: true } : {}) } });
  }
  // v19.3: what is saved came from the draft: it has done its time
  if (body.fromDraft === true) await admin.dropDraft(db, entry.id);
  const [row] = await db('SELECT * FROM faq_entries WHERE id = ?', [entry.id]);
  return { row };
}

const whoOf = req => ({ db: req.guildDb, guildId: req.guildId, actor: dashboardActor(req), by: { id: String(req.session.user.id), name: req.session.user.username }, canApprove: KA.canApprove(req) });

router.post('/', async (req, res) => {
  if (!canManage(req)) return res.status(403).json({ error: 'Permission insuffisante' });
  const r = await createEntry(whoOf(req), req.body);
  if (r.error) return res.status(400).json({ error: r.error });
  res.json(shapeEntry(r.row));
});

router.patch('/:id', async (req, res) => {
  if (!canManage(req)) return res.status(403).json({ error: 'Permission insuffisante' });
  const entry = await entryFor(req, parseInt(req.params.id) || 0);
  if (!entry) return res.status(404).json({ error: 'Entrée introuvable' });
  const r = await updateEntry(whoOf(req), entry, req.body);
  if (r.error) return res.status(400).json({ error: r.error });
  res.json(shapeEntry(r.row));
});

// ── v12 (ROADMAP 3.1): validation, review, Markdown, an article from a ticket ──
// PUT /api/faq/approval { enabled } — founders
router.put('/approval', async (req, res) => {
  if (!req.userIsFondateur) return res.status(403).json({ error: 'Réservé aux fondateurs' });
  if (typeof req.body.enabled !== 'boolean') return res.status(400).json({ error: 'enabled invalide' });
  await req.guildDb('UPDATE guild_config SET kb_approval = ? WHERE id = 1', [req.body.enabled ? 1 : 0]);
  await recordEvent(req.guildDb, { actor: dashboardActor(req), action: 'config_update', details: { kbApproval: req.body.enabled } });
  res.json({ ok: true, approval: req.body.enabled });
});
// POST /api/faq/:id/approve — publishes an article in review, or applies the waiting change
router.post('/:id/approve', async (req, res, next) => {
  try {
    if (!KA.canApprove(req)) return res.status(403).json({ error: 'Réservé aux fondateurs et à la permission « Valider les articles »' });
    const entry = await entryFor(req, parseInt(req.params.id) || 0);
    if (!entry) return res.status(404).json({ error: 'Entrée introuvable' });
    const pending = entry.pending_changes ? JSON.parse(entry.pending_changes) : null;
    if (entry.status !== 'review' && !pending) return res.status(409).json({ error: 'Rien à valider' });
    const me = req.session.user.username;
    if (pending) {
      const set = Object.fromEntries(KA.PENDING_KEYS.filter(k => pending[k] !== undefined).map(k => [k, pending[k]]));
      if (['question', 'answer', 'category'].some(k => set[k] !== undefined)) {
        await admin.keepRevision(req.guildDb, entry, pending.by);
        await admin.signText(req.guildDb, entry.id, pending.by, admin.cleanNote(pending.note), pending.origin === 'restore' ? 'restore' : null);
      }
      const keys = Object.keys(set);
      await req.guildDb(`UPDATE faq_entries SET ${keys.map(k => `${k} = ?`).join(', ')}${keys.length ? ', ' : ''}pending_changes = NULL, review_comment = NULL, approved_by_tag = ?, approved_at = NOW(), updated_at = NOW() WHERE id = ?`, [...keys.map(k => set[k]), me, entry.id]);
      if (set.category !== undefined) await require('../../utils/kbTree').syncArticle(req.guildDb, entry.id).catch(() => null);
      KA.tell(req.guildId, [pending.byId], `Modification validée : ${set.question || entry.question}`, `Par ${me}`);
    } else {
      await req.guildDb("UPDATE faq_entries SET status = 'published', review_comment = NULL, approved_by_tag = ?, approved_at = NOW(), updated_at = NOW() WHERE id = ?", [me, entry.id]);
      KA.tell(req.guildId, [entry.submitted_by_id], `Article publié : ${entry.question}`, `Validé par ${me}`);
    }
    await recordEvent(req.guildDb, { actor: dashboardActor(req), action: 'faq_approve', targetType: 'faq', targetId: entry.id, details: { question: entry.question, change: !!pending } });
    const [row] = await req.guildDb('SELECT * FROM faq_entries WHERE id = ?', [entry.id]);
    res.json(shapeEntry(row));
  } catch (err) { next(err); }
});
// POST /api/faq/:id/reject { comment } — back to its author (a draft again, or the change dropped)
router.post('/:id/reject', async (req, res, next) => {
  try {
    if (!KA.canApprove(req)) return res.status(403).json({ error: 'Réservé aux fondateurs et à la permission « Valider les articles »' });
    const entry = await entryFor(req, parseInt(req.params.id) || 0);
    if (!entry) return res.status(404).json({ error: 'Entrée introuvable' });
    const comment = typeof req.body?.comment === 'string' ? req.body.comment.replace(/\s+/g, ' ').trim().slice(0, 500) : '';
    if (comment.length < 3) return res.status(400).json({ error: 'Dis pourquoi (3 caractères au moins)' });
    const pending = entry.pending_changes ? JSON.parse(entry.pending_changes) : null;
    if (entry.status !== 'review' && !pending) return res.status(409).json({ error: 'Rien à valider' });
    if (pending) await req.guildDb('UPDATE faq_entries SET pending_changes = NULL, review_comment = ? WHERE id = ?', [comment, entry.id]);
    else await req.guildDb("UPDATE faq_entries SET status = 'draft', review_comment = ? WHERE id = ?", [comment, entry.id]);
    KA.tell(req.guildId, [pending?.byId || entry.submitted_by_id], `${pending ? 'Modification refusée' : 'Article refusé'} : ${entry.question}`, comment);
    await recordEvent(req.guildDb, { actor: dashboardActor(req), action: 'faq_reject', targetType: 'faq', targetId: entry.id, details: { question: entry.question, comment, change: !!pending } });
    const [row] = await req.guildDb('SELECT * FROM faq_entries WHERE id = ?', [entry.id]);
    res.json(shapeEntry(row));
  } catch (err) { next(err); }
});
// POST /api/faq/:id/reviewed — the owner (or « Paramètres ») read it again: next date from its rhythm
router.post('/:id/reviewed', async (req, res, next) => {
  try {
    const entry = await entryFor(req, parseInt(req.params.id) || 0);
    if (!entry) return res.status(404).json({ error: 'Entrée introuvable' });
    if (!canManage(req) && String(entry.owner_id) !== String(req.session.user.id)) return res.status(403).json({ error: 'Permission insuffisante' });
    const every = Number(entry.review_every_days) || null;
    await req.guildDb(`UPDATE faq_entries SET reviewed_at = NOW(), reviewed_by_tag = ?, review_notified_at = NULL, review_at = ${every ? 'CURDATE() + INTERVAL ? DAY' : 'NULL'} WHERE id = ?`,
      [req.session.user.username, ...(every ? [every] : []), entry.id]);
    await recordEvent(req.guildDb, { actor: dashboardActor(req), action: 'faq_reviewed', targetType: 'faq', targetId: entry.id, details: { question: entry.question } });
    const [row] = await req.guildDb('SELECT * FROM faq_entries WHERE id = ?', [entry.id]);
    res.json(shapeEntry(row));
  } catch (err) { next(err); }
});

// GET /api/faq/export[?ids=1,2] — a .zip of Markdown files (the articles this person reads)
router.get('/export', async (req, res, next) => {
  try {
    if (!canManage(req)) return res.status(403).json({ error: 'Permission insuffisante' });
    const f = await teamFilter(req);
    const ids = String(req.query.ids || '').split(',').map(Number).filter(n => Number.isInteger(n) && n > 0).slice(0, 5000);
    const files = await require('../../utils/kbMarkdown').exportArticles(req.guildDb, ids.length ? { sql: `${f.sql} AND id IN (?)`, params: [...f.params, ids] } : f);
    await recordEvent(req.guildDb, { actor: dashboardActor(req), action: 'faq_export', details: { count: files.length } });
    res.set({ 'Content-Type': 'application/zip', 'Content-Disposition': 'attachment; filename="base-de-connaissances.zip"' });
    res.send(require('../../utils/reportExport').zip(files));
  } catch (err) { next(err); }
});
router.get('/:id/markdown', async (req, res, next) => {
  try {
    const entry = await entryFor(req, parseInt(req.params.id) || 0);
    if (!entry) return res.status(404).json({ error: 'Entrée introuvable' });
    const M = require('../../utils/kbMarkdown');
    res.set({ 'Content-Type': 'text/markdown; charset=utf-8', 'Content-Disposition': `attachment; filename="${M.fileName(entry)}"` });
    res.send(M.toMarkdown(entry, await M.names(req.guildDb)));
  } catch (err) { next(err); }
});
// POST /api/faq/import (multipart « files »: .md or .zip) — every article created; drafts unless
// published in its front matter (in review with the validation on, for someone who does not validate)
const mdUpload = (req, res, next) => require('multer')({ storage: require('multer').memoryStorage(), defParamCharset: 'utf8', limits: { fileSize: 5 * 1024 * 1024, files: 50, fields: 2 } })
  .array('files', 50)(req, res, err => (err ? res.status(413).json({ error: 'Fichiers trop lourds (5 Mo au plus chacun, 50 fichiers)' }) : next()));
router.post('/import', (req, res, next) => (canManage(req) ? next() : res.status(403).json({ error: 'Permission insuffisante' })), mdUpload, async (req, res, next) => {
  try {
    const files = (req.files || []).map(f => ({ name: f.originalname, buffer: f.buffer }));
    if (!files.length) return res.status(400).json({ error: 'Aucun fichier' });
    const review = await KA.approvalOn(req.guildDb) && !KA.canApprove(req);
    let r;
    try { r = await require('../../utils/kbMarkdown').importFiles(req.guildDb, files, { actor: { id: req.session.user.id, tag: req.session.user.username }, status: review ? 'review' : null }); }
    catch (err) { return res.status(400).json({ error: err.message }); }
    if (r.error) return res.status(400).json({ error: r.error });
    if (review && r.created.length) {
      await req.guildDb('UPDATE faq_entries SET submitted_by_id = ?, submitted_by_tag = ? WHERE id IN (?)', [String(req.session.user.id), req.session.user.username, r.created.map(c => c.id)]);
      KA.tell(req.guildId, await KA.approvers(req.guildDb), `${r.created.length} article(s) importé(s) à valider`, `Par ${req.session.user.username}`);
    }
    await recordEvent(req.guildDb, { actor: dashboardActor(req), action: 'faq_import', details: { created: r.created.length, skipped: r.skipped.length } });
    res.json(r);
  } catch (err) { next(err); }
});

// POST /api/faq/from-ticket { ticketId } — a draft for the staff from a ticket: its subject, and its
// resolution or the staff's replies (never the requester's name; to read again before publishing)
router.post('/from-ticket', async (req, res, next) => {
  try {
    if (!canManage(req)) return res.status(403).json({ error: 'Permission insuffisante' });
    const { visibilityFilter, CONFIDENTIAL } = require('../../utils/gradePermissions');
    const vis = await visibilityFilter(req);
    const [t] = await req.guildDb(`SELECT id, subject, resolution, visibility_grade_id FROM tickets WHERE id = ? AND deleted_at IS NULL AND ${vis.sql}`, [parseInt(req.body?.ticketId) || 0, ...vis.params]);
    if (!t) return res.status(404).json({ error: 'Ticket introuvable' });
    if (t.visibility_grade_id === CONFIDENTIAL) return res.status(400).json({ error: 'Un ticket confidentiel ne devient pas un article' });
    let answer = String(t.resolution || '').trim();
    if (!answer) {
      const replies = await req.guildDb("SELECT content FROM ticket_notes WHERE ticket_id = ? AND source IN ('reply', 'web') ORDER BY id DESC LIMIT 3", [t.id]);
      answer = replies.reverse().map(r => String(r.content || '').trim()).filter(Boolean).join('\n\n');
    }
    if (!answer) return res.status(400).json({ error: 'Ce ticket n\'a ni résolution ni réponse du staff à reprendre' });
    const question = String(t.subject || `Ticket #${t.id}`).slice(0, 200);
    const r = await req.guildDb(`INSERT INTO faq_entries (question, answer, keywords, category, visibility, active, created_by_tag, status, owner_id, owner_tag, source_ticket_id)
      VALUES (?, ?, '', '', 'staff', 1, ?, 'draft', ?, ?, ?)`, [question, answer.slice(0, ANSWER_MAX), req.session.user.username, String(req.session.user.id), req.session.user.username, t.id]);
    await recordEvent(req.guildDb, { actor: dashboardActor(req), action: 'faq_create', targetType: 'faq', targetId: r.insertId, ticketId: t.id, details: { question, fromTicket: t.id } });
    const [row] = await req.guildDb('SELECT * FROM faq_entries WHERE id = ?', [r.insertId]);
    res.json(shapeEntry(row));
  } catch (err) { next(err); }
});

// ── v5.6: revisions, readers' feedback, searches without results ──
// Only about the articles this person reads: a title alone can already say too much (v15.5)
router.get('/insights', async (req, res) => {
  const f = await teamFilter(req);
  const mine = `SELECT id FROM faq_entries WHERE ${f.sql}`;
  const feedback = await req.guildDb(`SELECT f.id, f.faq_id, e.question, e.owner_id, f.helpful, f.comment, f.created_at, f.handled_at, f.handled_by_tag FROM faq_feedback f JOIN faq_entries e ON e.id = f.faq_id
    WHERE f.comment IS NOT NULL AND e.id IN (${mine}) ORDER BY f.handled_at IS NOT NULL, f.id DESC LIMIT 100`, f.params);
  const useful = await req.guildDb(`SELECT id, question, helpful_yes, helpful_no, view_count FROM faq_entries WHERE helpful_yes + helpful_no > 0 AND id IN (${mine}) ORDER BY helpful_yes DESC, view_count DESC LIMIT 10`, f.params);
  const misses = await admin.searches(req.guildDb, f);
  const review = await req.guildDb(`SELECT id, question, review_at, expires_at FROM faq_entries WHERE ((review_at IS NOT NULL AND review_at <= CURDATE()) OR (expires_at IS NOT NULL AND expires_at <= CURDATE() + INTERVAL 14 DAY)) AND id IN (${mine}) ORDER BY COALESCE(review_at, expires_at) LIMIT 30`, f.params);
  res.json({ feedback, useful, misses, review });
});
router.delete('/insights/searches', async (req, res) => {
  if (!canManage(req)) return res.status(403).json({ error: 'Permission insuffisante' });
  await req.guildDb('DELETE FROM kb_searches');
  res.json({ ok: true });
});
// PATCH /api/faq/insights/searches { query, state: open | done | ignored, articleId } — a search handled, put aside or taken back (v19.3)
router.patch('/insights/searches', async (req, res, next) => {
  try {
    if (!canManage(req)) return res.status(403).json({ error: 'Permission insuffisante' });
    const articleId = parseInt(req.body?.articleId) || null;
    if (articleId && !(await entryFor(req, articleId))) return res.status(404).json({ error: 'Entrée introuvable' });
    const r = await admin.setSearch(req.guildDb, { query: req.body?.query, state: req.body?.state, articleId }, req.session.user.username);
    if (r.error) return res.status(r.status).json({ error: r.error });
    await recordEvent(req.guildDb, { actor: dashboardActor(req), action: 'kb_search_state', ...(articleId ? { targetType: 'faq', targetId: articleId } : {}), details: { query: String(req.body.query).slice(0, 100), state: req.body.state } });
    res.json(r);
  } catch (err) { next(err); }
});
// PATCH /api/faq/feedback/:id { handled } — a reader's comment read and dealt with (v19.3): « Paramètres » or the owner of the article
router.patch('/feedback/:id', async (req, res, next) => {
  try {
    if (typeof req.body?.handled !== 'boolean') return res.status(400).json({ error: 'handled invalide' });
    const [f] = await req.guildDb('SELECT id, faq_id FROM faq_feedback WHERE id = ?', [parseInt(req.params.id) || 0]);
    const entry = f && await entryFor(req, f.faq_id);
    if (!entry) return res.status(404).json({ error: 'Avis introuvable' });
    if (!canManage(req) && String(entry.owner_id) !== String(req.session.user.id)) return res.status(403).json({ error: 'Permission insuffisante' });
    await req.guildDb(`UPDATE faq_feedback SET handled_at = ${req.body.handled ? 'NOW()' : 'NULL'}, handled_by_tag = ? WHERE id = ?`, [req.body.handled ? req.session.user.username : null, f.id]);
    await recordEvent(req.guildDb, { actor: dashboardActor(req), action: 'faq_feedback_handled', targetType: 'faq', targetId: entry.id, details: { handled: req.body.handled } });
    res.json({ ok: true });
  } catch (err) { next(err); }
});
// PUT /api/faq/:id/draft { …fields, since } — a published article worked on without changing what readers see;
// since: the date of the draft this one starts from. DELETE drops it (v19.3)
router.put('/:id/draft', async (req, res, next) => {
  try {
    if (!canManage(req)) return res.status(403).json({ error: 'Permission insuffisante' });
    const entry = await entryFor(req, parseInt(req.params.id) || 0);
    if (!entry) return res.status(404).json({ error: 'Entrée introuvable' });
    const { fields, error } = clean(req.body || {}, true);
    if (error) return res.status(400).json({ error });
    const r = await admin.saveDraft(req.guildDb, entry, fields, req.session.user.username, req.body.since);
    if (r.error) return res.status(r.status).json({ error: r.error });
    await recordEvent(req.guildDb, { actor: dashboardActor(req), action: 'faq_draft', targetType: 'faq', targetId: entry.id, details: { question: entry.question } });
    const [row] = await req.guildDb('SELECT * FROM faq_entries WHERE id = ?', [entry.id]);
    res.json(shapeEntry(row));
  } catch (err) { next(err); }
});
router.delete('/:id/draft', async (req, res, next) => {
  try {
    if (!canManage(req)) return res.status(403).json({ error: 'Permission insuffisante' });
    const entry = await entryFor(req, parseInt(req.params.id) || 0);
    if (!entry) return res.status(404).json({ error: 'Entrée introuvable' });
    await admin.dropDraft(req.guildDb, entry.id);
    if (entry.draft) await recordEvent(req.guildDb, { actor: dashboardActor(req), action: 'faq_draft_drop', targetType: 'faq', targetId: entry.id, details: { question: entry.question } });
    const [row] = await req.guildDb('SELECT * FROM faq_entries WHERE id = ?', [entry.id]);
    res.json(shapeEntry(row));
  } catch (err) { next(err); }
});
// GET /api/faq/:id/feedback — the readers' comments on one article; /:id/activity — its journal (who, what, when) (v15.5)
router.get('/:id/feedback', async (req, res, next) => {
  try {
    const entry = await entryFor(req, parseInt(req.params.id) || 0);
    if (!entry) return res.status(404).json({ error: 'Entrée introuvable' });
    res.json(await req.guildDb('SELECT id, helpful, comment, created_at, handled_at, handled_by_tag FROM faq_feedback WHERE faq_id = ? AND comment IS NOT NULL ORDER BY id DESC LIMIT 200', [entry.id]));
  } catch (err) { next(err); }
});
router.get('/:id/activity', async (req, res, next) => {
  try {
    const entry = await entryFor(req, parseInt(req.params.id) || 0);
    if (!entry) return res.status(404).json({ error: 'Entrée introuvable' });
    res.json(await require('../../utils/recordActivity').recordActivity(req.guildDb, 'faq', entry.id));
  } catch (err) { next(err); }
});
router.get('/:id/revisions', async (req, res) => {
  if (!(await entryFor(req, parseInt(req.params.id) || 0))) return res.status(404).json({ error: 'Entrée introuvable' });
  res.json(await req.guildDb('SELECT id, question, answer, category, edited_by_tag, created_at, written_by_tag, written_at, note, origin FROM faq_revisions WHERE faq_id = ? ORDER BY id DESC LIMIT 50', [parseInt(req.params.id) || 0]));
});
router.post('/:id/revisions/:revId/restore', async (req, res) => {
  if (!canManage(req)) return res.status(403).json({ error: 'Permission insuffisante' });
  const entry = await entryFor(req, parseInt(req.params.id) || 0);
  const [rev] = entry ? await req.guildDb('SELECT * FROM faq_revisions WHERE id = ? AND faq_id = ?', [parseInt(req.params.revId) || 0, entry.id]) : [];
  if (!rev) return res.status(404).json({ error: 'Version introuvable' });
  // v12: with the validation on, going back to a version is a change to validate
  if (entry.status === 'published' && await KA.approvalOn(req.guildDb) && !KA.canApprove(req)) {
    const pending = { ...(entry.pending_changes ? JSON.parse(entry.pending_changes) : {}), question: rev.question, answer: rev.answer, category: rev.category, note: null, origin: 'restore', by: req.session.user.username, byId: String(req.session.user.id), at: new Date().toISOString() };
    await req.guildDb('UPDATE faq_entries SET pending_changes = ? WHERE id = ?', [JSON.stringify(pending), entry.id]);
    KA.tell(req.guildId, await KA.approvers(req.guildDb), `Modification à valider : ${entry.question}`, `Proposée par ${req.session.user.username}`);
    const [row] = await req.guildDb('SELECT * FROM faq_entries WHERE id = ?', [entry.id]);
    return res.json(shapeEntry(row));
  }
  await admin.keepRevision(req.guildDb, entry, req.session.user.username);
  await admin.signText(req.guildDb, entry.id, req.session.user.username, null, 'restore');
  await req.guildDb('UPDATE faq_entries SET question = ?, answer = ?, category = ?, updated_at = NOW() WHERE id = ?', [rev.question, rev.answer, rev.category, entry.id]);
  await recordEvent(req.guildDb, { actor: dashboardActor(req), action: 'faq_update', targetType: 'faq', targetId: entry.id, details: { restored: rev.id } });
  const [row] = await req.guildDb('SELECT * FROM faq_entries WHERE id = ?', [entry.id]);
  res.json(shapeEntry(row));
});

// POST /api/faq/:id/images — an image for the article (multipart « file »), v6: { url, markdown }
const imageUpload = (req, res, next) => require('multer')({ storage: require('multer').memoryStorage(), defParamCharset: 'utf8', limits: { fileSize: require('../../utils/kbImages').MAX_BYTES, files: 1, fields: 2 } })
  .single('file')(req, res, err => (err ? res.status(413).json({ error: 'Image trop lourde (5 Mo au plus)' }) : next()));
router.post('/:id/images', (req, res, next) => (canManage(req) ? next() : res.status(403).json({ error: 'Permission insuffisante' })), imageUpload, async (req, res, next) => {
  try {
    const entry = await entryFor(req, parseInt(req.params.id) || 0);
    if (!entry) return res.status(404).json({ error: 'Entrée introuvable' });
    const r = await require('../../utils/kbImages').store(req.guildDb, req.guildId, entry.id, req.file);
    if (r.error) return res.status(r.status || 400).json({ error: r.error });
    await recordEvent(req.guildDb, { actor: dashboardActor(req), action: 'faq_image_add', targetType: 'faq', targetId: entry.id });
    res.status(201).json(r);
  } catch (err) { next(err); }
});

router.delete('/:id', async (req, res) => {
  if (!canManage(req)) return res.status(403).json({ error: 'Permission insuffisante' });
  const entry = await entryFor(req, parseInt(req.params.id) || 0);
  if (!entry) return res.status(404).json({ error: 'Entrée introuvable' });
  await require('../../utils/kbImages').removeForArticle(req.guildDb, req.guildId, entry.id);
  await req.guildDb('DELETE FROM faq_entries WHERE id = ?', [entry.id]);
  await req.guildDb('DELETE FROM faq_reads WHERE faq_id = ?', [entry.id]);
  await recordEvent(req.guildDb, { actor: dashboardActor(req), action: 'faq_delete', targetType: 'faq', targetId: entry.id, details: { question: entry.question } });
  res.json({ ok: true });
});

module.exports = router;
module.exports.createEntry = createEntry;
module.exports.updateEntry = updateEntry;

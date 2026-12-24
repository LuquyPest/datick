// The knowledge base seen by those who write it (v19.3, conception/v19-connaissances.md): what is wrong with an
// article, how much it is read, the draft of a published article, the author of each version, and what
// readers said or looked for in vain. What readers see stays in utils/knowledgeBase.js.
const KA = require('./kbAccess');
const { parseJsonField } = require('./jsonField');

const DRAFT_KEYS = ['question', 'answer', 'keywords', 'category', 'visibility', 'organization_id', 'team_id', 'view_grade_ids', 'review_at', 'expires_at', 'lang', 'translation_of', 'owner_id', 'review_every_days'];
const MAX_REVISIONS = 50, NOTE_MAX = 200, DAYS = 30;
const err = (error, status = 400) => ({ error, status });
const fold = s => String(s || '').toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');
const wordsOf = q => fold(q).split(/[^\p{L}\p{N}]+/u).filter(w => w.length > 1);
const cleanNote = v => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, NOTE_MAX) || null : null);

// ── What is wrong with an article: codes, said by the page ──
const READERS = ['public', 'members', 'organization'];
const LINK = /\/(faq|aide\/([\w-]{1,32}))\/(\d{1,9})(?![\w-])/g, IMAGE = /\/api\/kb\/\d{17,20}\/images\/([0-9a-f]{32})/g;
const stamp = v => (v ? new Date(v).getTime() : 0);
const isLive = a => !!Number(a.active) && a.status === 'published' && !(a.expires_at && stamp(a.expires_at) <= Date.now());

function problemsOf(a, ctx) {
  const out = [];
  const gone = { organization: () => !ctx.orgs.has(a.organization_id), team: () => !ctx.teams.has(a.team_id), grades: () => !KA.gradeList(a.view_grade_ids).some(g => ctx.grades.has(g)) }[a.visibility];
  if (gone?.()) out.push('target');
  if (a.owner_id && !ctx.staff.has(String(a.owner_id))) out.push('owner');
  const text = String(a.answer || '');
  const dead = [...text.matchAll(LINK)].some(([, page, space, id]) => {
    const to = ctx.articles.get(Number(id));
    if (page === 'faq') return READERS.includes(a.visibility) || !to; // a page of the team: readers have no way in
    return space === ctx.guildId && !(to && ctx.online && to.visibility === 'public' && isLive(to));
  });
  if (dead) out.push('link');
  if ([...text.matchAll(IMAGE)].some(([, token]) => !ctx.images.has(token))) out.push('image');
  const original = a.translation_of && ctx.articles.get(a.translation_of);
  if (original && stamp(original.text_at || original.updated_at || original.created_at) > stamp(a.text_at || a.updated_at || a.created_at)) out.push('translation');
  return out;
}

// filter: the articles this person reads (utils/kbAccess.js)
async function overview(db, guildId, filter) {
  const ids = async (sql, as = Number) => new Set((await db(sql)).map(r => as(r.id)));
  const [all, readable, [cfg], reads, comments] = await Promise.all([
    db('SELECT id, status, active, expires_at, visibility, text_at, updated_at, created_at FROM faq_entries'),
    db(`SELECT id, answer, visibility, organization_id, team_id, view_grade_ids, owner_id, translation_of, text_at, updated_at, created_at FROM faq_entries WHERE ${filter.sql}`, filter.params),
    db('SELECT kb_public FROM guild_config WHERE id = 1'),
    db('SELECT faq_id AS id, SUM(n) AS n FROM faq_reads WHERE day > CURDATE() - INTERVAL ? DAY GROUP BY faq_id', [DAYS]),
    db('SELECT faq_id AS id, COUNT(*) AS n FROM faq_feedback WHERE comment IS NOT NULL AND handled_at IS NULL GROUP BY faq_id'),
  ]);
  const ctx = {
    guildId: String(guildId), online: !!Number(cfg?.kb_public), articles: new Map(all.map(a => [a.id, a])),
    orgs: await ids('SELECT id FROM organizations'), teams: await ids('SELECT id FROM teams'), grades: await ids('SELECT id FROM grades'),
    staff: await ids("SELECT user_id AS id FROM dashboard_users WHERE role IN ('support', 'fondateur')", String), images: await ids('SELECT token AS id FROM faq_images', String),
  };
  const count = rows => new Map(rows.map(r => [r.id, Number(r.n)])), read = count(reads), said = count(comments);
  return readable.map(a => ({ id: a.id, problems: problemsOf(a, ctx), reads: read.get(a.id) || 0, comments: said.get(a.id) || 0 }));
}

// ── Versions: the text about to be replaced is kept with its author, its date and what they said of it ──
async function keepRevision(db, entry, replacedBy) {
  await db('INSERT INTO faq_revisions (faq_id, question, answer, category, edited_by_tag, written_by_tag, written_at, note, origin) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
    [entry.id, entry.question, entry.answer, entry.category || '', replacedBy || null, entry.text_by_tag || null, entry.text_at || null, entry.text_note || null, entry.text_origin || null]);
  await db(`DELETE FROM faq_revisions WHERE faq_id = ? AND id NOT IN (SELECT id FROM (SELECT id FROM faq_revisions WHERE faq_id = ? ORDER BY id DESC LIMIT ${MAX_REVISIONS}) x)`, [entry.id, entry.id]);
}
// The text now in place: who wrote it, and what they said of it
const signText = (db, id, by, note = null, origin = null) => db('UPDATE faq_entries SET text_by_tag = ?, text_at = NOW(), text_note = ?, text_origin = ? WHERE id = ?', [by ? String(by).slice(0, 100) : null, note, origin, id]);

// ── The draft of a published article: readers keep the published text ──
async function saveDraft(db, entry, fields, by, since) {
  if (entry.status !== 'published') return err('Cet article n\'est pas publié : enregistre-le directement', 409);
  // Someone else kept a draft meanwhile: theirs is not lost
  if ((entry.draft_at ? stamp(entry.draft_at) : 0) !== (since ? stamp(since) : 0)) return err('Le brouillon a changé entre-temps : recharge la page', 409);
  const draft = Object.fromEntries(DRAFT_KEYS.filter(k => fields[k] !== undefined).map(k => [k, fields[k]]));
  await db('UPDATE faq_entries SET draft = ?, draft_at = NOW(), draft_by_tag = ? WHERE id = ?', [JSON.stringify(draft), String(by).slice(0, 100), entry.id]);
  return { ok: true };
}
const dropDraft = (db, id) => db('UPDATE faq_entries SET draft = NULL, draft_at = NULL, draft_by_tag = NULL WHERE id = ?', [id]);
const draftOf = row => parseJsonField(row.draft, null);

// ── What readers looked for in vain ──
// Handled, a search comes back when it fails again; put aside, it stays there
const SEARCH_STATES = ['open', 'done', 'ignored'];
async function searches(db, filter) {
  const rows = await db('SELECT s.*, f.question AS article FROM kb_searches s LEFT JOIN faq_entries f ON f.id = s.faq_id ORDER BY s.misses DESC, s.last_at DESC LIMIT 200');
  if (!rows.length) return [];
  const { LIVE } = require('./knowledgeBase');
  const live = (await db(`SELECT id, question, answer, category, keywords FROM faq_entries WHERE ${LIVE} AND visibility IN ('public', 'members') AND ${filter.sql} ORDER BY id`, filter.params))
    .map(a => ({ id: a.id, question: a.question, title: fold(a.question), text: fold(`${a.question} ${a.answer} ${a.category} ${a.keywords}`) }));
  const mine = new Set((await db(`SELECT id FROM faq_entries WHERE ${filter.sql}`, filter.params)).map(r => r.id));
  return rows.map(r => {
    const again = r.state === 'done' && stamp(r.last_at) > stamp(r.state_at), state = again ? 'open' : r.state;
    const words = state === 'open' ? wordsOf(r.query) : [];
    const hits = words.length ? live.filter(a => words.every(w => a.text.includes(w))) : [];
    const hit = hits.find(a => words.every(w => a.title.includes(w))) || hits[0];
    return { query: r.query, misses: Number(r.misses), last_at: r.last_at, state, again, since: again ? Math.max(0, r.misses - r.state_misses) : null, by: r.state === 'open' ? null : r.state_by_tag || null, at: r.state === 'open' ? null : r.state_at,
      article: r.faq_id && mine.has(r.faq_id) ? { id: r.faq_id, question: r.article } : null, answer: hit ? { id: hit.id, question: hit.question } : null };
  });
}
async function setSearch(db, { query, state, articleId = null }, by) {
  if (typeof query !== 'string' || !SEARCH_STATES.includes(state)) return err('Demande invalide');
  const r = await db('UPDATE kb_searches SET state = ?, state_at = NOW(), state_by_tag = ?, state_misses = misses, faq_id = ? WHERE query = ?', [state, String(by).slice(0, 100), state === 'done' ? articleId : null, query]);
  return r.affectedRows ? { ok: true } : err('Recherche introuvable', 404);
}

// Searches still waiting for an answer, for the number shown beside the base
const openSearches = async db => Number((await db("SELECT COUNT(*) AS n FROM kb_searches WHERE state = 'open' OR (state = 'done' AND last_at > state_at)"))[0].n);

module.exports = { openSearches, DRAFT_KEYS, problemsOf, overview, keepRevision, signText, saveDraft, dropDraft, draftOf, searches, setSearch, cleanNote, wordsOf, fold };

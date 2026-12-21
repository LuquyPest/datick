// v12 (ROADMAP 3.1, conception/v12.md §3.21): who reads which article on the staff side, the
// article's owner and its review, and the validation before publication.
//
// Visibility (faq_entries.visibility): 'public', 'members', 'organization' (and its sub-organisations,
// utils/memberPortal.js), 'staff', 'team' (its members), 'grades' (v12: the holders of one of
// view_grade_ids or of a grade above it, the same hierarchy as the ticket visibility). Founders read all.
//
// Validation (guild_config.kb_approval): when it is on, someone without the « approve_kb »
// permission (founders always have it) does not publish: a new article goes to « review », and a
// change to a published article waits in pending_changes, the published text staying online until
// a validator accepts it. Refusing sends the article back to its author with a comment.
const { parseJsonField } = require('./jsonField');

const PENDING_KEYS = ['question', 'answer', 'category', 'keywords', 'visibility', 'organization_id', 'team_id', 'view_grade_ids', 'lang', 'translation_of', 'active'];
const gradeList = v => { const a = parseJsonField(v, []); return Array.isArray(a) ? a.map(Number).filter(n => Number.isInteger(n) && n > 0) : []; };

// SQL filter of the articles a staff member reads (the KB page, its tree, the global search, the suggestions)
async function staffFilter(req) {
  if (req.userIsFondateur) return { sql: '1=1', params: [] };
  const db = req.guildDb, uid = req.session.user.id;
  const teams = await require('./teams').teamIdsOf(db, uid).catch(() => []);
  const visible = await require('./gradePermissions').getVisibleGradeIds(uid, db).catch(() => []);
  const graded = (await db("SELECT id, view_grade_ids FROM faq_entries WHERE visibility = 'grades'").catch(() => []))
    .filter(a => gradeList(a.view_grade_ids).some(g => visible.includes(g))).map(a => a.id);
  const parts = [teams.length ? "(visibility <> 'team' OR team_id IN (?))" : "visibility <> 'team'", graded.length ? "(visibility <> 'grades' OR id IN (?))" : "visibility <> 'grades'"];
  return { sql: `(${parts.join(' AND ')})`, params: [...(teams.length ? [teams] : []), ...(graded.length ? [graded] : [])] };
}

const canApprove = req => !!(req.userIsFondateur || req.userPermissions?.has('approve_kb'));
async function approvalOn(db) {
  const [c] = await db('SELECT kb_approval FROM guild_config WHERE id = 1').catch(() => []);
  return !!Number(c?.kb_approval);
}

// The grades of a « grades » article: existing ones, 50 at most
async function cleanGrades(db, v) {
  const ids = [...new Set((Array.isArray(v) ? v : []).map(Number).filter(n => Number.isInteger(n) && n > 0))].slice(0, 50);
  if (!ids.length) return { value: [] };
  const found = (await db('SELECT id FROM grades WHERE id IN (?)', [ids])).map(r => r.id);
  return found.length === ids.length ? { value: ids } : { error: 'Grade introuvable' };
}

// Who validates: the founders and the holders of « approve_kb »
async function approvers(db) {
  const rows = await db(`SELECT user_id FROM dashboard_users WHERE role = 'fondateur'
    UNION SELECT ug.user_id FROM user_grades ug JOIN grade_permissions gp ON gp.grade_id = ug.grade_id WHERE gp.permission = 'approve_kb'`).catch(() => []);
  return [...new Set(rows.map(r => String(r.user_id)))];
}
function tell(guildId, ids, title, body) {
  const { sendToUser } = require('./sse');
  for (const uid of [...new Set(ids.filter(Boolean).map(String))]) sendToUser(guildId, uid, 'followed', { ticketId: null, kind: 'kb', title: String(title).slice(0, 120), body: String(body || '').slice(0, 160) });
}

// ── Review reminders (daily): the owner of an article to review, once per review date ──
async function remindReviews(db, guildId) {
  const due = await db(`SELECT id, question, owner_id, review_at FROM faq_entries WHERE review_at IS NOT NULL AND review_at <= CURDATE()
    AND (review_notified_at IS NULL OR review_notified_at < review_at) LIMIT 500`).catch(() => []);
  if (!due.length) return 0;
  const founders = (await db("SELECT user_id FROM dashboard_users WHERE role = 'fondateur'").catch(() => [])).map(r => String(r.user_id));
  for (const a of due) {
    tell(guildId, a.owner_id ? [a.owner_id] : founders, `Article à relire : ${a.question}`, 'Base de connaissances → Marquer comme relu');
    await db('UPDATE faq_entries SET review_notified_at = NOW() WHERE id = ?', [a.id]);
  }
  return due.length;
}
async function runReviewReminders() {
  const { getActiveGuilds } = require('./guildScan');
  const { getTenantDb } = require('./tenantDb');
  for (const { guild_id } of await getActiveGuilds().catch(() => [])) {
    await remindReviews(getTenantDb(guild_id), guild_id).catch(err => console.error(`relectures KB [${guild_id}]`, err.message));
  }
}

module.exports = { PENDING_KEYS, gradeList, staffFilter, canApprove, approvalOn, cleanGrades, approvers, tell, remindReviews, runReviewReminders };

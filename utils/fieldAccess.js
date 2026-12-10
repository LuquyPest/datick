// v12 (ROADMAP 2.6): who may see and change each custom ticket field, and who may open each file
// kept on the server (attachments of e-mails and of the member space, utils/emailAttachments.js).
//
// Field (ticket_fields.view_access / edit_access): 'all' (the staff who sees the ticket, as before),
// 'grades' (holders of one of view_grade_ids / edit_grade_ids or of a grade above it, the same
// hierarchy as the ticket visibility) or 'founders'. Changing a field also needs to see it.
// File (email_attachments.access): 'all' (as before: staff and requester), 'staff' (not the
// requester nor guests), 'grades' (access_grade_ids) or 'founders'.
//
// A viewer is { founder: true } (sees everything), { founder: false, grades: [visible grade ids] }
// (a staff member, or an API key without the « read_restricted » permission: grades = []), or
// { member: true } (requester in the member space). Nothing set: everything stays as before.
const { getVisibleGradeIds } = require('./gradePermissions');
const { parseJsonField } = require('./jsonField');

const FIELD_ACCESS = ['all', 'grades', 'founders'];
const FILE_ACCESS = ['all', 'staff', 'grades', 'founders'];
const MAX_GRADES = 50;

const FOUNDER = Object.freeze({ founder: true, grades: [] });
const NOBODY = Object.freeze({ founder: false, grades: [] });
const MEMBER = Object.freeze({ member: true, founder: false, grades: [] });

const gradeList = v => { const a = parseJsonField(v, []); return Array.isArray(a) ? a.map(Number).filter(n => Number.isInteger(n) && n > 0) : []; };

// The signed-in dashboard user of req (once per request)
async function viewerOfReq(req) {
  if (req.fieldViewer) return req.fieldViewer;
  req.fieldViewer = req.userIsFondateur ? FOUNDER
    : { founder: false, grades: await getVisibleGradeIds(req.session.user.id, req.guildDb).catch(() => []) };
  return req.fieldViewer;
}

// An API key (routes/apiV1.js sets req.apiKey): full access only with « read_restricted »
const viewerOfKey = apiKey => (apiKey?.permissions?.has?.('read_restricted') ? FOUNDER : NOBODY);

// A Discord user (slash command): their dashboard account in the space, if any
async function viewerOfUser(db, userId) {
  const [u] = await db('SELECT role FROM dashboard_users WHERE user_id = ?', [String(userId)]).catch(() => []);
  if (u?.role === 'fondateur') return FOUNDER;
  if (u?.role !== 'support') return NOBODY;
  return { founder: false, grades: await getVisibleGradeIds(String(userId), db).catch(() => []) };
}

function allowed(access, gradeIds, viewer) {
  if (viewer.founder) return true;
  if (viewer.member) return !access || access === 'all';
  if (access === 'founders') return false;
  if (access === 'grades') return gradeList(gradeIds).some(id => viewer.grades.includes(id));
  return true; // 'all', 'staff'
}

const canSeeField = (f, viewer) => allowed(f.view_access, f.view_grade_ids, viewer);
const canEditField = (f, viewer) => canSeeField(f, viewer) && allowed(f.edit_access, f.edit_grade_ids, viewer);
const canSeeFile = (row, viewer) => allowed(row.access, row.access_grade_ids, viewer);
const restricted = f => (f.view_access || 'all') !== 'all';

// All the fields (active or not) with their rules: { visible: Set(ids), editable: Set(ids), hidden: [ids], hiddenVars: [variables] }
async function fieldRights(db, viewer) {
  const rows = await db('SELECT id, label, var_name, view_access, view_grade_ids, edit_access, edit_grade_ids FROM ticket_fields').catch(() => []);
  const { fieldVar } = require('./ticketFields');
  const out = { visible: new Set(), editable: new Set(), hidden: [], hiddenVars: [] };
  for (const f of rows) {
    if (!canSeeField(f, viewer)) { out.hidden.push(f.id); out.hiddenVars.push(fieldVar(f)); continue; }
    out.visible.add(f.id);
    if (canEditField(f, viewer)) out.editable.add(f.id);
  }
  return out;
}

// Input of the settings page: { view_access, view_grade_ids, edit_access, edit_grade_ids } → columns
async function cleanFieldAccess(db, body) {
  const out = {};
  for (const k of ['view', 'edit']) {
    if (body[`${k}_access`] !== undefined) {
      if (!FIELD_ACCESS.includes(body[`${k}_access`])) return { error: 'Accès au champ invalide' };
      out[`${k}_access`] = body[`${k}_access`];
    }
    if (body[`${k}_grade_ids`] !== undefined) {
      const ids = await checkGrades(db, body[`${k}_grade_ids`]);
      if (ids.error) return ids;
      out[`${k}_grade_ids`] = ids.value.length ? JSON.stringify(ids.value) : null;
    }
  }
  return { value: out };
}

// [ids] of existing grades → { value } or { error }
async function checkGrades(db, raw) {
  if (raw === null) return { value: [] };
  if (!Array.isArray(raw) || raw.length > MAX_GRADES || raw.some(x => !Number.isInteger(x) || x <= 0)) return { error: 'Grades invalides' };
  const ids = [...new Set(raw)];
  if (!ids.length) return { value: [] };
  const found = await db('SELECT id FROM grades WHERE id IN (?)', [ids]);
  if (found.length !== ids.length) return { error: 'Grade inconnu' };
  return { value: ids };
}

const fieldAccessOut = f => ({
  view_access: f.view_access || 'all', view_grade_ids: gradeList(f.view_grade_ids),
  edit_access: f.edit_access || 'all', edit_grade_ids: gradeList(f.edit_grade_ids),
});

// The files of a ticket as req's viewer gets them: the hidden ones are only marked as restricted
// (their message already names them), without name, size or type
function shapeFiles(rows, viewer, { canRestrict = false } = {}) {
  return rows.map(r => {
    const { access_grade_ids: g, ...rest } = r;
    if (!canSeeFile(r, viewer)) return { id: r.id, note_id: r.note_id, restricted: true };
    return { ...rest, access: r.access || 'all', access_grade_ids: gradeList(g), ...(canRestrict ? { can_restrict: true } : {}) };
  });
}

module.exports = {
  FIELD_ACCESS, FILE_ACCESS, FOUNDER, NOBODY, MEMBER,
  viewerOfReq, viewerOfKey, viewerOfUser,
  canSeeField, canEditField, canSeeFile, restricted, fieldRights,
  cleanFieldAccess, checkGrades, fieldAccessOut, gradeList, shapeFiles,
};

// v20: what an action on several tickets would do, before it is done: the tickets that would change, and
// those left aside with the reason. Read only; the action itself (web/routes/tickets/bulk.js) checks
// every ticket again.
//   → { ready: [{ id, subject, owner, text?, actions? }], ignored: [{ id, subject, owner, reason }], hidden } or { error }
const PLAN = require('./macroPlan');

const CLOSED = 'Ticket fermé', OPEN = 'Ticket déjà ouvert';

async function bulkPreview({ db, tm, client, ids, vis, action, value, actor, viewer, can, template, assignable }) {
  const rows = await db(`SELECT * FROM tickets WHERE id IN (?) AND ${vis.sql}`, [ids, ...vis.params]);
  const by = new Map(rows.map(t => [t.id, t])), tickets = ids.filter(id => by.has(id)).map(id => by.get(id));
  const ready = [], ignored = [];
  const out = { ready, ignored, hidden: ids.length - tickets.length };
  if (!tickets.length) return out;
  const found = tickets.map(t => t.id);
  const holding = async (sql, params) => new Set((await db(sql, params)).map(r => r.ticket_id));

  let judge;
  if (action === 'priority') judge = t => (t.priority === value ? 'Déjà à cette priorité' : null);
  else if (action === 'close') judge = t => (t.status !== 'open' ? 'Ticket déjà fermé' : null);
  else if (action === 'reopen') judge = t => (t.status === 'open' ? OPEN : t.merged_into ? `Fusionné dans le ticket #${t.merged_into}` : null);
  else if (action === 'stage') {
    const cfg = await require('./workflow').settings(db);
    judge = t => (t.status === 'open' && (t.stage || 'open') === value ? 'Déjà à ce statut' : PLAN.stageRefusal({ db, tm, ticket: t, stage: value, can, cfg }));
  } else if (action === 'add_tag' || action === 'remove_tag') {
    const [tag] = await db('SELECT id FROM ticket_tags WHERE id = ?', [parseInt(value) || 0]);
    if (!tag) return { error: 'Tag introuvable' };
    const has = await holding('SELECT ticket_id FROM ticket_tag_assignments WHERE ticket_id IN (?) AND tag_id = ?', [found, tag.id]);
    judge = t => (action === 'add_tag' ? (has.has(t.id) ? 'A déjà ce tag' : null) : has.has(t.id) ? null : 'N\'a pas ce tag');
  } else if (action === 'assign') {
    const has = await holding('SELECT ticket_id FROM ticket_assignees WHERE ticket_id IN (?) AND user_id = ?', [found, String(value)]);
    judge = async t => (t.status !== 'open' ? CLOSED : has.has(t.id) ? 'Déjà attribué à cette personne' : !(await assignable(t)) ? 'Cette personne ne peut pas voir ce ticket' : null);
  } else if (action === 'team') {
    const id = parseInt(value) || null;
    if (id && !(await require('./teams').teamOf(db, id))) return { error: 'Équipe introuvable' };
    const { CONFIDENTIAL } = require('./gradePermissions');
    judge = t => (t.status !== 'open' ? CLOSED : (t.team_id || null) === id ? 'Déjà dans cette équipe' : id && t.visibility_grade_id === CONFIDENTIAL ? 'Un ticket confidentiel ne va pas dans une équipe' : null);
  } else if (action === 'snooze') judge = t => (t.status !== 'open' ? CLOSED : null);
  else if (action === 'merge') {
    const open = tickets.filter(t => t.status === 'open'), into = Math.max(...open.map(t => t.id));
    if (open.length < 2) return { error: 'Choisis au moins deux tickets ouverts' };
    if (new Set(open.map(t => t.owner_id)).size > 1) return { error: 'Les tickets doivent appartenir au même demandeur' };
    out.into = into;
    judge = t => (t.status !== 'open' ? CLOSED : null);
  } else if (action === 'send_template') judge = t => (t.status !== 'open' ? CLOSED : null);

  for (const t of tickets) {
    const line = { id: t.id, subject: t.subject, owner: t.owner_tag };
    let reason = await judge(t);
    if (!reason && action === 'send_template') {
      const plan = await PLAN.planTemplate({ db, tm, client, ticket: t, template, actor, viewer, can });
      if (plan.tooLong) reason = `Trop long une fois rempli (${PLAN.MAX_TEXT} caractères au plus)`;
      else Object.assign(line, { text: plan.text, actions: plan.actions });
    }
    if (reason) ignored.push({ ...line, reason }); else ready.push(line);
  }
  return out;
}

module.exports = { bulkPreview };

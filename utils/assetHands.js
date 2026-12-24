// Handing over and giving back an element of the inventory in one go (v15.3), from its page or from the
// list, on one or several of them:
// - with a date of return: a loan (utils/assetLoans.js), for a contact or a member of the staff;
// - without: the contact becomes the owner of the element, which goes in use.
// Giving back ends the loan in progress; without one, the element has no owner any more. It goes back
// in stock, or to maintenance.
const A = require('./assets');
const Loans = require('./assetLoans');

const MAX_BULK = 500;
const loanOut = async (db, id) => (await db('SELECT id FROM asset_loans WHERE asset_id = ? AND out_at IS NOT NULL AND returned_at IS NULL AND cancelled_at IS NULL ORDER BY id LIMIT 1', [id]))[0] || null;

async function handOver(db, id, input = {}, actor) {
  if (input.dueOn) return Loans.create(db, id, { contactId: input.contactId, staffId: input.staffId, dueOn: input.dueOn, note: input.note, handOver: true }, actor);
  const [a] = await db('SELECT id, status FROM assets WHERE id = ?', [id]);
  if (!a) return { error: 'Élément introuvable', status: 404 };
  if (['maintenance', 'retired'].includes(a.status)) return { error: 'Cet élément est en maintenance ou retiré', status: 409 };
  if (!Number(input.contactId)) return { error: input.staffId ? 'Pour un membre de l\'équipe, donne une date de retour' : 'Choisis la personne' };
  if (await loanOut(db, id)) return { error: 'Cet élément est prêté : enregistre d\'abord son retour', status: 409 };
  return A.updateAsset(db, id, { ownerContactId: Number(input.contactId), status: 'in_use' }, actor);
}
async function takeBack(db, id, input = {}, actor) {
  const [a] = await db('SELECT id, status, owner_contact_id FROM assets WHERE id = ?', [id]);
  if (!a) return { error: 'Élément introuvable', status: 404 };
  const loan = await loanOut(db, id);
  if (loan) return Loans.giveBack(db, loan.id, input, actor);
  if (!a.owner_contact_id) return { error: 'Personne n\'a cet élément', status: 409 };
  // v19.4: given up while it is being repaired: the repair goes on
  const repaired = a.status === 'maintenance' && (await db('SELECT 1 FROM asset_repairs WHERE asset_id = ? AND returned_on IS NULL', [id])).length > 0;
  return A.updateAsset(db, id, { ownerContactId: null, ...(a.status === 'retired' || repaired ? {} : { status: input.maintenance ? 'maintenance' : 'in_stock' }) }, actor);
}

// Several elements: { ids, action: status | location | person | return | repair | retire | organization | warranty, value } → { done, errors: [{ id, name, error }] }
async function bulk(db, { ids, action, value } = {}, actor) {
  const list = [...new Set((Array.isArray(ids) ? ids : []).map(Number).filter(n => Number.isInteger(n) && n > 0))];
  if (!list.length) return { error: 'Choisis au moins un élément' };
  if (list.length > MAX_BULK) return { error: `${MAX_BULK} éléments au plus à la fois` };
  if (action === 'status' && !A.STATUSES.includes(value)) return { error: 'Statut invalide' };
  if (action === 'location' && typeof value !== 'string') return { error: 'Lieu invalide' };
  // v19.4: utils/assetLife.js
  const Life = require('./assetLife'), v = value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  if (action === 'organization' && value && !(await db('SELECT 1 FROM organizations WHERE id = ?', [Number(value) || 0])).length) return { error: 'Organisation introuvable' };
  const actions = { repair: id => Life.startRepair(db, id, v, actor), retire: id => Life.retire(db, id, v, actor), organization: id => A.updateAsset(db, id, { ownerOrgId: Number(value) || null }, actor), warranty: id => A.updateAsset(db, id, { warrantyEndsOn: value || null }, actor),
    status: id => A.updateAsset(db, id, { status: value }, actor), location: id => A.updateAsset(db, id, { location: value }, actor), person: id => handOver(db, id, { contactId: value }, actor), return: id => takeBack(db, id, {}, actor) };
  const run = typeof action === 'string' && Object.hasOwn(actions, action) ? actions[action] : null;
  if (typeof run !== 'function') return { error: 'Action inconnue' };
  const names = new Map((await db('SELECT id, name FROM assets WHERE id IN (?)', [list])).map(a => [a.id, a.name]));
  const out = { done: 0, errors: [] };
  for (const id of list) {
    const r = await run(id);
    if (r.error) out.errors.push({ id, name: names.get(id) || `#${id}`, error: r.error }); else out.done++;
  }
  return out;
}

// Who has these elements: { [assetId]: { person, dueOn, late } } — the loans in progress
async function loansOf(db, ids) {
  if (!ids.length) return {};
  const rows = await db(`SELECT l.asset_id, l.due_on, l.due_on < CURDATE() AS late, c.display_name, u.username FROM asset_loans l LEFT JOIN contacts c ON c.id = l.contact_id LEFT JOIN dashboard_users u ON u.user_id = l.staff_id
    WHERE l.asset_id IN (?) AND l.out_at IS NOT NULL AND l.returned_at IS NULL AND l.cancelled_at IS NULL`, [ids]);
  const ymd = d => (d instanceof Date ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` : String(d).slice(0, 10));
  return Object.fromEntries(rows.map(l => [l.asset_id, { person: l.display_name || l.username || null, dueOn: ymd(l.due_on), late: !!Number(l.late) }]));
}

module.exports = { MAX_BULK, handOver, takeBack, bulk, loansOf };

// The life of an element of the inventory (v19.4, conception/v19-parc.md): its repairs, and the day it
// leaves for good.
// - A repair says what is wrong, who repairs it, when it should be back and what it cost. While it lasts
//   the element is in maintenance; its owner stays its owner.
// - Leaving the inventory keeps the element and its history: why and when, its bookings cancelled, its
//   owner and the licence seats it used given back. An element on loan is given back first.
const { today, realDate } = require('./assetLoans');

const REASONS = ['worn', 'broken', 'sold', 'given', 'recycled', 'returned', 'lost', 'stolen', 'other'];
const OUTCOMES = ['fixed', 'unfixed'];
const ymd = d => (d instanceof Date ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` : d ? String(d).slice(0, 10) : null);
const str = (v, max) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');
const who = actor => String(actor?.username || actor?.tag || 'Système').slice(0, 100);
const assets = () => require('./assets');
const shape = r => ({ id: r.id, reason: r.reason, provider: r.provider || '', reference: r.reference || '', ticketId: r.ticket_id || null, sentOn: ymd(r.sent_on), expectedOn: ymd(r.expected_on), returnedOn: ymd(r.returned_on),
  outcome: r.outcome || null, cost: r.cost == null ? null : Number(r.cost), note: r.note || '', by: r.actor_tag, late: !r.returned_on && !!r.expected_on && ymd(r.expected_on) < today() });

// Everything at once, or nothing: a refusal undoes what was written before it
async function together(db, id, run) {
  try {
    return await db.transaction(async q => {
      const [a] = await q('SELECT * FROM assets WHERE id = ? FOR UPDATE', [Number(id) || 0]);
      const r = a ? await run(q, a) : { error: 'Élément introuvable', status: 404 };
      if (r.error) throw Object.assign(new Error(r.error), { refused: r });
      return r;
    });
  } catch (err) { if (err.refused) return err.refused; throw err; }
}
const loanOut = async (q, id) => (await q('SELECT id FROM asset_loans WHERE asset_id = ? AND out_at IS NOT NULL AND returned_at IS NULL AND cancelled_at IS NULL LIMIT 1', [id])).length > 0;
const openRepair = async (q, id) => (await q('SELECT * FROM asset_repairs WHERE asset_id = ? AND returned_on IS NULL ORDER BY id DESC LIMIT 1', [id]))[0] || null;
function costOf(v) {
  if (v === undefined || v === null || v === '') return { value: null };
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 && n <= 1e9 ? { value: n } : { error: 'Coût invalide' };
}

// input: { reason, provider, reference, expectedOn, ticketId }
const startRepair = (db, id, input = {}, actor) => together(db, id, async (q, a) => {
  const reason = str(input.reason, 300), expected = input.expectedOn || null;
  if (!reason) return { error: 'Dis ce qui est en panne' };
  if (expected && (!realDate(expected) || expected < today())) return { error: 'Retour prévu : une date à venir' };
  if (a.status === 'retired') return { error: 'Cet élément est sorti du parc', status: 409 };
  if (await loanOut(q, a.id)) return { error: 'Cet élément est prêté : enregistre d\'abord son retour', status: 409 };
  if (await openRepair(q, a.id)) return { error: 'Cet élément est déjà en réparation', status: 409 };
  const ticketId = Number(input.ticketId) || null;
  await q('INSERT INTO asset_repairs (asset_id, reason, provider, reference, ticket_id, sent_on, expected_on, actor_tag) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    [a.id, reason, str(input.provider, 120) || null, str(input.reference, 100) || null, ticketId, today(), expected, who(actor)]);
  if (a.status === 'maintenance') await assets().history(q, a.id, actor, { réparation: reason }); // it was there already: what is wrong is now said
  else await assets().updateAsset(q, a.id, { status: 'maintenance' }, actor, { note: { réparation: reason } });
  return { ok: true };
});
// input: { outcome: fixed | unfixed, cost, note, retire }. Back in use when someone has it, else in stock;
// what cannot be repaired stays in maintenance, or leaves the inventory
const endRepair = (db, id, input = {}, actor) => together(db, id, async (q, a) => {
  if (!OUTCOMES.includes(input.outcome)) return { error: 'Dis si c\'est réparé' };
  if (a.status !== 'maintenance') return { error: 'Cet élément n\'est pas en maintenance', status: 409 };
  const cost = costOf(input.cost), note = str(input.note, 500) || null;
  if (cost.error) return cost;
  const r = await openRepair(q, a.id);
  if (r) await q('UPDATE asset_repairs SET returned_on = ?, outcome = ?, cost = ?, note = ? WHERE id = ?', [today(), input.outcome, cost.value, note, r.id]);
  else if (cost.value !== null || note) { // put in maintenance by its status alone: what is known of it is kept
    await q('INSERT INTO asset_repairs (asset_id, reason, sent_on, returned_on, outcome, cost, note, actor_tag) VALUES (?, ?, ?, ?, ?, ?, ?, ?)', [a.id, note || '—', ymd(a.status_since) || today(), today(), input.outcome, cost.value, note, who(actor)]);
  }
  const said = { réparation: input.outcome === 'fixed' ? 'fixed' : 'unfixed' };
  if (input.outcome === 'fixed') await assets().updateAsset(q, a.id, { status: a.owner_contact_id ? 'in_use' : 'in_stock' }, actor, { note: said });
  else await assets().history(q, a.id, actor, said);
  return input.outcome === 'unfixed' && input.retire ? leave(q, { ...a }, { reason: 'broken', note: input.note }, actor) : { ok: true };
});

// ── Leaving the inventory ──
async function leave(q, a, input, actor) {
  const reason = input.reason, on = input.on || today();
  if (!REASONS.includes(reason)) return { error: 'Choisis pourquoi il sort du parc' };
  if (!realDate(on) || on > today()) return { error: 'La date de sortie est déjà passée, ou aujourd\'hui' };
  if (a.status === 'retired') return { error: 'Cet élément est déjà sorti du parc', status: 409 };
  if (await loanOut(q, a.id)) return { error: 'Cet élément est prêté : enregistre d\'abord son retour', status: 409 };
  await q('UPDATE asset_loans SET cancelled_at = NOW() WHERE asset_id = ? AND out_at IS NULL AND returned_at IS NULL AND cancelled_at IS NULL', [a.id]);
  for (const s of await q("SELECT id, licence_id FROM asset_assignments WHERE kind = 'asset' AND ref = ?", [String(a.id)])) await require('./assetLifecycle').unassign(q, s.licence_id, s.id, actor);
  await assets().updateAsset(q, a.id, { status: 'retired', ownerContactId: null }, actor, { note: { sortie: reason } });
  await q('UPDATE assets SET retired_on = ?, retired_reason = ?, retired_note = ? WHERE id = ?', [on, reason, str(input.note, 300) || null, a.id]);
  return { ok: true };
}
// input: { reason, on, note }
const retire = (db, id, input = {}, actor) => together(db, id, (q, a) => leave(q, a, input || {}, actor));
// What leaving will do, said before: → { loan, booked, licences, dependents }
async function retirePreview(db, id) {
  const [a] = await db('SELECT id FROM assets WHERE id = ?', [id]);
  if (!a) return null;
  const [{ n }] = await db('SELECT COUNT(*) AS n FROM asset_loans WHERE asset_id = ? AND out_at IS NULL AND returned_at IS NULL AND cancelled_at IS NULL', [id]);
  const dependents = await db("SELECT DISTINCT b.id, b.name FROM asset_relations r JOIN assets b ON b.id = r.from_id WHERE r.to_id = ? AND b.status <> 'retired' ORDER BY b.name LIMIT 50", [id]);
  return { loan: await loanOut(db, id), booked: Number(n), licences: await licencesOf(db, id), dependents: dependents.map(d => ({ id: d.id, name: d.name })) };
}

// ── What the page of the element shows ──
const licencesOf = async (db, id) => (await db("SELECT s.id AS seat, a.id, a.name, a.licence_expires_on FROM asset_assignments s JOIN assets a ON a.id = s.licence_id WHERE s.kind = 'asset' AND s.ref = ? ORDER BY a.name LIMIT 100", [String(id)]))
  .map(l => ({ id: l.id, name: l.name, seatId: l.seat, expiresOn: ymd(l.licence_expires_on) }));
async function ofAsset(db, a) {
  const repairs = (await db('SELECT * FROM asset_repairs WHERE asset_id = ? ORDER BY id DESC LIMIT 50', [a.id])).map(shape);
  const [own] = a.owner_contact_id ? await db("SELECT MAX(created_at) AS at FROM asset_history WHERE asset_id = ? AND JSON_VALUE(changes, '$.contact') = ?", [a.id, String(a.owner_contact_id)]) : [];
  return { repairs, repair: repairs.find(r => !r.returnedOn) || null, licences: await licencesOf(db, a.id), ownerSince: own?.at || null };
}

module.exports = { REASONS, OUTCOMES, startRepair, endRepair, retire, retirePreview, ofAsset };

// Consumables of the inventory (v14.8): toner, cables, mice… A stock that goes in and out, each move
// with who, why and for which ticket. The stock never goes below zero, even with two people at once.
// At its threshold the founders are warned, once until it is filled again.
const { recordEvent } = require('./audit');

const MAX = 2000, MAX_STOCK = 1000000;
const str = (v, max) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');
const int = (v, min) => { const n = v === '' || v === null ? NaN : Number(v); return Number.isInteger(n) && n >= min && n <= MAX_STOCK ? n : null; };
const shape = c => ({ id: c.id, name: c.name, reference: c.reference || '', location: c.location || '', stock: Number(c.stock), alertAt: c.alert_at == null ? null : Number(c.alert_at), notes: c.notes || '',
  low: c.alert_at != null && Number(c.stock) <= Number(c.alert_at), updatedAt: c.updated_at });

async function list(db) { return (await db('SELECT * FROM consumables ORDER BY name, id')).map(shape); }
async function get(db, id) { const [c] = await db('SELECT * FROM consumables WHERE id = ?', [id]); return c ? shape(c) : null; }
async function moves(db, id) {
  return (await db('SELECT * FROM consumable_moves WHERE consumable_id = ? ORDER BY id DESC LIMIT 100', [id]))
    .map(m => ({ id: m.id, delta: Number(m.delta), stock: Number(m.stock_after), reason: m.reason || '', ticketId: m.ticket_id || null, by: m.actor_tag, at: m.created_at }));
}
async function save(db, guildId, id, input = {}, actor) {
  const name = str(input.name, 120);
  if (!name) return { error: 'Nom du consommable requis' };
  const alertAt = input.alertAt === undefined || input.alertAt === null || input.alertAt === '' ? null : int(input.alertAt, 0);
  if (alertAt === null && input.alertAt !== undefined && input.alertAt !== null && input.alertAt !== '') return { error: 'Seuil d\'alerte : un nombre entier' };
  const vals = [name, str(input.reference, 100) || null, str(input.location, 200) || null, alertAt, typeof input.notes === 'string' ? input.notes.slice(0, 2000) || null : null];
  if (id) {
    const r = await db('UPDATE consumables SET name = ?, reference = ?, location = ?, alert_at = ?, notes = ? WHERE id = ?', [...vals, id]);
    if (!r.affectedRows) return { error: 'Consommable introuvable', status: 404 };
    await check(db, guildId, id);
    return { ok: true, id };
  }
  const stock = input.stock === undefined || input.stock === '' ? 0 : int(input.stock, 0);
  if (stock === null) return { error: 'Stock : un nombre entier' };
  const [{ n }] = await db('SELECT COUNT(*) AS n FROM consumables');
  if (Number(n) >= MAX) return { error: `${MAX} consommables au plus` };
  const newId = (await db('INSERT INTO consumables (name, reference, location, alert_at, notes, stock) VALUES (?, ?, ?, ?, ?, ?)', [...vals, stock])).insertId;
  if (stock) await note(db, newId, stock, stock, 'Stock de départ', null, actor);
  await check(db, guildId, newId);
  return { ok: true, id: newId };
}
const note = (db, id, delta, after, reason, ticketId, actor) => db('INSERT INTO consumable_moves (consumable_id, delta, stock_after, reason, ticket_id, actor_tag) VALUES (?, ?, ?, ?, ?, ?)',
  [id, delta, after, reason || null, ticketId, String(actor?.username || actor?.tag || 'Système').slice(0, 100)]);

// delta: +5 received, -1 given out
async function move(db, guildId, id, { delta, reason, ticketId } = {}, actor) {
  const d = Number(delta);
  if (!Number.isInteger(d) || !d || Math.abs(d) > MAX_STOCK) return { error: 'Quantité : un nombre entier' };
  const [c] = await db('SELECT id FROM consumables WHERE id = ?', [id]);
  if (!c) return { error: 'Consommable introuvable', status: 404 };
  // The condition is in the write itself: two people taking the last one cannot both have it.
  // LAST_INSERT_ID gives back the stock this very write left, for the history.
  const r = await db('UPDATE consumables SET stock = LAST_INSERT_ID(stock + ?) WHERE id = ? AND stock + ? BETWEEN 0 AND ?', [d, id, d, MAX_STOCK]);
  if (!r.affectedRows) return { error: d < 0 ? 'Pas assez en stock' : 'Stock trop grand', status: 409 };
  await note(db, id, d, Number(r.insertId), str(reason, 200), ticketId || null, actor);
  await check(db, guildId, id);
  return { ok: true };
}
async function remove(db, id) {
  const r = await db('DELETE FROM consumables WHERE id = ?', [id]);
  return r.affectedRows ? { ok: true } : { error: 'Consommable introuvable', status: 404 };
}

// Warns when the threshold is reached, once; filled again, the next time warns again
async function check(db, guildId, id) {
  await db('UPDATE consumables SET alerted = 0 WHERE id = ? AND alerted = 1 AND (alert_at IS NULL OR stock > alert_at)', [id]);
  const r = await db('UPDATE consumables SET alerted = 1 WHERE id = ? AND alerted = 0 AND alert_at IS NOT NULL AND stock <= alert_at', [id]);
  if (!r.affectedRows) return;
  const c = await get(db, id);
  const founders = (await db("SELECT user_id FROM dashboard_users WHERE role = 'fondateur'").catch(() => [])).map(x => String(x.user_id));
  const title = `Stock bas : ${c.name}`.slice(0, 120), body = `Il en reste ${c.stock} (seuil : ${c.alertAt})${c.reference ? ` · ${c.reference}` : ''}`;
  for (const uid of founders) require('./sse').sendToUser(guildId, uid, 'followed', { ticketId: null, kind: 'asset', title, body });
  await recordEvent(db, { actor: { id: 'system', tag: 'Parc', username: 'Parc', source: 'system' }, action: 'consumable_low', targetType: 'consumable', targetId: id, details: { name: c.name, stock: c.stock, alertAt: c.alertAt } });
  require('./assetLifecycle').mailFounders(guildId, founders, title, body).catch(() => null);
}

module.exports = { list, get, moves, save, move, remove };

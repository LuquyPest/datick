// Tags of a space: how many tickets carry them, what else names them, and putting two together
// (v16.5, conception/v17.md). A merge moves everything that names the first tag to the second, in
// one transaction, then deletes the first.
const { parseJsonField } = require('./jsonField');

const err = (message, status = 400) => Object.assign(new Error(message), { status });

// Every place where a rule, a version of it, a running flow or a macro names the tag: an action
// { type: 'tagAdd' | 'tagRemove', value }, a condition { field: 'tag' | 'eventTag', values }, « tagId »
// of a macro, « tag_id » of a rule by subject. → { value, found }
function replaceIn(node, from, into) {
  let found = 0;
  const is = v => Number(v) === from && v !== null && v !== '' && typeof v !== 'boolean';
  const walk = x => {
    if (Array.isArray(x)) return x.map(walk);
    if (!x || typeof x !== 'object') return x;
    const out = Object.fromEntries(Object.entries(x).map(([k, v]) => [k, walk(v)]));
    if (['tagAdd', 'tagRemove'].includes(out.type) && is(out.value)) { out.value = into; found++; }
    if (['tag', 'eventTag'].includes(out.field) && Array.isArray(out.values) && out.values.some(is)) { out.values = [...new Set(out.values.map(v => (is(v) ? into : Number(v))))]; found++; }
    for (const k of ['tagId', 'tag_id']) if (is(out[k])) { out[k] = into; found++; }
    return out;
  };
  return { value: walk(node), found };
}
const RULE_JSON = ['conditions', 'actions', 'else_actions', 'draft', 'legacy'];
const read = v => parseJsonField(v, null);
const names = (v, id) => replaceIn(read(v), id, id).found > 0;

const groupsOf = async (db, id) => (await db('SELECT r.id, r.name FROM access_role_tags t JOIN access_roles r ON r.id = t.role_id WHERE t.tag_id = ? ORDER BY r.name', [id]));

async function tagOf(db, id) {
  const [t] = await db('SELECT id, name, color, created_at FROM ticket_tags WHERE id = ?', [Number(id) || 0]);
  if (!t) throw err('Tag introuvable', 404);
  return t;
}

// Tickets carrying each tag; those of the bin do not count
async function counts(db) {
  const rows = await db(`SELECT a.tag_id, COUNT(*) AS n, SUM(t.status = 'open') AS open, MAX(t.created_at) AS last_at
    FROM ticket_tag_assignments a JOIN tickets t ON t.id = a.ticket_id WHERE t.deleted_at IS NULL GROUP BY a.tag_id`);
  return new Map(rows.map(r => [Number(r.tag_id), { tickets: Number(r.n), open: Number(r.open), lastAt: r.last_at }]));
}

// What names the tag, for its page and before a deletion or a merge
async function usage(db, id) {
  const [rules, macros, teams, addresses, views, groups] = await Promise.all([
    db(`SELECT id, name, ${RULE_JSON.join(', ')} FROM ticket_rules ORDER BY position, id`),
    db("SELECT id, name, actions FROM reply_templates WHERE actions IS NOT NULL AND scope = 'shared' ORDER BY name"),
    db('SELECT id, name, tag_ids FROM teams ORDER BY name'),
    db('SELECT id, address AS name FROM email_addresses WHERE tag_id = ? ORDER BY address', [id]),
    db('SELECT filters FROM ticket_views'),
    groupsOf(db, id),
  ]);
  const light = l => l.map(x => ({ id: x.id, name: x.name }));
  return {
    rules: light(rules.filter(r => RULE_JSON.some(c => names(r[c], id)))),
    macros: light(macros.filter(m => names(m.actions, id))),
    teams: light(teams.filter(t => (read(t.tag_ids) || []).map(Number).includes(id))),
    addresses: light(addresses), groups: light(groups),
    // Views belong to people: their number only
    views: views.filter(v => Number(read(v.filters)?.tag) === id).length,
  };
}

// A tag attached to groups hides its tickets from the others. Two tags that do not open to the same
// groups are not put together: tickets would be shown to, or taken from, people without anyone deciding it
async function checkMerge(db, fromId, intoId) {
  const from = await tagOf(db, fromId), into = await tagOf(db, intoId);
  if (from.id === into.id) throw err('Choisis un autre tag');
  const [a, b] = await Promise.all([groupsOf(db, from.id), groupsOf(db, into.id)]);
  if (a.map(g => g.id).sort().join() !== b.map(g => g.id).sort().join()) {
    throw err('Ces deux tags ne réservent pas leurs tickets aux mêmes groupes : donne-leur d\'abord les mêmes groupes (Réglages → Groupes d\'accès)', 409);
  }
  return { from, into };
}

async function mergePreview(db, fromId, intoId) {
  const { from, into } = await checkMerge(db, fromId, intoId);
  const [n] = await db(`SELECT COUNT(*) AS tickets, COALESCE(SUM(EXISTS (SELECT 1 FROM ticket_tag_assignments b WHERE b.ticket_id = a.ticket_id AND b.tag_id = ?)), 0) AS both_tags
    FROM ticket_tag_assignments a WHERE a.tag_id = ?`, [into.id, from.id]);
  const u = await usage(db, from.id);
  return { from, into, tickets: Number(n.tickets), both: Number(n.both_tags), rules: u.rules.length, macros: u.macros.length, teams: u.teams.length, addresses: u.addresses.length, views: u.views };
}

async function merge(db, fromId, intoId) {
  return db.transaction(async q => {
    // Both rows held until the end: no ticket takes the first tag in the meantime
    await q('SELECT id FROM ticket_tags WHERE id IN (?) ORDER BY id FOR UPDATE', [[Number(fromId) || 0, Number(intoId) || 0]]);
    const { from, into } = await checkMerge(q, fromId, intoId);
    const [{ n }] = await q('SELECT COUNT(*) AS n FROM ticket_tag_assignments WHERE tag_id = ?', [from.id]);
    await q('INSERT IGNORE INTO ticket_tag_assignments (ticket_id, tag_id) SELECT ticket_id, ? FROM ticket_tag_assignments WHERE tag_id = ?', [into.id, from.id]);
    const rewrite = async (table, columns, where = '') => {
      let changed = 0;
      for (const row of await q(`SELECT id, ${columns.join(', ')} FROM ${table} ${where}`)) {
        const sets = [], params = [];
        for (const c of columns) {
          const r = replaceIn(read(row[c]), from.id, into.id);
          if (r.found) { sets.push(`${c} = ?`); params.push(JSON.stringify(r.value)); }
        }
        if (sets.length) { await q(`UPDATE ${table} SET ${sets.join(', ')} WHERE id = ?`, [...params, row.id]); changed++; }
      }
      return changed;
    };
    const out = { from, into, tickets: Number(n) };
    out.rules = await rewrite('ticket_rules', RULE_JSON);
    await rewrite('ticket_rule_versions', ['data']);
    await rewrite('rule_flows', ['state'], "WHERE status = 'running'");
    out.macros = await rewrite('reply_templates', ['actions'], 'WHERE actions IS NOT NULL');
    for (const t of await q('SELECT id, tag_ids FROM teams')) {
      const ids = (read(t.tag_ids) || []).map(Number);
      if (ids.includes(from.id)) await q('UPDATE teams SET tag_ids = ? WHERE id = ?', [JSON.stringify([...new Set(ids.map(i => (i === from.id ? into.id : i)))]), t.id]);
    }
    for (const v of await q('SELECT id, filters FROM ticket_views')) {
      const f = read(v.filters);
      if (Number(f?.tag) === from.id) await q('UPDATE ticket_views SET filters = ? WHERE id = ?', [JSON.stringify({ ...f, tag: typeof f.tag === 'number' ? into.id : String(into.id) }), v.id]);
    }
    await q('UPDATE email_addresses SET tag_id = ? WHERE tag_id = ?', [into.id, from.id]);
    await q('DELETE FROM ticket_tags WHERE id = ?', [from.id]); // its links go with it
    return out;
  });
}

module.exports = { counts, tagOf, usage, mergePreview, merge, replaceIn };

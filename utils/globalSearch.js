// Global search of the command palette (v12, ROADMAP 1.12): one box for tickets (number or subject),
// knowledge base articles, organisations and the asset inventory, each with the reader's rights:
//   - tickets: visibilityFilter (grades, tags, trash); « #42 » or « 42 » finds the ticket by number
//   - articles: only for those who manage them (the editing page is theirs), team visibility kept
//   - organisations: names, for everyone on the staff (same as GET /api/organizations)
//   - assets: when the inventory is on (name, serial number, location)
const LIMIT = 5;
const like = v => `%${String(v).replace(/[%_\\]/g, '\\$&')}%`;

// q: the typed text; ctx: { vis, canManage, faqFilter: { sql, params } }
async function search(db, q, { vis, canManage, faqFilter }) {
  const text = String(q || '').replace(/\s+/g, ' ').trim().slice(0, 100);
  const out = { tickets: [], articles: [], organizations: [], assets: [] };
  if (text.length < 2 && !/^#?\d+$/.test(text)) return out;
  const num = /^#?(\d{1,10})$/.exec(text);
  const l = like(text);

  out.tickets = await db(
    `SELECT id, subject, status, owner_tag FROM tickets WHERE ${vis.sql} AND (${num ? 'id = ? OR ' : ''}subject LIKE ? OR owner_tag LIKE ?)
     ORDER BY ${num ? 'id = ? DESC, ' : ''}status = 'open' DESC, id DESC LIMIT ${LIMIT}`,
    [...vis.params, ...(num ? [Number(num[1])] : []), l, l, ...(num ? [Number(num[1])] : [])]);

  if (canManage) {
    out.articles = await db(
      `SELECT id, question, active FROM faq_entries WHERE ${faqFilter.sql} AND (question LIKE ? OR keywords LIKE ?) ORDER BY active DESC, solved_count DESC, id LIMIT ${LIMIT}`,
      [...faqFilter.params, l, l]).catch(() => []);
  }

  out.organizations = await db(`SELECT id, name FROM organizations WHERE name LIKE ? ORDER BY name LIMIT ${LIMIT}`, [l]).catch(() => []);

  if (await require('./assets').enabled(db)) {
    out.assets = await db(`SELECT id, name, serial FROM assets WHERE name LIKE ? OR serial LIKE ? OR location LIKE ? ORDER BY name LIMIT ${LIMIT}`, [l, l, l]).catch(() => []);
  }
  return out;
}

module.exports = { search, LIMIT };

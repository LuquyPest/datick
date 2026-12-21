// Suggested articles in a ticket (v11, conception/v11.md §3.4): the knowledge base articles whose
// words match the ticket's subject and first message — a plain word search, no AI. A word found in
// the title counts three times, in the text once; the most solved articles come first on a tie.
const { LIVE, kbUrl } = require('./knowledgeBase');

const STOP = new Set(('bonjour merci avec pour dans cette votre notre leurs mais plus tres bien faire peux pouvez depuis avoir etre sont quand comment pourquoi encore toujours aussi alors donc '
  + 'hello thanks thank please with from this that your have been when what where which there their about would could should cannot still also just').split(' '));
const fold = s => String(s || '').toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');
function words(text) {
  const counts = new Map();
  for (const w of fold(text).match(/[\p{L}\p{N}]{4,}/gu) || []) if (!STOP.has(w)) counts.set(w, (counts.get(w) || 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1] || b[0].length - a[0].length).slice(0, 8).map(([w]) => w);
}

async function suggest(db, guildId, ticket, { limit = 5, filter = { sql: '1=1', params: [] } } = {}) {
  const [first] = await db("SELECT content FROM ticket_notes WHERE ticket_id = ? AND source = 'user' ORDER BY id LIMIT 1", [ticket.id]).catch(() => []);
  const ws = words(`${ticket.subject || ''} ${ticket.subject || ''} ${first?.content || ''}`);
  if (!ws.length) return [];
  const like = ws.map(() => '(question LIKE ? OR answer LIKE ?)').join(' OR ');
  const rows = await db(`SELECT id, question, answer, visibility, solved_count FROM faq_entries WHERE ${LIVE} AND translation_of IS NULL AND ${filter.sql} AND (${like}) LIMIT 200`,
    [...filter.params, ...ws.flatMap(w => [`%${w}%`, `%${w}%`])]).catch(() => []);
  return rows.map(r => {
    const q = fold(r.question), a = fold(r.answer);
    const score = ws.reduce((s, w) => s + (q.includes(w) ? 3 : 0) + (a.includes(w) ? 1 : 0), 0);
    return { id: r.id, question: r.question, excerpt: String(r.answer || '').replace(/[#*_`>[\]()]/g, '').replace(/\s+/g, ' ').slice(0, 160), visibility: r.visibility, url: r.visibility === 'public' ? kbUrl(guildId, r.id) : null, score, solved: Number(r.solved_count) || 0 };
  }).filter(r => r.score > 0).sort((x, y) => y.score - x.score || y.solved - x.solved).slice(0, limit).map(({ solved, ...r }) => r);
}

module.exports = { suggest, words };

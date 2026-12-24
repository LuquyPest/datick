const express = require('express');
const router = express.Router();
const { visibilityFilter } = require('../../utils/gradePermissions');
const { openTranscript } = require('../../utils/transcriptCrypto');

router.use((req, res, next) => {
  if (!req.userIsFondateur && !req.userPermissions.has('view_transcripts')) {
    return res.status(403).json({ error: 'Permission insuffisante' });
  }
  next();
});

async function findSnapshot(req, cols) {
  const vis = await visibilityFilter(req, 't.visibility_grade_id');
  const [snap] = await req.guildDb(
    `SELECT ${cols}, ts.ticket_id AS _ticket_id, t.visibility_grade_id AS _visibility FROM transcript_snapshots ts JOIN tickets t ON t.id = ts.ticket_id WHERE ts.id = ? AND ${vis.sql}`,
    [parseInt(req.params.id), ...vis.params]
  );
  // Reading the transcript of a confidential ticket is traced (utils/confidentialAccess.js)
  if (snap) {
    await require('../../utils/confidentialAccess').logConfidentialAccess(req.guildDb, req.guildId,
      { id: snap._ticket_id, visibility_grade_id: snap._visibility }, { id: req.session.user.id, tag: req.session.user.username }, 'transcript', req.ip);
  }
  return snap;
}

const TRANSCRIPT_CSP = "default-src 'none'; style-src 'unsafe-inline'; img-src https://cdn.discordapp.com data:; media-src https://cdn.discordapp.com; font-src 'self' https://fonts.googleapis.com https://fonts.gstatic.com;";

// v21.3: { q or search, ticketId, by, days, sort, limit, offset }; without them, pages of 20 as before
const ORDERS = { ticket: 'ts.ticket_id', owner: 't.owner_tag', subject: 't.subject', messages: 'ts.message_count', by: 'ts.created_by_tag', date: 'ts.created_at' };
const like = v => `%${v.slice(0, 100).replace(/[\\%_]/g, m => `\\${m}`)}%`;
router.get('/', async (req, res) => {
  try {
    const word = k => (typeof req.query[k] === 'string' ? req.query[k].trim() : ''), int = (k, d) => { const n = parseInt(word(k), 10); return Number.isNaN(n) ? d : n; };
    const page = Math.max(1, int('page', 1)), limit = Math.min(500, Math.max(1, int('limit', 20)));
    const offset = req.query.offset === undefined ? (page - 1) * limit : Math.max(0, int('offset', 0));

    const vis = await visibilityFilter(req, 't.visibility_grade_id');
    const where = [vis.sql];
    const params = [...vis.params];
    const search = word('search') || word('q'), days = int('days', 0);
    if (word('ticketId')) { where.push('ts.ticket_id = ?'); params.push(word('ticketId')); }
    if (search) { const id = /^#?(\d{1,9})$/.exec(search); where.push(`(t.owner_tag LIKE ? OR t.subject LIKE ?${id ? ' OR ts.ticket_id = ?' : ''})`); params.push(like(search), like(search), ...(id ? [Number(id[1])] : [])); }
    if (word('by')) { where.push('ts.created_by_tag = ?'); params.push(word('by').slice(0, 100)); }
    if ([7, 30, 90, 365].includes(days)) { where.push('ts.created_at > NOW() - INTERVAL ? DAY'); params.push(days); }
    const whereClause = 'WHERE ' + where.join(' AND ');
    const [col, way] = word('sort').split(':'), by = Object.hasOwn(ORDERS, col) ? ORDERS[col] : 'ts.created_at', dir = Object.hasOwn(ORDERS, col) && way !== 'desc' ? 'ASC' : 'DESC';

    const [snapshots, [{ total }]] = await Promise.all([
      req.guildDb(
        `SELECT ts.id, ts.ticket_id, ts.created_by_tag, ts.created_at, ts.message_count, t.owner_tag, t.subject
         FROM transcript_snapshots ts JOIN tickets t ON t.id = ts.ticket_id
         ${whereClause} ORDER BY (${by} IS NULL), ${by} ${dir}, ts.id DESC LIMIT ? OFFSET ?`,
        [...params, limit, offset]
      ),
      req.guildDb(
        `SELECT COUNT(*) as total FROM transcript_snapshots ts JOIN tickets t ON t.id = ts.ticket_id ${whereClause}`,
        params
      )
    ]);

    res.json({ snapshots, total, page, pages: Math.ceil(total / limit) });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});
// Who made the transcripts this reader sees, for the filter
router.get('/authors', async (req, res, next) => {
  try {
    const vis = await visibilityFilter(req, 't.visibility_grade_id');
    res.json((await req.guildDb(`SELECT DISTINCT ts.created_by_tag AS name FROM transcript_snapshots ts JOIN tickets t ON t.id = ts.ticket_id WHERE ts.created_by_tag IS NOT NULL AND ${vis.sql} ORDER BY name LIMIT 200`, vis.params)).map(r => r.name));
  } catch (err) { next(err); }
});

router.get('/:id/html', async (req, res) => {
  try {
    const snap = await findSnapshot(req, 'ts.html');
    if (!snap) return res.status(404).send('Introuvable');
    res.setHeader('Content-Security-Policy', TRANSCRIPT_CSP);
    res.type('html').send(openTranscript(snap.html));
  } catch (err) {
    console.error(err);
    res.status(500).send('Erreur');
  }
});

router.get('/:id/txt', async (req, res) => {
  try {
    const snap = await findSnapshot(req, 'ts.txt, ts.ticket_id');
    if (!snap) return res.status(404).send('Introuvable');
    res.setHeader('Content-Disposition', `attachment; filename="transcript-${snap.ticket_id}.txt"`);
    res.type('text/plain').send(openTranscript(snap.txt));
  } catch (err) {
    console.error(err);
    res.status(500).send('Erreur');
  }
});

module.exports = router;

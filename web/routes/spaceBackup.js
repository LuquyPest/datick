// Backup of the space, downloaded by a founder (utils/spaceBackup.js, v8):
//   POST /api/space-backup/export { passphrase } → the encrypted archive (application/octet-stream)
// Scheduled backup to S3 or SFTP (utils/scheduledBackup.js, v9), founders only, refused in the demo:
//   GET  /api/space-backup/schedule        → settings (no secret) and the last runs
//   PUT  /api/space-backup/schedule        → saves them
//   POST /api/space-backup/schedule/test   → writes then removes a small file at the destination
//   POST /api/space-backup/schedule/run    → one backup now
//   POST /api/space-backup/schedule/check  → the last archive fetched, decrypted and read to its end (v20.4)
// Restoring is in the Instance section (owner of the instance): POST /api/instance/guilds/:id/restore
const express = require('express');
const router = express.Router();
const B = require('../../utils/spaceBackup');
const { recordEvent, dashboardActor } = require('../../utils/audit');
const { allowBurst } = require('../../utils/rateLimit');

router.post('/export', async (req, res, next) => {
  try {
    const bad = B.checkPassphrase(req.body?.passphrase);
    if (bad) return res.status(400).json({ error: bad });
    if (!(await allowBurst(`spacebackup:${req.guildId}`, 5, 60 * 60 * 1000))) return res.status(429).json({ error: 'Cinq sauvegardes au plus par heure' });
    const [g] = await require('../../utils/globalDb').globalQuery('SELECT guild_name FROM guilds WHERE guild_id = ?', [req.guildId]);
    const stream = await B.exportSpace(req.guildId, req.body.passphrase, { guildId: req.guildId, guildName: g?.guild_name || null, by: req.session.user.username || null });
    await recordEvent(req.guildDb, { actor: dashboardActor(req), action: 'space_export' });
    const day = new Date().toISOString().slice(0, 10);
    res.set({ 'Content-Type': 'application/octet-stream', 'Content-Disposition': `attachment; filename="datick-espace-${req.guildId}-${day}.datick"`, 'Cache-Control': 'no-store' });
    stream.on('error', err => { console.error('sauvegarde espace:', err.message); res.destroy(err); });
    stream.pipe(res);
  } catch (err) { next(err); }
});

const SB = () => require('../../utils/scheduledBackup');
router.get('/schedule', async (req, res, next) => { try { res.json(await SB().settings(req.guildDb)); } catch (err) { next(err); } });
router.put('/schedule', async (req, res, next) => {
  try {
    const r = await SB().save(req.guildDb, req.body || {}, dashboardActor(req));
    if (r.error) return res.status(400).json({ error: r.error });
    res.json(r.value);
  } catch (err) { next(err); }
});
router.post('/schedule/test', async (req, res, next) => {
  try {
    if (!(await allowBurst(`spacebackuptest:${req.guildId}`, 10, 10 * 60 * 1000))) return res.status(429).json({ error: 'Trop d\'essais, réessaie dans quelques minutes' });
    const r = await SB().testDestination(req.guildDb);
    if (!r.ok) return res.status(400).json({ error: r.error });
    res.json({ ok: true });
  } catch (err) { next(err); }
});
router.post('/schedule/run', async (req, res, next) => {
  try {
    if (!(await allowBurst(`spacebackuprun:${req.guildId}`, 10, 60 * 60 * 1000))) return res.status(429).json({ error: 'Dix envois au plus par heure' });
    const r = await SB().runBackup(req.guildId, 'manual', dashboardActor(req));
    if (!r.ok) return res.status(400).json({ error: r.error });
    res.json(r);
  } catch (err) { next(err); }
});
router.post('/schedule/check', async (req, res, next) => {
  try {
    if (!(await allowBurst(`spacebackupcheck:${req.guildId}`, 10, 60 * 60 * 1000))) return res.status(429).json({ error: 'Dix vérifications au plus par heure' });
    res.json(await require('../../utils/backupCheck').check(SB().spaceScope(req.guildId, req.guildDb), dashboardActor(req)));
  } catch (err) { if (err.status) return res.status(err.status).json({ error: err.message }); next(err); }
});

module.exports = router;

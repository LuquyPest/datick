// Record of processing activities of the space (utils/processingRegister.js, v8), founders only:
//   GET  /api/gdpr-register            → the identity filled in, and what the register holds
//   PUT  /api/gdpr-register            → { controller, address, dpo, contact, notes, expected? } (changed since: 409, v23.5)
//   GET  /api/gdpr-register/export.md  → Markdown
//   GET  /api/gdpr-register/export.pdf → PDF
const express = require('express');
const router = express.Router();
const R = require('../../utils/processingRegister');
const { recordEvent, dashboardActor } = require('../../utils/audit');

router.get('/', async (req, res, next) => {
  try {
    const r = await R.build(req.guildDb, req.guildId);
    res.json({ identity: r.identity, activities: r.activities.length, recipients: r.recipients.length, markdown: R.markdown(r),
      // v23.5: the page shows it instead of its Markdown, says what is missing and what changed since the last download
      list: r.activities, to: r.recipients, security: r.security, missing: R.missing(r), since: await R.sinceDownload(req.guildDb, r), history: await R.history(req.guildDb) });
  } catch (err) { next(err); }
});
router.put('/', async (req, res, next) => {
  try {
    const { expected, ...input } = req.body || {};
    const r = await require('../../utils/configGuard').alone(req.guildId, () => R.saveIdentity(req.guildDb, input, { expected, by: dashboardActor(req) }));
    if (r.error) return res.status(r.status || 400).json({ error: r.error, ...(r.conflict ? { conflict: r.conflict } : {}) });
    await recordEvent(req.guildDb, { actor: dashboardActor(req), action: 'gdpr_register' });
    res.json({ ok: true });
  } catch (err) { next(err); }
});
router.get('/export.md', async (req, res, next) => {
  try {
    const r = await R.build(req.guildDb, req.guildId), md = R.markdown(r);
    await R.logDownload(req.guildDb, r, 'md', dashboardActor(req));
    res.set({ 'Content-Type': 'text/markdown; charset=utf-8', 'Content-Disposition': 'attachment; filename="registre-des-traitements.md"', 'Cache-Control': 'no-store' }).send(md);
  } catch (err) { next(err); }
});
router.get('/export.pdf', async (req, res, next) => {
  try {
    const r = await R.build(req.guildDb, req.guildId), buf = await R.pdf(r);
    await R.logDownload(req.guildDb, r, 'pdf', dashboardActor(req));
    res.set({ 'Content-Type': 'application/pdf', 'Content-Disposition': 'attachment; filename="registre-des-traitements.pdf"', 'Cache-Control': 'no-store' }).send(buf);
  } catch (err) { next(err); }
});

module.exports = router;

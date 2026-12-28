// A form of the catalogue with its own address (v14, utils/catalog.js): /formulaire/<space>/<address>
//   GET  /api/form/:guildId/:address          → { signIn: true, serviceId } : the page goes to the member
//                                               space, which decides who may see it; or the whole form
//   POST /api/form/:guildId/:address/tickets  → opens the ticket without signing in (multipart): name,
//                                               email, content, catalog (JSON), files + fileKeys (JSON:
//                                               the field each file answers), t, website, attempt
// Without signing in: the protections of the web widget (utils/webOpening.js), and never what relies on
// knowing who asks: the equipment and the colleague are written instead of picked, and a form kept for an
// organisation is never open. v14.9: the e-mails may carry a link to follow the request (utils/followLinks.js).
const express = require('express');
const router = express.Router();
const catalog = require('../../utils/catalog');
const { getTenantDb } = require('../../utils/tenantDb');
const { t, withLang, LANGS } = require('../../utils/i18n');
const { stamp } = require('../../utils/webWidget');

const MAX_FILES = 5; // for the whole form
const langOf = req => {
  const picked = String(req.get('X-Member-Lang') || '').toLowerCase();
  if (LANGS.includes(picked)) return picked;
  return req.get('Accept-Language') ? (req.acceptsLanguages(...LANGS) || 'en') : 'fr';
};
const tr = (req, key, vars) => withLang(langOf(req), () => t(key, vars));

// → { guildId, db, service, name } or null. A form nobody can open answers like an unknown one.
async function resolve({ guildId, address }) {
  if (!/^\d{17,20}$/.test(guildId)) return null;
  const [g] = await require('../../utils/globalDb').globalQuery("SELECT guild_id, guild_name FROM guilds WHERE guild_id = ? AND status = 'active'", [guildId]).catch(() => []);
  if (!g) return null;
  const db = getTenantDb(g.guild_id);
  const service = await catalog.serviceAt(db, address);
  if (!service) return null;
  if (!service.addressOpen) return await require('../../utils/memberPortal').portalEnabled(db) ? { guildId: g.guild_id, db, service, name: g.guild_name } : null;
  // The answers leave by e-mail: not without it, nor from the demo or a test space
  if (g.guild_id === require('../../utils/demo').DEMO_GUILD_ID || require('../../utils/spaces').isTest(g.guild_id)) return null;
  if (!(await require('../../utils/instanceMail').mailSettings().catch(() => ({}))).enabled) return null;
  return { guildId: g.guild_id, db, service, name: g.guild_name };
}
const load = async (req, res, next) => {
  try {
    req.form = await resolve(req.params);
    if (!req.form) return res.status(404).json({ error: tr(req, 'widget.unavailable') });
    next();
  } catch (err) { next(err); }
};

router.get('/:guildId/:address', load, async (req, res) => {
  try {
    const { guildId, db, service, name } = req.form;
    if (!service.addressOpen) return res.json({ signIn: true, serviceId: service.id });
    res.json({
      space: await require('../../utils/memberPortal').guildView(db, { id: guildId, name }, []), // the space's look, never an organisation's
      service: { ...catalog.forRequester(service), followLink: service.followLink },
      upload: { ...(await require('../../utils/requesterFiles').uploadRules(db)), maxFiles: MAX_FILES },
      // v15.5: the public articles may answer while the request is being written (web/routes/kb.js)
      kb: !!(await require('../../utils/knowledgeBase').publicSpace(guildId)),
      t: stamp(guildId),
    });
  } catch (err) { console.error('form:', err.message); res.status(500).json({ error: tr(req, 'portal.serverError') }); }
});

const parse = (v, fallback) => { try { return typeof v === 'string' ? JSON.parse(v) ?? fallback : fallback; } catch { return fallback; } };
const files = (req, res, next) => (!req.form.service.addressOpen ? res.status(403).json({ error: tr(req, 'widget.unavailable') })
  : !req.is('multipart/form-data') ? next()
    : require('../../utils/requesterFiles').upload(MAX_FILES)(req, res, err => (err ? res.status(413).json({ error: tr(req, 'portal.fileTooBig') }) : next())));

// v22.5: the same sending twice (a cut before the answer, a second click) opens one ticket. The page gives
// each sending its own mark; the answer to it is kept ten minutes, without anything of the request.
const once = async (req, res, next) => {
  const mark = require('../../utils/closedLinks').mark(req.body?.attempt);
  if (!mark) return next();
  const redis = require('../../utils/redis').getRedis(), key = `formsent:${req.form.guildId}:${req.form.service.id}:${mark}`;
  const first = await redis.set(key, 'wait', 'EX', 120, 'NX').catch(() => 'OK');
  if (first !== 'OK') {
    for (let i = 0; i < 40; i++) {
      const kept = await redis.get(key).catch(() => null);
      if (!kept) return res.status(409).json({ error: tr(req, 'portal.serverError') }); // the first one failed: may be sent again
      if (kept !== 'wait') return res.json({ ...JSON.parse(kept), again: true });
      await new Promise(ok => setTimeout(ok, 250));
    }
    return res.status(409).json({ error: tr(req, 'portal.serverError') });
  }
  const json = res.json.bind(res);
  res.json = body => {
    const keep = body?.ok ? redis.set(key, JSON.stringify(body), 'EX', 600) : redis.del(key);
    keep.catch(() => null).then(() => json(body));
    return res;
  };
  next();
};

router.post('/:guildId/:address/tickets', load, files, once, async (req, res) => {
  try {
    const { guildId, db, service } = req.form;
    const b = req.body || {}, lang = langOf(req), opening = require('../../utils/webOpening');
    if (typeof b.website === 'string' && b.website.trim()) return res.json({ ok: true }); // hidden field: a robot
    const visitor = opening.checkVisitor(guildId, b, lang);
    // A long form left open too long: a new opening time, so that nothing typed is lost
    if (visitor.error) return res.status(visitor.status).json({ error: visitor.code === 'expired' ? tr(req, 'portal.formExpired') : visitor.error, ...(visitor.code === 'expired' ? { t: stamp(guildId) } : {}) });
    const content = typeof b.content === 'string' ? b.content.trim() : '';
    if (content.length > 2000 || (!content && service.askMessage)) return res.status(400).json({ error: tr(req, 'portal.describe') });

    const rules = await require('../../utils/requesterFiles').uploadRules(db);
    const parsed = parse(b.catalog, {}), keys = parse(b.fileKeys, []);
    const answers = parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? { ...parsed } : {};
    const sent = rules.enabled && Array.isArray(req.files) ? req.files : [];
    const of = f => sent.filter((_, i) => Array.isArray(keys) && keys[i] === f.key);
    const fileFields = service.fields.filter(f => f.type === 'file');
    for (const f of fileFields) answers[f.key] = of(f).map(x => x.originalname); // the files really received
    const checked = catalog.checkAnswers(service, answers, { files: rules.enabled, typed: true });
    if (checked.error) return res.status(400).json({ error: tr(req, catalog.REASONS[checked.error.reason], { label: checked.error.label }) });

    const message = [content, catalog.summaryOf(service, checked.value)].filter(Boolean).join('\n\n');
    const client = req.app.locals.client;
    const follow = require('../../utils/followLinks'), owner = require('../../utils/webRequesters').webOwnerIdFor(visitor.email);
    if (service.followLink) await follow.mark(owner);
    const r = await opening.openForAddress({ guildId, db, client, ip: req.ip, lang, email: visitor.email, name: visitor.name, message, subject: (service.template.subject || service.name).slice(0, 100) });
    if (service.followLink) await follow.unmark(owner);
    if (r.error) return res.status(r.status).json({ error: r.error });
    await catalog.applyTemplate({ db, client, guildId, ticketId: r.ticketId, service }).catch(err => console.error('catalogue: gabarit', guildId, r.ticketId, err.message));
    await catalog.saveAnswers(db, r.ticketId, service, checked.value).catch(err => console.error('catalogue: champs', guildId, r.ticketId, err.message));
    const extra = await withLang(lang, () => catalog.openExtras({ db, client, guildId, user: r.user, service, answers, message, ticketId: r.ticketId }));
    if (service.followLink) await follow.start(db, [r.ticketId, ...extra.map(x => x.id)]);
    let filesFailed = false;
    const [ticket] = sent.length ? await db('SELECT * FROM tickets WHERE id = ?', [r.ticketId]) : [];
    const attach = (list, text) => withLang(lang, () => require('../../utils/requesterFiles').addFiles({ db, guildId, tm: r.tm, ticket, user: r.user, files: list, text }))
      .then(x => { if (!x.sent) filesFailed = true; }).catch(err => { filesFailed = true; console.error('form files:', err.message); });
    if (ticket) {
      const shown = fileFields.filter(f => of(f).length && catalog.shown(f, answers, service.fields));
      for (const f of shown) await attach(of(f), f.label);
      const other = sent.filter((_, i) => !Array.isArray(keys) || !fileFields.some(f => f.key === keys[i]));
      if (other.length && !fileFields.length) await attach(other, '');
    }
    res.json({ ok: true, ...(filesFailed ? { filesFailed } : {}) });
  } catch (err) { console.error('form ticket:', err.message); res.status(500).json({ error: tr(req, 'portal.serverError') }); }
});

module.exports = router;

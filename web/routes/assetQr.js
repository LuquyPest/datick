// GET /q/:guildId/:code — the QR code of an element of the inventory (utils/assetQr.js, v12.4).
// Staff signed in to this space: its record. Everyone else: a small page that leads to the opening
// of a ticket; it says nothing of the element (name, owner…) before the person has signed in.
const express = require('express');
const router = express.Router();
const Q = require('../../utils/assetQr');
const TEXTS = require('../../utils/locales/assetQr');
const { escapeHtml: e } = require('../../utils/emailFormat');
const { allowBurst } = require('../../utils/rateLimit');

const LANGS = Object.keys(TEXTS);
const langOf = req => req.acceptsLanguages(LANGS) || (req.get('Accept-Language') ? 'en' : 'fr');

router.get('/q/:guildId/:code', async (req, res) => {
  try {
    const lang = langOf(req), T = TEXTS[lang], { guildId, code } = req.params;
    const gone = () => res.status(404).type('text/plain').send(T.notFound);
    res.set({ 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex', 'Referrer-Policy': 'no-referrer' }).vary('Accept-Language');
    if (!/^\d{17,20}$/.test(guildId) || !Q.CODE_RE.test(code)) return gone();
    if (!(await allowBurst(`assetqr:${req.ip}`, 60, 60 * 1000))) return res.status(429).end();
    const [g] = await require('../../utils/globalDb').globalQuery("SELECT guild_name FROM guilds WHERE guild_id = ? AND status = 'active'", [guildId]);
    if (!g) return gone();
    const db = require('../../utils/tenantDb').getTenantDb(guildId);
    const asset = await require('../../utils/assets').enabled(db) ? await Q.byCode(db, code) : null;
    if (!asset) return gone();
    if (req.session?.user && req.session.currentGuildId === guildId) return res.redirect(`/parc/${asset.id}`);
    const portal = await require('../../utils/memberPortal').portalEnabled(db);
    res.type('html').set('Content-Language', lang).send(`<!DOCTYPE html><html lang="${lang}"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${e(T.title)} — ${e(g.guild_name)}</title><style>
:root{--bg:#f8fafc;--card:#fff;--ink:#0f172a;--muted:#64748b;--line:#e2e8f0}@media (prefers-color-scheme:dark){:root{--bg:#0b1020;--card:#121a2e;--ink:#e2e8f0;--muted:#94a3b8;--line:#1e293b}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.5 system-ui,-apple-system,Segoe UI,Roboto,sans-serif}main{max-width:420px;margin:0 auto;padding:48px 16px;text-align:center}
section{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:24px}h1{font-size:20px;margin:0 0 16px}p{margin:0 0 12px}.muted{color:var(--muted);font-size:14px}
a.main{display:block;padding:12px;border-radius:8px;background:#4f46e5;color:#fff;font-weight:600;text-decoration:none}a.staff{display:inline-block;margin-top:16px;padding:6px;color:var(--muted);font-size:14px}
</style></head><body><main><section><p class="muted">${e(g.guild_name)}</p><h1>${e(T.intro)}</h1>
${portal ? `<a class="main" href="/espace/nouveau?guild=${guildId}&amp;element=${code}">${e(T.report)}</a>` : `<p>${e(T.off)}</p>`}
<a class="staff" href="/select-guild">${e(T.staff)}</a></section></main></body></html>`);
  } catch (err) { console.error(err); res.status(500).end(); }
});

module.exports = router;

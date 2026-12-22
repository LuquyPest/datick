// Public status page (utils/statusPage.js, v7), rendered by the server — it reads without JavaScript:
//   GET  /statut/:guildId                   the page (404 when the space has not turned it on)
//   POST /statut/:guildId/abonnement        e-mail subscription (form), confirmed by a link
//   GET  /statut/:guildId/confirmer?t=…     confirms it
//   GET  /statut/:guildId/desabonner?t=…    leaves
//   GET  /api/public/status/:guildId        the same data in JSON
const express = require('express');
const router = express.Router();
const S = require('../../utils/statusPage');
const { escapeHtml } = require('../../utils/emailFormat');
const { allowBurst } = require('../../utils/rateLimit');

const SNOWFLAKE = /^\d{17,20}$/;
async function spaceOf(guildId) {
  if (!SNOWFLAKE.test(String(guildId))) return null;
  const [g] = await require('../../utils/globalDb').globalQuery("SELECT guild_id, guild_name FROM guilds WHERE guild_id = ? AND status = 'active'", [guildId]).catch(() => []);
  return g ? { id: g.guild_id, name: g.guild_name, db: require('../../utils/tenantDb').getTenantDb(g.guild_id) } : null;
}
// Readable on the page and under white text (4.5:1, WCAG 1.4.3); the dark theme has its own, for the text alone
const COLORS = { operational: '#15803d', degraded: '#a16207', partial_outage: '#c2410c', major_outage: '#dc2626', maintenance: '#2563eb' };
const DARK = { operational: '#4ade80', degraded: '#facc15', partial_outage: '#fb923c', major_outage: '#f87171', maintenance: '#60a5fa' };
const stateVars = c => Object.entries(c).map(([k, v]) => `--${k}:${v}`).join(';');
const e = escapeHtml;

// v12.3: the page speaks the visitor's language — ?lang=, else the browser's, else English
const TEXTS = require('../../utils/locales/statusPage');
const LANGS = Object.keys(TEXTS);
const NAMES = { fr: 'Français', en: 'English', es: 'Español', de: 'Deutsch', it: 'Italiano', pt: 'Português' };
function langOf(req) {
  const asked = typeof req.query.lang === 'string' ? req.query.lang.toLowerCase() : typeof req.body?.lang === 'string' ? req.body.lang.toLowerCase() : '';
  if (LANGS.includes(asked)) return asked;
  return req.acceptsLanguages(LANGS) || (req.get('Accept-Language') ? 'en' : 'fr');
}
const say = lang => (key, v) => String(TEXTS[lang][key]).replace(/\{(?:n|pct)\}/, () => String(v ?? ''));
const fmtIn = lang => d => new Date(d).toLocaleString(TEXTS[lang].locale, { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/Paris' });

// v12 (ROADMAP 3.2): the state, the services touched and the published updates (texts of utils/i18n.js)
const trIn = lang => key => require('../../utils/i18n').withLang(lang, () => require('../../utils/i18n').t(key));
function incidentExtra(i, lang) {
  const tr = trIn(lang), fmt = fmtIn(lang);
  const state = i.state ? `<p class="small"><strong>${e(tr(`incident.state.${i.state}`))}</strong></p>` : '';
  const comps = i.components?.length ? `<p class="small muted">${e(tr('incident.status.components'))} : ${i.components.map(e).join(', ')}</p>` : '';
  const ups = i.updates?.length ? `<p class="small" style="margin-bottom:4px"><strong>${e(tr('incident.status.updates'))}</strong></p><ul class="ups">${i.updates.map(u => `<li><span class="small muted">${e(fmt(u.at))}${u.state ? ` · ${e(tr(`incident.state.${u.state}`))}` : ''}</span><br>${e(u.message).replace(/\n/g, '<br>')}</li>`).join('')}</ul>` : '';
  return state + comps + ups;
}

function page(space, view, lang, notice = '') {
  const T = say(lang), fmt = fmtIn(lang);
  const title = view.title || space.name;
  const comps = view.components.map(c => `
    <section class="comp">
      <div class="row"><h3>${e(c.name)}</h3><span class="state" style="color:var(--${c.status})">${e(T(`s_${c.status}`))}</span></div>
      ${c.description ? `<p class="muted">${e(c.description)}</p>` : ''}
      <div class="bars" role="img" aria-label="${e(T('bars', c.availability.pct))}">${c.availability.days.map(d => `<span title="${e(d.day)} : ${d.pct} %" class="${d.down ? (d.pct < 95 ? 'bad' : 'warn') : 'ok'}"></span>`).join('')}</div>
      <div class="row muted small"><span>${e(T('ago'))}</span><span>${e(T('uptime', c.availability.pct))}</span><span>${e(T('today'))}</span></div>
    </section>`).join('');
  const inc = view.incidents.map(i => `
    <article class="inc">
      <h3>${e(i.title)} <span class="small ${i.resolvedAt ? 'muted' : 'open'}">${e(i.resolvedAt ? T('resolvedOn', fmt(i.resolvedAt)) : T('ongoing'))}</span></h3>
      <p class="small muted">${e(T('since', fmt(i.createdAt)))}</p>
      <p>${e(i.message).replace(/\n/g, '<br>')}</p>
      ${incidentExtra(i, lang)}
      ${i.resolvedAt && i.resolvedMessage ? `<p><strong>${e(T('resolution'))}</strong> ${e(i.resolvedMessage).replace(/\n/g, '<br>')}</p>` : ''}
    </article>`).join('');
  return `<!DOCTYPE html>
<html lang="${lang}"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${e(title)} — ${e(T('pageTitle'))}</title><meta name="description" content="${e(T(`o_${view.status}`))}">
<style>
:root{--bg:#f8fafc;--card:#fff;--ink:#0f172a;--muted:#64748b;--line:#e2e8f0;${stateVars(COLORS)}}
@media (prefers-color-scheme:dark){:root{--bg:#0b1020;--card:#121a2e;--ink:#e2e8f0;--muted:#94a3b8;--line:#1e293b;${stateVars(DARK)}}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:15px/1.5 system-ui,-apple-system,Segoe UI,Roboto,sans-serif}
main{max-width:760px;margin:0 auto;padding:32px 16px}h1{font-size:24px;margin:0 0 16px}h2{font-size:17px;margin:28px 0 10px}h3{font-size:15px;margin:0}
.banner{padding:16px;border-radius:12px;color:#fff;font-weight:600;background:${COLORS[view.status]}}
.comp,.inc,.sub{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:14px;margin:10px 0}
.row{display:flex;justify-content:space-between;align-items:center;gap:8px}.muted{color:var(--muted)}.small{font-size:12px;font-weight:400}.open{color:var(--major_outage)}
.ups{margin:0;padding-left:18px}.ups li{margin:6px 0}
.bars{display:flex;gap:2px;margin:10px 0 4px}.bars span{flex:1;height:28px;border-radius:2px;background:#16a34a}.bars .warn{background:#ca8a04}.bars .bad{background:#dc2626}
form{display:flex;gap:8px;flex-wrap:wrap}input{flex:1;min-width:200px;padding:9px 10px;border:1px solid var(--line);border-radius:8px;background:var(--bg);color:var(--ink)}
button{padding:9px 14px;border:0;border-radius:8px;background:#4f46e5;color:#fff;font-weight:600;cursor:pointer}.langs{display:flex;gap:6px 12px;flex-wrap:wrap}.langs a{color:inherit}.notice{padding:10px 12px;border-radius:8px;background:#4f46e51a;margin:12px 0}
@media (forced-colors:active){button{border:1px solid ButtonBorder}.bars span{forced-color-adjust:none}.banner{border:1px solid}}
</style></head>
<body><main>
<h1>${e(title)}</h1>
${notice ? `<p class="notice" role="status">${e(notice)}</p>` : ''}
<div class="banner" role="status">${e(T(`o_${view.status}`))}</div>
${comps ? `<h2>${e(T('services'))}</h2>${comps}` : ''}
<h2>${e(T('incidents'))}</h2>
${inc || `<p class="muted">${e(T('none'))}</p>`}
<section class="sub"><h2 style="margin-top:0">${e(T('subTitle'))}</h2>
<form method="post" action="/statut/${e(space.id)}/abonnement"><label for="email" class="muted small" style="width:100%">${e(T('subLabel'))}</label><input type="hidden" name="lang" value="${lang}">
<input id="email" name="email" type="email" required maxlength="254" autocomplete="email"><button type="submit">${e(T('subButton'))}</button></form></section>
<p class="muted small">${e(T('updated', fmt(new Date())))}</p>
<nav class="small muted langs" aria-label="${e(T('language'))}">${LANGS.map(l => (l === lang ? `<strong aria-current="true" lang="${l}">${NAMES[l]}</strong>` : `<a href="/statut/${e(space.id)}?lang=${l}" hreflang="${l}" lang="${l}">${NAMES[l]}</a>`)).join(' ')}</nav>
</main></body></html>`;
}

// notice: a key of the texts
async function render(req, res, notice = '') {
  const lang = langOf(req);
  const space = await spaceOf(req.params.guildId);
  const view = space ? await S.publicView(space.db).catch(() => null) : null;
  if (!view) return res.status(404).type('text/plain').send(TEXTS[langOf(req)].notFound);
  res.setHeader('Cache-Control', 'no-store');
  res.type('html').set('Content-Language', lang).vary('Accept-Language').send(page(space, view, lang, notice ? TEXTS[lang][notice] : ''));
}

router.get('/statut/:guildId', (req, res) => render(req, res).catch(() => res.status(500).end()));
router.post('/statut/:guildId/abonnement', express.urlencoded({ extended: false, limit: '4kb' }), express.json({ limit: '4kb' }), async (req, res) => {
  try {
    const space = await spaceOf(req.params.guildId);
    if (!space || !(await S.settings(space.db)).enabled) return res.status(404).type('text/plain').send(TEXTS[langOf(req)].notFound);
    if (!(await allowBurst(`statussub:${req.ip}`, 5, 3600 * 1000))) return render(req, res, 'tooMany');
    const r = await S.subscribe(space.db, space.id, req.body?.email, langOf(req));
    return render(req, res, r.code || 'sent');
  } catch { res.status(500).end(); }
});
router.get('/statut/:guildId/confirmer', async (req, res) => {
  try {
    const space = await spaceOf(req.params.guildId);
    if (!space) return res.status(404).type('text/plain').send(TEXTS[langOf(req)].notFound);
    const ok = typeof req.query.t === 'string' && /^[A-Za-z0-9_-]{20,64}$/.test(req.query.t) && await S.confirm(space.db, req.query.t);
    return render(req, res, ok ? 'confirmed' : 'badLink');
  } catch { res.status(500).end(); }
});
router.get('/statut/:guildId/desabonner', async (req, res) => {
  try {
    const space = await spaceOf(req.params.guildId);
    if (!space) return res.status(404).type('text/plain').send(TEXTS[langOf(req)].notFound);
    const ok = typeof req.query.t === 'string' && await S.unsubscribe(space.db, req.query.t);
    return render(req, res, ok ? 'left' : 'leftBad');
  } catch { res.status(500).end(); }
});
router.get('/api/public/status/:guildId', async (req, res) => {
  try {
    const space = await spaceOf(req.params.guildId);
    const view = space ? await S.publicView(space.db) : null;
    if (!view) return res.status(404).json({ error: 'Page introuvable' });
    res.json(view);
  } catch { res.status(500).json({ error: 'Erreur serveur' }); }
});

module.exports = router;

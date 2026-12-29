// Web widget (utils/webWidget.js):
//   GET  /widget.js                       → script to paste on a site (floating button, or inline)
//   GET  /widget/:token                   → the form, a standalone page shown in an iframe
//   POST /api/widget/:token/tickets       → opens the ticket (public, anti-spam)
//   GET  /api/widget/:token/suggest?q=    → public articles of the knowledge base matching the message
//   GET  /api/widget/:token/look          → the button chosen in the settings (v23.2)
//   …    /api/widget/:token/chat          → the live chat (utils/liveChat.js); its key travels in a header
//   GET / PUT /api/widget-settings, POST /api/widget-settings/token → Paramètres (founders)
const express = require('express');
const crypto = require('crypto');
const widget = require('../../utils/webWidget');
const { t, withLang, LANGS } = require('../../utils/i18n');
const { allowBurst } = require('../../utils/rateLimit');
const { config } = require('../../utils/config');

const base = () => (config.webServerBaseUrl || '').replace(/\/$/, '');
const LOOK = require('../../utils/widgetLook');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const langOf = req => {
  const picked = String(req.query?.lang || req.get('X-Member-Lang') || '').toLowerCase();
  if (LANGS.includes(picked)) return picked;
  return req.get('Accept-Language') ? (req.acceptsLanguages(...LANGS) || 'en') : 'fr';
};
const mailReady = async () => !!(await require('../../utils/instanceMail').mailSettings().catch(() => ({}))).enabled;

// ── Public pages ──
const pages = express.Router();
const chat = require('../../utils/liveChat');
const FILES_MAX = 3;

const CLIENT = require('../widgetClient');

pages.get('/widget.js', (req, res) => {
  res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
  res.setHeader('Cache-Control', 'public, max-age=3600');
  res.type('application/javascript').send(CLIENT.HOST);
});

function page({ lang, nonce, title, body, color }) {
  const ink = LOOK.inkOn(color);
  return `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title><style nonce="${nonce}">
:root{--bg:#fff;--fg:#1f2330;--muted:#5d6478;--line:#d6d9e0;--accent:${color};--ink:${ink}}
@media (prefers-color-scheme:dark){:root{--bg:#16181f;--fg:#eceef3;--muted:#a3a9b8;--line:#343846}}
*{box-sizing:border-box}[hidden]{display:none!important}body{margin:0;overflow-wrap:anywhere;background:var(--bg);color:var(--fg);font:14px/1.45 system-ui,-apple-system,"Segoe UI",sans-serif}
main{padding:18px}h1{font-size:17px;margin:0 0 12px}label{display:block;font-size:12px;color:var(--muted);margin:10px 0 4px}
input,select,textarea{width:100%;padding:9px 10px;border:1px solid var(--line);border-radius:10px;background:transparent;color:var(--fg);font:inherit}
textarea{min-height:120px;resize:vertical}button{margin-top:14px;width:100%;padding:11px;border:0;border-radius:10px;background:var(--accent);color:var(--ink);font-weight:600;font-size:14px;cursor:pointer}
button:disabled{opacity:.6}.note{font-size:12px;color:var(--muted);margin-top:10px}.msg{padding:10px 12px;border-radius:10px;margin-top:12px}
.kb{margin-top:10px;padding:10px 12px;border:1px solid var(--line);border-radius:10px}.kb p{margin:0 0 6px;font-size:12px;color:var(--muted)}.kb ul{margin:0;padding-left:18px}.kb a{color:var(--fg)}
.err{background:rgba(220,38,38,.12);color:#dc2626}.ok{background:rgba(22,163,74,.12)}.hp{position:absolute;left:-9999px;width:1px;height:1px;overflow:hidden}
.tabs{display:flex;gap:6px;margin:0 0 6px}.tabs button{margin:0;padding:8px;background:transparent;color:var(--fg);border:1px solid var(--line);font-weight:500}.tabs button[aria-pressed=true]{background:var(--accent);color:var(--ink);border-color:var(--accent)}
.log{display:flex;flex-direction:column;gap:6px;max-height:300px;overflow-y:auto;padding:4px 0;margin:8px 0}.b{max-width:85%;padding:8px 10px;border-radius:12px;white-space:pre-wrap;word-wrap:break-word}
.b.v{align-self:flex-end;background:var(--accent);color:var(--ink)}.b.s{align-self:flex-start;border:1px solid var(--line)}.who{display:block;font-size:11px;margin-bottom:2px}.b.s .who{color:var(--muted)}button{font-family:inherit}@media (forced-colors:active){button,.link{border:1px solid ButtonText!important}}
.bbtn{display:flex;flex-wrap:wrap;gap:6px}.bbtn button,.bbtn a{margin:0;width:auto;padding:7px 11px;border:1px solid var(--accent);background:transparent;color:var(--fg);border-radius:999px;font-weight:500;font-size:13px;text-decoration:none}
.foot{display:flex;flex-wrap:wrap;gap:6px 14px;margin-top:16px;padding-top:10px;border-top:1px solid var(--line);font-size:12px}.foot a,.foot summary{color:var(--muted);text-decoration:underline;cursor:pointer}.foot details{flex-basis:100%}.legal{white-space:pre-wrap;color:var(--fg);max-height:240px;overflow-y:auto;margin:6px 0 0}
.check{display:flex;gap:8px;align-items:flex-start;color:var(--fg)}.check input{width:auto;margin:2px 0 0}.acts{display:flex;flex-wrap:wrap;gap:4px 14px;align-items:center}.pick{position:relative;display:inline-block;margin:8px 0 0;color:var(--muted);text-decoration:underline;cursor:pointer}.pick input{position:absolute;inset:0;opacity:0;cursor:pointer;padding:0}.pick:focus-within{outline:2px solid var(--accent);outline-offset:2px}.info{border:1px solid var(--line)}.two{display:flex;flex-wrap:wrap;gap:8px}.two button{width:auto;flex:1;margin-top:8px}.two .quiet{background:transparent;color:var(--fg);border:1px solid var(--line)}:focus-visible{outline:2px solid var(--fg);outline-offset:2px}
.row{display:flex;gap:6px}.row textarea{min-height:44px;flex:1}.row button{width:auto;margin:0;padding:0 14px}.link{background:none;border:0;color:var(--muted);text-decoration:underline;width:auto;padding:0;margin-top:8px;font-weight:400;font-size:12px}
@media (forced-colors:active){button{border:1px solid ButtonBorder}}
</style></head><body><main>${body}</main></body></html>`;
}

// The sentence shown when the chat cannot start now: the space's own, then when the team is back
const LOCALES = { fr: 'fr-FR', en: 'en-GB', es: 'es-ES', de: 'de-DE', it: 'it-IT', pt: 'pt-BR' };
function awayText(offer, look, lang) {
  if (!offer.on || offer.open) return null;
  const L = (k, v) => withLang(lang, () => t(k, v));
  const back = offer.next ? L('widget.chatBack', { when: new Intl.DateTimeFormat(LOCALES[lang], { timeZone: offer.timezone, weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }).format(new Date(offer.next)) }) : '';
  return [look.away || L(offer.why === 'hours' ? 'widget.chatClosedNow' : 'widget.chatOff'), back].filter(Boolean).join(' ');
}

// The page of the widget. state (preview of the settings only): form | chat | away | talk — nothing runs there
async function widgetBody({ w, lang, token, look, state = null, offer = null }) {
  const L = (k, v) => withLang(lang, () => t(k, v)), hide = on => (on ? '' : ' hidden');
  const [space] = await require('../../utils/globalDb').globalQuery('SELECT guild_name FROM guilds WHERE guild_id = ?', [w.guildId]);
  const { subjects } = await require('../../utils/memberPortal').openingForm(w.guildId);
  const rules = await require('../../utils/requesterFiles').uploadRules(w.db);
  const tree = state ? null : await require('../../utils/widgetBot').publicTree(w.db, w.guildId).catch(() => null);
  // The space's portal (v12): its name, links and legal texts under the form — never an organisation's
  const brand = await require('../../utils/portalBranding').brandingFor(w.db);
  const shownName = brand.name || space?.guild_name;
  const legal = (kind, label) => (!brand[kind] ? '' : brand[kind].url
    ? `<a href="${esc(brand[kind].url)}" target="_blank" rel="noopener noreferrer" translate="no">${esc(label)}</a>`
    : `<details><summary>${esc(label)}</summary><p class="legal" translate="no">${esc(brand[kind].text)}</p></details>`);
  const footer = [...brand.links.map(l => `<a href="${esc(l.url)}" target="_blank" rel="noopener noreferrer" translate="no">${esc(l.label)}</a>`),
    legal('terms', L('widget.terms')), legal('privacy', L('widget.privacyPolicy'))].filter(Boolean);
  const max = FILES_MAX, files = rules.enabled;
  const bubble = (who, name, text) => `<div class="b ${who}"><span class="who">${esc(name)}</span>${esc(text)}</div>`;
  return `<h1>${look.title ? `<span translate="no">${esc(look.title)}</span>` : `${esc(L('widget.title'))}${shownName ? ` · <span translate="no">${esc(shownName)}</span>` : ''}`}</h1>
${look.intro ? `<p class="legal" translate="no">${esc(look.intro)}</p>` : ''}
${tree ? `<section id="bot" aria-live="polite"><div id="bl" class="log"></div><div id="bb" class="bbtn"></div><button type="button" id="bh" class="link">${esc(L('widget.botTalk'))}</button></section>
<script type="application/json" id="bt">${JSON.stringify(tree).replace(/</g, '\\u003c')}</script>` : ''}
<div id="rs" role="status" hidden><p>${esc(L('widget.chatResume'))}</p><button type="button" id="rn" class="link" hidden>${esc(L('widget.chatNew'))}</button></div>
<p id="aw" class="msg info" role="status" tabindex="-1"${hide(state === 'away')}>${state === 'away' ? esc(awayText({ on: true, open: false, why: 'nobody', next: offer?.next, timezone: offer?.timezone }, look, lang)) : ''}</p>
<div id="tabs" class="tabs"${hide(state === 'chat')}><button type="button" id="tc" aria-pressed="${state === 'chat'}">${esc(L('widget.chatStart'))}</button><button type="button" id="tf" aria-pressed="${state !== 'chat'}">${esc(L('widget.chatForm'))}</button></div>
<p id="ci" class="note"${hide(state === 'chat')}>${esc(L('widget.chatIntro'))}</p>
<section id="cv"${hide(state === 'talk')} aria-label="${esc(L('widget.chatStart'))}"><div id="log" class="log" role="log" aria-live="polite" tabindex="0" aria-label="${esc(L('widget.chatLog'))}">${state === 'talk' ? bubble('v', L('widget.chatYou'), L('widget.previewAsk')) + bubble('s', 'Support', L('widget.previewAnswer')) : ''}</div>
<p id="cw" class="note"${hide(state !== 'talk')}>${esc(L('widget.chatWaiting'))}</p><p id="cy" class="note" role="status"${hide(state === 'talk')}>${esc(L('widget.chatTyping'))}</p>
<div id="cb"><div class="row"><textarea id="ct" maxlength="2000" aria-label="${esc(L('widget.chatPlaceholder'))}" placeholder="${esc(L('widget.chatPlaceholder'))}"></textarea><button type="button" id="cs">${esc(L('widget.chatSend'))}</button></div>
<div class="acts">${files ? `<label class="pick">${esc(L('widget.chatFile'))}<input id="cf" type="file" multiple></label>` : ''}<button type="button" id="ce" class="link">${esc(L('widget.chatEnd'))}</button></div>
<p id="cn" class="note" hidden>${esc(L('widget.chatNoStorage'))}</p></div>
<div id="ask" role="group" aria-labelledby="askt" class="msg info" hidden><p id="askt">${esc(L('widget.chatEndAsk'))}</p><div class="two"><button type="button" id="cy1">${esc(L('widget.chatEnd'))}</button><button type="button" id="cy0" class="quiet">${esc(L('widget.chatGoOn'))}</button></div></div>
<div id="cr" role="status" aria-live="polite"></div><button type="button" id="ca" hidden>${esc(L('widget.chatNew'))}</button></section>
<form id="f" novalidate${hide(state !== 'talk')}>
<label for="n">${esc(L('widget.name'))}</label><input id="n" name="name" maxlength="100" autocomplete="name">
<label for="e">${esc(L('widget.email'))}</label><input id="e" name="email" type="email" maxlength="254" required autocomplete="email">
${subjects.length ? `<label for="s">${esc(L('widget.subject'))}</label><select id="s" name="subject" required><option value=""></option>${subjects.map(s => `<option>${esc(s)}</option>`).join('')}</select>` : ''}
<label for="m">${esc(L('widget.message'))}</label><textarea id="m" name="message" maxlength="2000" required></textarea>
${files && state !== 'chat' ? `<label for="fi">${esc(L('widget.files', { max, mb: rules.maxMb }))}</label><input id="fi" name="files" type="file" multiple>` : ''}
<div id="k" class="kb" hidden><p>${esc(L('widget.maybe'))}</p><ul id="kl"></ul></div>
<label id="sh" class="check"${hide(state === 'chat')}><input type="checkbox" name="shared" value="1"><span>${esc(L('widget.chatShared'))}</span></label>
<div class="hp" aria-hidden="true"><label for="w">Website</label><input id="w" name="website" tabindex="-1" autocomplete="off"></div>
<input type="hidden" name="t" value="${state ? '' : esc(widget.stamp(w.guildId))}"><input type="hidden" name="path" id="bp">
<button id="b" type="submit">${esc(L('widget.send'))}</button>
<p class="note">${esc(L('widget.privacy'))}</p><div id="r" role="status" aria-live="polite"></div>
</form>
${footer.length ? `<footer class="foot">${footer.join('')}</footer>` : ''}${state ? '' : `
<script nonce="{nonce}">${CLIENT.frameScript({
    api: `/api/widget/${token}`, lang, key: `datick-chat:${w.guildId}`, keepMs: await chat.keepHours(w.db) * 3600e3, files: { max },
    T: { you: L('widget.chatYou'), sent: L('widget.sent'), error: L('portal.serverError'), tooMany: L('widget.tooManyFiles', { max }), ended: L('widget.chatEnded'), closed: L('widget.chatClosed'), waitLong: L('widget.chatWaitLong'), sending: L('widget.chatSending'), refused: L('widget.chatFileRefused', { names: '{names}' }) },
  })}</script>`}`;
}

pages.get('/widget/:token', async (req, res, next) => {
  const lang = langOf(req);
  const nonce = crypto.randomBytes(16).toString('base64');
  try {
    const w = await widget.resolveToken(req.params.token);
    const look = w ? await LOOK.lookOf(w.db) : { look: LOOK.EMPTY, portalColor: null };
    const color = LOOK.colorOf(look);
    const ready = w && await mailReady();
    res.setHeader('Content-Security-Policy', `default-src 'none'; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}'; connect-src 'self'; form-action 'none'; base-uri 'none'; frame-ancestors ${ready ? widget.frameAncestors(w.settings.origins) : '*'}`);
    res.removeHeader('X-Frame-Options');
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    res.setHeader('Cache-Control', 'no-store');
    const L = (k, v) => withLang(lang, () => t(k, v));
    if (!ready) return res.status(404).type('html').send(page({ lang, nonce, color, title: L('widget.title'), body: `<p>${esc(L('widget.unavailable'))}</p>` }));
    const body = await widgetBody({ w, lang, token: req.params.token, look: look.look });
    res.type('html').send(page({ lang, nonce, color, title: look.look.title || L('widget.title'), body: body.replace('<script nonce="{nonce}">', () => `<script nonce="${nonce}">`) }));
  } catch (err) { next(err); }
});

// ── Public API ──
const api = express.Router();

// Before sending, the visitor may find their answer: only public articles, only if the page is on
api.get('/:token/suggest', async (req, res) => {
  try {
    const w = await widget.resolveToken(req.params.token);
    const q = typeof req.query.q === 'string' ? req.query.q.slice(0, 2000) : '';
    const kb = require('../../utils/knowledgeBase');
    if (!w || !w.settings.enabled || !(await kb.kbEnabled(w.db))) return res.json([]);
    const matches = await require('../../utils/faq').findFaqMatches(w.db, q, 3, { publicOnly: true });
    res.json(matches.map(m => ({ id: m.id, question: m.question, url: kb.kbUrl(w.guildId, m.id) })));
  } catch (err) {
    console.error('widget suggest error:', err.message);
    res.json([]);
  }
});

// The form with files is sent as multipart (3 files at most)
const widgetUpload = (req, res, next) => (req.is('multipart/form-data')
  ? require('../../utils/requesterFiles').upload(FILES_MAX)(req, res, err => (err ? res.status(413).json({ error: withLang(langOf(req), () => t('portal.fileTooBig')) }) : next()))
  : next());
// Opens a ticket from the widget (form or chat): checks, limits, then like a DM → { ticketId, ownerId, user } or { status, error }
async function openFromWidget(req, w, lang, b, files = []) {
  const L = (k, v) => withLang(lang, () => t(k, v));
  const { guildId, db } = w;
  const visitor = require('../../utils/webOpening').checkVisitor(guildId, b, lang);
  if (visitor.error) return visitor;
  const { email, name } = visitor;
  const typed = typeof b.message === 'string' ? b.message.trim() : '';
  if (!typed || typed.length > 2000) return { status: 400, error: L('portal.describe') };
  // The steps of the question tree the visitor went through (v7, utils/widgetBot.js)
  const path = require('../../utils/widgetBot').cleanPath(b.path);
  const message = path ? `${typed}\n\n🧭 ${L('widget.botPath')} : ${path}` : typed;
  const { subjects } = await require('../../utils/memberPortal').openingForm(guildId);
  const subject = typeof b.subject === 'string' ? b.subject.trim().slice(0, 100) : '';
  if (subjects.length && !subjects.includes(subject)) return { status: 400, error: L('portal.pickSubject') };

  const r = await require('../../utils/webOpening').openForAddress({ guildId, db, client: req.app.locals.client, ip: req.ip, lang, email, name, message, subject, files, chat: !!b.chat });
  if (r.ticketId) await require('../../utils/exchanges').write(db, { connector: 'widget', direction: 'in', what: 'ticket', ticketId: r.ticketId });
  return r;
}

api.post('/:token/tickets', widgetUpload, async (req, res) => {
  const lang = langOf(req);
  const L = (k, v) => withLang(lang, () => t(k, v));
  try {
    const w = await widget.resolveToken(req.params.token);
    if (!w || !(await mailReady())) return res.status(404).json({ error: L('widget.unavailable') });
    const b = req.body || {};
    // Hidden field filled in: a robot, answered as if it worked
    if (typeof b.website === 'string' && b.website.trim()) return res.json({ ok: true });
    const r = await openFromWidget(req, w, lang, { ...b, chat: false }, Array.isArray(req.files) ? req.files : []);
    if (r.error) return res.status(r.status).json({ error: r.error });
    res.json({ ok: true });
  } catch (err) {
    console.error('widget ticket error:', err.message);
    res.status(500).json({ error: L('portal.serverError') });
  }
});

// ── Live chat (utils/liveChat.js, v7) ──
// What the button of the site looks like, read by /widget.js from any site: public, nothing personal
api.get('/:token/look', async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
  try {
    const w = await widget.resolveToken(req.params.token);
    if (!w) return res.status(404).json({});
    res.setHeader('Cache-Control', 'public, max-age=300');
    res.json(LOOK.buttonOf(await LOOK.lookOf(w.db)));
  } catch { res.status(404).json({}); }
});
const awayOf = async (w, lang) => awayText(await chat.offer(w.db), (await LOOK.lookOf(w.db)).look, lang);
api.get('/:token/chat', async (req, res) => {
  try {
    const w = await widget.resolveToken(req.params.token);
    if (!w || !w.settings.enabled || !(await mailReady())) return res.json({ available: false });
    const o = await chat.offer(w.db);
    res.json({ available: o.open, ...(o.on && !o.open ? { away: awayText(o, (await LOOK.lookOf(w.db)).look, langOf(req)) } : {}) });
  } catch { res.json({ available: false }); }
});
api.post('/:token/chat', async (req, res) => {
  const lang = langOf(req);
  const L = (k, v) => withLang(lang, () => t(k, v));
  try {
    const w = await widget.resolveToken(req.params.token);
    // off: the page keeps what was typed and offers the form
    if (!w || !(await mailReady()) || !(await chat.available(w.db))) return res.status(409).json({ error: L('widget.chatOff'), off: true, away: w ? await awayOf(w, lang) : null });
    const b = req.body || {};
    if (typeof b.website === 'string' && b.website.trim()) return res.status(409).json({ error: L('widget.chatOff') });
    const r = await openFromWidget(req, w, lang, { ...b, chat: true });
    if (r.error) return res.status(r.status).json({ error: r.error });
    const session = await chat.startSession(w.db, r.ticketId, r.ownerId);
    await require('../../utils/redis').getRedis().del(`chatopen:${r.ownerId}`).catch(() => null); // the session takes over
    chat.tell(w.guildId, r.ticketId, 'start');
    // Who is told, and how: Réglages → Notifications, « Chat du site »
    const [ticket] = await w.db('SELECT * FROM tickets WHERE id = ?', [r.ticketId]);
    require('../../utils/notifications').emit(w.db, w.guildId, 'chat_waiting', ticket, { by: r.user?.username || null, excerpt: String(b.message || '').trim(), client: req.app.locals.client });
    res.json({ ok: true, session, messages: await chat.messages(w.db, r.ticketId) });
  } catch (err) {
    console.error('widget chat error:', err.message);
    res.status(500).json({ error: L('portal.serverError') });
  }
});
// The session of a request. Its key is in a header (« /chat/live »); in the address, as the pages opened
// before v23.2 still send it, it is accepted too. null once the answer was sent: 404 only when the
// conversation is over (the page forgets it), 409 when the widget cannot be read now (the page tries again)
async function chatSession(req, res) {
  const w = await widget.resolveToken(req.params.token);
  if (!w) { res.status(409).json({ error: withLang(langOf(req), () => t('widget.unavailable')) }); return null; }
  const s = await chat.sessionOf(w.db, req.params.session === 'live' ? req.get('X-Chat-Session') : req.params.session);
  if (!s) { res.status(404).json({ error: withLang(langOf(req), () => t('widget.chatEnded')) }); return null; }
  return { w, s };
}
const visitorOf = async (w, s) => {
  const [contact] = await w.db('SELECT address FROM email_contacts WHERE owner_id = ?', [s.owner_id]).catch(() => []);
  return require('../../utils/webRequesters').webUserFor(s.owner_id, contact?.address || '', w.guildId);
};
// What the page displayed; a page opened before v23.2 only says what it received
async function readUpTo(w, s, id) { if (await chat.markRead(w.db, s, id)) chat.tell(w.guildId, s.ticket_id, 'read'); }
const VISITOR = 'visiteur';
const visitorTypes = (w, s, stop = false) => require('../../utils/sse').broadcast('typing', { ticketId: s.ticket_id, userId: VISITOR, username: s.owner_tag || 'Visiteur', mode: 'reply', stop }, w.guildId);

api.get('/:token/chat/:session', async (req, res) => {
  try {
    const c = await chatSession(req, res);
    if (!c) return;
    const { w, s } = c;
    await readUpTo(w, s, req.query.read ?? req.query.after);
    // Told once every few seconds, whatever the page asks
    if (req.query.typing && s.status === 'open' && await allowBurst(`chattyping:${s.id}`, 1, 4000)) visitorTypes(w, s);
    res.json({ open: s.status === 'open', messages: await chat.messages(w.db, s.ticket_id, req.query.after), typing: await chat.isStaffTyping(w.guildId, s.ticket_id) });
  } catch { res.status(500).json({ error: 'Erreur' }); }
});
// Files, with the rules of the form: real type, size, antivirus, room of the space (utils/requesterFiles.js)
api.post('/:token/chat/live/files', async (req, res, next) => {
  // Refused before the files are read
  try {
    req.params.session = 'live';
    const c = await chatSession(req, res);
    if (!c) return;
    const L = k => withLang(langOf(req), () => t(k));
    if (c.s.status !== 'open') return res.status(409).json({ error: L('portal.closed') });
    if (!(await allowBurst(`chatfile:${c.s.owner_id}`, 10, 60 * 1000))) return res.status(429).json({ error: L('portal.tooManyMessages') });
    req.chat = c;
    next();
  } catch (err) { console.error('widget chat files error:', err.message); res.status(500).json({ error: 'Erreur' }); }
}, widgetUpload, async (req, res) => {
  const lang = langOf(req), L = (k, v) => withLang(lang, () => t(k, v)), { w, s } = req.chat;
  try {
    const files = Array.isArray(req.files) ? req.files : [], R = require('../../utils/requesterFiles');
    if (!files.length || !(await R.uploadRules(w.db)).enabled) return res.status(400).json({ error: L('portal.notSent') });
    const [ticket] = await w.db('SELECT * FROM tickets WHERE id = ?', [s.ticket_id]);
    if (ticket?.status !== 'open') return res.status(409).json({ error: L('portal.closed') });
    const tm = require('../../utils/ticketManager').createManager(w.db, req.app.locals.client, w.guildId);
    const r = await withLang(lang, async () => R.addFiles({ db: w.db, guildId: w.guildId, tm, ticket, user: await visitorOf(w, s), files }));
    if (!r.sent) return res.status(409).json({ error: L('portal.notSent') });
    chat.tell(w.guildId, s.ticket_id, 'message');
    res.json({ ok: true, files: r.files.map(({ name, kept }) => ({ name, kept })), messages: await chat.messages(w.db, s.ticket_id, req.query.after) });
  } catch (err) { console.error('widget chat files error:', err.message); res.status(500).json({ error: L('portal.serverError') }); }
});
api.post('/:token/chat/:session', async (req, res) => {
  const lang = langOf(req);
  const L = (k, v) => withLang(lang, () => t(k, v));
  try {
    const c = await chatSession(req, res);
    if (!c) return;
    const { w, s } = c;
    if (s.status !== 'open') return res.status(409).json({ error: L('portal.closed') });
    const text = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
    if (!text || text.length > 2000) return res.status(400).json({ error: L('portal.messageLength') });
    if (!(await allowBurst(`chatmsg:${s.owner_id}`, 20, 60 * 1000))) return res.status(429).json({ error: L('portal.tooManyMessages') });
    const [ticket] = await w.db('SELECT * FROM tickets WHERE id = ?', [s.ticket_id]);
    const tm = require('../../utils/ticketManager').createManager(w.db, req.app.locals.client, w.guildId);
    const sent = await tm.relayToTicket(ticket, await visitorOf(w, s), text, []);
    if (!sent) return res.status(409).json({ error: L('portal.notSent') });
    visitorTypes(w, s, true);
    chat.tell(w.guildId, s.ticket_id, 'message');
    res.json({ ok: true, messages: await chat.messages(w.db, s.ticket_id, req.body?.after) });
  } catch (err) { console.error('widget chat message error:', err.message); res.status(500).json({ error: L('portal.serverError') }); }
});
api.post('/:token/chat/:session/end', async (req, res) => {
  try {
    const w = await widget.resolveToken(req.params.token);
    const s = w ? await chat.sessionOf(w.db, req.params.session === 'live' ? req.get('X-Chat-Session') : req.params.session) : null;
    if (s) {
      if (req.query.read) await readUpTo(w, s, req.query.read);
      if (await chat.endSession(w.db, s.id)) chat.tell(w.guildId, s.ticket_id, 'end');
    }
    res.json({ ok: true });
  } catch { res.json({ ok: true }); }
});

// ── Settings (founders) ──
const settings = express.Router();
const { recordEvent, dashboardActor } = require('../../utils/audit');

const view = async (req) => {
  const s = await widget.settingsOf(req.guildDb), { look, portalColor } = await LOOK.lookOf(req.guildDb);
  const [c] = await req.guildDb('SELECT widget_chat_calendar_id AS id FROM guild_config WHERE id = 1'), color = LOOK.colorOf({ look, portalColor });
  return {
    enabled: s.enabled, token: s.token, origins: s.origins, chat: await chat.enabled(req.guildDb), snippet: s.token ? widget.snippet(base(), s.token) : null, url: s.token ? `${base()}/widget/${s.token}` : null, mailReady: await mailReady(),
    // v23.2
    look, calendarId: c?.id || null, keepHours: await chat.keepHours(req.guildDb), offer: await chat.offer(req.guildDb), portalColor, button: { color: look.color || LOOK.DEFAULT_COLOR, ink: LOOK.inkOn(look.color || LOOK.DEFAULT_COLOR) }, page: { color, ink: LOOK.inkOn(color) },
  };
};
// What a page may have changed, compared with what it showed (« expected »)
const EDITED = ['enabled', 'origins', 'chat', 'look', 'calendarId', 'keepHours'];

settings.get('/', async (req, res, next) => {
  try { res.json(await view(req)); } catch (err) { next(err); }
});

settings.put('/', async (req, res, next) => {
  try {
    const b = req.body || {}, G = require('../../utils/configGuard');
    const look = b.look === undefined ? null : LOOK.clean(b.look);
    if (look?.error) return res.status(400).json({ error: look.error });
    if (b.keepHours !== undefined && !chat.KEEP_HOURS.includes(Number(b.keepHours))) return res.status(400).json({ error: 'Durée inconnue' });
    if (b.calendarId && !(await require('../../utils/calendars').calendarOf(req.guildDb, b.calendarId))) return res.status(400).json({ error: 'Calendrier introuvable' });
    const r = await G.alone(req.guildId, async () => {
      if (b.expected && typeof b.expected === 'object') {
        const now = await view(req), moved = EDITED.filter(k => Object.hasOwn(b.expected, k) && !G.same(now[k], b.expected[k]));
        if (moved.length) {
          const [ev] = await req.guildDb("SELECT actor_tag, created_at FROM audit_log WHERE action = 'widget_settings' ORDER BY id DESC LIMIT 1").catch(() => []);
          return { status: 409, error: 'Le widget a été modifié entre-temps', conflict: { current: now, by: ev?.actor_tag || null, at: ev?.created_at || null } };
        }
      }
      const saved = await widget.saveSettings(req.guildDb, req.guildId, { enabled: b.enabled === true, origins: b.origins ?? '' });
      if (saved.error) return saved;
      const set = {};
      if (b.chat !== undefined) set.widget_chat = b.chat ? 1 : 0;
      if (look) set.widget_look = JSON.stringify(look.value);
      if (b.calendarId !== undefined) set.widget_chat_calendar_id = Number(b.calendarId) || null;
      if (b.keepHours !== undefined) set.widget_chat_keep_hours = Number(b.keepHours);
      const cols = Object.keys(set);
      if (cols.length) await req.guildDb(`UPDATE guild_config SET ${cols.map(c => `${c} = ?`).join(', ')} WHERE id = 1`, Object.values(set));
      return saved;
    });
    if (r.error) return res.status(r.status || 400).json({ error: r.error, ...(r.conflict ? { conflict: r.conflict } : {}) });
    await recordEvent(req.guildDb, { actor: dashboardActor(req), action: 'widget_settings', details: { enabled: b.enabled === true, origins: widget.parseOrigins(b.origins ?? '').length, ...(b.chat !== undefined ? { chat: !!b.chat } : {}) } });
    res.json(await view(req));
  } catch (err) { next(err); }
});

// POST /api/widget-settings/preview { look, calendarId, state: form | chat | away | talk, lang } — the real page as
// it would be, saved or not: written, nothing runs and nothing is kept
settings.post('/preview', async (req, res, next) => {
  try {
    const b = req.body || {}, look = LOOK.clean(b.look || {});
    if (look.error) return res.status(400).json({ error: look.error });
    const lang = LANGS.includes(b.lang) ? b.lang : 'fr', { portalColor } = await LOOK.lookOf(req.guildDb), C = require('../../utils/calendars');
    const cal = b.state === 'away' ? await C.calendarOf(req.guildDb, b.calendarId) : null, next_ = cal && C.nextOpening(C.asCal(cal));
    const body = await widgetBody({ w: { guildId: req.guildId, db: req.guildDb }, lang, look: look.value, state: ['chat', 'away', 'talk'].includes(b.state) ? b.state : 'form', offer: next_ ? { next: new Date(next_).toISOString(), timezone: cal.timezone } : null });
    res.json({ html: page({ lang, nonce: '', color: LOOK.colorOf({ look: look.value, portalColor }), title: look.value.title || 'Widget', body }) });
  } catch (err) { next(err); }
});

// GET / PUT /api/widget-settings/bot — the question tree (utils/widgetBot.js, v7)
settings.get('/bot', async (req, res, next) => { try { res.json(await require('../../utils/widgetBot').getBot(req.guildDb)); } catch (err) { next(err); } });
settings.put('/bot', async (req, res, next) => {
  try {
    const B = require('../../utils/widgetBot');
    const r = await B.saveBot(req.guildDb, req.body || {});
    if (r.error) return res.status(400).json({ error: r.error });
    await recordEvent(req.guildDb, { actor: dashboardActor(req), action: 'widget_bot', details: { enabled: !!req.body?.enabled, steps: (req.body?.nodes || []).length } });
    res.json(await B.getBot(req.guildDb));
  } catch (err) { next(err); }
});

// A new public token: the code pasted on the sites stops working until replaced
settings.post('/token', async (req, res, next) => {
  try {
    await widget.regenerateToken(req.guildDb, req.guildId);
    await recordEvent(req.guildDb, { actor: dashboardActor(req), action: 'widget_token', details: null });
    res.json(await view(req));
  } catch (err) { next(err); }
});

module.exports = { pages, api, settings };

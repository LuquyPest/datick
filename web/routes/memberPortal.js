// Member web space (/espace): sign in with Discord or with a link sent by e-mail (v4), then one's
// own tickets: follow, answer, open. The member identity lives in req.session.member and never
// grants dashboard access; a staff member already signed in to the dashboard is recognised too.
// Signed in by e-mail, the member is « web:<hash of the address> » (utils/webRequesters.js).
const express = require('express');
const crypto = require('crypto');
const router = express.Router();
const { listMemberTickets, memberTicket, memberTranscriptHtml, memberGuilds, isMemberGuild, guildFaq, openingForm } = require('../../utils/memberPortal');
const { getTenantDb } = require('../../utils/tenantDb');
const { createManager } = require('../../utils/ticketManager');
const { isBlacklistedIn } = require('../../utils/guildScan');
const { allowBurst } = require('../../utils/rateLimit');
const { t, withLang, LANGS, rememberLocale } = require('../../utils/i18n');
const { getRedis } = require('../../utils/redis');
const web = require('../../utils/webRequesters');
const { memberIds } = require('../../utils/memberPortal');
const { recordEvent } = require('../../utils/audit');
const KB = require('../../utils/knowledgeBase');

const LINK_MINUTES = 15;
const linkKey = token => `memberlink:${crypto.createHash('sha256').update(token).digest('hex')}`;

// Language of the member space: the one picked on the page (X-Member-Lang), else the browser's
// (English for another language), French without any header
const portalLang = req => {
  const picked = String(req.get('X-Member-Lang') || req.query?.lang || '').toLowerCase();
  if (LANGS.includes(picked)) return picked;
  return req.get('Accept-Language') ? (req.acceptsLanguages(...LANGS) || 'en') : 'fr';
};
const tr = (req, key, vars) => withLang(portalLang(req), () => t(key, vars));

const memberOf = req => req.session.member
  || (req.session.user && { id: req.session.user.id, username: req.session.user.username, avatar: req.session.user.avatar || null, viaDashboard: true });

function requireMember(req, res, next) {
  const m = memberOf(req);
  if (!m) return res.status(401).json({ error: tr(req, 'portal.notSignedIn') });
  req.member = m;
  next();
}

// GET /api/member/auth/discord — Discord sign-in (identity only), back through the dashboard callback
router.get('/auth/discord', (req, res) => {
  const { config } = require('../../utils/config');
  if (!config.clientId || !config.dashboard?.discordClientSecret) return res.redirect('/espace?error=discord_off');
  const state = crypto.randomBytes(16).toString('hex');
  req.session.oauthState = state;
  req.session.oauthPurpose = 'member';
  const url = new URL('https://discord.com/oauth2/authorize');
  url.searchParams.set('client_id', config.clientId);
  url.searchParams.set('redirect_uri', config.dashboard.discordCallbackUrl);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('scope', 'identify');
  url.searchParams.set('state', state);
  res.redirect(url.toString());
});

// GET /api/member/login-options — the ways to sign in on this instance (public)
router.get('/login-options', async (req, res) => {
  const { config } = require('../../utils/config');
  const mail = await require('../../utils/instanceMail').mailSettings().catch(() => ({ enabled: false }));
  const orgSso = await require('../../utils/orgSso').anyFor('members').catch(() => false); // v10
  res.json({ discord: !!(config.clientId && config.dashboard?.discordClientSecret), email: !!mail.enabled, orgSso });
});

// POST /api/member/auth/email { email } — sends a sign-in link (15 min, single use). Same answer
// whatever the address; a few links per address and per quarter of an hour at most.
router.post('/auth/email', async (req, res) => {
  try {
    const { EMAIL_RE } = require('../../utils/emailTickets');
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    if (!EMAIL_RE.test(email) || email.length > 254) return res.status(400).json({ error: tr(req, 'portal.badEmail') });
    // v12 (2.7): an organisation that requires its SSO for its (proven) domains: no e-mail link
    const ssoP = await require('../../utils/orgSso').requiredFor(email, 'members');
    if (ssoP) return res.status(403).json({ error: tr(req, 'portal.ssoRequired', { name: ssoP.name }), ssoRequired: { id: ssoP.id, name: ssoP.name } });
    const mail = require('../../utils/instanceMail');
    if (!(await mail.mailSettings()).enabled) return res.status(409).json({ error: tr(req, 'portal.emailOff') });
    if (!(await allowBurst(`memberlink:${web.webOwnerIdFor(email)}`, 3, LINK_MINUTES * 60 * 1000))) return res.json({ ok: true });
    const { portalUrl } = require('../../utils/memberPortal');
    const base = portalUrl();
    if (!base) return res.status(409).json({ error: tr(req, 'portal.emailOff') });
    const token = crypto.randomBytes(32).toString('base64url');
    const lang = portalLang(req);
    await getRedis().set(linkKey(token), JSON.stringify({ email, lang }), 'EX', LINK_MINUTES * 60);
    // In the fragment: never sent to a server, nor in a Referer
    await mail.sendInstanceMail({ to: email, template: 'loginLink', lang, vars: { link: `${base}/connexion#${token}`, minutes: LINK_MINUTES } });
    res.json({ ok: true });
  } catch (err) {
    console.error('member link:', err.message);
    res.status(502).json({ error: tr(req, 'portal.mailFailed') });
  }
});

// POST /api/member/auth/email/verify { token } — opens the member session; the link is used up
router.post('/auth/email/verify', async (req, res) => {
  const token = typeof req.body?.token === 'string' ? req.body.token : '';
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) return res.status(400).json({ error: tr(req, 'portal.linkInvalid') });
  const raw = await getRedis().getdel(linkKey(token)).catch(() => null);
  if (!raw) return res.status(400).json({ error: tr(req, 'portal.linkInvalid') });
  const { email, lang } = JSON.parse(raw);
  const member = { id: web.webOwnerIdFor(email), username: email, avatar: null, email };
  // New session ID; an open dashboard session in the same browser is kept
  const keep = Object.fromEntries(Object.entries(req.session).filter(([k]) => k !== 'cookie'));
  req.session.regenerate(async err => {
    if (err) return res.status(500).json({ error: tr(req, 'portal.serverError') });
    Object.assign(req.session, keep);
    req.session.member = member;
    await rememberLocale(member.id, lang);
    res.json({ ok: true, member });
  });
});

router.get('/me', requireMember, (req, res) => res.json(req.member));

// Push notifications of the requester (v11, utils/memberPush.js): a staff reply shows on the browser
router.get('/push/key', requireMember, (req, res) => {
  const key = require('../../utils/config').config.vapid?.publicKey;
  if (!key) return res.status(501).json({ error: 'Notifications non configurées sur cette instance' });
  res.json({ publicKey: key });
});
router.post('/push/subscribe', requireMember, async (req, res, next) => {
  try {
    const r = await require('../../utils/memberPush').subscribe(memberIds(req.member), req.body);
    if (r.error) return res.status(r.status || 400).json({ error: r.error });
    res.json(r);
  } catch (err) { next(err); }
});
router.post('/push/unsubscribe', requireMember, async (req, res, next) => {
  try {
    const r = await require('../../utils/memberPush').unsubscribe(memberIds(req.member), req.body?.endpoint);
    if (r.error) return res.status(r.status || 400).json({ error: r.error });
    res.json(r);
  } catch (err) { next(err); }
});

// POST /api/member/logout — ends the member session (a dashboard session stays open)
router.post('/logout', (req, res) => {
  delete req.session.member;
  res.json({ ok: true });
});

// v14.9: a ticket followed by its link, without signing in (utils/followLinks.js). The session only
// opens that ticket, and only on the routes of a ticket below; checked again at every request.
router.post('/follow', async (req, res) => {
  try {
    const ip = crypto.createHash('sha256').update(String(req.ip)).digest('hex').slice(0, 24);
    if (!(await allowBurst(`followip:${ip}`, 30, 10 * 60 * 1000))) return res.status(429).json({ error: tr(req, 'portal.tooManyMessages') });
    const { guildId, ticketId, secret } = req.body || {};
    const found = await require('../../utils/followLinks').open(String(guildId), Number(ticketId), secret);
    if (!found) return res.status(404).json({ error: tr(req, 'portal.followInvalid') });
    const brand = await require('../../utils/followLinks').brandOf(String(guildId), Number(ticketId));
    const keep = Object.fromEntries(Object.entries(req.session).filter(([k]) => k !== 'cookie'));
    req.session.regenerate(err => {
      if (err) return res.status(500).json({ error: tr(req, 'portal.serverError') });
      const before = Object.entries(keep.follow || {}).filter(([k]) => k !== found.key).slice(-9);
      Object.assign(req.session, keep, { follow: Object.fromEntries([...before, [found.key, found.version]]) });
      res.json({ ok: true, brand });
    });
  } catch (err) { console.error('follow:', err.message); res.status(500).json({ error: tr(req, 'portal.serverError') }); }
});
async function requireTicket(req, res, next) {
  try {
    const m = await require('../../utils/followLinks').memberOf(req.session, req.params.guildId, req.params.ticketId);
    if (!m) return requireMember(req, res, next);
    req.member = m;
    next();
  } catch (err) { next(err); }
}

router.get('/tickets', requireMember, async (req, res) => {
  try {
    res.json(await listMemberTickets(req.member, req.app.locals.client));
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: tr(req, 'portal.serverError') });
  }
});

// GET /api/member/approvals — the agreements asked from this person, by e-mail, not answered yet (v15.5)
// POST /api/member/guilds/:guildId/approvals/:id/decide { decision, comment } — the answer, once
router.get('/approvals', requireMember, async (req, res) => {
  try { res.json(await require('../../utils/memberTodo').approvalsOf(req.member)); }
  catch (err) { console.error(err); res.status(500).json({ error: tr(req, 'portal.serverError') }); }
});
router.post('/guilds/:guildId/approvals/:id/decide', requireMember, async (req, res) => {
  try {
    if (!(await allowBurst(`memberappr:${req.member.id}`, 20, 60 * 1000))) return res.status(429).json({ error: tr(req, 'portal.tooManyMessages') });
    const found = await require('../../utils/memberTodo').approvalFor(req.member, req.params.guildId, req.params.id);
    if (!found) return res.status(404).json({ error: tr(req, 'portal.ticketNotFound') });
    const client = req.app.locals.client, guildId = req.params.guildId, { db, approval } = found;
    await require('../../utils/approvals').decide({ db, client, guildId, approval, decision: req.body?.decision, comment: req.body?.comment, decider: { tag: approval.approver_name }, tm: createManager(db, client, guildId) });
    res.json({ ok: true });
  } catch (err) {
    if (err.status) return res.status(err.status).json({ error: err.message });
    console.error(err); res.status(500).json({ error: tr(req, 'portal.serverError') });
  }
});

async function loadOwn(req, res, { allowOrg = false } = {}) {
  const data = await memberTicket(req.member, req.params.guildId, parseInt(req.params.ticketId), req.app.locals.client, { allowOrg });
  if (!data) res.status(404).json({ error: tr(req, 'portal.ticketNotFound') });
  return data;
}

router.get('/tickets/:guildId/:ticketId', requireTicket, async (req, res) => {
  try {
    // A ticket of their organisation (v5.3): read only, without its files
    const data = await loadOwn(req, res, { allowOrg: true });
    if (!data) return;
    // The tasks the staff made visible (v5.4)
    data.tasks = await require('../../utils/tasks').visibleTasks(getTenantDb(data.guild.id), data.ticket.id);
    data.ticket.service = await require('../../utils/catalog').followedBy(getTenantDb(data.guild.id), data.ticket.id); // v19.2: its usual delay, an agreement awaited
    if (data.access === 'org') return res.json({ ...data, files: [], upload: { enabled: false } });
    // The files of the conversation, and what may be sent (v5.0)
    const db = getTenantDb(data.guild.id);
    // v12 (ROADMAP 2.6): the files the staff restricted are not shown to the requester
    const files = (await require('../../utils/emailAttachments').listForTicket(db, data.ticket.id).catch(() => []))
      .filter(f => !f.access || f.access === 'all')
      .map(f => ({ id: f.id, filename: f.filename, size: f.size, created_at: f.created_at }));
    res.json({ ...data, files, upload: await require('../../utils/requesterFiles').uploadRules(db) });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: tr(req, 'portal.serverError') });
  }
});

// GET /api/member/tickets/:guildId/:ticketId/transcript — the conversation as an HTML file
router.get('/tickets/:guildId/:ticketId/transcript', requireTicket, async (req, res) => {
  try {
    const data = await loadOwn(req, res);
    if (!data) return;
    res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'");
    res.setHeader('Content-Disposition', `attachment; filename="ticket-${data.ticket.id}.html"`);
    res.type('html').send(memberTranscriptHtml(data, req.member.username, portalLang(req)));
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: tr(req, 'portal.serverError') });
  }
});

// ── Servers, public help, opening a ticket, answering ──

router.get('/guilds', requireMember, async (req, res) => {
  try { res.json(await memberGuilds(req.member, req.app.locals.client)); } catch (err) { console.error(err); res.status(500).json({ error: tr(req, 'portal.serverError') }); }
});

async function guildOf(req, res) {
  const g = await isMemberGuild(req.member, req.params.guildId, req.app.locals.client);
  if (!g) res.status(404).json({ error: tr(req, 'portal.guildNotFound') });
  return g;
}

router.get('/guilds/:guildId/faq', requireMember, async (req, res) => {
  try {
    if (!(await guildOf(req, res))) return;
    res.json(await guildFaq(req.params.guildId, req.member));
  } catch (err) { console.error(err); res.status(500).json({ error: tr(req, 'portal.serverError') }); }
});

// v19.3: an article opened, « did it help? », a search that shows nothing — on the articles this member sees.
// A number and a comment are kept, never who; the team looking at its own space does not count as a reader
async function memberArticle(req, res) {
  if (!(await guildOf(req, res))) return null;
  const a = (await guildFaq(req.params.guildId, req.member)).find(x => x.id === parseInt(req.params.id));
  if (!a) res.status(404).json({ error: tr(req, 'portal.serverError') });
  return a || null;
}
router.post('/guilds/:guildId/faq/:id/read', requireMember, async (req, res) => {
  try {
    const a = await memberArticle(req, res);
    if (!a) return;
    if (!req.member.viaDashboard && await allowBurst(`kbread:${req.params.guildId}:${a.id}:${req.member.id}`, 1, 3600 * 1000)) await KB.countRead(getTenantDb(req.params.guildId), a.id);
    res.json({ ok: true });
  } catch (err) { console.error(err); res.status(500).json({ error: tr(req, 'portal.serverError') }); }
});
router.post('/guilds/:guildId/faq/:id/feedback', requireMember, async (req, res) => {
  try {
    const a = await memberArticle(req, res);
    if (!a) return;
    if (!(await allowBurst(`kbfb:${req.params.guildId}:${a.id}:${req.member.id}`, 1, 24 * 3600 * 1000))) return res.status(429).json({ error: tr(req, 'portal.tooManyMessages') });
    await KB.keepFeedback(getTenantDb(req.params.guildId), a.id, req.body?.helpful === true, req.body?.comment);
    res.json({ ok: true });
  } catch (err) { console.error(err); res.status(500).json({ error: tr(req, 'portal.serverError') }); }
});
router.post('/guilds/:guildId/faq/searches', requireMember, async (req, res) => {
  try {
    if (!(await guildOf(req, res))) return;
    if (!(await allowBurst(`kbsearch:${req.params.guildId}:${req.member.id}`, 20, 3600 * 1000))) return res.json({ ids: [] });
    const db = getTenantDb(req.params.guildId), seen = await guildFaq(req.params.guildId, req.member);
    const words = new Map(seen.length ? (await db('SELECT id, keywords FROM faq_entries WHERE id IN (?)', [seen.map(a => a.id)])).map(r => [r.id, r.keywords]) : []);
    const q = req.body?.q, rows = seen.map(a => ({ ...a, keywords: words.get(a.id) || '' }));
    res.json({ ids: req.member.viaDashboard ? [] : await KB.missed(db, q, rows) });
  } catch (err) { console.error(err); res.status(500).json({ error: tr(req, 'portal.serverError') }); }
});

router.get('/guilds/:guildId/form', requireMember, async (req, res) => {
  try {
    if (!(await guildOf(req, res))) return;
    const subject = typeof req.query.subject === 'string' ? req.query.subject.slice(0, 100) : undefined;
    res.json({ ...(await openingForm(req.params.guildId, subject)), upload: await require('../../utils/requesterFiles').uploadRules(getTenantDb(req.params.guildId)) });
  } catch (err) { console.error(err); res.status(500).json({ error: tr(req, 'portal.serverError') }); }
});

// GET /api/member/guilds/:guildId/home — the home page of this member (v14), or null: the list of tickets
router.get('/guilds/:guildId/home', requireMember, async (req, res) => {
  try {
    if (!(await guildOf(req, res))) return;
    res.json({ home: await require('../../utils/portalHome').homeFor(getTenantDb(req.params.guildId), memberIds(req.member)) });
  } catch (err) { console.error(err); res.status(500).json({ error: tr(req, 'portal.serverError') }); }
});

// v23.5: one's own requests about one's data, when the space offers it (Réglages → Données personnelles)
//   GET  /api/member/guilds/:guildId/privacy  → { on, requests }
//   POST /api/member/guilds/:guildId/privacy  { kind, message } → one at a time of each kind
router.get('/guilds/:guildId/privacy', requireMember, async (req, res) => {
  try {
    if (!(await guildOf(req, res))) return;
    const P = require('../../utils/privacyRequests'), db = getTenantDb(req.params.guildId);
    const on = (await P.settings(db)).memberRequests;
    res.set('Cache-Control', 'no-store').json({ on, requests: on ? await P.memberList(db, memberIds(req.member)) : [] });
  } catch (err) { console.error(err); res.status(500).json({ error: tr(req, 'portal.serverError') }); }
});
router.post('/guilds/:guildId/privacy', requireMember, async (req, res) => {
  try {
    if (!(await guildOf(req, res))) return;
    const P = require('../../utils/privacyRequests'), guildId = req.params.guildId, db = getTenantDb(guildId);
    if (!(await P.settings(db)).memberRequests) return res.status(403).json({ error: tr(req, 'portal.privacy.off') });
    if (!(await allowBurst(`privacy:${guildId}:${req.member.id}`, 10, 24 * 3600 * 1000))) return res.status(429).json({ error: tr(req, 'portal.privacy.tooMany') });
    const r = await P.memberCreate(db, guildId, req.member, memberIds(req.member), { kind: req.body?.kind, message: req.body?.message });
    if (r.key) return res.status(r.status).json({ error: tr(req, r.key) });
    res.status(201).json({ on: true, requests: await P.memberList(db, memberIds(req.member)) });
  } catch (err) { console.error(err); res.status(500).json({ error: tr(req, 'portal.serverError') }); }
});

// GET /api/member/guilds/:guildId/catalog — the services the requester can ask for (v5.3)
router.get('/guilds/:guildId/catalog', requireMember, async (req, res) => {
  try {
    if (!(await guildOf(req, res))) return;
    const catalog = require('../../utils/catalog'), db = getTenantDb(req.params.guildId);
    const orgs = await catalog.memberOrgs(db, memberIds(req.member));
    const services = (await catalog.listServices(db, { activeOnly: true })).filter(s => catalog.visibleTo(s, orgs));
    // What the ticket becomes (team, priority…) stays on the staff side
    const asks = type => services.some(s => s.fields.some(f => f.type === type));
    res.json({ services: services.map(catalog.forRequester),
      ...(asks('person') ? { people: await catalog.colleagues(db, memberIds(req.member)) } : {}) }); // v14: only when a form asks for a colleague
  } catch (err) { console.error(err); res.status(500).json({ error: tr(req, 'portal.serverError') }); }
});

// Refusal reasons shared by opening and answering (same rules as in DMs)
async function memberBlocked(db, member) {
  for (const id of memberIds(member)) if (await isBlacklistedIn(db, id)) return 'portal.blocked';
  return null;
}

// Who writes, for the ticket code: the Discord user, or (signed in by e-mail) a user-like object
// whose « DMs » are e-mails — ownerId: the identity the ticket knows them by
async function requesterFor(req, guildId, ownerId = req.member.id) {
  if (!req.member.email) return req.app.locals.client.users.fetch(ownerId).catch(() => null);
  if (web.isWebOwner(ownerId)) {
    await web.rememberAddress(getTenantDb(guildId), ownerId, req.member.email);
    return web.webUserFor(ownerId, req.member.email, guildId);
  }
  return require('../../utils/emailTickets').userFor(ownerId, req.member.email, null, guildId);
}

// GET /api/member/guilds/:guildId/assets — their own elements of the inventory (v7), to say which
// one a new ticket is about
router.get('/guilds/:guildId/assets', requireMember, async (req, res) => {
  try {
    const guild = await guildOf(req, res);
    if (!guild) return;
    res.json({ assets: await require('../../utils/assetLinks').ofRequester(getTenantDb(guild.id), memberIds(req.member)) });
  } catch (err) { console.error(err); res.status(500).json({ error: tr(req, 'portal.serverError') }); }
});

// GET /api/member/guilds/:guildId/element/:code — the element whose label was scanned (v12.4)
router.get('/guilds/:guildId/element/:code', requireMember, async (req, res) => {
  try {
    const guild = await guildOf(req, res);
    if (!guild) return;
    if (!(await allowBurst(`assetqr:${req.member.id}`, 30, 60 * 1000))) return res.status(429).json({ error: tr(req, 'portal.tooManyMessages') });
    const db = getTenantDb(guild.id);
    const a = await require('../../utils/assets').enabled(db) ? await require('../../utils/assetQr').byCode(db, req.params.code) : null;
    // Its name and type only: neither its owner nor its number
    res.json({ element: a ? { name: a.name, typeName: a.typeName, typeIcon: a.typeIcon } : null });
  } catch (err) { console.error(err); res.status(500).json({ error: tr(req, 'portal.serverError') }); }
});

// GET /api/member/guilds/:guildId/contract — the contract in force of the organisation whose tickets
// this member may read (v7): its name, kind and balance, nothing internal
router.get('/guilds/:guildId/contract', requireMember, async (req, res) => {
  try {
    const guild = await guildOf(req, res);
    if (!guild) return;
    const db = getTenantDb(guild.id);
    let contract = null;
    for (const orgId of await require('../../utils/memberPortal').orgScope(db, memberIds(req.member))) {
      const c = await require('../../utils/contracts').activeFor(db, orgId);
      if (c) { contract = { name: c.name, kind: c.kind, quota: c.quota, used: c.used, remaining: c.remaining, percent: c.percent, startsOn: c.startsOn, endsOn: c.endsOn }; break; }
    }
    res.json({ contract });
  } catch (err) { console.error(err); res.status(500).json({ error: tr(req, 'portal.serverError') }); }
});

// GET /api/member/guilds/:guildId/organization — « Mon organisation » (v8): for the people who may
// read their organisation's tickets, its contracts, its inventory (read only) and its history.
// Nothing internal: no notes, no costs, no custom fields of the inventory, no confidential ticket.
router.get('/guilds/:guildId/organization', requireMember, async (req, res) => {
  try {
    const guild = await guildOf(req, res);
    if (!guild) return;
    const db = getTenantDb(guild.id);
    const ids = await require('../../utils/memberPortal').orgScope(db, memberIds(req.member));
    // v12 (ROADMAP 3.5): the organisations this member administers, even without reading their tickets
    const admin = (await require('../../utils/orgDelegation').adminScope(db, memberIds(req.member))).orgs;
    const out = [];
    for (const orgId of [...ids, ...admin.filter(id => !ids.includes(id))].slice(0, 20)) {
      const [o] = await db('SELECT id, name, parent_id, portal_visibility FROM organizations WHERE id = ?', [orgId]);
      if (!o) continue;
      if (!ids.includes(orgId)) { out.push({ id: o.id, name: o.name, admin: true, canRead: false, portalVisibility: o.portal_visibility || 'none', contracts: [], assets: [], tickets: [], stats: { open: 0, closed90: 0, avgHours: null } }); continue; }
      const contracts = (await require('../../utils/contracts').listContracts(db, orgId)).map(c => ({ name: c.name, kind: c.kind, quota: c.quota, used: c.used, remaining: c.remaining, percent: c.percent, startsOn: c.startsOn, endsOn: c.endsOn, state: c.state }));
      const assets = (await db(`SELECT a.id, a.name, a.status, a.serial, a.location, t.name AS type FROM assets a JOIN asset_types t ON t.id = a.type_id
        WHERE a.owner_org_id = ? AND (SELECT assets_enabled FROM guild_config WHERE id = 1) = 1 ORDER BY t.name, a.name LIMIT 500`, [orgId]).catch(() => []))
        .map(a => ({ id: a.id, name: a.name, type: a.type, status: a.status, serial: a.serial || null, location: a.location || null }));
      // v20.1: the step each one is at and its latest news, as in their own list
      const tickets = (await require('../../utils/memberTodo').withTodo(db, await db(`SELECT t.id, t.subject, t.status, ${require('../../utils/memberPortal').STAGE_KIND} AS stage, t.created_at, t.closed_at, t.resolved_at, t.merged_into, t.owner_tag,
          EXISTS (SELECT 1 FROM ticket_assignees a WHERE a.ticket_id = t.id) AS assigned FROM tickets t WHERE t.organization_id = ? AND t.visibility_grade_id IS NULL AND t.deleted_at IS NULL ORDER BY t.id DESC LIMIT 200`, [orgId])))
        .map(t => ({ id: t.id, subject: t.subject || null, status: t.status, stage: t.stage, resolved_at: t.resolved_at, merged_into: t.merged_into, assigned: !!Number(t.assigned), todo: null, last: t.last, createdAt: t.created_at, closedAt: t.closed_at, by: t.owner_tag || null }));
      const [st] = await db(`SELECT SUM(status = 'open') AS open, SUM(status = 'closed' AND closed_at >= NOW() - INTERVAL 90 DAY) AS closed90,
          AVG(CASE WHEN status = 'closed' AND closed_at >= NOW() - INTERVAL 90 DAY THEN TIMESTAMPDIFF(MINUTE, created_at, closed_at) END) AS avgMin
        FROM tickets WHERE organization_id = ? AND visibility_grade_id IS NULL AND deleted_at IS NULL`, [orgId]);
      out.push({ id: o.id, name: o.name, admin: admin.includes(orgId), canRead: true, portalVisibility: o.portal_visibility || 'none', contracts, assets, tickets, stats: { open: Number(st?.open || 0), closed90: Number(st?.closed90 || 0), avgHours: st?.avgMin == null ? null : Math.round(Number(st.avgMin) / 6) / 10 } });
    }
    res.json({ organizations: out });
  } catch (err) { console.error(err); res.status(500).json({ error: tr(req, 'portal.serverError') }); }
});

// ── Delegated administrator (v12, ROADMAP 3.5, utils/orgDelegation.js): the contacts of the
// organisations this member administers. Errors are keys of portal.org.* (utils/i18n.js).
async function delegation(req, res) {
  const guild = await guildOf(req, res);
  if (!guild) return null;
  const db = getTenantDb(guild.id);
  const D = require('../../utils/orgDelegation');
  const scope = await D.adminScope(db, memberIds(req.member));
  if (!scope.orgs.length) { res.status(403).json({ error: tr(req, 'portal.org.notAdminOf') }); return null; }
  const actor = { id: String(req.member.id).slice(0, 32), tag: req.member.username || req.member.email || req.member.id, source: 'portal' };
  return { db, D, scope, actor, guild };
}
const orgErr = (req, res, r) => res.status(r.status || 400).json({ error: tr(req, `portal.org.${r.error}`) });

router.get('/guilds/:guildId/organization/contacts', requireMember, async (req, res) => {
  try {
    const d = await delegation(req, res);
    if (!d) return;
    const orgs = await d.db('SELECT id, name, parent_id, portal_visibility FROM organizations WHERE id IN (?) ORDER BY parent_id IS NOT NULL, name', [d.scope.orgs]);
    res.json({
      organizations: orgs.map(o => ({ id: o.id, name: o.name, parentId: o.parent_id || null, portalVisibility: o.portal_visibility || 'none' })),
      contacts: (await d.D.listContacts(d.db, d.scope.orgs)).map(c => ({ ...c, self: d.scope.self.includes(c.id) })),
      max: d.D.MAX_CONTACTS,
    });
  } catch (err) { console.error(err); res.status(500).json({ error: tr(req, 'portal.serverError') }); }
});

// { organizationId, email, name, notify } — a colleague; notify: an e-mail with the sign-in page
router.post('/guilds/:guildId/organization/contacts', requireMember, async (req, res) => {
  try {
    const d = await delegation(req, res);
    if (!d) return;
    const orgId = Number(req.body?.organizationId);
    if (!d.scope.orgs.includes(orgId)) return orgErr(req, res, { status: 404, error: 'orgNotFound' });
    if (!(await allowBurst(`orgadd:${req.member.id}`, 30, 3600 * 1000))) return orgErr(req, res, { status: 429, error: 'tooManyAdds' });
    const r = await d.D.addContact(d.db, orgId, req.body, d.scope.self[0] || null);
    if (r.error) return orgErr(req, res, r);
    await recordEvent(d.db, { actor: d.actor, action: 'org_contact_add', targetType: 'contact', targetId: r.contact.id, details: { organizationId: orgId } });
    let notified = false;
    if (req.body?.notify !== false) {
      const base = require('../../utils/memberPortal').portalUrl();
      const [o] = await d.db('SELECT name FROM organizations WHERE id = ?', [orgId]);
      notified = !!base && await require('../../utils/instanceMail').sendInstanceMail({
        to: r.contact.email, template: 'orgInvite', lang: portalLang(req),
        vars: { by: d.actor.tag, organization: o?.name || '', space: d.guild.name || '', link: base }, // the member space's home: its e-mail sign-in form
      }).then(() => true).catch(() => false);
    }
    res.json({ contact: r.contact, notified });
  } catch (err) { console.error(err); res.status(500).json({ error: tr(req, 'portal.serverError') }); }
});

// { manager } — reads the organisation's tickets when it is set to « its managers »
router.patch('/guilds/:guildId/organization/contacts/:contactId', requireMember, async (req, res) => {
  try {
    const d = await delegation(req, res);
    if (!d) return;
    const e = await d.D.editable(d.db, d.scope, req.params.contactId);
    if (e.error) return orgErr(req, res, e);
    if (typeof req.body?.manager !== 'boolean') return res.status(400).json({ error: tr(req, 'portal.serverError') });
    await d.D.setManager(d.db, e.contact.id, req.body.manager);
    await recordEvent(d.db, { actor: d.actor, action: 'org_contact_manager', targetType: 'contact', targetId: e.contact.id, details: { on: req.body.manager } });
    res.json({ contact: (await d.D.listContacts(d.db, d.scope.orgs)).find(c => c.id === e.contact.id) });
  } catch (err) { console.error(err); res.status(500).json({ error: tr(req, 'portal.serverError') }); }
});

router.delete('/guilds/:guildId/organization/contacts/:contactId', requireMember, async (req, res) => {
  try {
    const d = await delegation(req, res);
    if (!d) return;
    const e = await d.D.editable(d.db, d.scope, req.params.contactId);
    if (e.error) return orgErr(req, res, e);
    await d.D.removeContact(d.db, e.contact);
    await recordEvent(d.db, { actor: d.actor, action: 'org_contact_remove', targetType: 'contact', targetId: e.contact.id, details: { organizationId: e.contact.organization_id } });
    res.json({ ok: true });
  } catch (err) { console.error(err); res.status(500).json({ error: tr(req, 'portal.serverError') }); }
});

// POST /api/member/guilds/:guildId/duplicate-check { subject, content } — their own open tickets
// about the same thing, shown before they open another one (v7, utils/openDuplicates.js)
router.post('/guilds/:guildId/duplicate-check', requireMember, async (req, res) => {
  try {
    const guild = await guildOf(req, res);
    if (!guild) return;
    if (!(await allowBurst(`webdup:${req.member.id}`, 30, 60 * 1000))) return res.json({ tickets: [] });
    const subject = typeof req.body?.subject === 'string' ? req.body.subject : '';
    const content = typeof req.body?.content === 'string' ? req.body.content : '';
    res.json({ tickets: await require('../../utils/openDuplicates').forRequester(getTenantDb(guild.id), memberIds(req.member), { subject, content }) });
  } catch (err) { console.error(err); res.status(500).json({ error: tr(req, 'portal.serverError') }); }
});

// POST /api/member/guilds/:guildId/tickets { subject, fields: { id: value }, answers: { key: value }, content }
// Opens the ticket exactly like the DM flow (welcome DM, channel, rules, incidents…)
router.post('/guilds/:guildId/tickets', requireMember, async (req, res) => {
  try {
    const guild = await guildOf(req, res);
    if (!guild) return;
    const guildId = guild.id;
    const client = req.app.locals.client;
    const db = getTenantDb(guildId);
    const content = typeof req.body?.content === 'string' ? req.body.content.trim() : '';
    if (content.length > 2000 || (!content && !req.body?.serviceId)) return res.status(400).json({ error: tr(req, 'portal.describe') });
    const blocked = await memberBlocked(db, req.member);
    if (blocked) return res.status(403).json({ error: tr(req, blocked) });
    // A service of the catalogue (v5.3): its form replaces the subject, the fields and the questions
    const catalog = require('../../utils/catalog');
    const found = req.body?.serviceId ? await catalog.serviceOf(db, req.body.serviceId, { activeOnly: true }) : null;
    const service = found && catalog.visibleTo(found, await catalog.memberOrgs(db, memberIds(req.member))) ? found : null; // v8: reserved to organisations
    if (req.body?.serviceId && !service) return res.status(404).json({ error: tr(req, 'portal.serviceGone') });
    let serviceRows = [];
    if (service) {
      if (!content && service.askMessage) return res.status(400).json({ error: tr(req, 'portal.describe') });
      const has = type => service.fields.some(f => f.type === type);
      const checked = catalog.checkAnswers(service, req.body?.catalog, { // v14: only their own elements and colleagues
        assets: has('asset') ? await require('../../utils/assetLinks').ofRequester(db, memberIds(req.member)) : [],
        people: has('person') ? await catalog.colleagues(db, memberIds(req.member)) : [],
        files: !has('file') || (await require('../../utils/requesterFiles').uploadRules(db)).enabled,
      });
      if (checked.error) return res.status(400).json({ error: tr(req, catalog.REASONS[checked.error.reason], { label: checked.error.label }) });
      serviceRows = checked.value;
    }
    const form = await openingForm(guildId);
    const subject = service ? (service.template.subject || service.name).slice(0, 100) : typeof req.body?.subject === 'string' ? req.body.subject.trim().slice(0, 100) : '';
    if (!service && form.subjects.length && !form.subjects.includes(subject)) return res.status(400).json({ error: tr(req, 'portal.pickSubject') });
    const { fields, intake } = service ? { fields: [], intake: [] } : await openingForm(guildId, subject);
    const { parseFieldAnswer, checkValue } = require('../../utils/ticketFields');
    const fieldValues = {};
    for (const f of fields) {
      const raw = req.body?.fields?.[f.id];
      if (!['text', 'number'].includes(f.type)) { // v16.4
        const r = checkValue(f, raw);
        const refused = r.error ? (r.error === 'date' ? 'portal.fieldDate' : 'portal.fieldChoice') : !r.value && f.required && f.type !== 'checkbox' ? 'portal.fieldRequired' : null;
        if (refused) return res.status(400).json({ error: tr(req, refused, { label: f.label }) });
        if (r.value) fieldValues[f.id] = r.value;
        continue;
      }
      const r = parseFieldAnswer(f, raw ?? '', ['']);
      if (r.error && (f.required || String(raw ?? '').trim())) return res.status(400).json({ error: tr(req, r.error === 'number' ? 'portal.fieldNumber' : 'portal.fieldRequired', { label: f.label }) });
      if (r.value) fieldValues[f.id] = r.value;
    }
    // v16.2: { question: answer }; before, the answers in the order of the questions
    const forms = require('../../utils/intakeForms');
    const given = Array.isArray(req.body?.answers) ? Object.fromEntries(intake.filter(f => f.type !== 'info').map((f, i) => [f.key, req.body.answers[i]])) : req.body?.answers;
    const replied = forms.check(intake, given, { files: !intake.some(f => f.type === 'file') || (await require('../../utils/requesterFiles').uploadRules(db)).enabled });
    if (replied.error?.reason === 'required' && !(req.body?.answers && !Array.isArray(req.body.answers))) return res.status(400).json({ error: tr(req, 'portal.answerAll') });
    if (replied.error) return res.status(400).json({ error: tr(req, forms.REASONS[replied.error.reason], { label: replied.error.label, ...replied.error.params }) });

    const [cfg] = await db('SELECT max_tickets_per_day FROM guild_config WHERE id = 1');
    const tm = createManager(db, client, guildId);
    const maxPerDay = cfg?.max_tickets_per_day ?? 3;
    if (await tm.getDailyTicketCount(req.member.id) >= maxPerDay) return res.status(429).json({ error: tr(req, 'portal.dailyLimit', { max: maxPerDay }) });

    if (!(await allowBurst(`webopen:${req.member.id}`, 3, 60 * 1000))) return res.status(429).json({ error: tr(req, 'portal.tooManyTickets') });
    // Anyone can get a sign-in link: new tickets from e-mail sign-ins are capped per space as well
    if (req.member.email && !(await allowBurst(`webnew:${guildId}`, 60, 3600 * 1000))) return res.status(429).json({ error: tr(req, 'portal.tooManyTickets') });
    const user = await requesterFor(req, guildId);
    if (!user) return res.status(409).json({ error: tr(req, 'portal.noAccount') });
    const summary = forms.linesOf(intake, replied.value);
    let enriched = summary ? `${content}\n\n📋 **Formulaire d'intake :**\n${summary}` : content;
    if (service) enriched = [content, catalog.summaryOf(service, serviceRows)].filter(Boolean).join('\n\n');
    const startedAt = new Date(Date.now() - 1000);
    await require('../../events/messageCreate').openTicketInGuild(user, enriched, [], guildId, client, subject,
      { skipFaq: true, fieldsDone: true, intakeDone: true, fieldValues: Object.keys(fieldValues).length ? fieldValues : null, confidential: !!req.body?.confidential });
    const [ticket] = await db('SELECT id FROM tickets WHERE owner_id = ? AND created_at >= ? ORDER BY id DESC LIMIT 1', [req.member.id, startedAt]);
    if (!ticket) return res.status(409).json({ error: tr(req, 'portal.openFailed') });
    if (service) await catalog.applyTemplate({ db, client, guildId, ticketId: ticket.id, service }).catch(err => console.error('catalogue: gabarit', guildId, ticket.id, err.message));
    if (service) await catalog.saveAnswers(db, ticket.id, service, serviceRows).catch(err => console.error('catalogue: champs', guildId, ticket.id, err.message)); // v19.2
    // v14: the other tickets of the request, children of this one
    const extra = service ? await catalog.openExtras({ db, client, guildId, user, service, answers: req.body?.catalog, message: enriched, ticketId: ticket.id, confidential: !!req.body?.confidential }) : [];
    // The element of the inventory it is about (v7): only one of their own
    const L = require('../../utils/assetLinks');
    for (const row of serviceRows.filter(x => x.assetId)) for (const id of [ticket.id, ...extra.map(x => x.id)]) await L.link(db, row.assetId, 'ticket', id).catch(() => null); // v14: picked in the form
    const assetId = parseInt(req.body?.assetId) || 0;
    if (assetId) {
      if ((await L.ofRequester(db, memberIds(req.member))).some(a => a.id === assetId)) await L.link(db, assetId, 'ticket', ticket.id).catch(() => null);
    }
    // Or the one whose label they scanned (v12.4): holding the code is enough
    if (req.body?.element) {
      const scanned = await require('../../utils/assets').enabled(db) ? await require('../../utils/assetQr').byCode(db, req.body.element) : null;
      if (scanned) await require('../../utils/assetLinks').link(db, scanned.id, 'ticket', ticket.id).catch(() => null);
    }
    res.json({ ok: true, guildId, ticketId: ticket.id, ...(extra.length ? { extra } : {}) });
  } catch (err) { console.error(err); res.status(500).json({ error: tr(req, 'portal.serverError') }); }
});

// POST /api/member/tickets/:guildId/:ticketId/messages { content } — reaches the staff like a DM
// POST /api/member/tickets/:guildId/:ticketId/resolution { accept, comment } — the proposed solution:
// « it is solved » closes the ticket, « not yet » makes it go on (with what is still wrong)
router.post('/tickets/:guildId/:ticketId/resolution', requireTicket, async (req, res) => {
  try {
    const data = await loadOwn(req, res);
    if (!data) return;
    const db = getTenantDb(data.guild.id);
    const [ticket] = await db("SELECT * FROM tickets WHERE id = ? AND status = 'open' AND resolved_at IS NOT NULL", [data.ticket.id]);
    if (!ticket) return res.status(410).json({ error: tr(req, 'resolution.expired') });
    const by = { id: req.member.id, tag: req.member.username || req.member.email || 'membre', username: req.member.username || req.member.email, source: 'member' };
    const r = require('../../utils/resolution');
    if (req.body?.accept === true) {
      await r.acceptResolution({ db, client: req.app.locals.client, guildId: data.guild.id, ticket, by });
      return res.json({ ok: true, closed: true });
    }
    const comment = typeof req.body?.comment === 'string' ? req.body.comment.trim().slice(0, 1000) : '';
    await r.reopenResolution({ db, guildId: data.guild.id, ticket, by, comment });
    if (comment) {
      const user = await requesterFor(req, data.guild.id, memberIds(req.member).includes(ticket.owner_id) ? ticket.owner_id : req.member.id);
      if (user) await createManager(db, req.app.locals.client, data.guild.id).relayToTicket({ ...ticket, resolved_at: null }, user, comment, []).catch(() => null);
    }
    res.json({ ok: true, closed: false });
  } catch (err) { if (err.status) return res.status(err.status).json({ error: err.message }); console.error(err); res.status(500).json({ error: tr(req, 'portal.serverError') }); }
});

// GET /api/member/tickets/:guildId/:ticketId/files/:fileId — a file of my ticket, always downloaded
router.get('/tickets/:guildId/:ticketId/files/:fileId', requireTicket, async (req, res) => {
  try {
    const data = await loadOwn(req, res);
    if (!data) return;
    const found = await require('../../utils/emailAttachments').fileFor(getTenantDb(data.guild.id), data.guild.id, data.ticket.id, parseInt(req.params.fileId) || 0);
    if (!found || (found.row.access && found.row.access !== 'all')) return res.status(404).json({ error: tr(req, 'portal.ticketNotFound') });
    res.set({ 'Content-Type': 'application/octet-stream', 'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(found.row.filename)}`, 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'private, no-store' });
    res.sendFile(found.file);
  } catch (err) { console.error(err); res.status(500).json({ error: tr(req, 'portal.serverError') }); }
});

// A message, files (multipart « files », 5 at most) or both
const memberUpload = (req, res, next) => (req.is('multipart/form-data')
  ? require('../../utils/requesterFiles').upload()(req, res, err => (err ? res.status(413).json({ error: tr(req, 'portal.fileTooBig') }) : next()))
  : next());
router.post('/tickets/:guildId/:ticketId/messages', requireTicket, memberUpload, async (req, res) => {
  try {
    const content = typeof req.body?.content === 'string' ? req.body.content.trim() : '';
    const files = Array.isArray(req.files) ? req.files : [];
    if ((!content && !files.length) || content.length > 2000) return res.status(400).json({ error: tr(req, 'portal.messageLength') });
    const data = await loadOwn(req, res);
    if (!data) return;
    if (data.ticket.status !== 'open') return res.status(400).json({ error: tr(req, 'portal.closed') });
    const guildId = data.guild.id;
    const db = getTenantDb(guildId);
    const blocked = await memberBlocked(db, req.member);
    if (blocked) return res.status(403).json({ error: tr(req, blocked) });
    if (!(await allowBurst(`dm:${req.member.id}`, 8, 30 * 1000))) return res.status(429).json({ error: tr(req, 'portal.tooManyMessages') });
    // Files: 30 per hour and per person, whatever the tickets
    for (let i = 0; i < files.length; i++) if (!(await allowBurst(`webfiles:${req.member.id}`, 30, 3600 * 1000))) return res.status(429).json({ error: tr(req, 'portal.tooManyMessages') });
    const client = req.app.locals.client;
    const [ticket] = await db('SELECT * FROM tickets WHERE id = ?', [data.ticket.id]);
    const ids = memberIds(req.member);
    const user = await requesterFor(req, guildId, ids.includes(ticket.owner_id) ? ticket.owner_id : req.member.id);
    const tm = createManager(db, client, guildId);
    if (files.length) {
      const r = user ? await require('../../utils/requesterFiles').addFiles({ db, guildId, tm, ticket, user, files, text: content }) : { sent: false };
      if (!r.sent) return res.status(409).json({ error: tr(req, 'portal.notSent') });
      return res.json({ ok: true, files: r.files });
    }
    const sent = user && await tm.relayToTicket(ticket, user, content, []);
    if (!sent) return res.status(409).json({ error: tr(req, 'portal.notSent') });
    res.json({ ok: true });
  } catch (err) { console.error(err); res.status(500).json({ error: tr(req, 'portal.serverError') }); }
});

module.exports = router;
module.exports.memberOf = memberOf;

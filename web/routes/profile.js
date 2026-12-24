const express = require('express');
const router = express.Router();
const { verifyTotp, newTotpSecret, totpUri, generateRecoveryCodes, takeTotpAttempt, clearTotpAttempts } = require('../../utils/totp');
const { seal } = require('../../utils/secretBox');
const QRCode = require('qrcode');
const { globalQuery } = require('../../utils/globalDb');
const { getTenantDb } = require('../../utils/tenantDb');

function requireAuth(req, res, next) {
  if (!req.session.user) return res.status(401).json({ error: 'Non authentifié' });
  next();
}

function requireAuthWithGuild(req, res, next) {
  if (!req.session.user) return res.status(401).json({ error: 'Non authentifié' });
  if (!req.session.currentGuildId) return res.status(400).json({ error: 'Aucun espace sélectionné' });
  req.guildDb = getTenantDb(req.session.currentGuildId);
  guardSpace(req, res).then(ok => ok && next()).catch(next);
}

// v12.3: what the profile shows or changes in a space follows that space's rules too — its list of
// addresses, and its mandatory second factor for changes (reading stays open: the page is where it
// is turned on)
async function guardSpace(req, res) {
  if (req.session.user.demo) return true;
  if (await require('../middleware/guild').ipRefused(req, req.guildDb)) { res.status(403).json({ error: 'Accès refusé depuis cette adresse IP' }); return false; }
  // v14.4: and only for its people, as every other page (web/middleware/role.js)
  const [u] = await req.guildDb('SELECT role FROM dashboard_users WHERE user_id = ?', [req.session.user.id]);
  if (!u) { res.status(403).json({ error: 'Utilisateur introuvable dans ce serveur' }); return false; }
  if (req.method === 'GET') return true;
  const { requiredFor, guildPolicy, hasTotp } = require('../../utils/twoFactorPolicy');
  if (requiredFor(await guildPolicy(req.guildDb), u.role) && !(await hasTotp(req.session.user.id))) {
    res.status(403).json({ error: 'Cet espace demande la double authentification : active-la d\'abord', code: '2fa_required' });
    return false;
  }
  return true;
}

// ── Profile data ─────────────────────────────────────────────────────────────

// GET /api/profile — profil complet avec stats
router.get('/', requireAuthWithGuild, async (req, res) => {
  const userId = req.session.user.id;
  const db = req.guildDb;

  try {
    const [user] = await db(
      `SELECT user_id, username, avatar, role, bio, banner_color, profile_picture_url,
              vacation_mode, notify_assign_dm, notify_mention_dm, first_login, last_login
       FROM dashboard_users WHERE user_id = ?`,
      [userId]
    );
    if (!user) return res.status(404).json({ error: 'Utilisateur introuvable' });

    const [stats] = await db('SELECT * FROM admin_stats WHERE admin_id = ?', [userId]);

    const [[{ thisMonth }], [{ lastMonth }], [{ avgRating, ratingCount }]] = await Promise.all([
      db(`SELECT COUNT(DISTINCT ticket_id) as thisMonth FROM ticket_notes
          WHERE author_id = ? AND source != 'user'
          AND created_at >= DATE_FORMAT(NOW(), '%Y-%m-01')`, [userId]),
      db(`SELECT COUNT(DISTINCT ticket_id) as lastMonth FROM ticket_notes
          WHERE author_id = ? AND source != 'user'
          AND created_at >= DATE_FORMAT(DATE_SUB(NOW(), INTERVAL 1 MONTH), '%Y-%m-01')
          AND created_at < DATE_FORMAT(NOW(), '%Y-%m-01')`, [userId]),
      db(`SELECT ROUND(AVG(rating), 1) as avgRating, COUNT(*) as ratingCount
          FROM ticket_ratings WHERE closed_by_id = ?`, [userId]),
    ]);

    const [monthlyRanks, [{ totalStaff }]] = await Promise.all([
      db(`SELECT author_id, COUNT(DISTINCT ticket_id) as cnt FROM ticket_notes
          WHERE source != 'user' AND created_at >= DATE_FORMAT(NOW(), '%Y-%m-01')
          GROUP BY author_id ORDER BY cnt DESC`),
      db(`SELECT COUNT(*) as totalStaff FROM dashboard_users WHERE role IN ('support','fondateur')`),
    ]);

    const rankIdx = monthlyRanks.findIndex(r => r.author_id === userId);
    const rank = rankIdx >= 0 ? rankIdx + 1 : null;

    const [heatmap, recentTickets] = await Promise.all([
      db(`SELECT DATE(created_at) as day, COUNT(*) as cnt
          FROM ticket_notes WHERE author_id = ? AND source != 'user'
          AND created_at >= DATE_SUB(CURDATE(), INTERVAL 55 DAY)
          GROUP BY DATE(created_at)`, [userId]),
      db(`SELECT t.id, t.subject, t.status, t.priority, t.owner_tag,
                 t.created_at, t.closed_at, MAX(n.created_at) as last_note_at
          FROM tickets t
          JOIN ticket_notes n ON n.ticket_id = t.id
          WHERE n.author_id = ? AND n.source != 'user'
          GROUP BY t.id ORDER BY last_note_at DESC LIMIT 5`, [userId]),
    ]);

    res.json({
      profile: {
        userId:            user.user_id,
        username:          user.username,
        discordAvatar:     user.avatar,
        role:              user.role,
        bio:               user.bio || null,
        bannerColor:       user.banner_color || '#6366f1',
        profilePictureUrl: user.profile_picture_url || null,
        vacationMode:      !!user.vacation_mode,
        notifyAssignDm:    !!user.notify_assign_dm,
        notifyMentionDm:   !!user.notify_mention_dm,
        firstLogin:        user.first_login,
        lastLogin:         user.last_login,
      },
      stats: {
        thisMonth:          thisMonth  || 0,
        lastMonth:          lastMonth  || 0,
        allTimeClaimed:     stats?.tickets_claimed        || 0,
        allTimeClosed:      stats?.tickets_closed         || 0,
        avgRating:          avgRating  ? parseFloat(avgRating)  : null,
        ratingCount:        ratingCount || 0,
        avgResponseSeconds: stats?.total_response_count > 0
          ? Math.round(stats.total_response_seconds / stats.total_response_count)
          : null,
        rank,
        totalStaff,
      },
      heatmap,
      recentTickets,
    });
  } catch (err) {
    console.error('GET /profile error:', err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

// GET/PUT /api/profile/whats-new — last patch notes version seen (« Nouveautés » card)
// Mobile number for SMS notifications (v7, utils/sms.js): saved, then confirmed by a code
router.get('/phone', requireAuth, async (req, res) => {
  try { const sms = require('../../utils/sms'); res.json({ ...(await sms.phoneOf(req.session.user.id)), gateway: !!(await sms.settings()).provider }); } catch { res.status(500).json({ error: 'Erreur serveur' }); }
});
router.post('/phone', requireAuth, async (req, res) => {
  try {
    const r = await require('../../utils/sms').startVerification(req.session.user.id, req.body?.phone);
    if (r.error) return res.status(400).json({ error: r.error });
    res.json({ ok: true });
  } catch { res.status(500).json({ error: 'Erreur serveur' }); }
});
router.post('/phone/confirm', requireAuth, async (req, res) => {
  try {
    const r = await require('../../utils/sms').confirmVerification(req.session.user.id, String(req.body?.code || ''));
    if (r.error) return res.status(400).json({ error: r.error });
    res.json(await require('../../utils/sms').phoneOf(req.session.user.id));
  } catch { res.status(500).json({ error: 'Erreur serveur' }); }
});
router.delete('/phone', requireAuth, async (req, res) => {
  try { await require('../../utils/sms').removePhone(req.session.user.id); res.json({ phone: null, verified: false }); } catch { res.status(500).json({ error: 'Erreur serveur' }); }
});

router.get('/whats-new', requireAuth, async (req, res) => {
  const [row] = await globalQuery('SELECT seen_version FROM user_prefs WHERE user_id = ?', [req.session.user.id]);
  res.json({ seen: row?.seen_version || null });
});
router.put('/whats-new', requireAuth, async (req, res) => {
  const v = typeof req.body?.version === 'string' ? req.body.version : '';
  if (!/^v\d+(\.\d+){0,2}$/.test(v)) return res.status(400).json({ error: 'Version invalide' });
  await globalQuery('INSERT INTO user_prefs (user_id, seen_version) VALUES (?, ?) ON DUPLICATE KEY UPDATE seen_version = VALUES(seen_version)', [req.session.user.id, v]);
  res.json({ seen: v });
});

// GET/PUT /api/profile/language — dashboard language (fr, en, es, de, it, pt), kept for every browser of the account
router.get('/language', requireAuth, async (req, res) => {
  const [row] = await globalQuery('SELECT ui_lang FROM user_prefs WHERE user_id = ?', [req.session.user.id]);
  res.json({ lang: row?.ui_lang || null });
});
router.put('/language', requireAuth, async (req, res) => {
  const lang = req.body?.lang;
  if (!['fr', 'en', 'es', 'de', 'it', 'pt'].includes(lang)) return res.status(400).json({ error: 'Langue invalide' });
  await globalQuery('INSERT INTO user_prefs (user_id, ui_lang) VALUES (?, ?) ON DUPLICATE KEY UPDATE ui_lang = VALUES(ui_lang)', [req.session.user.id, lang]);
  res.json({ lang });
});

// POST /api/profile/activity — the user is actually using the dashboard (typing, clicking,
// scrolling): keeps the session alive when the server signs out after inactivity
router.post('/activity', requireAuth, (req, res) => {
  req.session.lastActivityAt = Date.now();
  res.json({ ok: true });
});

// GET/PUT /api/profile/prefs — interface preferences kept for every browser of the account
// (splitView: the ticket list and the opened ticket side by side; tourDone: version of the
// guided tour already seen; uiSkin: « classic » or « pro » interface). newAgent: staff account of the current server less than 14 days old
// (the tour then starts by itself once).
const TOUR_VERSION_RE = /^v\d{1,3}$/;
const UI_SKINS = ['classic', 'pro'];
// v12 (ROADMAP 3.6): display preferences of the account (display: each key sent replaces its own value)
// theme; timeZone (null = the browser's); dateFormat; clock; sidebarGroups (open sections of the
// menu); panels (width of the resizable panels: ticket sidebar in px, ticket list in % of the split view)
const DISPLAY = {
  theme: v => ['dark', 'light'].includes(v),
  timeZone: v => v === null || (typeof v === 'string' && v.length <= 64 && (() => { try { new Intl.DateTimeFormat('en-US', { timeZone: v }); return true; } catch { return false; } })()),
  dateFormat: v => ['auto', 'dmy', 'mdy', 'ymd'].includes(v),
  clock: v => ['auto', '24h', '12h'].includes(v),
  singleKeys: v => typeof v === 'boolean', // v12 (ROADMAP 3.8, WCAG 2.1.4): single-key shortcuts on or off
  messageColors: v => require('../../utils/messageColors').valid(v), // v12.1: colours of the messages of a ticket
  density: v => ['comfortable', 'compact'].includes(v), // v12.2: room around the messages and the panels of a ticket
  undoSend: v => [0, 5, 10, 20, 30].includes(v), // v12.3: seconds left to call a reply back
  editor: v => ['visual', 'markdown'].includes(v), // v12.3: how replies are written
  ticketSort: v => typeof v === 'string' && !require('../../utils/ticketSort').parse(v).error, // v12.3: order of the ticket list
  colWidths: v => !!v && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).length <= 20 && Object.entries(v).every(([k, n]) => /^[a-zA-Z]{1,20}$/.test(k) && Number.isInteger(n) && n >= 60 && n <= 900),
  sidebarGroups: v => !!v && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).length <= 20 && Object.entries(v).every(([k, b]) => /^[a-z]{1,20}$/.test(k) && typeof b === 'boolean'),
  // v15.1: columns and order of each list (dashboard/src/components/DataList.jsx)
  lists: v => !!v && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).length <= 60 && Object.entries(v).every(([k, l]) => /^[a-zA-Z]{1,20}$/.test(k) && !!l && typeof l === 'object' && !Array.isArray(l)
    && Object.keys(l).every(x => ['cols', 'sort'].includes(x)) && (l.cols === undefined || (Array.isArray(l.cols) && l.cols.length <= 40 && l.cols.every(c => /^[a-zA-Z0-9_-]{1,40}$/.test(c))))
    && (l.sort === undefined || /^([a-zA-Z0-9_-]{1,40}:(asc|desc))?$/.test(l.sort))),
  panels: v => !!v && typeof v === 'object' && !Array.isArray(v) && Object.entries(v).every(([k, n]) => PANELS[k] && Number.isFinite(n) && n >= PANELS[k][0] && n <= PANELS[k][1]),
};
const PANELS = { ticketSide: [220, 640], ticketList: [20, 75] };
const readDisplay = raw => { try { const o = JSON.parse(raw || '{}'); return o && typeof o === 'object' ? o : {}; } catch { return {}; } };
router.get('/prefs', requireAuth, async (req, res) => {
  const [row] = await globalQuery('SELECT split_view, tour_done, ui_skin, display_prefs FROM user_prefs WHERE user_id = ?', [req.session.user.id]);
  let newAgent = false;
  if (req.session.currentGuildId && !req.session.user.demo) {
    const [u] = await getTenantDb(req.session.currentGuildId)(
      "SELECT first_login > DATE_SUB(NOW(), INTERVAL 14 DAY) AS recent FROM dashboard_users WHERE user_id = ? AND role IN ('support', 'fondateur')",
      [req.session.user.id]).catch(() => []);
    newAgent = !!Number(u?.recent);
  }
  res.json({ splitView: !!row?.split_view, tourDone: row?.tour_done || null, uiSkin: row?.ui_skin || null, display: readDisplay(row?.display_prefs), newAgent });
});
router.put('/prefs', requireAuth, async (req, res) => {
  const { splitView, tourDone, uiSkin, display } = req.body || {};
  if (splitView === undefined && tourDone === undefined && uiSkin === undefined && display === undefined) return res.status(400).json({ error: 'Préférence invalide' });
  if (display !== undefined && (!display || typeof display !== 'object' || Array.isArray(display) || !Object.keys(display).length
    || Object.entries(display).some(([k, v]) => !DISPLAY[k] || !DISPLAY[k](v)))) return res.status(400).json({ error: 'Préférence invalide' });
  if (uiSkin !== undefined && !UI_SKINS.includes(uiSkin)) return res.status(400).json({ error: 'Préférence invalide' });
  if (splitView !== undefined && typeof splitView !== 'boolean') return res.status(400).json({ error: 'Préférence invalide' });
  if (tourDone !== undefined && !TOUR_VERSION_RE.test(String(tourDone))) return res.status(400).json({ error: 'Préférence invalide' });
  if (splitView !== undefined) {
    await globalQuery('INSERT INTO user_prefs (user_id, split_view) VALUES (?, ?) ON DUPLICATE KEY UPDATE split_view = VALUES(split_view)', [req.session.user.id, splitView ? 1 : 0]);
  }
  if (tourDone !== undefined) {
    await globalQuery('INSERT INTO user_prefs (user_id, tour_done) VALUES (?, ?) ON DUPLICATE KEY UPDATE tour_done = VALUES(tour_done)', [req.session.user.id, tourDone]);
  }
  if (uiSkin !== undefined) {
    await globalQuery('INSERT INTO user_prefs (user_id, ui_skin) VALUES (?, ?) ON DUPLICATE KEY UPDATE ui_skin = VALUES(ui_skin)', [req.session.user.id, uiSkin]);
  }
  let merged;
  if (display !== undefined) {
    const [row] = await globalQuery('SELECT display_prefs FROM user_prefs WHERE user_id = ?', [req.session.user.id]);
    const cur = readDisplay(row?.display_prefs);
    // panels and sidebarGroups merge key by key (one panel resized does not reset the others)
    merged = { ...cur, ...display };
    if (display.panels) merged.panels = { ...(cur.panels || {}), ...display.panels };
    if (display.sidebarGroups) merged.sidebarGroups = { ...(cur.sidebarGroups || {}), ...display.sidebarGroups };
    if (display.lists) merged.lists = { ...(cur.lists || {}), ...display.lists };
    await globalQuery('INSERT INTO user_prefs (user_id, display_prefs) VALUES (?, ?) ON DUPLICATE KEY UPDATE display_prefs = VALUES(display_prefs)', [req.session.user.id, JSON.stringify(merged)]);
  }
  res.json({ ok: true, ...(splitView !== undefined ? { splitView } : {}), ...(tourDone !== undefined ? { tourDone } : {}), ...(uiSkin !== undefined ? { uiSkin } : {}), ...(merged ? { display: merged } : {}) });
});

// GET/PUT /api/profile/availability — available / busy / away (shown when assigning tickets)
const AVAILABILITY = ['available', 'busy', 'away'];
router.get('/availability', requireAuthWithGuild, async (req, res) => {
  const [u] = await req.guildDb('SELECT availability, vacation_mode FROM dashboard_users WHERE user_id = ?', [req.session.user.id]);
  res.json({ availability: u?.availability || 'available', vacationMode: !!u?.vacation_mode });
});
router.put('/availability', requireAuthWithGuild, async (req, res) => {
  if (!AVAILABILITY.includes(req.body.availability)) return res.status(400).json({ error: 'Statut invalide' });
  await req.guildDb('UPDATE dashboard_users SET availability = ? WHERE user_id = ?', [req.body.availability, req.session.user.id]);
  require('../../utils/sse').broadcast('availability', { userId: req.session.user.id, availability: req.body.availability }, req.session.currentGuildId);
  res.json({ availability: req.body.availability });
});

// PATCH /api/profile — mise à jour des infos de profil
router.patch('/', requireAuthWithGuild, async (req, res) => {
  const { bio, bannerColor, profilePictureUrl, vacationMode, notifyAssignDm, notifyMentionDm } = req.body;

  if (bio !== undefined && bio !== null && (typeof bio !== 'string' || bio.length > 160))
    return res.status(400).json({ error: 'Bio trop longue (max 160 caractères)' });
  if (bannerColor !== undefined && (typeof bannerColor !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(bannerColor)))
    return res.status(400).json({ error: 'Couleur de bannière invalide (format #RRGGBB)' });
  if (profilePictureUrl !== undefined && profilePictureUrl !== null) {
    if (typeof profilePictureUrl !== 'string' || profilePictureUrl.length > 512)
      return res.status(400).json({ error: 'URL de photo invalide (max 512 caractères)' });
    try {
      // Discord CDN only: matches the dashboard CSP (img-src) and stops a third-party host
      // from logging the IP of every staff member who views the profile
      const parsed = new URL(profilePictureUrl);
      if (parsed.protocol !== 'https:' || !['cdn.discordapp.com', 'media.discordapp.net'].includes(parsed.hostname))
        return res.status(400).json({ error: 'La photo de profil doit être une image hébergée sur Discord (cdn.discordapp.com)' });
    } catch {
      return res.status(400).json({ error: 'URL de photo de profil invalide' });
    }
  }

  const sets = [];
  const params = [];
  if (bio               !== undefined) { sets.push('bio = ?');                 params.push(bio || null); }
  if (bannerColor       !== undefined) { sets.push('banner_color = ?');        params.push(bannerColor); }
  if (profilePictureUrl !== undefined) { sets.push('profile_picture_url = ?'); params.push(profilePictureUrl || null); }
  if (vacationMode      !== undefined) { sets.push('vacation_mode = ?');       params.push(vacationMode ? 1 : 0); }
  if (notifyAssignDm    !== undefined) { sets.push('notify_assign_dm = ?');    params.push(notifyAssignDm ? 1 : 0); }
  if (notifyMentionDm   !== undefined) { sets.push('notify_mention_dm = ?');   params.push(notifyMentionDm ? 1 : 0); }

  if (!sets.length) return res.json({ ok: true });

  try {
    params.push(req.session.user.id);
    await req.guildDb(`UPDATE dashboard_users SET ${sets.join(', ')} WHERE user_id = ?`, params);
    // The switch is a preference of the notifications (utils/notifications.js)
    if (notifyAssignDm !== undefined) await require('../../utils/notifications').savePrefs(req.guildDb, req.session.user.id, { assigned: { discord: !!notifyAssignDm } });
    res.json({ ok: true });
  } catch (err) {
    console.error('PATCH /profile error:', err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

// GET / PUT /api/profile/ui-prefs — my display preferences in this space (v5.4): the columns of
// the ticket list, and (v12) my open ticket tabs
const LIST_COLUMNS = ['user', 'status', 'priority', 'assignee', 'created', 'closedBy', 'team', 'organization', 'last', 'type'];
router.get('/ui-prefs', requireAuthWithGuild, async (req, res) => {
  try {
    const [u] = await req.guildDb('SELECT ui_prefs FROM dashboard_users WHERE user_id = ?', [req.session.user.id]);
    res.json(require('../../utils/jsonField').parseJsonField(u?.ui_prefs, {}) || {});
  } catch (err) { console.error(err); res.status(500).json({ error: 'Erreur serveur' }); }
});
// v12 (ROADMAP 1.14): also the tabs of tickets kept open (`ticketTabs`, 12 at most), followed from
// one device to another; each key sent replaces its own value, the others are kept
const MAX_TABS = 12;
// v12.2: saved layouts of ticket windows (« Matin : 12, 8 »), 10 at most, each of 1 to 4 tickets
const MAX_LAYOUTS = 10;
const validLayouts = v => Array.isArray(v) && v.length <= MAX_LAYOUTS && v.every(l => l && typeof l === 'object' && !Array.isArray(l)
  && typeof l.name === 'string' && l.name.trim().length >= 1 && l.name.length <= 40
  && Array.isArray(l.ids) && l.ids.length >= 1 && l.ids.length <= 4 && l.ids.every(t => Number.isInteger(t) && t > 0) && new Set(l.ids).size === l.ids.length)
  && new Set(v.map(l => l.name.trim().toLowerCase())).size === v.length;
router.put('/ui-prefs', requireAuthWithGuild, async (req, res) => {
  try {
    const { listColumns: cols, ticketTabs: tabs, ticketLayouts: layouts } = req.body || {};
    if (cols === undefined && tabs === undefined && layouts === undefined) return res.status(400).json({ error: 'Colonnes inconnues' });
    if (layouts !== undefined && !validLayouts(layouts)) return res.status(400).json({ error: `Dispositions invalides (${MAX_LAYOUTS} au plus, 1 à 4 tickets chacune, noms différents)` });
    if (cols !== undefined && (!Array.isArray(cols) || cols.some(c => !LIST_COLUMNS.includes(c)))) return res.status(400).json({ error: 'Colonnes inconnues' });
    if (tabs !== undefined && (!Array.isArray(tabs) || tabs.length > MAX_TABS || tabs.some(t => !Number.isInteger(t) || t <= 0))) return res.status(400).json({ error: `Onglets invalides (${MAX_TABS} au plus)` });
    const [u] = await req.guildDb('SELECT ui_prefs FROM dashboard_users WHERE user_id = ?', [req.session.user.id]);
    const prefs = { ...(require('../../utils/jsonField').parseJsonField(u?.ui_prefs, {}) || {}) };
    if (cols !== undefined) prefs.listColumns = [...new Set(cols)];
    if (tabs !== undefined) prefs.ticketTabs = [...new Set(tabs)];
    if (layouts !== undefined) prefs.ticketLayouts = layouts.map(l => ({ name: l.name.trim(), ids: l.ids }));
    await req.guildDb('UPDATE dashboard_users SET ui_prefs = ? WHERE user_id = ?', [JSON.stringify(prefs), req.session.user.id]);
    res.json(prefs);
  } catch (err) { console.error(err); res.status(500).json({ error: 'Erreur serveur' }); }
});

// ── 2FA routes ────────────────────────────────────────────────────────────────

// GET /api/profile/login-methods — how this account signs in (Profil → Sécurité)
// + the providers this account can still link (Google, Microsoft, OIDC turned on in Instance → Connexion)
router.get('/login-methods', requireAuth, async (req, res, next) => {
  try {
    const lp = require('../../utils/loginProviders');
    const m = await require('../../utils/accounts').loginMethods(req.session.user.id);
    const active = await lp.activeProviders();
    const label = id => active.find(p => `oidc:${p.id}` === id)?.label;
    m.identities = m.identities.map(i => ({ ...i, label: label(i.provider) || i.label, removable: i.provider.startsWith('oidc:') }));
    m.available = active.filter(p => p.id !== 'discord' && !m.identities.some(i => i.provider === `oidc:${p.id}`));
    res.json(m);
  } catch (err) { next(err); }
});

// DELETE /api/profile/identities/:provider — unlink Google, Microsoft or OIDC, if another way to
// sign in remains (password, or another provider turned on)
router.delete('/identities/:provider', requireAuth, async (req, res, next) => {
  const provider = String(req.params.provider);
  if (!/^oidc:(google|microsoft|oidc)$/.test(provider)) return res.status(400).json({ error: 'Moyen de connexion inconnu' });
  try {
    const lp = require('../../utils/loginProviders');
    const left = (await lp.methodsLeft(req.session.user.id, lp.usableWith(await lp.load()))).filter(x => x !== provider);
    if (!left.length) return res.status(400).json({ error: 'C\'est ton seul moyen de connexion : il ne peut pas être retiré' });
    await require('../../utils/accounts').unlinkIdentity(provider, req.session.user.id);
    res.json({ ok: true });
  } catch (err) { next(err); }
});

// POST /api/profile/email { email } — sends the confirmation link (24 h) to that address; the
// address is linked to the account only once the link is opened (GET /api/auth/verify-email)
router.post('/email', requireAuth, async (req, res) => {
  const accounts = require('../../utils/accounts');
  const { EMAIL_RE } = require('../../utils/emailTickets');
  const email = accounts.normEmail(req.body?.email);
  if (req.session.user.demo) return res.status(403).json({ error: 'Indisponible dans la démonstration' });
  if (!EMAIL_RE.test(email)) return res.status(400).json({ error: 'Adresse e-mail invalide' });
  if (!(await require('../../utils/rateLimit').allowBurst(`verifyemail:${req.session.user.id}`, 3, 15 * 60 * 1000))) return res.status(429).json({ error: 'Trop d\'envois, patiente un quart d\'heure' });
  try {
    if (await accounts.emailTaken(email, req.session.user.id)) return res.status(409).json({ error: 'Adresse déjà utilisée par un autre compte' });
    const token = await require('../../utils/authTokens').createToken('verifyemail', { accountId: req.session.user.id, email }, 24 * 3600);
    const base = (require('../../utils/config').config.webServerBaseUrl || '').replace(/\/$/, '');
    await require('../../utils/instanceMail').sendInstanceMail({
      to: email, template: 'verifyEmail', lang: /^fr\b/i.test(req.get('Accept-Language') || 'fr') ? 'fr' : 'en',
      vars: { link: `${base}/api/auth/verify-email?token=${encodeURIComponent(token)}`, hours: 24 },
    });
    res.json({ ok: true });
  } catch (err) {
    res.status(err.status || 502).json({ error: err.status ? err.message : 'Envoi de l\'e-mail impossible' });
  }
});

// POST /api/profile/password { current, password } — sets or changes the password (an address
// confirmed first: it is the identifier to sign in); the current one is asked to change it
router.post('/password', requireAuth, async (req, res) => {
  const accounts = require('../../utils/accounts');
  const { hashPassword, verifyPassword, passwordProblem } = require('../../utils/passwords');
  if (req.session.user.demo) return res.status(403).json({ error: 'Indisponible dans la démonstration' });
  try {
    const account = await accounts.getAccount(req.session.user.id);
    if (!account?.email || !account.email_verified) return res.status(400).json({ error: 'Relie et confirme d\'abord une adresse e-mail' });
    if (account.has_password) {
      if (!(await require('../../utils/rateLimit').allowBurst(`pwchange:${account.id}`, 5, 15 * 60 * 1000))) return res.status(429).json({ error: 'Trop de tentatives, patiente un quart d\'heure' });
      if (!(await verifyPassword(String(req.body?.current || ''), await accounts.passwordHashOf(account.id)))) return res.status(400).json({ error: 'Mot de passe actuel incorrect' });
    }
    const problem = passwordProblem(req.body?.password, { email: account.email });
    if (problem) return res.status(400).json({ error: problem });
    await accounts.setPasswordHash(account.id, await hashPassword(req.body.password));
    // The other sessions of the account are closed when the password changes
    if (account.has_password) await require('../../utils/sessionsRevoke').revokeAllSessions(account.id, { except: req.session.id });
    res.json({ ok: true });
  } catch (err) {
    console.error('profile password error:', err.message);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

// DELETE /api/profile/password { current } — only if another way to sign in remains (Discord, Google…)
router.delete('/password', requireAuth, async (req, res) => {
  const accounts = require('../../utils/accounts');
  try {
    const m = await accounts.loginMethods(req.session.user.id);
    if (!m.password) return res.json({ ok: true });
    // Another way to sign in must remain: an identity of a provider turned on
    const lp = require('../../utils/loginProviders');
    const left = (await lp.methodsLeft(req.session.user.id, lp.usableWith(await lp.load()))).filter(x => x !== 'password');
    if (!left.length) return res.status(400).json({ error: 'C\'est ton seul moyen de connexion : il ne peut pas être retiré' });
    if (!(await require('../../utils/rateLimit').allowBurst(`pwchange:${req.session.user.id}`, 5, 15 * 60 * 1000))) return res.status(429).json({ error: 'Trop de tentatives : réessaie dans un quart d\'heure' });
    if (!(await require('../../utils/passwords').verifyPassword(String(req.body?.current || ''), await accounts.passwordHashOf(req.session.user.id)))) return res.status(400).json({ error: 'Mot de passe actuel incorrect' });
    await accounts.setPasswordHash(req.session.user.id, null);
    res.json({ ok: true });
  } catch (err) {
    console.error('profile password delete error:', err.message);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

// GET /api/profile/security — what protects my account and what is missing (v21.2, utils/accountSecurity.js)
router.get('/security', requireAuthWithGuild, async (req, res, next) => {
  try {
    const { requiredFor, guildPolicy } = require('../../utils/twoFactorPolicy');
    const [u] = await req.guildDb('SELECT role FROM dashboard_users WHERE user_id = ?', [req.session.user.id]);
    res.json(await require('../../utils/accountSecurity').state(req.session.user.id, { sid: req.session.id, required: requiredFor(await guildPolicy(req.guildDb), u?.role) }));
  } catch (err) { next(err); }
});

router.get('/2fa', requireAuth, async (req, res) => {
  try {
    const [row] = await globalQuery('SELECT totp_enabled FROM user_totp WHERE user_id = ?', [req.session.user.id]);
    res.json({ enabled: !!row?.totp_enabled });
  } catch (err) {
    console.error('profile/2fa status error:', err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

router.post('/2fa/setup', requireAuth, async (req, res) => {
  try {
    const [row] = await globalQuery('SELECT totp_enabled FROM user_totp WHERE user_id = ?', [req.session.user.id]);
    if (row?.totp_enabled) return res.status(400).json({ error: '2FA déjà activé' });

    const secret = newTotpSecret();
    const otpUri = totpUri(req.session.user.username, 'Datick', secret);
    const qrDataUrl = await QRCode.toDataURL(otpUri);

    req.session.twoFaSetup = { secret, userId: req.session.user.id };
    res.json({ qrDataUrl, secret });
  } catch (err) {
    console.error('profile/2fa/setup error:', err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

const codeOf = req => (typeof req.body.code === 'string' ? req.body.code : '').trim();

router.post('/2fa/enable', requireAuth, async (req, res) => {
  const code = codeOf(req);
  if (!code) return res.status(400).json({ error: 'Code requis' });

  const setup = req.session.twoFaSetup;
  if (!setup || setup.userId !== req.session.user.id)
    return res.status(400).json({ error: 'Session de configuration expirée. Recommence depuis le début.' });

  const step = verifyTotp(code, setup.secret);
  if (!step) return res.status(400).json({ error: 'Code invalide' });

  try {
    const { codes, hashes } = generateRecoveryCodes();
    await globalQuery(
      `INSERT INTO user_totp (user_id, totp_secret, totp_enabled, totp_last_step, recovery_codes) VALUES (?, ?, 1, ?, ?)
       ON DUPLICATE KEY UPDATE totp_secret = VALUES(totp_secret), totp_enabled = 1,
         totp_last_step = VALUES(totp_last_step), recovery_codes = VALUES(recovery_codes)`,
      [req.session.user.id, seal(setup.secret), step, JSON.stringify(hashes)]
    );
    delete req.session.twoFaSetup;
    // Shown once: only hashes are stored
    res.json({ ok: true, recoveryCodes: codes });
  } catch (err) {
    console.error('profile/2fa/enable error:', err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

const TOTP_DISABLE_MAX = 5;

// Checks a TOTP for the logged-in user (with lockout). Sends the error response and returns false on failure.
async function checkUserTotp(req, res) {
  const code = codeOf(req);
  if (!code) { res.status(400).json({ error: 'Code requis' }); return false; }

  const attempts = req.session.totpDisableAttempts || 0;
  if (attempts >= TOTP_DISABLE_MAX) {
    await new Promise(resolve => req.session.destroy(() => resolve()));
    res.status(429).json({ error: 'Trop de tentatives — reconnecte-toi' });
    return false;
  }

  if (!(await takeTotpAttempt(req.session.user.id))) { res.status(429).json({ error: 'Trop de tentatives : réessaie dans un quart d\'heure' }); return false; }
  const [row] = await globalQuery(
    'SELECT totp_secret, totp_last_step FROM user_totp WHERE user_id = ? AND totp_enabled = 1',
    [req.session.user.id]
  );
  if (!row) { res.status(400).json({ error: '2FA non activé' }); return false; }

  const step = verifyTotp(code, row.totp_secret, row.totp_last_step);
  if (!step) {
    req.session.totpDisableAttempts = attempts + 1;
    const remaining = TOTP_DISABLE_MAX - req.session.totpDisableAttempts;
    res.status(400).json({
      error: `Code invalide — ${remaining} tentative${remaining !== 1 ? 's' : ''} restante${remaining !== 1 ? 's' : ''}`
    });
    return false;
  }
  delete req.session.totpDisableAttempts;
  await clearTotpAttempts(req.session.user.id);
  await globalQuery('UPDATE user_totp SET totp_last_step = ? WHERE user_id = ?', [step, req.session.user.id]);
  return true;
}

router.post('/2fa/disable', requireAuth, async (req, res) => {
  try {
    // Not allowed while the current server requires 2FA for this account
    if (req.session.currentGuildId) {
      const { requiredFor, guildPolicy } = require('../../utils/twoFactorPolicy');
      const db = require('../../utils/tenantDb').getTenantDb(req.session.currentGuildId);
      const [u] = await db('SELECT role FROM dashboard_users WHERE user_id = ?', [req.session.user.id]).catch(() => []);
      if (u && requiredFor(await guildPolicy(db), u.role)) {
        return res.status(400).json({ error: 'Cet espace impose la double authentification : impossible de la désactiver' });
      }
    }
    if (!(await checkUserTotp(req, res))) return;
    await globalQuery('DELETE FROM user_totp WHERE user_id = ?', [req.session.user.id]);
    res.json({ ok: true });
  } catch (err) {
    console.error('profile/2fa/disable error:', err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

// POST /api/profile/2fa/recovery-codes — new set of recovery codes (invalidates the old ones)
router.post('/2fa/recovery-codes', requireAuth, async (req, res) => {
  try {
    if (!(await checkUserTotp(req, res))) return;
    const { codes, hashes } = generateRecoveryCodes();
    await globalQuery('UPDATE user_totp SET recovery_codes = ? WHERE user_id = ?', [JSON.stringify(hashes), req.session.user.id]);
    res.json({ ok: true, recoveryCodes: codes });
  } catch (err) {
    console.error('profile/2fa/recovery-codes error:', err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

// ── Passkeys (v11, utils/passkeys.js) ──
const PK = () => require('../../utils/passkeys');
const pkErr = (res, err) => (err.expose ? res.status(err.status || 400).json({ error: err.message }) : (console.error('passkeys:', err.message), res.status(500).json({ error: 'Erreur serveur' })));
router.get('/passkeys', requireAuth, async (req, res) => { try { res.json(await PK().list(req.session.user.id)); } catch (err) { pkErr(res, err); } });
router.post('/passkeys/options', requireAuth, async (req, res) => {
  if (req.session.user.demo) return res.status(403).json({ error: 'Indisponible dans la démonstration' });
  try { res.json(await PK().registrationOptions(req.session.user)); } catch (err) { pkErr(res, err); }
});
router.post('/passkeys', requireAuth, async (req, res) => {
  if (req.session.user.demo) return res.status(403).json({ error: 'Indisponible dans la démonstration' });
  try {
    const r = await PK().register(req.session.user, req.body?.response, req.body?.name);
    await globalQuery('INSERT INTO instance_audit_log (actor_id, actor_name, action, details) VALUES (?, ?, ?, ?)', [req.session.user.id, String(req.session.user.username || '').slice(0, 100), 'passkey_added', JSON.stringify({ name: r.name })]).catch(() => null);
    res.json(r);
  } catch (err) { pkErr(res, err); }
});
router.delete('/passkeys/:id', requireAuth, async (req, res) => {
  try { res.json({ ok: await PK().remove(req.session.user.id, String(req.params.id).slice(0, 512)) }); } catch (err) { pkErr(res, err); }
});

module.exports = router;

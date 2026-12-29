// Test space for the settings (v13): a copy of the configuration of a space, where its founders try
// changes on tickets made for that, then bring back the ones they choose. It is a space without
// Discord (utils/spaces.js) with « test_of » = the space it copies; one per space. Nobody is told
// anything from it: see isolated() in utils/demo.js, and what guard() refuses. It never shows in the
// lists of spaces, one enters it from Réglages → Sauvegardes, or leaves it by its banner.
//
// Bringing back is a comparison by name, on exports of the configuration (utils/configTransfer.js):
// a change = what differs in the test space since the copy. What also changed in the real space since
// then is reported, and nothing is ever deleted there.
const { globalQuery } = require('./globalDb');
const { getTenantDb } = require('./tenantDb');
const { getSetting, setSetting } = require('./instanceSettings');
const T = require('./configTransfer');

const KEY = id => `test_space:${id}`;
const fail = (status, error) => Object.assign(new Error(error), { status });

// Settings that stay each to their space: safety, what would reach the outside, what names a thing of
// the space by its id. Channels and roles of Discord are left out by the transfer itself.
const APART = ['require2fa', 'ticketMode', 'threadParentChannelId', 'calendarId', 'ipAllowlist', 'apiKeysEnabled', 'webhookUrl', 'webhookSecret',
  'webhooksEnabled', 'webhookEvents', 'memberPortalEnabled', 'portalEmailOpen', 'ecoWatchEnabled', 'healthAlertsEnabled'];
// Sections of the export → name of an element
const SECTIONS = {
  grades: x => x.name, tags: x => x.name, forms: x => x.name, panels: x => x.name, fields: x => x.label, faq: x => x.question, templates: x => x.name,
  procedures: x => x.title, subjectRules: x => (x.matchType === 'keyword' ? x.keywords : x.subject), stages: x => x.label, rules: x => x.name, skills: x => x,
  slaPolicies: x => x.name, services: x => x.name, taskTemplates: x => x.name, teams: x => x.name, objectTypes: x => x.name, homePages: x => x.name,
};

const sorted = v => (Array.isArray(v) ? v.map(sorted) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map(k => [k, sorted(v[k])])) : v ?? null);
const same = (a, b) => JSON.stringify(sorted(a)) === JSON.stringify(sorted(b));
const columns = () => Object.fromEntries(Object.entries(require('../web/routes/config').FIELD_MAP).map(([api, col]) => [col, api]));

// Export → { « section:name »: value }; all: also what stays each to its space
function flat(data, all = false) {
  const out = {};
  const byColumn = columns();
  for (const [col, v] of Object.entries(data.config || {})) {
    const api = col === 'support_grade' ? 'supportGradeId' : col === 'chief_grade' ? 'chiefGradeId' : byColumn[col];
    if (api && (all || !APART.includes(api)) && !/_channel_id$|_category_id$|_role_ids$/.test(col)) out[`config:${api}`] = v ?? null;
  }
  for (const [section, nameOf] of Object.entries(SECTIONS)) {
    for (const x of data[section] || []) {
      const value = section === 'stages' ? { ...x, category_id: undefined } : section === 'grades' ? { ...x, permissions: [...x.permissions].sort() } : x;
      if (nameOf(x)) out[`${section}:${nameOf(x)}`] = value;
    }
  }
  for (const [subject, names] of Object.entries(data.subjectSkills || {})) if (names.length) out[`subjectSkills:${subject}`] = [...names].sort();
  return out;
}

// What a file of configuration would change here, element by element (v20.4: the import shows it first)
function incoming(data, current) {
  const there = flat(data, true), here = flat(current, true);
  return Object.keys(there).filter(id => !same(there[id], here[id])).map(id => {
    const cut = id.indexOf(':'), section = id.slice(0, cut);
    return { id, section, name: id.slice(cut + 1), kind: id in here && section !== 'config' ? 'changed' : section === 'config' ? 'changed' : 'added', ...(section === 'config' ? { before: here[id] ?? null, after: there[id] ?? null } : {}) };
  });
}

// The rules that name people: those people are accounts of one space, the export leaves them out.
// Brought back, such a rule would lose them: it is shown, and left to the founder.
async function personalRules(db) {
  const E = require('./ruleEngine');
  const named = list => (list || []).some(c => (E.isGroup(c) ? named(c.conditions) : c.field === 'assignee'));
  const told = list => require('./ruleFlows').flat(list).some(a => ['assign', 'follower', 'notify', 'approval'].includes(a.type));
  return new Set((await E.listRules(db)).filter(r => named(r.conditions) || told(r.actions) || told(r.elseActions)).map(r => r.name));
}

async function of(sourceId) {
  const [g] = await globalQuery('SELECT guild_id, guild_name, created_at FROM guilds WHERE test_of = ?', [String(sourceId)]);
  return g || null;
}

// The configuration `data` written into a space, through the checks of the Settings page
async function write(req, spaceId, db, data) {
  const byColumn = columns();
  const target = { guildDb: db, guildId: spaceId, session: { user: { id: req.session.user.id, username: req.session.user.username } }, app: req.app, body: {}, userIsFondateur: true, ip: req.ip, get: () => '' };
  const report = await T.importConfig(db, data, { includeDiscordIds: false, actor: target.session.user, applyConfig: async cols => {
    const updates = {};
    for (const [col, v] of Object.entries(cols)) if (byColumn[col] && !APART.includes(byColumn[col])) updates[byColumn[col]] = v;
    if (!Object.keys(updates).length) return { ok: true, count: 0 };
    const r = await require('../web/routes/config').applyConfigUpdates(target, updates, { source: 'import' });
    return r.error ? r : { ok: true, count: Object.keys(updates).length };
  } });
  require('./i18n').clearGuildLanguageCache(spaceId); require('./staffI18n').clearStaffLangCache(spaceId); require('./idleTimeout').clearIdleCache(spaceId);
  return report;
}

// One creation or removal at a time for a space
async function alone(sourceId, fn) {
  const redis = require('./redis').getRedis(), key = `testspace:${sourceId}`;
  if (await redis.set(key, '1', 'EX', 120, 'NX') !== 'OK') throw fail(409, 'Déjà en cours : patiente un instant');
  try { return await fn(); } finally { await redis.del(key).catch(() => null); }
}

async function create(req) {
  const sourceId = String(req.guildId);
  if (req.guild?.test_of || req.guild?.demo) throw fail(409, 'Un espace d\'essai ne se copie pas');
  return alone(sourceId, async () => {
    if (await of(sourceId)) throw fail(409, 'Cet espace a déjà son espace d\'essai');
    const source = await T.exportConfig(req.guildDb);
    const r = await require('./spaces').createSpace({ name: `${String(req.guild?.guild_name || 'Datick').slice(0, 90)} (essai)`, by: req.session.user, testOf: sourceId });
    if (r.error) throw fail(400, r.error);
    const id = r.space.id, db = getTenantDb(id);
    try {
      await write(req, id, db, source);
      // Its portal stays closed, its tickets have no channel
      await db("UPDATE guild_config SET ticket_mode = 'database', portal_email_open = 0, member_portal_enabled = 0 WHERE id = 1");
      await setSetting(KEY(id), { by: req.session.user.username, real: flat(source), copy: flat(await T.exportConfig(db)) });
    } catch (err) { await drop(id); throw err; }
    return id;
  });
}

async function drop(id) {
  const { getDbName, closeTenant } = require('./tenantDb');
  const [g] = await globalQuery('SELECT guild_id FROM guilds WHERE guild_id = ? AND test_of IS NOT NULL', [String(id)]);
  if (!g) return; // never anything but a test space
  await globalQuery('DELETE FROM guilds WHERE guild_id = ? AND test_of IS NOT NULL', [g.guild_id]);
  await closeTenant(g.guild_id);
  await globalQuery(`DROP DATABASE IF EXISTS \`${getDbName(g.guild_id)}\``);
  await globalQuery('DELETE FROM instance_settings WHERE k = ?', [KEY(g.guild_id)]);
  await require('./auditChain').dropAnchor(g.guild_id).catch(() => null);
  try { require('./fileStore').removeSpace(g.guild_id); } catch (err) { require('./logger').error('Fichiers de l\'espace d\'essai', { err: err.message }); }
  await require('./spaces').changed();
}
const remove = sourceId => alone(String(sourceId), async () => {
  const g = await of(sourceId);
  if (!g) throw fail(404, 'Pas d\'espace d\'essai');
  await drop(g.guild_id);
});

// → [{ id, section, name, kind: added | changed | removed, before, after, conflict, blocked }]
async function compare(req) {
  const g = await of(req.guildId);
  if (!g) throw fail(404, 'Pas d\'espace d\'essai');
  const saved = await getSetting(KEY(g.guild_id), null);
  if (!saved) throw fail(409, 'La copie d\'origine est perdue : recrée l\'espace d\'essai');
  const testDb = getTenantDb(g.guild_id);
  const [testData, realData] = await Promise.all([T.exportConfig(testDb), T.exportConfig(req.guildDb)]);
  const now = flat(testData), real = flat(realData);
  const people = new Set([...await personalRules(testDb), ...await personalRules(req.guildDb)]);
  const items = [];
  for (const id of new Set([...Object.keys(saved.copy), ...Object.keys(now)])) {
    if (same(saved.copy[id], now[id])) continue;
    const cut = id.indexOf(':'), section = id.slice(0, cut), name = id.slice(cut + 1);
    if (!(id in now) && !(id in real)) continue;                 // gone from both
    if (id in now && id in real && same(now[id], real[id])) continue; // already the same
    const kind = !(id in now) ? 'removed' : id in real ? 'changed' : 'added';
    items.push({ id, section, name, kind, ...(section === 'config' ? { before: real[id] ?? null, after: now[id] ?? null } : {}),
      conflict: !same(saved.real[id], real[id]),
      blocked: kind === 'removed' ? 'removed' : section === 'rules' && people.has(name) ? 'people' : null });
  }
  return { space: g, saved, items, now, real, testData };
}

// Brings the chosen changes back into the real space
async function apply(req, ids) {
  const c = await compare(req);
  const chosen = c.items.filter(i => ids.includes(i.id));
  if (!chosen.length) throw fail(400, 'Choisis au moins un changement');
  if (chosen.some(i => i.blocked)) throw fail(400, 'Un des changements choisis est à reporter à la main');
  const has = new Set(chosen.map(i => i.id));
  const data = { format: c.testData.format, version: c.testData.version, config: {}, subjectSkills: {} };
  const map = require('../web/routes/config').FIELD_MAP;
  for (const i of chosen) {
    if (i.section !== 'config') continue;
    const col = { supportGradeId: 'support_grade', chiefGradeId: 'chief_grade' }[i.name] || map[i.name];
    data.config[col] = c.testData.config[col];
  }
  for (const [section, nameOf] of Object.entries(SECTIONS)) data[section] = (c.testData[section] || []).filter(x => has.has(`${section}:${nameOf(x)}`));
  for (const [subject, names] of Object.entries(c.testData.subjectSkills || {})) if (has.has(`subjectSkills:${subject}`)) data.subjectSkills[subject] = names;
  const report = await write(req, String(req.guildId), req.guildDb, data);
  // The import only adds permissions to a grade: one taken away in the test space is taken away here
  for (const g of data.grades) {
    await req.guildDb(`DELETE p FROM grade_permissions p JOIN grades g ON g.id = p.grade_id WHERE g.name = ? ${g.permissions.length ? 'AND p.permission NOT IN (?)' : ''}`, [g.name, ...(g.permissions.length ? [g.permissions] : [])]);
  }
  // What was brought back is the new starting point; what the import left out stays in the list
  const real = flat(await T.exportConfig(req.guildDb));
  const left = [];
  for (const i of chosen) {
    if (!same(real[i.id], c.now[i.id])) left.push(i.id);
    else { c.saved.copy[i.id] = c.now[i.id]; c.saved.real[i.id] = real[i.id]; }
  }
  await setSetting(KEY(c.space.guild_id), c.saved);
  return { applied: chosen.length - left.length, left, report };
}

// What a test space refuses: the settings and screens that would reach someone, or let someone in
const REFUSED = ['/api/api-keys', '/api/guest-invites', '/api/newsletter', '/api/config/bot-identity', '/api/config/import', '/api/config/public-stats/publish', '/api/members', '/api/privacy/requests',
  '/api/bot-import', '/api/imports', '/api/email', '/api/eco-watch', '/api/invitations', '/api/faq/public', '/api/widget-settings', '/api/messaging-settings', '/api/telephony-settings', '/api/chat', '/api/crm',
  '/api/dev-integrations', '/api/extensions', '/api/monitoring-sources', '/api/space-backup', '/api/signatures', '/api/status-page'];
const REFUSED_RE = /^\/api\/tickets\/\d+\/(participants|voice|approvals|cc)(\/|$)/;
const filled = v => (Array.isArray(v) ? v.length > 0 : !!v && v !== 'none');
function guard(req, res, next) {
  if (!req.guild?.test_of || ['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  const path = req.originalUrl.split('?')[0].replace(/\/+$/, '').toLowerCase();
  if (REFUSED.some(p => path === p || path.startsWith(`${p}/`)) || REFUSED_RE.test(path)
      || (path === '/api/config' && APART.some(f => filled(req.body?.[f]) && !(f === 'ticketMode' && req.body[f] === 'database')))) {
    return res.status(403).json({ error: 'Indisponible dans un espace d\'essai : rien n\'en sort' });
  }
  next();
}

module.exports = { incoming, create, remove, drop, of, compare, apply, guard, APART, SECTIONS };

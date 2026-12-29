// What deserves a look in the settings of a space (v22.0): said at the top of each page of Réglages, and
// on its home page. Nothing is changed here. An item is a code, the page and the part that settles it;
// the words are on the dashboard (dashboard/src/settings/attention.js):
//   { code, page, part, tone: 'broken' | 'advice', fields? (settings concerned), names? (typed by people) }
// « broken »: something set no longer works. « advice »: it works, but probably not as wanted.
const { parseJsonField } = require('./jsonField');

const PLACES = {
  ticketCategoryId: ['salons', 'categories'], waitingCategoryId: ['salons', 'categories'], inProgressCategoryId: ['salons', 'categories'], threadParentChannelId: ['salons', 'forme'],
  closeLogChannelId: ['salons', 'journaux'], claimLogChannelId: ['salons', 'journaux'], moveLogChannelId: ['salons', 'journaux'], addUserLogChannelId: ['salons', 'journaux'], removeUserLogChannelId: ['salons', 'journaux'],
  weeklyReportChannelId: ['salons', 'rapports'], monthlyReportChannelId: ['salons', 'rapports'], spamAlertChannelId: ['salons', 'alertes'], escalationAlertChannelId: ['salons', 'alertes'],
  publicStatsChannelId: ['salons', 'stats'], ecoWatchChannelId: ['fonctions', 'ovh'],
};

// Gone for sure: Discord says it does not exist, or it is on another server. No answer proves nothing
async function gone(client, guildId, id) {
  try { const c = await client.channels.fetch(id); return !c || c.guildId !== guildId; } catch (err) { return Number(err?.code) === 10003; }
}

async function discordItems(cfg, client, guildId) {
  const guild = client && await client.guilds.fetch(guildId).catch(() => null);
  if (!guild) return []; // « Santé du serveur » says it
  const out = new Map();
  // Fields that serve nothing in the chosen form of tickets are left alone
  const unused = { database: ['ticketCategoryId', 'waitingCategoryId', 'inProgressCategoryId', 'threadParentChannelId'], channel: ['threadParentChannelId'] }[cfg.ticketMode] || [];
  const set = Object.keys(PLACES).filter(f => cfg[f] && !unused.includes(f) && (f !== 'ecoWatchChannelId' || cfg.ecoWatchEnabled));
  const lost = await Promise.all(set.map(f => gone(client, guildId, cfg[f])));
  set.forEach((f, i) => {
    if (!lost[i]) return;
    const [page, part] = PLACES[f], key = `${page}/${part}`;
    if (!out.has(key)) out.set(key, { code: 'channel-gone', page, part, tone: 'broken', fields: [] });
    out.get(key).fields.push(f);
  });
  const items = [...out.values()];
  if (cfg.ticketMode === 'thread' && !cfg.threadParentChannelId) items.push({ code: 'thread-place', page: 'salons', part: 'forme', tone: 'broken' });
  if (['auto', 'channel'].includes(cfg.ticketMode || 'auto') && !cfg.ticketCategoryId) items.push({ code: 'no-category', page: 'salons', part: 'categories', tone: 'advice' });
  const wanted = [...(cfg.supportRoleIds || []), ...(cfg.chiefRoleIds || [])];
  if (!wanted.length) items.push({ code: 'no-role', page: 'acces', part: 'roles', tone: 'advice' });
  else {
    const roles = await guild.roles.fetch().catch(() => null);
    const missing = roles ? ['supportRoleIds', 'chiefRoleIds'].filter(f => (cfg[f] || []).some(id => !roles.has(id))) : [];
    if (missing.length) items.push({ code: 'role-gone', page: 'acces', part: 'roles', tone: 'broken', fields: missing });
  }
  return items;
}

async function notificationItems(db) {
  const rules = (await require('./notifications').listRules(db)).filter(r => r.active);
  if (!rules.length) return [{ code: 'no-notification', page: 'notifications', part: 'ticket_created', tone: 'advice' }];
  // The part is the event of the first notification concerned
  const used = way => rules.find(r => r.channels.includes(way))?.event, items = [];
  const chat = (await db('SELECT kind, active, webhook_url IS NOT NULL AS url FROM chat_integrations').catch(() => []));
  for (const way of ['slack', 'teams']) if (used(way) && !chat.some(c => c.kind === way && Number(c.active) && Number(c.url))) items.push({ code: `no-${way}`, page: 'notifications', part: used(way), tone: 'broken' });
  if (used('sms') && !(await require('./sms').settings().catch(() => ({ provider: true }))).provider) items.push({ code: 'no-sms', page: 'notifications', part: used('sms'), tone: 'broken' });
  return items;
}

async function attention(db, { client, guildId }) {
  const [row] = await db('SELECT * FROM guild_config WHERE id = 1');
  if (!row) return [];
  const cfg = require('../web/routes/config').dbRow2Api(row), items = [];
  const add = (code, page, part, tone, more) => items.push({ code, page, part, tone, ...more });
  if (await require('./spaces').hasDiscord(guildId) && !require('./demo').isolated(guildId)) items.push(...await discordItems(cfg, client, guildId));
  if ((cfg.require2fa || 'none') === 'none') add('no-2fa', 'acces', 'double', 'advice');
  if (cfg.secretMode === 'off') add('secrets-off', 'acces', 'secrets', 'advice');
  // Closed before, or at the very moment, the warning would leave
  const early = (warn, close) => Number(warn) >= Number(close);
  if (cfg.userInactiveEnabled && early(cfg.userInactiveWarnHours ?? 24, cfg.userInactiveCloseHours ?? 72)) add('warning-late', 'fonctions', 'relances', 'broken');
  if (!cfg.timersInRules) {
    if (early(cfg.inactiveWarningHours ?? 48, cfg.inactiveHours ?? 72)) add('warning-late', 'tickets', 'inactivite', 'broken');
    if (early(cfg.escalationAlertHours ?? 24, cfg.escalationCloseHours ?? 72)) add('alert-late', 'tickets', 'escalade', 'broken');
  }
  const subjects = cfg.ticketSubjects || [], fold = s => String(s || '').trim().toLowerCase();
  if (!subjects.length) add('no-subject', 'sujets', 'sujets', 'advice');
  else {
    const known = new Set(subjects.map(fold)), lost = (await require('./subjectRules').listLegacy(db)).filter(r => r.active && r.match_type !== 'keyword' && r.subject && !known.has(fold(r.subject)));
    if (lost.length) add('rule-subject', 'sujets', 'classement', 'broken', { names: [...new Set(lost.map(r => r.subject))].slice(0, 5) });
  }
  if (cfg.ticketTypesEnabled && !Object.values(parseJsonField(cfg.subjectTypes, {}) || {}).includes('incident')) add('no-incident', 'sujets', 'types', 'advice');
  if (cfg.resolutionEnabled && Number(cfg.resolutionAutocloseDays) === 0) add('never-closed', 'cloture', 'cloture', 'advice');
  if (await require('./privacyRequests').lateCount(db)) add('privacy-late', 'donnees-personnelles', 'demandes', 'broken'); // v23.5
  items.push(...await notificationItems(db));
  return items.sort((a, b) => (a.tone === 'broken' ? 0 : 1) - (b.tone === 'broken' ? 0 : 1));
}

module.exports = { attention };

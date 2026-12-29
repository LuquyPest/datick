// Where a notification really arrives (v21.2, conception/v21-profil.md). For the person asking only:
// each event, each way it can reach them, and when it cannot, why (the space does not use it, the
// instance lacks it, they turned it off, their address or number is not confirmed, quiet hours).
// gate() is also what notify() uses to send, so the explanation and the sending cannot disagree.
// tryOne() sends a trial to the person asking, through the same doors, and says what happened.
const N = () => require('./notifications');
const NC = () => require('./notificationCenter');

const WAYS = ['dashboard', 'push', 'discord', 'email', 'sms'];
// What interrupts: held while the person is not to be disturbed (the centre keeps the notification)
const INTERRUPTS = new Set(['push', 'discord', 'sms']);
// Sent outside the rules of the space: the ways they use (utils/mentions.js, approvals.js, ticketReminders.js, lowRating.js, ruleEngine.js, slaEscalation.js, tasks.js, web/routes/tickets/messages.js)
const FIXED = { mention: ['dashboard', 'push', 'discord'], approval: ['dashboard', 'push', 'discord'], reminder: ['dashboard', 'push', 'discord'], low_rating: ['dashboard', 'push', 'discord'], automation: ['dashboard', 'push'], team_reply: ['push'], other: ['dashboard'], slot: ['dashboard', 'push', 'discord'] };
// v22.3: those the person turns off by way, like the rules of the space (utils/slotNotify.js)
const OWN = new Set(['slot']);
const EVENTS = () => [...N().EVENTS, ...Object.keys(FIXED)];

// 'off': turned off by the person · 'quiet': held · 'on'
function gate({ way, imposed = false, off = false, quiet = false }) {
  if (off && !imposed) return 'off';
  return quiet && INTERRUPTS.has(way) ? 'quiet' : 'on';
}

// What is missing for a way to reach this person, whatever the event: null, or the reason.
// 'instance-…', 'demo', 'sms-limit', 'no-tickets': not theirs to fix · 'my-…': theirs
async function missing(guildId, userId) {
  if (require('./demo').isolated(guildId)) return { dashboard: null, push: 'demo', discord: 'demo', email: 'demo', sms: 'demo' };
  const { globalQuery } = require('./globalDb');
  const uid = String(userId), sms = require('./sms');
  const [[sub], [acc], mail, gateway, phone] = await Promise.all([
    globalQuery('SELECT COUNT(*) AS n FROM push_subscriptions WHERE user_id = ? AND guild_id = ?', [uid, guildId]),
    globalQuery('SELECT email, email_verified FROM accounts WHERE id = ?', [uid]),
    require('./instanceMail').mailSettings(), sms.settings(), sms.phoneOf(uid),
  ]);
  return {
    dashboard: null,
    push: !require('../web/routes/push').vapidOn() ? 'instance-push' : Number(sub.n) ? null : 'my-browser',
    discord: !N().client() ? 'instance-discord' : /^\d{17,20}$/.test(uid) ? null : 'my-discord',
    email: !mail.enabled ? 'instance-email' : acc?.email && Number(acc.email_verified) ? null : 'my-email',
    sms: !gateway.provider ? 'instance-sms' : !phone.phone ? 'my-phone' : !phone.verified ? 'my-phone-code' : await sms.limitReached(guildId) ? 'sms-limit' : null,
  };
}

// The recipients of the rules this person can be, today
async function rolesOf(db, userId) {
  const uid = String(userId);
  const [[me], [team], [org], [chief], [cfg]] = await Promise.all([
    db('SELECT role, notify_mention_dm FROM dashboard_users WHERE user_id = ?', [uid]),
    db('SELECT 1 AS x FROM team_members WHERE user_id = ? LIMIT 1', [uid]),
    db('SELECT 1 AS x FROM organizations WHERE manager_id = ? LIMIT 1', [uid]),
    db('SELECT 1 AS x FROM user_grades WHERE user_id = ? AND grade_id = (SELECT chief_grade_id FROM guild_config WHERE id = 1) LIMIT 1', [uid]),
    db('SELECT low_rating_threshold FROM guild_config WHERE id = 1'),
  ]);
  const founder = me?.role === 'fondateur';
  return {
    can: new Set(['assignee', 'assignees', 'followers', 'available', ...(team ? ['team'] : []), ...(org ? ['org_manager'] : []), ...(founder ? ['founders'] : [])]),
    mentionDm: !!Number(me?.notify_mention_dm), lowRating: (founder || !!chief) && !!Number(cfg?.low_rating_threshold ?? 2),
  };
}

// → { quiet, settings, ways: { way: reason | null }, events: [{ id, fixed, mine, by, ways: { way: { state, why, set, imposed } } }] }
//   state: on | quiet | off | missing | unused; set: the person has a switch for it (imposed: the space keeps it on)
//   quiet: true / false to see it as during / outside the quiet hours; otherwise as it is now
async function explain(db, guildId, userId, { quiet } = {}) {
  const [rules, prefs, settings, lacks, me] = await Promise.all([N().reachingRules(db), N().prefsOf(db, userId), NC().settingsOf(db, userId), missing(guildId, userId), rolesOf(db, userId)]);
  // Whoever cannot see the tickets is told only what is addressed to them (an agreement, their reminder)
  const blind = !(await require('./gradePermissions').canUserSeeTicket(db, String(userId), null).catch(() => false));
  if (blind && !lacks.push) lacks.push = 'no-tickets';
  const now = quiet === undefined ? NC().quietNow(settings) : !!quiet;
  const cell = (way, { used, off = false, imposed = false, set = false }) => {
    if (!used) return { state: 'unused' };
    const g = gate({ way, imposed, off, quiet: now });
    // The browser follows the dashboard: one switch for both
    if (g === 'off') return { state: 'off', why: way === 'push' ? 'with-dashboard' : 'mine', set, imposed };
    if (lacks[way]) return { state: 'missing', why: lacks[way], set, imposed };
    return { state: g, set, imposed };
  };
  const events = [];
  for (const id of N().EVENTS) {
    const all = rules.filter(r => r.event === id);
    if (!all.length) continue;
    const mine = all.filter(r => r.recipients.some(x => me.can.has(x)));
    const from = mine.length ? mine : all, ways = {};
    for (const way of WAYS) {
      const channel = way === 'push' ? 'dashboard' : way, named = from.filter(r => r.channels.includes(channel));
      ways[way] = cell(way, { used: named.length > 0, off: prefs[id]?.[channel] === false, imposed: named.some(r => r.imposed), set: way !== 'push' });
    }
    events.push({ id, fixed: false, mine: !blind && mine.length > 0, by: [...new Set(from.flatMap(r => r.recipients))].filter(x => x !== 'emails' && (!mine.length || me.can.has(x))), ways });
  }
  for (const [id, used] of Object.entries(FIXED)) {
    events.push({ id, fixed: true, mine: id === 'low_rating' ? me.lowRating : !blind || ['approval', 'reminder', 'other', 'slot'].includes(id), by: [], ways: Object.fromEntries(WAYS.map(way => [way, cell(way, {
      used: used.includes(way), off: OWN.has(id) ? prefs[id]?.[way === 'push' ? 'dashboard' : way] === false : id === 'mention' && way === 'discord' && !me.mentionDm, set: OWN.has(id) ? way !== 'push' : id === 'mention' && way === 'discord' })])) });
  }
  return { quiet: now, settings, ways: lacks, events };
}

// A trial of one event, to the person asking and nobody else: each way asked is sent only if the real
// notification would be. → [{ way, state, why?, sent?, error? }]
async function tryOne(db, guildId, userId, { event, ways, lang }) {
  const row = (await explain(db, guildId, userId)).events.find(e => e.id === event);
  if (!row) return { error: 'Événement inconnu' };
  const asked = WAYS.filter(w => Array.isArray(ways) && ways.includes(w));
  if (!asked.length) return { error: 'Choisis au moins un moyen' };
  const { t, withLang } = require('./i18n');
  const uid = String(userId);
  const [title, body] = withLang(lang, () => [t('notiftry.title'), t('notiftry.body')]);
  const send = {
    dashboard: async () => { require('./sse').sendToUser(guildId, uid, 'followed', { kind: 'trial', title, body, link: '/notifications' }); return true; },
    push: async () => (await (await require('../web/routes/push').sendPushToUser(guildId, uid, { type: 'follow', title, body }))?.arrived) > 0,
    discord: async () => { const user = await N().client()?.users?.fetch(uid).catch(() => null); return !!user && !!(await user.send({ content: `**${title}**\n${body}` }).then(() => true).catch(() => false)); },
    email: async () => {
      const [acc] = await require('./globalDb').globalQuery('SELECT email FROM accounts WHERE id = ? AND email_verified = 1', [uid]);
      const base = String(require('./config').config.webServerBaseUrl || '').replace(/\/$/, '');
      return !!acc?.email && !!(await require('./instanceMail').sendInstanceMail({ to: acc.email, template: 'notificationTrial', lang, vars: { title, body, link: `${base}/notifications` } }));
    },
    sms: () => require('./sms').notifyUser(guildId, uid, `Datick : ${title}`),
  };
  const results = [];
  for (const way of asked) {
    const { state, why } = row.ways[way];
    if (state !== 'on') { results.push({ way, state, why }); continue; }
    results.push({ way, state, sent: await send[way]().catch(() => false) });
  }
  return { results };
}

module.exports = { WAYS, EVENTS, FIXED, gate, explain, tryOne };

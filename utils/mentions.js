// @mentions in internal notes: "@username" (dashboard username), "<@discordId>", "@Grade name"
// (every staff member holding that grade) or, v12 (ROADMAP 3.3), "@Team name" (every member of that team).
// The mentioned staff members who can see the ticket get a live notification, a push and a
// Discord DM with a link to the ticket (DM can be turned off from the profile).
const { EmbedBuilder } = require('discord.js');
const { sendToUser } = require('./sse');
const { canUserSeeTicket } = require('./gradePermissions');
const { t, inMemberLang } = require('./i18n');
const logger = require('./logger');

const MENTION_RE = /<@!?(\d{17,20})>|(?:^|[\s(])@([\w.]{2,32})/g;

const escapeRe = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Grades and teams mentioned by their name ("@Chef support", v12: "@Support N2"): names with spaces,
// case-insensitive, after a start, a space or a bracket and before an end, a space or a punctuation.
// At each « @ » the longest name wins: "@Support N2" is the team, not the grade « Support » followed by « N2 ».
async function findNamedMentions(db, content) {
  const text = String(content || '');
  if (!text.includes('@')) return { grades: [], teams: [] };
  const named = [
    ...(await db('SELECT id, name FROM grades')).map(g => ({ kind: 'grade', id: g.id, name: g.name })),
    ...(await db('SELECT id, name FROM teams').catch(() => [])).map(tm => ({ kind: 'team', id: tm.id, name: tm.name })),
  ].filter(n => n.name).sort((a, b) => b.name.length - a.name.length);
  const grades = new Map(), teams = new Map();
  for (const m of text.matchAll(/(^|[\s(])@/g)) {
    const at = m.index + m[0].length;
    const hit = named.find(n => new RegExp(`^${escapeRe(n.name)}(?=$|[\\s.,;:!?)])`, 'i').test(text.slice(at)));
    if (hit) (hit.kind === 'grade' ? grades : teams).set(hit.id, hit);
  }
  return { grades: [...grades.values()], teams: [...teams.values()] };
}

// Staff members mentioned directly, through one of their grades (`grade` set) or one of their teams (`team` set)
async function findMentionedStaff(db, content) {
  const ids = new Set(), names = new Set();
  for (const m of String(content || '').matchAll(MENTION_RE)) {
    if (m[1]) ids.add(m[1]); else names.add(m[2].toLowerCase());
  }
  const { grades, teams } = await findNamedMentions(db, content);
  const viaGrade = new Map();
  if (grades.length) {
    const members = await db('SELECT user_id, grade_id FROM user_grades WHERE grade_id IN (?)', [grades.map(g => g.id)]);
    for (const m of members) if (!viaGrade.has(m.user_id)) viaGrade.set(m.user_id, grades.find(g => g.id === m.grade_id).name);
  }
  const viaTeam = new Map();
  if (teams.length) {
    const members = await db('SELECT user_id, team_id FROM team_members WHERE team_id IN (?)', [teams.map(t => t.id)]);
    for (const m of members) if (!viaTeam.has(m.user_id)) viaTeam.set(m.user_id, teams.find(tm => tm.id === m.team_id).name);
  }
  if (!ids.size && !names.size && !viaGrade.size && !viaTeam.size) return [];
  const staff = await db("SELECT user_id, username, notify_mention_dm FROM dashboard_users WHERE role IN ('support', 'fondateur')");
  return staff
    .filter(s => ids.has(s.user_id) || names.has(String(s.username).toLowerCase()) || viaGrade.has(s.user_id) || viaTeam.has(s.user_id))
    // A direct mention wins over a grade, a grade over a team: each person is told once
    .map(s => ((ids.has(s.user_id) || names.has(String(s.username).toLowerCase())) ? s : viaGrade.has(s.user_id) ? { ...s, grade: viaGrade.get(s.user_id) } : { ...s, team: viaTeam.get(s.user_id) }));
}

async function notifyMentions(db, client, guildId, ticket, content, author) {
  try {
    const mentioned = (await findMentionedStaff(db, content)).filter(s => s.user_id !== author.id);
    const notified = [];
    for (const s of mentioned) {
      if (!(await canUserSeeTicket(db, s.user_id, ticket).catch(() => false))) continue;
      const excerpt = String(content).slice(0, 200);
      const kind = s.grade ? 'grade' : s.team ? 'team' : 'direct';
      const vars = { by: author.username, id: ticket.id, name: s.grade || s.team || '' };
      sendToUser(guildId, s.user_id, 'mention', { ticketId: ticket.id, subject: ticket.subject, by: author.username, excerpt, grade: s.grade || null, team: s.team || null });
      // v12: the push and the DM in the language of the person mentioned (utils/i18n.js)
      await inMemberLang(s.user_id, guildId, client, async () => {
        await require('../web/routes/push').sendPushToUser(guildId, s.user_id, { type: 'mention', title: t(`mention.push.${kind}`, vars), body: excerpt, ticketId: ticket.id }).catch(() => null);
        if (!s.notify_mention_dm) return;
        // v12 (ROADMAP 3.4): no DM while this person is not to be disturbed
        if (await require('./notificationCenter').isQuiet(db, s.user_id).catch(() => false)) return;
        const user = await client?.users.fetch(s.user_id).catch(() => null);
        if (!user) return;
        const { config } = require('./config');
        const base = config.webServerBaseUrl;
        const guildName = client.guilds.cache.get(guildId)?.name;
        const embed = new EmbedBuilder()
          .setColor(0x6366f1)
          .setAuthor({ name: `${guildName || 'Support'} · Ticket #${ticket.id}${ticket.subject ? ` — ${ticket.subject}` : ''}`.slice(0, 256) })
          .setDescription(`${t(`mention.dm.${kind}`, vars)}\n> ${excerpt.replace(/\n/g, '\n> ')}`)
          .setFooter({ text: t('mention.dm.footer') });
        if (base) embed.setTitle(t('mention.dm.open')).setURL(`${base.replace(/\/$/, '')}/tickets/${ticket.id}`);
        await user.send({ embeds: [embed] }).catch(() => null);
      }).catch(() => null);
      notified.push(s.user_id);
    }
    return notified;
  } catch (err) {
    logger.error('Notification de mention', { guildId, ticketId: ticket.id, err: err.message });
    return [];
  }
}

module.exports = { notifyMentions, findMentionedStaff };

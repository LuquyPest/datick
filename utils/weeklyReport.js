const { EmbedBuilder } = require('discord.js');
const { getActiveGuilds } = require('./guildScan');
const { getTenantDb } = require('./tenantDb');
const { fetchGuildChannel } = require('./discordGuard');
const { getGuildConfig } = require('./ticketManager');

function fmt(seconds) {
  if (!seconds) return '—';
  const h = Math.floor(seconds / 3600), m = Math.floor((seconds % 3600) / 60);
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

// The figures of the last 7 days, read before they leave too (GET /api/reports/weekly, v19.1)
async function computeWeeklyStats(db) {
  const [[opened], [closed], [unclaimed], [avgResp], [avgRes], leaderboard] = await Promise.all([
    db("SELECT COUNT(*) as c FROM tickets WHERE created_at >= DATE_SUB(NOW(), INTERVAL 7 DAY)"),
    db("SELECT COUNT(*) as c FROM tickets WHERE closed_at >= DATE_SUB(NOW(), INTERVAL 7 DAY) AND status = 'closed'"),
    db("SELECT COUNT(*) as c FROM tickets WHERE status = 'open' AND claimed_by IS NULL"),
    db("SELECT AVG(TIMESTAMPDIFF(SECOND, created_at, first_response_at)) as v FROM tickets WHERE first_response_at IS NOT NULL AND created_at >= DATE_SUB(NOW(), INTERVAL 7 DAY)"),
    db("SELECT AVG(TIMESTAMPDIFF(SECOND, created_at, closed_at)) as v FROM tickets WHERE status = 'closed' AND closed_at >= DATE_SUB(NOW(), INTERVAL 7 DAY)"),
    db(`SELECT admin_id, admin_tag, tickets_closed, tickets_claimed,
          CASE WHEN total_response_count > 0 THEN FLOOR(total_response_seconds / total_response_count) ELSE NULL END as avg_resp,
          CASE WHEN total_ratings > 0 THEN ROUND(total_rating_score / total_ratings, 1) ELSE NULL END as avg_rating
        FROM admin_stats WHERE updated_at >= DATE_SUB(NOW(), INTERVAL 7 DAY)
        ORDER BY tickets_closed DESC LIMIT 10`)
  ]);

  const num = v => (v === null || v === undefined ? null : Number(v));
  return { from: new Date(Date.now() - 7 * 86400000), to: new Date(), opened: Number(opened.c), closed: Number(closed.c), unclaimed: Number(unclaimed.c), responseSeconds: num(avgResp.v), resolutionSeconds: num(avgRes.v),
    staff: leaderboard.map(s => ({ name: s.admin_tag, closed: Number(s.tickets_closed), claimed: Number(s.tickets_claimed), responseSeconds: num(s.avg_resp), rating: num(s.avg_rating) })) };
}

async function sendWeeklyReportForGuild(client, guildId) {
  const db = getTenantDb(guildId);
  const cfg = await getGuildConfig(db);
  if (!cfg.weekly_report_channel_id) return;

  const line = { kind: 'weekly', recipients: [{ channel: cfg.weekly_report_channel_id }] }, write = e => require('./reportSendings').write(db, { ...line, ...e });
  const channel = await fetchGuildChannel(client, guildId, cfg.weekly_report_channel_id);
  if (!channel?.isTextBased()) { await write({ result: 'failed', reason: 'channel' }); return; }

  let stats;
  try { stats = await computeWeeklyStats(db); } catch (err) { await write({ result: 'failed', reason: 'build' }); throw err; }
  const { staff: leaderboard } = stats;
  const L = await require('./staffI18n').staffT(guildId, { client });
  const MEDALS = ['🥇', '🥈', '🥉'];
  const leaderboardStr = leaderboard.length > 0
    ? leaderboard.map((s, i) => {
        const medal = MEDALS[i] || `**${i + 1}.**`;
        const rating = s.rating ? ` · ⭐ ${s.rating}` : '';
        const resp = s.responseSeconds ? ` · ⏱ ${fmt(s.responseSeconds)}` : '';
        return `${medal} **${s.name}** — ${L('week.line', { closed: s.closed, claimed: s.claimed })}${resp}${rating}`;
      }).join('\n')
    : `_${L('week.idle')}_`;

  const { to: now, from: weekAgo } = stats;

  const statsEmbed = new EmbedBuilder()
    .setColor(0x6366f1)
    .setTitle(L('week.title'))
    .setDescription(L('week.range', { from: weekAgo.toLocaleDateString(L.locale), to: now.toLocaleDateString(L.locale) }))
    .addFields(
      { name: L('week.opened'), value: String(stats.opened),   inline: true },
      { name: L('week.closed'), value: String(stats.closed),   inline: true },
      { name: L('week.free'), value: String(stats.unclaimed), inline: true },
      { name: L('week.response'), value: fmt(stats.responseSeconds),     inline: true },
      { name: L('week.resolution'), value: fmt(stats.resolutionSeconds),     inline: true },
      { name: '​',                value: '​',            inline: true }
    )
    .setTimestamp();

  const leaderboardEmbed = new EmbedBuilder()
    .setColor(0x22c55e)
    .setTitle(L('week.board'))
    .setDescription(leaderboardStr)
    .setFooter({ text: L('week.footer') })
    .setTimestamp();

  const sent = await channel.send({ embeds: [statsEmbed, leaderboardEmbed] }).then(() => true, err => { console.error(err); return false; });
  await write({ total: stats.opened, result: sent ? 'done' : 'failed', reason: sent ? null : 'discord' });
}

async function sendWeeklyReport(client) {
  const guilds = await getActiveGuilds();
  for (const { guild_id } of guilds) {
    try {
      await sendWeeklyReportForGuild(client, guild_id);
    } catch (err) {
      console.error(`weeklyReport error [${guild_id}]:`, err);
      try { require('./errorLog').logError(guild_id, 'weeklyReport', err); } catch {}
    }
  }
}

module.exports = { sendWeeklyReport, sendWeeklyReportForGuild, computeWeeklyStats };

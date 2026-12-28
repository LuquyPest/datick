// A slot of a shared planning given, moved or taken back (v22.3): the person concerned is told, never the
// one who did it. One message per person and per action, whatever the number of slots. Dashboard and
// browser, Discord DM: each person turns them off in their notifications (event « slot »,
// utils/delivery.js); « do not disturb » holds what interrupts, the centre keeps it.
const logger = require('./logger');
const LOCALES = { fr: 'fr-FR', en: 'en-GB', es: 'es-ES', de: 'de-DE', it: 'it-IT', pt: 'pt-PT' };

// changes: [{ kind: 'given' | 'moved' | 'removed', slot, before? }] (utils/sharedPlanning.js) → ids told
async function notifySlots(db, guildId, changes, actor) {
  const told = [];
  try {
    const by = new Map();
    for (const c of changes || []) {
      const uid = String(c.slot.userId || '');
      if (!uid || uid === String(actor?.id || '')) continue;
      if (!by.has(uid)) by.set(uid, []);
      by.get(uid).push(c);
    }
    if (!by.size || !guildId) return told;
    const N = require('./notifications'), NC = require('./notificationCenter'), { gate } = require('./delivery'), { t, inMemberLang, lang } = require('./i18n');
    const client = N.client(), who = actor?.username || actor?.tag || '';
    for (const [uid, list] of by) {
      const [prefs, settings, [person]] = await Promise.all([N.prefsOf(db, uid), NC.settingsOf(db, uid), db("SELECT 1 AS x FROM dashboard_users WHERE user_id = ? AND role IN ('support', 'fondateur')", [uid])]);
      if (!person) continue;
      const quiet = NC.quietNow(settings), on = way => gate({ way, off: prefs.slot?.[way] === false, quiet }) === 'on';
      const kinds = new Set(list.map(c => c.kind)), kind = kinds.size === 1 ? list[0].kind : 'changed';
      const sorted = [...list].sort((a, b) => new Date(a.slot.startsAt) - new Date(b.slot.startsAt)), { slot } = sorted[0], n = list.length;
      await inMemberLang(uid, guildId, client, async () => {
        const f = new Intl.DateTimeFormat(LOCALES[lang()] || 'fr-FR', { timeZone: settings.timezone, weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
        const title = n > 1 ? t(`slot.many.${kind}`, { n }) : t(`slot.one.${kind}`);
        const body = [`${slot.planning} : ${slot.title}`, n > 1 ? t('slot.from', { when: f.format(new Date(slot.startsAt)) }) : f.formatRange(new Date(slot.startsAt), new Date(slot.endsAt)), who].filter(Boolean).join(' · ').slice(0, 300);
        if (prefs.slot?.dashboard !== false) {
          require('./sse').sendToUser(guildId, uid, 'followed', { ticketId: null, kind: 'slot', change: kind, n, slotTitle: slot.title, planning: slot.planning, startsAt: slot.startsAt, endsAt: slot.endsAt, by: who, title, body, link: '/planning' });
          await require('../web/routes/push').sendPushToUser(guildId, uid, { type: 'follow', title, body, url: '/planning' }).catch(() => null);
        }
        if (on('discord') && !require('./demo').isolated(guildId)) {
          const user = await client?.users?.fetch(uid).catch(() => null);
          if (user) await user.send({ content: `**${title}**\n${body}\n-# ${t('mention.dm.footer')}` }).catch(() => null);
        }
      });
      told.push(uid);
    }
  } catch (err) { logger.error('Créneau : personne prévenue', { guildId, err: err.message }); }
  return told;
}

module.exports = { notifySlots };

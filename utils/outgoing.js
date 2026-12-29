// The messages Datick writes by itself (v22.1, conception/v22-messages.md): the inventory behind
// Réglages → Messages envoyés. Each entry says when it leaves, by which ways, to whom, and which texts
// make it. Nothing is sent from here: the texts are those utils/i18n.js t() reads when the message is
// built, so an entry can be rewritten (parts) only because its real sender goes through it.
//
// Where a text comes from, first found: the space's own text for this subject, its own text for every
// language (guild_config, older settings), its text in this language (notification_templates), Datick's.
//   parts: [{ key, role: title | body | footer | extra, needs? }] — needs: variables it must keep (a link)
//   one: the setting of guild_config that replaces the body in every language; subjects: the one by subject
//   fixed: shown as it is, written in Datick; mail: its template of utils/locales/mails.js
//   setting: where it is turned on, or where its other settings are; off(ctx): why it does not leave now
const { parseJsonField } = require('./jsonField');

const MAX_TEXT = 1500, MAX_VERSIONS = 50;
const REQUESTER = ['discord', 'email', 'web', 'messaging'];
const p = (role, key, needs) => ({ role, key, ...(needs ? { needs } : {}) });
const noStage = c => (c.cfg.notify_member_stage ? null : 'stage-off');
const noResolution = c => (c.cfg.resolution_enabled ? null : 'resolution-off');
const noSilence = c => (c.cfg.user_inactive_enabled ? null : 'silence-off');
const noDiscord = c => (c.discord ? null : 'discord-off');

const MESSAGES = [
  // Before and at the opening
  { id: 'faq', group: 'opening', ways: ['discord'], parts: [p('title', 'faq.title'), p('body', 'faq.body')], color: 0x5865f2, off: c => noDiscord(c) || (Number(c.cfg.faq_enabled) ? null : 'faq-off'), setting: '/faq' },
  { id: 'subjectChoice', group: 'opening', ways: ['discord'], parts: [p('body', 'subject.select'), p('footer', 'subject.timeout')], color: 0x5865f2, off: noDiscord, setting: '/reglages/sujets?partie=sujets' },
  { id: 'welcome', group: 'opening', ways: REQUESTER, parts: [p('title', 'welcome.title'), p('body', 'welcome.default'), p('footer', 'welcome.footer')], one: 'welcome_message', subjects: 'subject_welcome_messages', color: 0x6366f1, subjectField: true },
  { id: 'hours', group: 'opening', ways: REQUESTER, parts: [p('title', 'hours.closedTitle'), p('body', 'hours.closedBody'), p('extra', 'hours.closedNoDate')], off: c => (c.calendars.some(k => k.outsideReply) ? null : 'hours-off'), setting: '/reglages/horaires', color: 0x4e5058 },
  { id: 'incident', group: 'opening', ways: REQUESTER, parts: [p('title', 'incident.title'), p('footer', 'incident.footer')], written: 'incident', setting: '/incidents', color: 0xf59e0b },
  { id: 'dailyLimit', group: 'opening', ways: ['discord'], parts: [p('title', 'dailyLimit.title'), p('body', 'dailyLimit.body')], color: 0xf59e0b, off: noDiscord, setting: '/reglages/tickets?partie=limites' },
  { id: 'staffOpen', group: 'opening', ways: ['discord'], parts: [p('title', 'staffOpen.title'), p('body', 'staffOpen.body')], color: 0x6366f1, off: noDiscord, subjectField: true },
  // While it is open
  { id: 'reply', group: 'open', ways: REQUESTER, parts: [p('footer', 'reply.footer')], written: 'reply', color: 0x5865f2 },
  { id: 'push', group: 'open', ways: ['push'], parts: [p('title', 'portal.push.title'), p('body', 'portal.push.body')], plain: true },
  { id: 'stageOpen', group: 'open', ways: REQUESTER, parts: [p('title', 'stage.open.title'), p('body', 'stage.open.body')], footer: 'reply.footer', off: noStage, setting: '/reglages/fonctions?partie=ouverture', color: 0x5865f2 },
  { id: 'stageWaiting', group: 'open', ways: REQUESTER, parts: [p('title', 'stage.waiting.title'), p('body', 'stage.waiting.body')], footer: 'reply.footer', off: noStage, setting: '/reglages/fonctions?partie=ouverture', color: 0xf59e0b },
  { id: 'stageProgress', group: 'open', ways: REQUESTER, parts: [p('title', 'stage.in_progress.title'), p('body', 'stage.in_progress.body')], footer: 'reply.footer', off: noStage, setting: '/reglages/fonctions?partie=ouverture', color: 0x5865f2 },
  { id: 'silenceWarn', group: 'open', ways: REQUESTER, parts: [p('title', 'inactive.warn.title'), p('body', 'inactive.warn.body')], footer: 'reply.footer', off: noSilence, setting: '/reglages/fonctions?partie=relances', color: 0xf59e0b },
  { id: 'added', group: 'open', ways: ['discord'], parts: [p('title', 'added.title'), p('body', 'added.body')], off: noDiscord, color: 0x5865f2 },
  { id: 'merged', group: 'open', ways: REQUESTER, parts: [p('title', 'merged.title'), p('body', 'merged.body')], color: 0x4e5058 },
  { id: 'split', group: 'open', ways: REQUESTER, parts: [p('title', 'split.title'), p('body', 'split.body')], color: 0x5865f2 },
  { id: 'voice', group: 'open', ways: ['discord'], parts: [p('title', 'voice.title'), p('body', 'voice.body', ['url'])], off: noDiscord, color: 0x5865f2 },
  { id: 'incidentUpdate', group: 'open', ways: REQUESTER, parts: [p('title', 'incident.update')], written: 'incidentUpdate', setting: '/incidents', color: 0xf59e0b },
  { id: 'incidentResolved', group: 'open', ways: REQUESTER, parts: [p('title', 'incident.resolved')], written: 'incidentUpdate', setting: '/incidents', color: 0x57f287 },
  // At the end
  { id: 'resolution', group: 'end', ways: REQUESTER, parts: [p('title', 'resolution.title'), p('body', 'resolution.body'), p('extra', 'resolution.autoclose'), p('extra', 'resolution.link', ['url'])], written: 'solution', off: noResolution, setting: '/reglages/cloture?partie=cloture', color: 0x57f287 },
  { id: 'closed', group: 'end', ways: REQUESTER, parts: [p('title', 'closed.title'), p('body', 'closed.body'), p('footer', 'reopen.hint')], one: 'close_message', color: 0x6366f1 },
  { id: 'silenceClosed', group: 'end', ways: REQUESTER, parts: [p('title', 'inactive.closed.title'), p('body', 'inactive.closed.body')], off: noSilence, setting: '/reglages/fonctions?partie=relances', color: 0x4e5058 },
  { id: 'survey', group: 'end', ways: REQUESTER, parts: [p('body', 'rating.ask'), p('extra', 'survey.link', ['url'])], setting: '/reglages/cloture?partie=enquete', color: 0x6366f1 },
  { id: 'ratingThanks', group: 'end', ways: ['discord'], parts: [p('title', 'rating.thanks'), p('body', 'rating.body')], off: noDiscord, color: 0x57f287 },
  { id: 'reopened', group: 'end', ways: REQUESTER, parts: [p('title', 'reopened.title'), p('body', 'reopened.body')], color: 0x6366f1 },
  // The rest of what a requester can receive
  { id: 'blocked', group: 'other', ways: ['discord'], parts: [p('body', 'blacklisted.dm'), p('extra', 'blacklisted.reason')], off: noDiscord, plain: true, setting: '/reglages/blacklist' },
  { id: 'unblocked', group: 'other', ways: ['discord'], parts: [p('body', 'unblacklisted')], off: noDiscord, plain: true, setting: '/reglages/blacklist' },
  { id: 'followLink', group: 'other', ways: ['web'], parts: [p('body', 'portal.newFollowLink')], plain: true },
  { id: 'chatStart', group: 'other', ways: ['messaging'], parts: [p('body', 'messaging.start')], plain: true, setting: '/reglages/canaux' },
  { id: 'phoneBusy', group: 'other', ways: ['voice'], parts: [p('body', 'phone.noAnswer'), p('extra', 'phone.closed'), p('extra', 'phone.later')], plain: true, alternatives: true, setting: '/reglages/telephonie' },
  { id: 'mailFooter', group: 'other', ways: ['email'], parts: [p('footer', 'email.replyFooter')], written: 'reply', setting: '/reglages/integrations', color: 0x5865f2 },
  { id: 'thirdParty', group: 'other', ways: ['email'], parts: [p('footer', 'side.footer')], written: 'reply', setting: '/reglages/integrations', color: 0x5865f2 },
  ...['loanReminder', 'loanLate', 'signatureRequest', 'orgInvite', 'orgReport', 'statusConfirm', 'statusIncident', 'statusUpdate', 'statusResolved', 'statusMaintenance', 'statusComponent', 'statusManage'].map(mail => ({ id: mail, group: 'other', ways: ['web'], mail,
    setting: { loanReminder: '/parc', loanLate: '/parc', signatureRequest: null, orgInvite: '/organisations', orgReport: '/organisations' }[mail] ?? (mail.startsWith('status') ? '/incidents' : null) })),
  // To the team
  ...require('./notifications').EVENTS.map(event => ({ id: `team-${event}`, group: 'team', event, setting: `/reglages/notifications?partie=${event}` })),
  { id: 'mention', group: 'team', ways: ['dashboard', 'push', 'discord'], parts: [p('body', 'mention.dm.direct'), p('extra', 'mention.dm.grade'), p('extra', 'mention.dm.team'), p('footer', 'mention.dm.footer')], alternatives: true, written: 'note', color: 0x6366f1 },
  { id: 'approvalRequest', group: 'team', ways: ['web'], mail: 'approvalRequest' },
  { id: 'staffDigest', group: 'team', ways: ['web'], mail: 'staffDigest', setting: '/reglages/profil?partie=notifications&volet=calme' },
  { id: 'assetExpiry', group: 'team', ways: ['web'], mail: 'assetExpiry', setting: '/parc' },
  { id: 'scheduledReport', group: 'team', ways: ['web'], mail: 'scheduledReport', setting: '/analytics?tab=scheduled' },
  // The accounts: the same for every space of the instance
  ...['invitation', 'loginLink', 'passwordReset', 'verifyEmail'].map(mail => ({ id: mail, group: 'account', ways: ['web'], mail })),
];
const BY_ID = new Map(MESSAGES.map(m => [m.id, m]));
const KEYS = new Set(MESSAGES.flatMap(m => (m.parts || []).map(x => x.key)));
const ONE_FIELDS = { welcome_message: 'welcomeMessage', close_message: 'closeMessage', subject_welcome_messages: 'subjectWelcomeMessages' };

// ── Variables ──
const varsOf = s => [...new Set(String(s ?? '').match(/\{(\w+)\}/g) || [])].map(v => v.slice(1, -1));
const dict = () => require('./i18n').DICTIONARIES;
const standard = (key, lang) => dict()[lang]?.[key] ?? dict().en[key] ?? dict().fr[key] ?? '';
// What a text may contain: the variables of the standard one, and the name of the space everywhere
const allowed = key => [...new Set([...varsOf(standard(key, 'fr')), 'guild'])];
const ONE_VARS = ['id', 'subject', 'guild'];
// The first thing wrong in a text, or null
function problem(text, { key, needs = [], one = false }) {
  const used = varsOf(text), ok = one ? ONE_VARS : allowed(key), unknown = used.find(v => !ok.includes(v));
  if (unknown) return { code: 'unknown', variable: unknown, allowed: ok };
  const lost = needs.find(v => !used.includes(v));
  return lost && text ? { code: 'missing', variable: lost } : null;
}
const say = x => (x.code === 'unknown' ? `Variable inconnue : {${x.variable}}${x.allowed.length ? `. Ici : ${x.allowed.map(v => `{${v}}`).join(', ')}` : ''}` : `Garde {${x.variable}} : sans elle, le message perd son lien`);

const LOCALES = { fr: 'fr-FR', en: 'en-GB', es: 'es-ES', de: 'de-DE', it: 'it-IT', pt: 'pt-BR' };
const SUBJECTS = { fr: 'Commande perdue', en: 'Lost order', es: 'Pedido perdido', de: 'Verlorene Bestellung', it: 'Ordine smarrito', pt: 'Pedido perdido' };
const WRITTEN = {
  reply: { fr: 'Bonjour, ta commande est repartie ce matin.', en: 'Hello, your order left again this morning.', es: 'Hola, tu pedido ha vuelto a salir esta mañana.', de: 'Hallo, deine Bestellung ist heute Morgen erneut verschickt worden.', it: 'Ciao, il tuo ordine è ripartito stamattina.', pt: 'Olá, seu pedido saiu novamente esta manhã.' },
  incident: { fr: '**Paiements refusés**\nCertaines cartes sont refusées. Nous cherchons la cause.', en: '**Payments refused**\nSome cards are refused. We are looking for the cause.', es: '**Pagos rechazados**\nAlgunas tarjetas se rechazan. Buscamos la causa.', de: '**Zahlungen abgelehnt**\nEinige Karten werden abgelehnt. Wir suchen die Ursache.', it: '**Pagamenti rifiutati**\nAlcune carte vengono rifiutate. Cerchiamo la causa.', pt: '**Pagamentos recusados**\nAlguns cartões são recusados. Estamos procurando a causa.' },
  incidentUpdate: { fr: '**Paiements refusés**\nLa cause est trouvée.', en: '**Payments refused**\nThe cause is found.', es: '**Pagos rechazados**\nHemos encontrado la causa.', de: '**Zahlungen abgelehnt**\nDie Ursache ist gefunden.', it: '**Pagamenti rifiutati**\nLa causa è stata trovata.', pt: '**Pagamentos recusados**\nA causa foi encontrada.' },
  solution: { fr: 'La commande a été renvoyée à la bonne adresse.', en: 'The order was sent again to the right address.', es: 'El pedido se ha reenviado a la dirección correcta.', de: 'Die Bestellung wurde an die richtige Adresse erneut verschickt.', it: "L'ordine è stato rispedito all'indirizzo giusto.", pt: 'O pedido foi reenviado para o endereço certo.' },
  note: { fr: 'Peux-tu vérifier l\'adresse ?', en: 'Can you check the address?', es: '¿Puedes comprobar la dirección?', de: 'Kannst du die Adresse prüfen?', it: "Puoi controllare l'indirizzo?", pt: 'Você pode verificar o endereço?' },
};
// Made-up values, the same everywhere: the preview and the trial never take a real ticket
function sample(lang, space, base) {
  const day = d => new Intl.DateTimeFormat(LOCALES[lang] || LOCALES.fr, d);
  const next = new Date(Date.UTC(2027, 0, 4, 9, 0));
  return { id: 42, from: 41, days: 7, max: 3, warn: 24, left: 48, hours: 72, minutes: 20, tag: 'Camille', by: 'Camille', name: 'Facturation', guild: space, space,
    subject: SUBJECTS[lang] || SUBJECTS.fr, reason: '…', when: day({ timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }).format(next),
    date: day({ timeZone: 'UTC', dateStyle: 'medium' }).format(next), month: day({ timeZone: 'UTC', month: 'long', year: 'numeric' }).format(next), url: base || 'https://…', link: base || 'https://…', unsubscribe: base || 'https://…',
    title: SUBJECTS[lang] || SUBJECTS.fr, body: '…', organization: 'Acme', opened: 12, closed: 10, total: 12, count: 3,
    ...require('./statusNotices').sample(lang, next, base || 'https://…') };
}

// ── The space, once per request ──
async function context(db, guildId) {
  const one = async (sql, params) => (await db(sql, params).catch(() => []))[0] || {};
  const [cfg, calendars, rules, mailbox, messaging, mail, [guild]] = await Promise.all([
    one('SELECT * FROM guild_config WHERE id = 1'), require('./calendars').listCalendars(db).catch(() => []), require('./notifications').listRules(db),
    one('SELECT enabled FROM email_settings WHERE id = 1'), db('SELECT channel FROM messaging_channels WHERE enabled = 1').catch(() => []),
    require('./instanceMail').mailSettings().catch(() => null), require('./globalDb').globalQuery('SELECT guild_name FROM guilds WHERE guild_id = ?', [guildId]).catch(() => []),
  ]);
  const phone = await one('SELECT enabled FROM telephony_settings WHERE id = 1');
  const texts = {};
  for (const r of await db('SELECT tkey, lang, text FROM notification_templates').catch(() => [])) (texts[r.tkey] = texts[r.tkey] || {})[r.lang] = r.text;
  const discord = /^\d{17,20}$/.test(String(guildId)) && !!require('./notifications').client()?.guilds?.cache?.get(String(guildId));
  return { guildId, cfg, calendars, rules, texts, discord, space: guild?.guild_name || 'Support', base: String(require('./config').config.webServerBaseUrl || '').replace(/\/$/, ''),
    open: { discord, email: !!Number(mailbox.enabled), web: !!mail?.enabled, messaging: messaging.length > 0, push: !!require('./config').config.vapid?.publicKey, voice: !!Number(phone.enabled), dashboard: true, sms: true, slack: true, teams: true } };
}

// What the space wrote for a message: { one, subjects, texts: { lang: { key: text } } }
function stateOf(m, ctx) {
  const texts = {};
  for (const { key } of m.parts || []) for (const [l, v] of Object.entries(ctx.texts[key] || {})) (texts[l] = texts[l] || {})[key] = v;
  const subjects = m.subjects ? parseJsonField(ctx.cfg[m.subjects], {}) || {} : {};
  return { one: (m.one && ctx.cfg[m.one]) || null, subjects: Object.fromEntries(Object.entries(subjects).filter(([, v]) => v)), texts };
}
const customised = s => !!s.one || Object.keys(s.subjects).length > 0 || Object.keys(s.texts).length > 0;
const teamOf = (m, ctx) => ctx.rules.filter(r => r.active && r.event === m.event);

// One text of the message as it stands, to be read in a list
function excerpt(m, ctx, lang) {
  const v = sample(lang, ctx.space, ctx.base), put = s => String(s || '').replace(/\{(\w+)\}/g, (x, k) => (v[k] !== undefined ? String(v[k]) : x));
  if (m.event) return require('./notifications').titleOf(m.event, v);
  if (m.mail) return require('./instanceMail').renderMail(m.mail, lang, v).subject;
  const main = m.parts.find(x => x.role === 'body') || m.parts.find(x => x.role === 'title') || m.parts[0], s = stateOf(m, ctx);
  return put((main.role === 'body' && s.one) || s.texts[lang]?.[main.key] || standard(main.key, lang));
}
// What is wrong, worst first
function looks(m, ctx) {
  const out = [], s = stateOf(m, ctx);
  if (!m.parts) return out;
  for (const [l, set] of Object.entries(s.texts)) for (const part of m.parts) { const x = set[part.key] && problem(set[part.key], part); if (x) out.push({ code: x.code, lang: l, variable: x.variable }); }
  for (const text of [s.one, ...Object.values(s.subjects)].filter(Boolean)) { const x = problem(text, { one: true }); if (x) out.push({ code: x.code, variable: x.variable }); }
  const langs = Object.keys(s.texts), used = ctx.cfg.bot_language || 'fr';
  if (!s.one && langs.length && (used === 'auto' ? langs.length < require('./i18n').LANGS.length : !langs.includes(used))) out.push({ code: 'languages', langs });
  return out;
}

async function list(db, guildId, lang = 'fr') {
  const ctx = await context(db, guildId);
  const last = await db('SELECT v.message_id, v.actor_tag, v.created_at FROM message_versions v JOIN (SELECT MAX(id) AS id FROM message_versions GROUP BY message_id) x ON x.id = v.id').catch(() => []);
  const at = new Map(last.map(r => [r.message_id, r]));
  const out = MESSAGES.map(m => {
    const s = stateOf(m, ctx), told = m.event ? teamOf(m, ctx) : null, v = customised(s) ? at.get(m.id) : null;
    return { id: m.id, group: m.group, kind: m.event ? 'event' : m.mail ? 'mail' : 'text', ways: told ? [...new Set(told.flatMap(r => r.channels))] : m.ways, text: excerpt(m, ctx, lang),
      custom: customised(s), one: !!s.one, langs: Object.keys(s.texts), off: told ? (told.length ? null : 'nobody') : m.off?.(ctx) || (m.ways.some(w => ctx.open[w]) ? null : 'no-way'),
      looks: looks(m, ctx), by: v?.actor_tag || null, at: v?.created_at || null };
  });
  // Written elsewhere, one by one: the answers of the calendars and of the rules
  for (const k of ctx.calendars.filter(c => c.outsideReply && c.outsideText)) out.push({ id: `calendar-${k.id}`, group: 'opening', kind: 'elsewhere', name: k.name, ways: REQUESTER, text: k.outsideText, custom: true, href: `/reglages/horaires/${k.id}`, off: null, looks: [], langs: [] });
  for (const r of await db('SELECT id, name, actions, else_actions, active FROM ticket_rules ORDER BY position, id').catch(() => [])) {
    const replies = []; const seek = a => { if (Array.isArray(a)) a.forEach(seek); else if (a && typeof a === 'object') { if (a.type === 'reply' && typeof a.value === 'string') replies.push(a.value); Object.values(a).forEach(x => x && typeof x === 'object' && seek(x)); } };
    seek(parseJsonField(r.actions, [])); seek(parseJsonField(r.else_actions, []));
    if (replies.length) out.push({ id: `rule-${r.id}`, group: 'open', kind: 'elsewhere', name: r.name, ways: REQUESTER, text: replies[0], more: replies.length - 1, custom: true, href: `/reglages/regles/${r.id}`, off: Number(r.active) ? null : 'rule-off', looks: [], langs: [] });
  }
  return { messages: out, language: ctx.cfg.bot_language || 'fr', open: ctx.open };
}

module.exports = { MESSAGES, BY_ID, KEYS, ONE_FIELDS, MAX_TEXT, MAX_VERSIONS, WRITTEN, REQUESTER, varsOf, allowed, ONE_VARS, problem, say, sample, standard, context, stateOf, customised, looks, list, teamOf };

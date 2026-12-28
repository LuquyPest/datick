// The sheet of a message (v22.1, utils/outgoing.js): its texts, what they give on each way, saving them,
// the earlier ones, a trial to the person asking.
// A draft is read by the same t() as the real message (i18n.withDraft): what the preview shows is what leaves.
const O = require('./outgoing');
const { LANGS } = require('./i18n');
const { parseJsonField } = require('./jsonField');

const clean = v => (typeof v === 'string' ? v.replace(/\r\n/g, '\n').trim() : '');
const isMap = v => !!v && typeof v === 'object' && !Array.isArray(v);
const fail = (error, status = 400, more = {}) => ({ error, status, ...more });

// What the page sends → { one?, subjects?, texts: { lang: { key: text } } } with only what may be there. '' = back to Datick's text
function read(m, input = {}) {
  const out = { texts: {} }, check = (text, part, where) => {
    if (text.length > O.MAX_TEXT) return fail(`${O.MAX_TEXT} caractères au plus`);
    const x = text && O.problem(text, part);
    return x ? fail(O.say(x), 400, { problem: { ...x, ...where } }) : null;
  };
  if (input.one !== undefined) {
    if (!m.one) return fail('Ce message n\'a pas de texte unique');
    out.one = clean(input.one) || null;
    const bad = out.one && check(out.one, { one: true }, { one: true }); if (bad) return bad;
  }
  if (input.subjects !== undefined) {
    if (!m.subjects || !isMap(input.subjects) || Object.keys(input.subjects).length > 200) return fail('Textes par sujet invalides');
    out.subjects = {};
    for (const [s, v] of Object.entries(input.subjects)) { const text = clean(v); if (!text || s.length > 200) continue; const bad = check(text, { one: true }, { subject: s }); if (bad) return bad; out.subjects[s] = text; }
  }
  if (input.texts !== undefined && !isMap(input.texts)) return fail('Textes invalides');
  for (const [lang, set] of Object.entries(input.texts || {})) {
    if (!LANGS.includes(lang) || !isMap(set)) return fail('Texte inconnu');
    for (const [key, v] of Object.entries(set)) {
      const part = m.parts.find(x => x.key === key);
      if (!part) return fail('Texte inconnu');
      const text = clean(v), bad = check(text, part, { lang, key });
      if (bad) return bad;
      (out.texts[lang] = out.texts[lang] || {})[key] = text;
    }
  }
  return { value: out };
}

// ── What leaves: the payload its sender would build, with made-up values ──
function payload(m, ctx, lang, draft = {}) {
  const i18n = require('./i18n'), v = O.sample(lang, ctx.space, ctx.base), written = k => O.WRITTEN[k]?.[lang] || O.WRITTEN[k]?.fr || '';
  return i18n.withDraft(ctx.guildId, lang, draft.texts || {}, () => {
    const text = role => m.parts.filter(x => x.role === role).map(x => i18n.t(x.key, v)), has = role => m.parts.some(x => x.role === role);
    const own = (m.subjects && (draft.subjects || {})[draft.subject]) || draft.one;
    const [title] = text('title'), body = own ? i18n.fillOwn(own, v) : text('body')[0], extra = m.alternatives || m.id === 'hours' ? [] : text('extra');
    const lines = m.id === 'resolution' ? [`${written('solution')}\n`, `${body}\n${extra[0]}\n`, extra[1]] : m.written && m.id !== 'mention' ? [written(m.written), body, ...extra] : m.id === 'mention' ? [body, `> ${written('note')}`] : [body, ...extra];
    const footer = has('footer') ? text('footer')[0] : m.footer ? i18n.t(m.footer, v) : null;
    const description = lines.filter(Boolean).join(m.id === 'resolution' || m.id === 'blocked' ? '\n' : '\n\n');
    if (m.plain) return { content: [title && `**${title}**`, description].filter(Boolean).join('\n') };
    return { embeds: [{ ...(title ? { title } : {}), ...(description ? { description } : {}), color: m.color, author: { name: `${ctx.space} · Ticket #${v.id} — ${v.subject}`.slice(0, 256) }, ...(m.id === 'mailFooter' || m.id === 'thirdParty' || !footer ? {} : { footer: { text: footer } }),
      ...(m.subjectField ? { fields: [{ name: i18n.t('welcome.subject'), value: v.subject }] } : {}) }], ...(footer && (m.id === 'mailFooter' || m.id === 'thirdParty') ? { mailFooter: footer } : {}) };
  });
}
async function render(db, m, ctx, lang, draft) {
  const v = O.sample(lang, ctx.space, ctx.base), mails = require('./instanceMail'), out = {};
  if (m.event) return { team: { title: require('./notifications').titleOf(m.event, v), body: v.subject } };
  if (m.mail) return { web: (({ subject, text }) => ({ subject, text }))(mails.renderMail(m.mail, lang, v)) };
  const body = await payload(m, ctx, lang, draft), mail = require('./emailTickets');
  if (m.ways.includes('discord') || m.ways.includes('dashboard')) out.discord = body;
  if (m.ways.includes('email')) {
    const s = await mail.emailSettings(db), look = await require('./i18n').withDraft(ctx.guildId, lang, draft.texts || {}, () => mail.emailLook(db, ctx.guildId, s, null, { footer: m.id === 'thirdParty' ? body.mailFooter : null }));
    out.email = { subject: `[#${v.id}] ${v.subject}`, html: mail.renderPayload(body, look).html };
  }
  if (m.ways.includes('web')) { const r = mails.renderMail('portalMessage', lang, { space: ctx.space, id: v.id, body: mail.renderPayload(body).text, link: v.link }); out.web = { subject: r.subject, text: r.text }; }
  if (m.ways.includes('messaging')) out.messaging = { text: require('./messaging').plain(body, m.id === 'reply').text };
  if (m.ways.includes('push')) { const e = body.embeds?.[0], [t, ...rest] = String(body.content || '').split('\n'); out.push = e ? { title: e.title || e.description, body: '' } : { title: t.replace(/\*\*/g, ''), body: rest.join('\n') }; }
  if (m.ways.includes('voice')) out.voice = { text: body.content };
  return out;
}

// ── The sheet ──
const plainState = s => ({ one: s.one || null, subjects: s.subjects || {}, texts: s.texts || {} });
async function versions(db, id) {
  return (await db('SELECT id, actor_tag, created_at, state FROM message_versions WHERE message_id = ? ORDER BY id DESC LIMIT ?', [id, O.MAX_VERSIONS])).map(r => ({ id: r.id, by: r.actor_tag, at: r.created_at, state: plainState(parseJsonField(r.state, {}) || {}) }));
}
async function sheet(db, guildId, id) {
  const m = O.BY_ID.get(id);
  if (!m) return null;
  const ctx = await O.context(db, guildId), told = m.event ? O.teamOf(m, ctx) : null;
  const { MODELS } = require('./outgoingModels');
  return { id, group: m.group, kind: m.event ? 'event' : m.mail ? 'mail' : 'text', event: m.event || null, ways: told ? [...new Set(told.flatMap(r => r.channels))] : m.ways, open: ctx.open, setting: m.setting || null, language: ctx.cfg.bot_language || 'fr',
    off: told ? (told.length ? null : 'nobody') : m.off?.(ctx) || (m.ways.some(w => ctx.open[w]) ? null : 'no-way'), looks: O.looks(m, ctx),
    parts: (m.parts || []).map(x => ({ ...x, variables: O.allowed(x.key), standard: Object.fromEntries(LANGS.map(l => [l, O.standard(x.key, l)])) })),
    state: O.stateOf(m, ctx), oneText: !!m.one, bySubject: !!m.subjects, oneVariables: O.ONE_VARS, subjects: m.subjects ? parseJsonField(ctx.cfg.ticket_subjects, []) || [] : [],
    calendars: id === 'hours' ? ctx.calendars.filter(k => k.outsideReply).map(k => ({ id: k.id, name: k.name, text: k.outsideText || null })) : [],
    models: MODELS[id] || [], versions: m.parts ? await versions(db, id) : [] };
}
async function preview(db, guildId, id, { lang, draft }) {
  const m = O.BY_ID.get(id);
  if (!m) return fail('Message introuvable', 404);
  const l = LANGS.includes(lang) ? lang : 'fr', ctx = await O.context(db, guildId), r = m.parts ? read(m, draft || {}) : { value: {} };
  // A text not finished yet is still shown: what is wrong is said beside it
  const d = r.error ? { one: clean(draft?.one).slice(0, O.MAX_TEXT), subjects: isMap(draft?.subjects) ? draft.subjects : {}, texts: isMap(draft?.texts) ? Object.fromEntries(Object.entries(draft.texts).filter(([, x]) => isMap(x)).map(([k, x]) => [k, Object.fromEntries(Object.entries(x).map(([a, b]) => [a, clean(b).slice(0, O.MAX_TEXT)]))])) : {} } : r.value;
  return { ways: await render(db, m, ctx, l, { ...d, subject: typeof draft?.subject === 'string' ? draft.subject : null }), ...(r.error ? { warning: r.error } : {}) };
}

// input: only what changed; expected: the values the page showed for them. Under the lock of the settings (utils/configGuard.js)
async function save(db, guildId, id, input, actor) {
  const m = O.BY_ID.get(id);
  if (!m?.parts) return fail('Message introuvable', 404);
  const r = read(m, input);
  if (r.error) return r;
  const v = r.value, G = require('./configGuard'), H = require('./configHistory');
  return G.alone(guildId, async lock => {
    const before = plainState(O.stateOf(m, await O.context(db, guildId))), e = input.expected, items = [];
    if (isMap(e)) {
      if (v.one !== undefined && !G.same(before.one, e.one) && !G.same(before.one, v.one)) items.push({ one: true, current: before.one });
      if (v.subjects && !G.same(before.subjects, e.subjects) && !G.same(before.subjects, v.subjects)) items.push({ subjects: true, current: before.subjects });
      for (const [l, set] of Object.entries(v.texts)) for (const [key, text] of Object.entries(set)) { const now = before.texts[l]?.[key] || null; if (!G.same(now, e.texts?.[l]?.[key]) && !G.same(now, text)) items.push({ lang: l, key, current: now }); }
    }
    if (items.length) { const [last] = await versions(db, id); return fail('Ce message a changé entre-temps', 409, { conflict: { items, state: before, by: last && G.same(last.state, before) ? last.by : null, at: last && G.same(last.state, before) ? last.at : null } }); }
    if (!await lock.held()) return G.BUSY;
    // Older settings: they stay where they are, and in the history of the settings
    const cols = { ...(v.one !== undefined ? { [m.one]: v.one } : {}), ...(v.subjects ? { [m.subjects]: v.subjects } : {}) };
    if (Object.keys(cols).length) {
      await db(`UPDATE guild_config SET ${Object.keys(cols).map(c => `${c} = ?`).join(', ')} WHERE id = 1`, Object.values(cols).map(x => (isMap(x) ? JSON.stringify(x) : x)));
      const name = c => O.ONE_FIELDS[c], was = { ...(v.one !== undefined ? { [name(m.one)]: before.one } : {}), ...(v.subjects ? { [name(m.subjects)]: before.subjects } : {}) };
      await H.recordHistory(db, actor, H.diffConfig(was, Object.fromEntries(Object.entries(cols).map(([c, x]) => [name(c), x]))));
    }
    for (const [l, set] of Object.entries(v.texts)) for (const [key, text] of Object.entries(set)) {
      if (text) await db('INSERT INTO notification_templates (tkey, lang, text) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE text = VALUES(text)', [key, l, text]);
      else await db('DELETE FROM notification_templates WHERE tkey = ? AND lang = ?', [key, l]);
    }
    require('./i18n').clearTemplateCache(guildId);
    const after = plainState(O.stateOf(m, await O.context(db, guildId)));
    if (!G.same(before, after)) await keep(db, id, before, after, actor);
    return { ok: true };
  });
}
// What was there and what is there now. A text changed from another page is kept too, without a name
async function keep(db, id, before, after, actor) {
  const put = (state, who) => db('INSERT INTO message_versions (message_id, actor_id, actor_tag, state) VALUES (?, ?, ?, ?)', [id, who ? String(who.id) : null, who ? String(who.username || who.tag || who.id).slice(0, 100) : null, JSON.stringify(state)]);
  const [last] = await versions(db, id), G = require('./configGuard');
  if (!last || !G.same(last.state, before)) await put(before, null);
  await put(after, actor);
  const [old] = await db('SELECT id FROM message_versions WHERE message_id = ? ORDER BY id DESC LIMIT 1 OFFSET ?', [id, O.MAX_VERSIONS]);
  if (old) await db('DELETE FROM message_versions WHERE message_id = ? AND id <= ?', [id, old.id]);
}

// To the person asking and nobody else: their own Discord account, or the confirmed address of theirs
async function tryOne(db, guildId, user, id, { way, lang, draft }) {
  const m = O.BY_ID.get(id);
  if (!m?.parts) return fail('Message introuvable', 404);
  const r = read(m, draft || {});
  if (r.error) return r;
  if (require('./demo').isolated(guildId)) return { sent: false, why: 'demo' };
  const i18n = require('./i18n'), l = LANGS.includes(lang) ? lang : 'fr', ctx = await O.context(db, guildId), uid = String(user.id), d = { ...r.value, subject: typeof draft?.subject === 'string' ? draft.subject : null };
  const body = await payload(m, ctx, l, d), mark = i18n.withLang(l, () => i18n.t('notiftry.title'));
  if (way === 'discord') {
    const to = /^\d{17,20}$/.test(uid) ? await require('./notifications').client()?.users?.fetch(uid).catch(() => null) : null;
    if (!to) return { sent: false, why: 'my-discord' };
    const { mailFooter, ...p } = body, sent = await to.send({ ...p, content: [`🧪 ${mark}`, p.content].filter(Boolean).join('\n\n') }).then(() => true).catch(() => false);
    return sent ? { sent } : { sent, why: 'dm-closed' };
  }
  if (way === 'email') {
    if (!ctx.open.web) return { sent: false, why: 'mail-off' };
    const [acc] = await require('./globalDb').globalQuery('SELECT email FROM accounts WHERE id = ? AND email_verified = 1', [uid]).catch(() => []);
    if (!acc?.email) return { sent: false, why: 'my-email' };
    const sent = await require('./instanceMail').sendInstanceMail({ to: acc.email, template: 'portalMessage', lang: l, vars: { space: ctx.space, id: 42, body: `🧪 ${mark}\n\n${require('./emailTickets').renderPayload(body).text}`, link: ctx.base || '—' } }).then(() => true).catch(() => false);
    return sent ? { sent } : { sent, why: 'refused' };
  }
  return fail('Moyen inconnu');
}

module.exports = { read, payload, render, sheet, preview, save, tryOne, versions };

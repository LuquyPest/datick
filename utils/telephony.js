// Telephony (v13). The phone calls of the space, in the dashboard: who is calling, their open tickets,
// a journal, and a ticket for a call missed or a voice message left. Two ways in:
//   Twilio  the number is answered here: greeting, transfer to the team's phone, voice message
//   http    any phone system able to POST { id, event, from, … } (3CX, Asterisk, Zapier, Make…)
// Calls arrive on /api/telephony/<space>.<secret> (web/routes/telephony.js); Twilio signs its own.
// The person is « tel: » + a hash of their number, unless a contact of the space has that number: the
// ticket then goes to the identity that can be answered in writing. The number shown by a call can be
// forged: it is never a proof, and nothing is told to the caller. Conversations are never recorded.
const crypto = require('crypto');
const { getTenantDb } = require('./tenantDb');
const { seal, open } = require('./secretBox');
const { config } = require('./config');
const { parseJsonField } = require('./jsonField');
const { PHONE_RE } = require('./messaging');

const PROVIDERS = ['twilio', 'http'];
const EVENTS = ['ringing', 'answered', 'ended', 'missed', 'voicemail'];
const TOKEN_RE = /^(\d{17,20})\.([A-Za-z0-9_-]{43})$/;
const NEW_PER_HOUR = 60;   // tickets opened by calls, per space
const KEEP_DAYS = 365;     // journal of the calls
const DEFAULTS = { provider: 'twilio', number: '', accountSid: '', forwardTo: '', ringSeconds: 20, greeting: '', voicemail: true, missedTicket: true, useHours: true };
const SAY = { fr: 'fr-FR', en: 'en-GB', es: 'es-ES', de: 'de-DE', it: 'it-IT', pt: 'pt-PT' };

const twBase = () => (process.env.TWILIO_API_URL || 'https://api.twilio.com').replace(/\/$/, '');
const base = () => (config.webServerBaseUrl || '').replace(/\/$/, '');
const fail = (message, status = 400) => Object.assign(new Error(message), { status });
const same = (a, b) => { const x = Buffer.from(String(a || '')), y = Buffer.from(String(b || '')); return x.length === y.length && crypto.timingSafeEqual(x, y); };
const phoneOf = v => { const p = String(v || '').replace(/[\s().-]/g, '').replace(/^00/, '+'); return PHONE_RE.test(p) ? p : null; };
const ownerIdFor = key => `tel:${crypto.createHash('sha256').update(String(key)).digest('hex').slice(0, 24)}`;
const isPhoneOwner = id => /^tel:[0-9a-f]{24}$/.test(String(id || ''));
const urlOf = (token, step = '') => `${base()}/api/telephony/${token}${step ? `/${step}` : ''}`;

// ── Settings: one row per space ──
async function load(db) {
  const [row] = await db('SELECT * FROM telephony_settings WHERE id = 1').catch(() => []);
  let secrets = {}, token = null;
  try { secrets = row?.secrets ? JSON.parse(open(row.secrets)) : {}; token = row?.token ? open(row.token) : null; } catch { /* key changed: to be entered again */ }
  return { enabled: !!Number(row?.enabled), config: { ...DEFAULTS, ...(parseJsonField(row?.config, {}) || {}) }, secrets, token, lastCallAt: row?.last_call_at || null, lastError: row?.last_error || null };
}
const view = s => ({ enabled: s.enabled, ...s.config, authTokenSet: !!s.secrets.authToken, url: s.token ? urlOf(s.token) : null, lastCallAt: s.lastCallAt, lastError: s.lastError });
const enabled = async db => !!(await db('SELECT 1 FROM telephony_settings WHERE id = 1 AND enabled = 1').catch(() => [])).length;
const newToken = guildId => `${guildId}.${crypto.randomBytes(32).toString('base64url')}`;
const setError = (db, text) => db('UPDATE telephony_settings SET last_error = ? WHERE id = 1', [text ? String(text).slice(0, 300) : null]).catch(() => null);

// The number is told where to ask what to do: nothing to paste at Twilio
async function connectTwilio(c, authToken, token) {
  const auth = { Authorization: `Basic ${Buffer.from(`${c.accountSid}:${authToken}`).toString('base64')}` };
  const root = `${twBase()}/2010-04-01/Accounts/${encodeURIComponent(c.accountSid)}/IncomingPhoneNumbers`;
  const ask = async (url, body) => {
    const r = await fetch(url, { method: body ? 'POST' : 'GET', headers: body ? { ...auth, 'Content-Type': 'application/x-www-form-urlencoded' } : auth, body, redirect: 'error', signal: AbortSignal.timeout(15000) });
    const json = await r.json().catch(() => null);
    if (!r.ok) throw fail(`Twilio : ${json?.message || `réponse ${r.status}`}`);
    return json;
  };
  try {
    const found = (await ask(`${root}.json?PhoneNumber=${encodeURIComponent(c.number)}`))?.incoming_phone_numbers?.find(n => n.phone_number === c.number);
    if (!found) return { error: 'Twilio : ce numéro n\'est pas sur ce compte' };
    await ask(`${root}/${encodeURIComponent(found.sid)}.json`, new URLSearchParams({ VoiceUrl: urlOf(token, 'call'), VoiceMethod: 'POST', StatusCallback: urlOf(token, 'end'), StatusCallbackMethod: 'POST' }).toString());
    return { ok: true };
  } catch (err) { return { error: err.status ? err.message : 'Twilio : injoignable' }; }
}

// « Vérifier » (v20.3): the number is read at Twilio with the saved keys, and nothing changes there. Is it
// still told to ask this address? For another phone system, « payload » is a call it would send: read,
// never written → { ok, detail } or { error }
async function check(db, payload) {
  const s = await load(db), c = s.config;
  if (c.provider !== 'twilio') {
    try {
      const e = readHttp(Buffer.from(typeof payload === 'string' ? payload : ''));
      if (!EVENTS.includes(e.event)) return { error: `event : ${EVENTS.join(', ')} attendu` };
      return { ok: true, call: { event: e.event, direction: e.direction, phone: e.phone, agent: e.agent, name: e.name, ticket: e.event === 'voicemail' || (e.event === 'missed' && !!c.missedTicket && !!e.phone) } };
    } catch (err) { return { error: err instanceof SyntaxError ? 'JSON invalide' : err.message }; }
  }
  if (!s.secrets.authToken || !c.accountSid || !c.number) return { error: 'Enregistre d\'abord les clés' };
  let r;
  try {
    const res = await fetch(`${twBase()}/2010-04-01/Accounts/${encodeURIComponent(c.accountSid)}/IncomingPhoneNumbers.json?PhoneNumber=${encodeURIComponent(c.number)}`, { headers: { Authorization: `Basic ${Buffer.from(`${c.accountSid}:${s.secrets.authToken}`).toString('base64')}` }, redirect: 'error', signal: AbortSignal.timeout(15000) });
    const json = await res.json().catch(() => null), found = json?.incoming_phone_numbers?.find(n => n.phone_number === c.number);
    r = !res.ok ? { error: json?.message || `réponse ${res.status}`, status: res.status } : !found ? { error: 'ce numéro n\'est pas sur ce compte', status: 404 }
      : s.enabled && found.voice_url !== urlOf(s.token, 'call') ? { error: 'le numéro n\'appelle plus Datick : enregistre de nouveau pour le rebrancher', status: 409 } : { ok: true };
  } catch { r = { error: 'injoignable' }; }
  await require('./exchanges').write(db, { connector: 'phone', what: 'test', result: r.error ? 'failed' : 'ok', status: r.status, error: r.error });
  return r.error ? { error: `Twilio : ${r.error}` } : { ok: true, detail: s.enabled ? 'Le compte répond, et le numéro appelle bien Datick.' : 'Le compte répond et le numéro est dessus.' };
}

async function save(db, guildId, input = {}, { renew = false } = {}) {
  const cur = await load(db);
  if (renew && !cur.token) return { error: 'Téléphonie pas encore enregistrée' };
  const str = (k, max) => (input[k] === undefined ? cur.config[k] : typeof input[k] === 'string' ? input[k].trim().slice(0, max) : '');
  const flag = k => (input[k] === undefined ? cur.config[k] : input[k] === true);
  const on = renew ? cur.enabled : input.enabled === true;
  const c = { provider: PROVIDERS.includes(input.provider) ? input.provider : cur.config.provider, accountSid: str('accountSid', 64), greeting: str('greeting', 500),
    ringSeconds: input.ringSeconds === undefined ? cur.config.ringSeconds : Number(input.ringSeconds), voicemail: flag('voicemail'), missedTicket: flag('missedTicket'), useHours: flag('useHours') };
  for (const k of ['number', 'forwardTo']) {
    const v = str(k, 32);
    c[k] = v ? phoneOf(v) : '';
    if (c[k] === null) return { error: 'Numéro au format international (+33…) attendu' };
  }
  if (!Number.isInteger(c.ringSeconds) || c.ringSeconds < 5 || c.ringSeconds > 60) return { error: 'Sonnerie : de 5 à 60 secondes' };
  if (c.forwardTo && c.forwardTo === c.number) return { error: 'Le numéro de l\'équipe ne peut pas être celui qui reçoit les appels' };
  const authToken = (typeof input.authToken === 'string' && input.authToken.trim().slice(0, 200)) || cur.secrets.authToken || null;
  const token = cur.token && !renew ? cur.token : newToken(guildId);
  if (on && c.provider === 'twilio') {
    if (!/^AC[0-9a-f]{32}$/i.test(c.accountSid) || !authToken || !c.number) return { error: 'Twilio : Account SID (AC…), jeton et numéro au format international (+33…) requis' };
    if (!c.forwardTo && !c.voicemail) return { error: 'Choisis un numéro à faire sonner, la messagerie vocale, ou les deux' };
    const r = await connectTwilio(c, authToken, token);
    if (r.error) return r;
  }
  await db(`INSERT INTO telephony_settings (id, enabled, config, secrets, token) VALUES (1, ?, ?, ?, ?)
    ON DUPLICATE KEY UPDATE enabled = VALUES(enabled), config = VALUES(config), secrets = VALUES(secrets), token = VALUES(token), last_error = NULL`,
  [on ? 1 : 0, JSON.stringify(c), seal(JSON.stringify({ authToken })), seal(token)]);
  return { ok: true };
}

// The space an address belongs to, or null (unknown, wrong secret, telephony off)
async function resolve(token) {
  const m = TOKEN_RE.exec(String(token || ''));
  if (!m) return null;
  const [g] = await require('./globalDb').globalQuery("SELECT guild_id FROM guilds WHERE guild_id = ? AND status = 'active'", [m[1]]).catch(() => []);
  if (!g) return null;
  const db = getTenantDb(g.guild_id), s = await load(db);
  return s.token && same(s.token, token) && s.enabled ? { guildId: g.guild_id, db, s } : null;
}

// ── Who is calling ──
// Identities known with this number, the caller's own card first; the one that can be written to wins
async function callerOf(db, phone, callId) {
  const own = ownerIdFor(phone || `masqué:${callId}`);
  if (!phone) return own;
  const known = (await db('SELECT owner_id FROM messaging_contacts WHERE phone = ? AND owner_id <> ? ORDER BY last_inbound_at DESC LIMIT 5', [phone, own])).map(r => r.owner_id);
  for (const id of [own, ...known]) {
    if (!isPhoneOwner(id)) return id;
    const [other] = await db(`SELECT b.value FROM contact_identities a JOIN contact_identities b ON b.contact_id = a.contact_id
      LEFT JOIN tickets t ON t.owner_id = b.value WHERE a.value = ? AND b.value NOT LIKE 'tel:%' GROUP BY b.value ORDER BY MAX(t.id) DESC LIMIT 1`, [id]);
    if (other) return other.value;
  }
  return own;
}
async function contactOf(db, ownerId) {
  const [c] = await db('SELECT c.id, c.display_name FROM contact_identities i JOIN contacts c ON c.id = i.contact_id WHERE i.value = ?', [ownerId]);
  return c ? { id: c.id, name: c.display_name } : null;
}
const identitiesOf = async (db, ownerId) => [...new Set([ownerId, ...(await db('SELECT b.value FROM contact_identities a JOIN contact_identities b ON b.contact_id = a.contact_id WHERE a.value = ?', [ownerId])).map(r => r.value)])];

// ── A call goes on ──
const tell = (guildId, call) => require('./sse').broadcast('call', { id: call.id, status: call.status, direction: call.direction, agentId: call.agent_id || null }, guildId);
const byRef = async (db, ref) => (await db('SELECT * FROM calls WHERE provider_ref = ?', [ref]))[0] || null;

// e: { id, event, direction, phone, callee, agent, name, seconds, text, link, file } → the call
async function onEvent(client, { guildId, db, s }, e) {
  if (!e.id || !EVENTS.includes(e.event)) throw fail(`event : ${EVENTS.join(', ')} attendu, avec un id`);
  const ref = crypto.createHash('sha256').update(`${s.config.provider}:${e.id}`).digest('hex');
  return require('./messaging').inTurn(`${guildId}:call:${ref}`, async () => {
    let call = await byRef(db, ref);
    if (!call) {
      const owner = await callerOf(db, e.phone, e.id);
      if (e.phone) await db('INSERT INTO messaging_contacts (owner_id, channel, remote_id, phone, name, last_inbound_at) VALUES (?, \'phone\', ?, ?, ?, NOW()) ON DUPLICATE KEY UPDATE name = COALESCE(name, VALUES(name)), last_inbound_at = NOW()',
        [ownerIdFor(e.phone), e.phone, e.phone, e.name || null]);
      await db("INSERT INTO calls (provider_ref, direction, status, owner_id, phone, caller_name, callee) VALUES (?, ?, 'ringing', ?, ?, ?, ?)", [ref, e.direction === 'out' ? 'out' : 'in', owner, e.phone, e.name || null, e.callee || null]);
      await db('UPDATE telephony_settings SET last_call_at = NOW(), last_error = NULL WHERE id = 1');
      call = await byRef(db, ref);
    }
    const agent = e.agent ? await agentOf(db, e.agent) : null;
    if (agent && agent.user_id !== call.agent_id) await db('UPDATE calls SET agent_id = ?, agent_tag = ? WHERE id = ?', [agent.user_id, agent.username, call.id]);
    const missed = e.event === 'missed' || (e.event === 'ended' && call.direction === 'in' && !call.answered_at);
    if (e.event === 'answered' && !call.ended_at && !call.answered_at) await db("UPDATE calls SET status = 'answered', answered_at = NOW() WHERE id = ?", [call.id]);
    else if (e.event === 'voicemail' && call.status !== 'voicemail') await voicemail(client, { guildId, db, s }, call, e);
    else if (e.event !== 'ringing' && e.event !== 'answered' && e.event !== 'voicemail' && !call.ended_at) {
      const status = call.status === 'voicemail' ? 'voicemail' : missed && !call.answered_at ? 'missed' : 'ended';
      if (status === 'missed' && s.config.missedTicket && call.phone) await say(client, { guildId, db }, call, 'phone.missed', 'phone.subjectMissed', {});
      const seconds = Number.isFinite(e.seconds) && call.answered_at ? Math.max(0, Math.min(86400, Math.round(e.seconds))) : null;
      await db('UPDATE calls SET status = ?, ended_at = NOW(), seconds = COALESCE(?, IF(answered_at IS NULL, NULL, TIMESTAMPDIFF(SECOND, answered_at, NOW()))) WHERE id = ?', [status, seconds, call.id]);
    }
    call = await byRef(db, ref);
    tell(guildId, call);
    return call;
  });
}
const agentOf = async (db, who) => (await db('SELECT user_id, username FROM dashboard_users WHERE user_id = ? OR username = ? LIMIT 1', [String(who).slice(0, 64), String(who).slice(0, 100)]))[0] || null;

async function voicemail(client, ctx, call, e) {
  const files = [];
  let text = e.text ? String(e.text).slice(0, 3000) : '';
  if (e.link) text = [text, e.link].filter(Boolean).join('\n');
  if (e.file) try { files.push(await e.file()); } catch (err) { text = [text, `*[${err.status === 400 ? err.message : 'Enregistrement indisponible'}]*`].filter(Boolean).join('\n'); }
  await say(client, ctx, call, 'phone.voicemail', 'phone.subjectVoicemail', { text, files, seconds: e.seconds });
  await ctx.db("UPDATE calls SET status = 'voicemail' WHERE id = ?", [call.id]);
}

const userFor = (ownerId, call, name, hidden) => ({ id: ownerId, username: String(name || call.caller_name || call.phone || hidden).slice(0, 100), bot: false,
  tag: [name || call.caller_name, call.phone].filter(Boolean).join(' · ').slice(0, 100) || hidden, send: async () => null });
// Writes on the ticket of the call, else on the person's open one, else on a new one
async function say(client, { guildId, db }, call, key, subjectKey, { text = '', files = [], seconds = null, note = '', subject = null, fresh = false, by = null }) {
  const { t, inMemberLang } = require('./i18n');
  return inMemberLang(call.owner_id, guildId, client, async () => {
    const tm = require('./ticketManager').createManager(db, client, guildId);
    if (!by && await tm.isBlacklisted(call.owner_id)) return null;
    const hidden = t('phone.hidden');
    const line = [t(key, { from: call.phone || hidden, seconds: Math.round(Number(seconds) || 0) }), text, note].filter(Boolean).join('\n');
    const add = async ticket => {
      const user = userFor(ticket.owner_id, call, ticket.owner_tag, hidden);
      const sent = files.length ? (await require('./requesterFiles').addFiles({ db, guildId, tm, ticket, user, files, text: line })).sent : await tm.relayToTicket(ticket, user, line, []);
      if (!sent) throw fail('Ticket injoignable', 503);
    };
    let ticket = null;
    if (!fresh) {
      const ids = await identitiesOf(db, call.owner_id);
      [ticket] = await db("SELECT * FROM tickets WHERE (id = ? OR owner_id IN (?)) AND status = 'open' AND deleted_at IS NULL ORDER BY id = ? DESC, id DESC LIMIT 1", [call.ticket_id || 0, ids, call.ticket_id || 0]);
    }
    if (ticket) await add(ticket);
    else {
      if (!by && !(await require('./rateLimit').allowBurst(`callnew:${guildId}`, NEW_PER_HOUR, 3600 * 1000))) return null;
      const contact = await contactOf(db, call.owner_id);
      const r = await tm.createTicket(userFor(call.owner_id, call, contact?.name, hidden), files.length ? t(key, { from: call.phone || hidden, seconds: Math.round(Number(seconds) || 0) }) : line, [], subject || t(subjectKey), { forceNew: true, distinct: true });
      if (!r?.ticket) throw fail('Ticket impossible à ouvrir', 503);
      ticket = r.ticket;
      if (files.length) await require('./requesterFiles').addFiles({ db, guildId, tm, ticket, user: userFor(ticket.owner_id, call, contact?.name, hidden), files, text });
    }
    await db('UPDATE calls SET ticket_id = ? WHERE id = ?', [ticket.id, call.id]);
    return ticket.id;
  });
}
// A member of the team opens a ticket from a call
const openTicket = (client, guildId, db, call, { subject, note, by }) => say(client, { guildId, db }, call, 'phone.call', 'phone.subjectCall', { subject, note, fresh: true, by });

// ── Twilio: what the phone does next (TwiML) ──
const xml = v => String(v).replace(/[<>&'"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' }[c]));
const twiml = (...parts) => `<?xml version="1.0" encoding="UTF-8"?><Response>${parts.join('')}</Response>`;
function readTwilio(s, url, raw, headers) {
  const p = Object.fromEntries(new URLSearchParams(raw.toString('utf8')));
  const signed = url + Object.keys(p).sort().map(k => k + p[k]).join('');
  if (!s.secrets.authToken || !same(headers['x-twilio-signature'], crypto.createHmac('sha1', s.secrets.authToken).update(signed).digest('base64'))) throw fail('Signature Twilio invalide', 401);
  return p;
}
async function isOpenNow(db, s) {
  if (!s.config.useHours) return true;
  const cal = require('./calendars'), c = await cal.calendarForTicket(db, null);
  return !c || cal.isOpen(cal.asCal(c));
}
async function twilioStep(client, space, step, path, raw, headers) {
  const { db, s, guildId } = space;
  const p = readTwilio(s, `${base()}${path}`, raw, headers);
  const { t, inMemberLang, lang } = require('./i18n');
  // The team's phone has its own number at Twilio: it names the call it comes from
  const id = step === 'answered' ? new URL(path, 'http://x').searchParams.get('call') : p.CallSid;
  const event = (name, extra = {}) => onEvent(client, space, { id, event: name, phone: phoneOf(p.From), callee: phoneOf(p.To), ...extra });
  const known = async () => (id && await byRef(db, crypto.createHash('sha256').update(`twilio:${id}`).digest('hex')));
  const speak = fn => inMemberLang(null, guildId, client, () => fn(text => `<Say language="${SAY[lang()] || 'fr-FR'}">${xml(text)}</Say>`));
  const record = open_ => speak(Say => (s.config.voicemail
    ? twiml(Say(t(open_ ? 'phone.noAnswer' : 'phone.closed')), `<Record maxLength="180" timeout="5" playBeep="true" action="${xml(urlOf(s.token, 'bye'))}" recordingStatusCallback="${xml(urlOf(s.token, 'recording'))}" recordingStatusCallbackEvent="completed"/>`)
    : twiml(Say(t('phone.later')), '<Hangup/>')));
  if (step === 'call') {
    await event('ringing');
    const isOpen = await isOpenNow(db, s);
    if (!isOpen || !s.config.forwardTo) return record(isOpen);
    return speak(Say => twiml(s.config.greeting ? Say(s.config.greeting) : '',
      `<Dial timeout="${s.config.ringSeconds}" answerOnBridge="${!s.config.greeting}" action="${xml(urlOf(s.token, 'after'))}"><Number statusCallback="${xml(`${urlOf(s.token, 'answered')}?call=${encodeURIComponent(p.CallSid)}`)}" statusCallbackEvent="answered">${s.config.forwardTo}</Number></Dial>`));
  }
  const call = await known();
  if (!call) return twiml('<Hangup/>');
  if (step === 'answered') { await event('answered'); return twiml(); }
  if (step === 'after') {
    if (p.DialCallStatus !== 'completed') return record(true);
    await event('answered'); // in case the other notice was lost
    return twiml('<Hangup/>');
  }
  if (step === 'end') await event('ended', { seconds: undefined });
  // Two seconds or less: they hung up at the tone
  if (step === 'recording' && p.RecordingStatus === 'completed' && Number(p.RecordingDuration) > 2) await event('voicemail', { seconds: Number(p.RecordingDuration), phone: call.phone, file: () => recording(s, p.RecordingUrl) });
  return twiml(step === 'bye' ? '<Hangup/>' : '');
}
async function recording(s, url) {
  const f = await require('./messaging').download(`${url}.mp3`, { Authorization: `Basic ${Buffer.from(`${s.config.accountSid}:${s.secrets.authToken}`).toString('base64')}` }, ['twilio.com'], twBase());
  return { buffer: f.buffer, size: f.buffer.length, mimetype: 'audio/mpeg', originalname: 'message-vocal.mp3' };
}

// Any other phone system: one JSON per event
function readHttp(raw) {
  const b = JSON.parse(raw.toString('utf8'));
  if (!b || typeof b !== 'object' || b.id === undefined || b.id === null || b.id === '') throw fail('id : requis, le même pour tous les événements d\'un appel');
  const out = b.direction === 'out', word = (v, n) => (typeof v === 'string' ? v.replace(/[\r\n\t<>"]+/g, ' ').trim().slice(0, n) || null : null);
  let link = null;
  if (b.recording) { try { const u = new URL(b.recording); if (['http:', 'https:'].includes(u.protocol)) link = u.href.slice(0, 1000); } catch { throw fail('recording : une adresse http(s)'); } }
  return { id: String(b.id).slice(0, 200), event: b.event, direction: out ? 'out' : 'in', phone: phoneOf(out ? b.to : b.from), callee: word(String((out ? b.from : b.to) || ''), 40), agent: word(b.agent, 100), name: word(b.name, 100), seconds: b.seconds === undefined ? undefined : Number(b.seconds), text: typeof b.text === 'string' ? b.text : null, link };
}

// ── For the dashboard ──
const shape = (c, seen) => ({ id: c.id, direction: c.direction, status: c.status, phone: c.phone, name: c.contact_name || c.caller_name || null, member: c.contact_id ? c.owner_id : null, callee: c.callee, agent: c.agent_tag, agentId: c.agent_id,
  startedAt: c.started_at, seconds: c.seconds, ticketId: seen ? c.ticket_id : null });
const FROM = 'FROM calls c LEFT JOIN contact_identities i ON i.value = c.owner_id LEFT JOIN contacts k ON k.id = i.contact_id';
// v21.3: orders and filters of the journal; anything else than these values is ignored
const ORDERS = { date: 'c.started_at', person: 'COALESCE(k.display_name, c.caller_name, c.phone)', status: 'c.status', seconds: 'c.seconds', agent: 'c.agent_tag' };
const CALL_DAYS = [1, 7, 30, 90];
const likeOf = v => `%${v.replace(/[\\%_]/g, m => `\\${m}`)}%`;
async function list(db, vis, { filter = '', q = '', page = 1, limit = 50, offset = null, sort = '', direction = '', agent = '', days = 0 } = {}) {
  const where = ['1=1'], params = [];
  if (filter === 'missed') where.push("c.status IN ('missed', 'voicemail')");
  if (filter === 'todo') where.push("c.status = 'missed' AND c.ticket_id IS NULL");
  if (['in', 'out'].includes(direction)) { where.push('c.direction = ?'); params.push(direction); }
  if (agent) { where.push('c.agent_id = ?'); params.push(String(agent).slice(0, 80)); }
  if (CALL_DAYS.includes(Number(days))) { where.push('c.started_at > NOW() - INTERVAL ? DAY'); params.push(Number(days)); }
  const term = String(q || '').trim().slice(0, 60);
  if (term) {
    const digits = term.replace(/[\s().-]/g, ''); // « -- » alone leaves nothing: it is no number, and does not match them all
    where.push(`(k.display_name LIKE ? OR c.caller_name LIKE ?${digits ? ' OR c.phone LIKE ?' : ''})`); params.push(likeOf(term), likeOf(term), ...(digits ? [likeOf(digits)] : []));
  }
  const w = where.join(' AND '), [by, way] = String(sort).split(':'), col = Object.hasOwn(ORDERS, by) ? ORDERS[by] : null;
  const order = col ? `(${col} IS NULL), ${col} ${way === 'desc' ? 'DESC' : 'ASC'}, c.id DESC` : 'c.id DESC';
  const [{ total }] = await db(`SELECT COUNT(*) AS total ${FROM} WHERE ${w}`, params);
  const rows = await db(`SELECT c.*, k.id AS contact_id, k.display_name AS contact_name ${FROM} WHERE ${w} ORDER BY ${order} LIMIT ? OFFSET ?`, [...params, limit, offset ?? (Math.max(1, page) - 1) * limit]);
  return { total: Number(total), calls: await shapes(db, vis, rows) };
}
// A ticket that this reader does not see is never named
async function shapes(db, vis, rows) {
  const ids = rows.map(r => r.ticket_id).filter(Boolean);
  const seen = new Set(ids.length ? (await db(`SELECT t.id FROM tickets t WHERE t.id IN (?) AND ${vis.sql}`, [ids, ...vis.params])).map(r => r.id) : []);
  return rows.map(r => shape(r, seen.has(r.ticket_id)));
}
// Who answered or made calls, for the filter of the journal
const agents = db => db('SELECT agent_id AS id, MAX(agent_tag) AS name FROM calls WHERE agent_id IS NOT NULL GROUP BY agent_id ORDER BY name LIMIT 200');
// One call: the open tickets of the person that this reader sees, the ticket it is linked to, and the
// other calls of the same number (v21.3). A hidden number has none: two of them are not the same person
async function get(db, vis, id) {
  const [c] = await db(`SELECT c.*, k.id AS contact_id, k.display_name AS contact_name ${FROM} WHERE c.id = ?`, [id]);
  if (!c) return null;
  const tickets = await db(`SELECT t.id, t.subject, t.status FROM tickets t WHERE t.owner_id IN (?) AND t.status = 'open' AND ${vis.sql} ORDER BY t.id DESC LIMIT 5`, [await identitiesOf(db, c.owner_id), ...vis.params]);
  const [ticket] = c.ticket_id ? await db(`SELECT t.id, t.subject, t.status FROM tickets t WHERE t.id = ? AND ${vis.sql}`, [c.ticket_id, ...vis.params]) : [];
  const others = c.phone ? await db(`SELECT c.*, k.id AS contact_id, k.display_name AS contact_name ${FROM} WHERE c.phone = ? AND c.id <> ? ORDER BY c.id DESC LIMIT 20`, [c.phone, c.id]) : [];
  const [{ n }] = c.phone ? await db('SELECT COUNT(*) AS n FROM calls WHERE phone = ? AND id <> ?', [c.phone, c.id]) : [{ n: 0 }];
  return { ...shape(c, !!ticket), answeredAt: c.answered_at, endedAt: c.ended_at, tickets, ticket: ticket || null, others: { total: Number(n), calls: await shapes(db, vis, others) } };
}
// For the ticket page: opened by phone, so an answer written there reaches nobody
async function stateOf(db, ownerId) {
  if (!isPhoneOwner(ownerId)) return null;
  const [c] = await db('SELECT phone FROM messaging_contacts WHERE owner_id = ?', [ownerId]).catch(() => []);
  return { phone: c?.phone || null };
}
const purge = db => db(`DELETE FROM calls WHERE started_at < NOW() - INTERVAL ${KEEP_DAYS} DAY`).catch(() => null);

module.exports = { check, EVENTS, KEEP_DAYS, load, view, enabled, save, resolve, onEvent, readHttp, twilioStep, openTicket, list, agents, get, stateOf, purge, setError, isPhoneOwner, ownerIdFor, phoneOf };

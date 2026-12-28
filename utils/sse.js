// SSE client registry — guild-aware.
// Each client is registered with a guildId so broadcasts are isolated.
// Ticket-related events are only delivered to users allowed to see that ticket.
// Events go through Redis pub/sub: each instance delivers them to its own open streams, so a
// dashboard connected to instance A sees what happens on instance B. Without Redis, events
// are delivered locally only.
//
// v12 (ROADMAP 1.6): every event of a space has an id (« id: » line, sequence per space) and is kept
// a short while (LOG_MAX events, LOG_TTL seconds). A dashboard that comes back with the last id it
// saw (Last-Event-ID, or ?lastEventId=) gets what it missed, filtered as live; when the gap is no
// longer kept, it gets « resync » and reloads its data.
const { getTenantDb } = require('./tenantDb');
const { canUserSeeTicket } = require('./gradePermissions');

const clients = new Map(); // guildId -> Set<{res, userId}>

const TICKET_ID_OF = {
  ticket:             d => d.id,
  new_ticket:         d => d.id,
  note:               d => d.ticketId,
  participant_add:    d => d.ticketId,
  participant_remove: d => d.ticketId,
  typing:             d => d.ticketId,
  assigned:           d => d.ticketId,
  presence:           d => d.ticketId,
  note_update:        d => d.ticketId,
  procedure:          d => d.ticketId,
  secret:             d => d.ticketId,
  side:               d => d.ticketId,
  chat:               d => d.ticketId,
};

const MAX_STREAMS_PER_USER = 5;
const LOG_MAX = 500;
const LOG_TTL = 900;
const seqKey = guildId => `sse:seq:${guildId}`;
const logKey = guildId => `sse:log:${guildId}`;
// Without Redis: kept in this process only
const localSeq = new Map(), localLog = new Map();

// Returns null when the user already holds too many open streams.
function addClient(res, userId, guildId) {
  const key = guildId || '_global';
  if (!clients.has(key)) clients.set(key, new Set());
  if ([...clients.get(key)].filter(e => e.userId === userId).length >= MAX_STREAMS_PER_USER) return null;
  const entry = { res, userId };
  clients.get(key).add(entry);
  return () => {
    const set = clients.get(key);
    if (set) { set.delete(entry); if (set.size === 0) clients.delete(key); }
  };
}

function send(set, entry, line) {
  try { entry.res.write(line); } catch { set.delete(entry); }
}

async function sendToTicketAudience(set, line, guildId, ticketId) {
  const db = getTenantDb(guildId);
  const [ticket] = await db('SELECT id, visibility_grade_id FROM tickets WHERE id = ?', [ticketId]);
  const allowed = new Map();
  for (const entry of [...set]) {
    if (!allowed.has(entry.userId)) {
      allowed.set(entry.userId, await canUserSeeTicket(db, entry.userId, ticket || null).catch(() => false));
    }
    if (allowed.get(entry.userId)) send(set, entry, line);
  }
}

// An event without a number resets the stream's last id (empty « id: »): never taken for the previous one
const lineOf = (event, data, id) => `id: ${id || ''}\nevent: ${event}\ndata: ${JSON.stringify(data)}\n\n`;

function deliverBroadcast(event, data, guildId, id) {
  const set = clients.get(guildId || '_global');
  if (!set) return;
  const line = lineOf(event, data, id);
  const ticketId = TICKET_ID_OF[event]?.(data);
  if (ticketId && guildId) {
    sendToTicketAudience(set, line, guildId, ticketId).catch(() => null);
    return;
  }
  for (const entry of [...set]) send(set, entry, line);
}

// Event for a single user (e.g. "a ticket was assigned to you").
function deliverToUser(guildId, userId, event, data, id) {
  const set = clients.get(guildId || '_global');
  if (!set) return;
  const line = lineOf(event, data, id);
  for (const entry of [...set]) if (entry.userId === userId) send(set, entry, line);
}

// ── Redis bus ──
const CHANNEL = 'sse:events';
let bus = null;          // subscriber connection
let busReady = false;
const ID = require('./leader').ID;

function deliver(msg) {
  if (msg.userId) deliverToUser(msg.guildId, msg.userId, msg.event, msg.data, msg.id);
  else deliverBroadcast(msg.event, msg.data, msg.guildId, msg.id);
}

function resyncAll() {
  for (const set of clients.values()) for (const entry of [...set]) send(set, entry, 'id: \nevent: resync\ndata: {}\n\n');
}

function startBus() {
  if (bus) return;
  try {
    bus = require('./redis').getRedis().duplicate();
    bus.on('error', () => { busReady = false; });
    bus.on('message', (channel, raw) => {
      if (channel !== CHANNEL) return;
      try { const { done, ...msg } = JSON.parse(raw); if (done !== ID) deliver(msg); } catch {}
    });
    bus.subscribe(CHANNEL).then(() => { busReady = true; }).catch(() => { busReady = false; });
    let cut = false;
    bus.on('close', () => { busReady = false; cut = true; });
    bus.on('ready', () => {
      if (busReady) return;
      bus.subscribe(CHANNEL).then(() => {
        busReady = true;
        // v13: with several containers at work, what the others sent during the cut was missed here
        if (cut && process.env.HA_MODE === 'active') resyncAll();
        cut = false;
      }).catch(() => {});
    });
  } catch { bus = null; }
}

// The id of a space's event, and the event kept for the dashboards that reconnect
async function record(msg) {
  if (!msg.guildId) return msg;
  try {
    const redis = require('./redis').getRedis();
    const id = await redis.incr(seqKey(msg.guildId));
    const full = { ...msg, id };
    await redis.multi().lpush(logKey(msg.guildId), JSON.stringify(full)).ltrim(logKey(msg.guildId), 0, LOG_MAX - 1)
      .expire(logKey(msg.guildId), LOG_TTL).expire(seqKey(msg.guildId), 86400).exec();
    return full;
  } catch {
    const id = (localSeq.get(msg.guildId) || 0) + 1;
    localSeq.set(msg.guildId, id);
    const full = { ...msg, id };
    const log = localLog.get(msg.guildId) || [];
    log.unshift({ ...full, at: Date.now() });
    localLog.set(msg.guildId, log.slice(0, LOG_MAX));
    return full;
  }
}

function publish(msg) {
  startBus();
  record(msg).then(full => {
    // Not subscribed (yet): delivered here at once, and sent to the other containers all the same
    const here = !busReady;
    if (here) deliver(full);
    require('./redis').getRedis().publish(CHANNEL, JSON.stringify(here ? { ...full, done: ID } : full)).catch(() => { if (!here) deliver(full); });
  }).catch(() => deliver(msg));
}

// What a dashboard missed since lastId → { events: [msg…] (oldest first), resync }
async function missedSince(guildId, lastId) {
  if (!guildId || !Number.isInteger(lastId) || lastId < 0) return { events: [], resync: false };
  let seq, log;
  try {
    const redis = require('./redis').getRedis();
    seq = Number(await redis.get(seqKey(guildId))) || 0;
    log = (await redis.lrange(logKey(guildId), 0, -1)).map(x => JSON.parse(x));
  } catch {
    seq = localSeq.get(guildId) || 0;
    log = (localLog.get(guildId) || []).filter(m => Date.now() - m.at < LOG_TTL * 1000);
  }
  if (lastId >= seq) return { events: [], resync: lastId > seq }; // nothing new — or the sequence restarted
  const events = log.filter(m => m.id > lastId).sort((a, b) => a.id - b.id);
  // Not everything since lastId is still kept: the page reloads instead
  const resync = !events.length || events[0].id > lastId + 1;
  return { events: resync ? [] : events, resync };
}

// Sends one dashboard what it missed, with the same filters as live
async function replay(res, userId, guildId, lastId) {
  const { events, resync } = await missedSince(guildId, lastId);
  if (resync) { res.write('id: \nevent: resync\ndata: {}\n\n'); return { resync: true, sent: 0 }; }
  let sent = 0;
  const db = events.length ? getTenantDb(guildId) : null;
  const seen = new Map();
  for (const m of events) {
    if (m.userId && m.userId !== userId) continue;
    const ticketId = !m.userId && TICKET_ID_OF[m.event]?.(m.data);
    if (ticketId) {
      if (!seen.has(ticketId)) {
        const [ticket] = await db('SELECT id, visibility_grade_id FROM tickets WHERE id = ?', [ticketId]);
        seen.set(ticketId, await canUserSeeTicket(db, userId, ticket || null).catch(() => false));
      }
      if (!seen.get(ticketId)) continue;
    }
    res.write(lineOf(m.event, m.data, m.id));
    sent++;
  }
  return { resync: false, sent };
}

// v12: a message goes with what it looks like it contains (password, key…), for the page that shows it
const withSecretTypes = data => (typeof data?.note?.content === 'string' ? { ...data, note: { ...data.note, secret_types: require('./secretScan').typesOf(data.note.content) } } : data);
// v23: the card of the ticket on Discord follows what the open dashboards are told (utils/ticketCard.js)
const ON_CARD = ['ticket', 'new_ticket', 'assigned', 'note'];
const broadcast = (event, data, guildId) => {
  if (guildId && ON_CARD.includes(event)) require('./ticketCard').touch(guildId, TICKET_ID_OF[event](data));
  return publish({ event, data: event === 'note' || event === 'note_update' ? withSecretTypes(data) : data, guildId: guildId || null });
};
// v12 (ROADMAP 3.4): the personal notifications are kept first (utils/notificationCenter.js); the live
// event then carries their id (notifId), and quiet when the person is not to be disturbed
const sendToUser = (guildId, userId, event, data) => {
  const NC = require('./notificationCenter');
  if (!guildId || !NC.PERSISTED.has(event)) return publish({ event, data, guildId: guildId || null, userId });
  NC.store(guildId, userId, event, data)
    .then(kept => publish({ event, data: kept ? { ...data, notifId: kept.id, quiet: kept.quiet, at: kept.at } : data, guildId, userId }))
    .catch(() => publish({ event, data, guildId, userId }));
};

async function stopBus() {
  if (bus) await bus.quit().catch(() => {});
  bus = null; busReady = false;
}

module.exports = { addClient, broadcast, sendToUser, startBus, stopBus, missedSince, replay, LOG_MAX };

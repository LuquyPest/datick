// Loaded before index.js by tests/integration/ha.js (node -r): the real bot, with a Discord that
// lives in Redis. Like the real one, it sends every event to every container that is signed in.
const path = require('path');
const { EventEmitter } = require('events');
const Redis = require('ioredis');
const { Client, Collection } = require('discord.js');

const NAME = process.env.HA_NODE, ROOT = path.join(__dirname, '..', '..');
const connect = () => new Redis({ host: process.env.REDIS_HOST, port: Number(process.env.REDIS_PORT) });
const out = connect(), inbox = connect();

let theClient = null;
Client.prototype.login = async function login() {
  theClient = this;
  if (process.env.HA_NO_DISCORD) throw new Error('Discord injoignable');
  await out.incr(`t:logins:${NAME}`);
  Object.defineProperty(this, 'isReady', { value: () => true });
  this.user = { id: '1', tag: 'Bot#1', username: 'Bot', displayAvatarURL: () => null };
  this.application = { fetch: async () => ({ owner: { id: '100000000000000001' } }) };
  this.guilds = { cache: new Collection(), fetch: async () => { throw new Error('Unknown Guild'); } };
  this.channels = { fetch: async () => null };
  this.users = { fetch: async id => ({ id, send: async () => { await out.incr('t:dms'); } }) };
  EventEmitter.prototype.emit.call(this, 'clientReady', this);
};

inbox.subscribe('t:discord', `t:run:${NAME}`);
inbox.on('message', async (channel, raw) => {
  const m = JSON.parse(raw);
  if (channel === 't:discord') { theClient?.emit(m.name || 'raw', m.packet); return; }
  // A piece of code run inside this container, by the test
  let answer;
  try { answer = { ok: await new Function('app', 'client', `return (async () => { ${m.js} })()`)(f => require(path.join(ROOT, f)), theClient) }; }
  catch (err) { answer = { error: err.stack }; }
  await out.rpush(`t:answer:${m.id}`, JSON.stringify(answer));
});

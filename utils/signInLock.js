// Too many wrong passwords on an account (v12.3): the account is blocked for a quarter of an hour, but
// not for the addresses its owner usually signs in from — otherwise anyone who knows an e-mail address
// could keep its owner out. Those addresses have their own count, with the same limit.
const crypto = require('crypto');
const { getRedis } = require('./redis');

const FAIL_MAX = 10;
const WINDOW_S = 15 * 60;
const KNOWN_S = 90 * 24 * 3600;
const sha = s => crypto.createHash('sha256').update(String(s)).digest('hex').slice(0, 24);
const knownKey = (kind, id, ip) => `signin:known:${kind}:${sha(`${id}|${ip}`)}`;

// → the counter this attempt belongs to; call failed() or succeeded() once the password is checked
async function open(kind, id, ip) {
  const known = !!(await getRedis().get(knownKey(kind, id, ip)).catch(() => null));
  const key = known ? `${kind}fail:${id}:${sha(ip)}` : `${kind}fail:${id}`;
  const fails = Number(await getRedis().get(key).catch(() => 0)) || 0;
  return {
    blocked: fails >= FAIL_MAX,
    failed: () => getRedis().multi().incr(key).expire(key, WINDOW_S).exec().catch(() => null),
    succeeded: async () => {
      await getRedis().del(key).catch(() => null);
      await getRedis().set(knownKey(kind, id, ip), '1', 'EX', KNOWN_S).catch(() => null);
    },
  };
}

module.exports = { open, FAIL_MAX };

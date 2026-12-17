#!/usr/bin/env node
// Receives the webhooks of Datick in JavaScript: checks the signature, ignores a repeat, handles the event.
// Node.js 18 or newer, nothing to install.
//
//   export DATICK_WEBHOOK_SECRET=...    # the secret typed in Settings -> Connected services -> Outgoing webhooks
//   PORT=8080 node webhook.mjs
//
// Datick only calls a public https address: put this behind your reverse proxy (nginx, Caddy, Traefik).
import { createHmac, timingSafeEqual } from 'node:crypto';
import { createServer } from 'node:http';

const SECRET = process.env.DATICK_WEBHOOK_SECRET;
const MAX_AGE = 300; // seconds: an older call is refused, so a stolen one cannot be played again later
const MAX_BODY = 1024 * 1024;

// header: X-Datick-Signature, « t=<unix time>,v1=<hex> »; body: the raw bytes, before any parsing
function verify(secret, header, body) {
  const match = /^t=(\d{1,12}),v1=([0-9a-f]{64})$/.exec(header || '');
  if (!match) return false;
  const [, sentAt, signature] = match;
  const expected = createHmac('sha256', secret).update(`${sentAt}.`).update(body).digest();
  const fresh = Math.abs(Date.now() / 1000 - Number(sentAt)) <= MAX_AGE;
  return timingSafeEqual(Buffer.from(signature, 'hex'), expected) && fresh;
}

// Your code. Under 5 seconds: Datick waits no longer. If it throws, Datick sends the event again.
async function handle(event) {
  console.log(event.event, event.ticketId ?? '', event.subject ?? '');
}

// The last deliveries handled (or being handled); keep them in your database if several processes run
const seen = new Map();
async function once(delivery, body) {
  if (!seen.has(delivery)) {
    seen.set(delivery, handle(JSON.parse(body)));
    if (seen.size > 10000) seen.delete(seen.keys().next().value);
  }
  try { await seen.get(delivery); } catch (error) { seen.delete(delivery); throw error; }
}

if (!SECRET) { console.error('set DATICK_WEBHOOK_SECRET'); process.exit(1); }
const server = createServer(async (req, res) => {
  const answer = status => res.writeHead(status).end();
  if (req.method !== 'POST') return answer(405);
  const delivery = req.headers['x-datick-delivery'];
  try {
    const chunks = [];
    let size = 0;
    for await (const chunk of req) {
      size += chunk.length;
      if (size > MAX_BODY) return answer(413);
      chunks.push(chunk);
    }
    const body = Buffer.concat(chunks);
    if (!verify(SECRET, req.headers['x-datick-signature'], body)) return answer(401);
    await once(delivery, body);
    answer(204);
  } catch (error) {
    console.error(`delivery ${delivery}: ${error.message}`);
    answer(500);
  }
});
server.listen(Number(process.env.PORT || 8080), process.env.HOST || '127.0.0.1', () => {
  const { address, port } = server.address();
  console.log(`listening on ${address}:${port}`);
});

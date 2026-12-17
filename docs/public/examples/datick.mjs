#!/usr/bin/env node
// Datick API v3 from JavaScript: open a ticket, add an internal note, list the open tickets.
// Node.js 18 or newer, nothing to install. On a server only: a key in a web page is a key given away.
//
//   export DATICK_URL=https://tickets.example.com
//   export DATICK_KEY=tb_...            # permissions: create_tickets, reply_tickets, read_tickets
//   node datick.mjs open client@example.com "Order 1287" "It has not arrived." order-1287
//   node datick.mjs note 42 "The carrier confirms a delivery tomorrow."
//   node datick.mjs list
//
// The last argument of « open » is the Idempotency-Key: the same key within 24 hours gives back the
// same ticket instead of a second one. Without it, a new one is drawn at each run.
import { randomUUID } from 'node:crypto';
import { realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const sleep = seconds => new Promise(resolve => setTimeout(resolve, seconds * 1000));

export class DatickError extends Error {
  constructor(status, message) { super(`Datick answered ${status}: ${message}`); this.status = status; }
}

export class Datick {
  constructor(url, key, { attempts = 5 } = {}) {
    this.api = `${url.replace(/\/+$/, '')}/api/v3`;
    this.key = key;
    this.attempts = attempts;
  }

  async call(method, path, { body, idempotencyKey } = {}) {
    const headers = { Authorization: `Bearer ${this.key}` };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (idempotencyKey) headers['Idempotency-Key'] = idempotencyKey;
    // After a network error or a 5xx, nobody knows whether the write was done: it is sent again only
    // when that cannot do it twice. A 429 was refused before doing anything.
    const repeatable = method === 'GET' || !!idempotencyKey;
    for (let attempt = 1; ; attempt++) {
      const last = attempt >= this.attempts;
      let response;
      try {
        response = await fetch(this.api + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(30_000) });
      } catch (error) {
        if (!repeatable || last) throw error;
        await sleep(2 ** (attempt - 1));
        continue;
      }
      if (response.ok) return response.json();
      const retry = response.status === 429 || (repeatable && [502, 503, 504].includes(response.status));
      const text = await response.text();
      if (!retry || last) {
        let message = text;
        try { message = JSON.parse(text).error ?? text; } catch { /* not JSON: a proxy answered */ }
        throw new DatickError(response.status, message);
      }
      await sleep(Number(response.headers.get('Retry-After')) || 2 ** (attempt - 1));
    }
  }

  // more: priority, tags, cc, fields, type, notify
  openTicket(email, subject, message, { idempotencyKey = randomUUID(), ...more } = {}) {
    return this.call('POST', '/tickets', { body: { requester: { email }, subject, message, ...more }, idempotencyKey });
  }

  addNote(ticketId, message) {
    return this.call('POST', `/tickets/${Number(ticketId)}/notes`, { body: { message } });
  }

  // Every ticket, page after page. filters: status, contact_id
  async *tickets(filters = {}) {
    const query = new URLSearchParams({ limit: 100, ...filters });
    for (;;) {
      const page = await this.call('GET', `/tickets?${query}`);
      yield* page.data;
      if (!page.next_cursor) return;
      query.set('cursor', page.next_cursor);
    }
  }
}

async function main([command, ...args]) {
  const { DATICK_URL, DATICK_KEY } = process.env;
  if (!DATICK_URL || !DATICK_KEY) throw new Error('set DATICK_URL and DATICK_KEY');
  const datick = new Datick(DATICK_URL, DATICK_KEY);
  if (command === 'open' && (args.length === 3 || args.length === 4)) {
    const [email, subject, message, idempotencyKey] = args;
    console.log((await datick.openTicket(email, subject, message, { idempotencyKey })).id);
  } else if (command === 'note' && args.length === 2) {
    console.log((await datick.addNote(...args)).note_id);
  } else if (command === 'list' && !args.length) {
    for await (const t of datick.tickets({ status: 'open' })) console.log([t.id, t.priority, t.owner.tag, t.subject ?? ''].join('\t'));
  } else {
    throw new Error('usage: datick.mjs open EMAIL SUBJECT MESSAGE [IDEMPOTENCY_KEY] | note TICKET MESSAGE | list');
  }
}

// Run directly, not when another file imports Datick from here
if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).catch(error => {
    console.error(error.cause?.message ? `${error.message}: ${error.cause.message}` : error.message);
    process.exitCode = 1;
  });
}

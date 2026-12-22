#!/usr/bin/env node
// The JavaScript and Python clients of the API v3 (v14.6), written from its own list of routes
// (web/routes/apiV3.js): one method per route, so a route added to the API is in the clients too.
//   node scripts/api-kits.js            writes docs/public/kits/datick-client.mjs and datick_client.py
// The integration suite checks that the files are up to date, then calls the API with them.
const fs = require('fs');
const path = require('path');

const DIR = path.join(__dirname, '..', 'docs', 'public', 'kits');
// Names that do not follow from the route
const NAMES = {
  'GET /space': 'getSpace', 'GET /stats': 'getStats', 'GET /tickets/{id}/attachments/{fileId}': 'downloadAttachment', 'POST /tickets': 'openTicket', 'POST /tickets/{id}/close': 'closeTicket',
  'POST /tickets/{id}/reply': 'replyToTicket', 'POST /tickets/{id}/notes': 'addNote', 'POST /tickets/{id}/resolve': 'resolveTicket', 'POST /tickets/{id}/links': 'linkTicket',
  'DELETE /tickets/{id}/links/{other}': 'unlinkTicket', 'PUT /assets': 'putAsset', 'POST /problems/{id}/tickets': 'addTicketToProblem', 'POST /problems/{id}/resolve': 'resolveProblem',
  'POST /changes/{id}/status': 'setChangeStatus', 'POST /loans/{id}/status': 'setLoanStatus', 'POST /hooks': 'subscribe', 'DELETE /hooks/{id}': 'unsubscribe',
};
const BINARY = new Set(['downloadAttachment']);
const camel = s => s.replace(/-(\w)/g, (_, c) => c.toUpperCase());
const snake = s => s.replace(/[A-Z]/g, c => `_${c.toLowerCase()}`);
const cap = s => s[0].toUpperCase() + s.slice(1);

function operations() {
  const all = [...require('../web/routes/apiV2').ENDPOINTS, ...require('../web/routes/apiV3').ENDPOINTS];
  const ops = all.map(e => {
    const key = `${e.method.toUpperCase()} ${e.path}`, [, root, ...rest] = e.path.split('/'), many = camel(root), one = many.replace(/s$/, '');
    const verb = { get: rest.length ? 'get' : 'list', post: 'create', patch: 'update' }[e.method];
    const name = NAMES[key] || (verb && (rest.length === 0 || (rest.length === 1 && rest[0].startsWith('{'))) ? verb + cap(verb === 'list' ? many : one) : null);
    if (!name) throw new Error(`Nom à donner à ${key} (scripts/api-kits.js, NAMES)`);
    const paging = (e.query || []).find(q => q.name === 'cursor' || q.name === 'offset')?.name || null;
    const listKey = name.startsWith('list') ? Object.keys(e.example).find(k => Array.isArray(e.example[k])) : null;
    return { key, name, method: e.method.toUpperCase(), path: e.path, params: [...e.path.matchAll(/\{(\w+)\}/g)].map(m => m[1]), query: (e.query || []).map(q => q.name),
      body: ['post', 'put', 'patch'].includes(e.method), fields: Object.keys(e.body || {}), perm: e.perm || null, listKey, paging };
  });
  const twice = ops.find((o, i) => ops.findIndex(x => x.name === o.name) !== i);
  if (twice) throw new Error(`Deux routes pour ${twice.name}`);
  return ops;
}
const about = o => `${o.key}${o.perm ? ` (${o.perm})` : ''}${o.query.length ? `. Filters: ${o.query.join(', ')}` : ''}${o.fields.length ? `. Fields: ${o.fields.join(', ')}` : ''}`;

function javascript(ops) {
  const methods = ops.map(o => {
    const args = [...o.params, ...(o.query.length ? ['query'] : []), ...(o.body ? ['body = {}', 'options'] : [])].join(', ');
    const url = `\`${o.path.replace(/\{(\w+)\}/g, (_, p) => `\${Number(${p})}`)}\``;
    const opt = [o.query.length && 'query', o.body && 'body, ...options', BINARY.has(o.name) && 'binary: true'].filter(Boolean).join(', ');
    return `  /** ${about(o)} */\n  ${o.name}(${args}) { return this.call('${o.method}', ${url.includes('${') ? url : `'${o.path}'`}${opt ? `, { ${opt} }` : ''}); }`;
  }).join('\n');
  const lists = ops.filter(o => o.listKey).map(o => `  ${o.name}: ['${o.listKey}', ${o.paging ? `'${o.paging}'` : 'null'}],`).join('\n');
  return `// Client of the Datick API v3 for JavaScript. Node.js 18 or newer, nothing to install: copy this file.
// Written by scripts/api-kits.js from the routes of the API: do not edit it by hand.
// On a server only: a key in a web page is a key given away.
//
//   import { Datick } from './datick-client.mjs';
//   const datick = new Datick('https://tickets.example.com', process.env.DATICK_KEY);
//   const ticket = await datick.openTicket({ requester: { email: 'client@example.com' }, subject: 'Order 1287', message: 'It has not arrived.' }, { idempotencyKey: 'order-1287' });
//   for await (const t of datick.all('listTickets', { status: 'open' })) console.log(t.id, t.subject);
import { createHmac, timingSafeEqual } from 'node:crypto';

const sleep = seconds => new Promise(resolve => setTimeout(resolve, seconds * 1000));
// What each list answers in, and how it goes on
const LISTS = {
${lists}
};

export class DatickError extends Error {
  constructor(status, message, body) { super(\`Datick answered \${status}: \${message}\`); this.name = 'DatickError'; this.status = status; this.body = body; }
}

export class Datick {
  constructor(url, key, { attempts = 5, timeout = 30 } = {}) {
    this.api = \`\${url.replace(/\\/+$/, '')}/api/v3\`;
    this.key = key;
    this.attempts = attempts;
    this.timeout = timeout;
  }

  /** Any route: call('GET', '/tickets', { query: { status: 'open' } }) */
  async call(method, path, { query, body, idempotencyKey, binary = false } = {}) {
    const search = new URLSearchParams(Object.entries(query || {}).filter(([, v]) => v !== undefined && v !== null)).toString();
    const headers = { Authorization: \`Bearer \${this.key}\` };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (idempotencyKey) headers['Idempotency-Key'] = idempotencyKey;
    // After a network error or a 5xx, nobody knows whether a write was done: it is sent again only when
    // that cannot do it twice (a read, a PUT, or openTicket with its key). A 429 was refused before anything.
    const repeatable = method === 'GET' || method === 'PUT' || (path === '/tickets' && !!idempotencyKey);
    for (let attempt = 1; ; attempt++) {
      const last = attempt >= this.attempts;
      let response;
      try {
        response = await fetch(this.api + path + (search && \`?\${search}\`), { method, headers, body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(this.timeout * 1000) });
        if (response.ok) return binary ? new Uint8Array(await response.arrayBuffer()) : await response.json();
      } catch (error) {
        if (!repeatable || last) throw error;
        await sleep(2 ** (attempt - 1));
        continue;
      }
      const text = await response.text();
      if (last || !(response.status === 429 || (repeatable && [502, 503, 504].includes(response.status)))) {
        let parsed = null;
        try { parsed = JSON.parse(text); } catch { /* not JSON: a proxy answered */ }
        throw new DatickError(response.status, parsed?.error ?? text.slice(0, 300), parsed);
      }
      await sleep(Number(response.headers.get('Retry-After')) || 2 ** (attempt - 1));
    }
  }

  /** Every item of a list, page after page: for await (const t of datick.all('listTickets', { status: 'open' })) */
  async *all(list, query = {}) {
    if (!Object.hasOwn(LISTS, list)) throw new Error(\`Unknown list: \${list}\`);
    const [key, paging] = LISTS[list];
    let next = { ...query };
    for (;;) {
      const page = await this[list](next);
      yield* page[key];
      if (paging === 'cursor' && page.next_cursor) next = { ...next, cursor: page.next_cursor };
      else if (paging === 'offset' && page[key].length && (Number(next.offset) || 0) + page[key].length < page.total) next = { ...next, offset: (Number(next.offset) || 0) + page[key].length };
      else return;
    }
  }

${methods}
}

/** Checks the X-Datick-Signature header of a webhook. body: the raw bytes received, before any parsing. */
export function verifyWebhook(secret, header, body, maxAge = 300) {
  const match = /^t=(\\d{1,12}),v1=([0-9a-f]{64})$/.exec(header || '');
  if (!match) return false;
  const expected = createHmac('sha256', secret).update(\`\${match[1]}.\`).update(body).digest();
  return timingSafeEqual(Buffer.from(match[2], 'hex'), expected) && Math.abs(Date.now() / 1000 - Number(match[1])) <= maxAge;
}
`;
}

function python(ops) {
  const methods = ops.map(o => {
    const params = o.params.map(snake);
    const args = ['self', ...params, ...(o.path === '/tickets' && o.body ? ['idempotency_key=None'] : []), ...(o.query.length ? ['**query'] : o.body ? ['**body'] : [])].join(', ');
    const url = o.params.length ? `f"${o.path.replace(/\{(\w+)\}/g, (_, p) => `{int(${snake(p)})}`)}"` : `"${o.path}"`;
    const opt = [o.query.length && 'query=query', o.body && 'body=body', o.path === '/tickets' && o.body && 'idempotency_key=idempotency_key', BINARY.has(o.name) && 'binary=True'].filter(Boolean).map(x => `, ${x}`).join('');
    return `    def ${snake(o.name)}(${args}):\n        """${about(o)}"""\n        return self.call("${o.method}", ${url}${opt})\n`;
  }).join('\n');
  const lists = ops.filter(o => o.listKey).map(o => `    "${snake(o.name)}": ("${o.listKey}", ${o.paging ? `"${o.paging}"` : 'None'}),`).join('\n');
  return `"""Client of the Datick API v3 for Python 3.8 or newer. Nothing to install: copy this file.
Written by scripts/api-kits.js from the routes of the API: do not edit it by hand.

    from datick_client import Datick
    datick = Datick("https://tickets.example.com", os.environ["DATICK_KEY"])
    ticket = datick.open_ticket(requester={"email": "client@example.com"}, subject="Order 1287",
                                message="It has not arrived.", idempotency_key="order-1287")
    for t in datick.all("list_tickets", status="open"):
        print(t["id"], t["subject"])
"""
import hashlib
import hmac
import json
import re
import time
import urllib.error
import urllib.parse
import urllib.request

# What each list answers in, and how it goes on
LISTS = {
${lists}
}


class DatickError(Exception):
    def __init__(self, status, message, body=None):
        super().__init__(f"Datick answered {status}: {message}")
        self.status = status
        self.body = body


class Datick:
    def __init__(self, url, key, attempts=5, timeout=30):
        self.api = url.rstrip("/") + "/api/v3"
        self.key = key
        self.attempts = attempts
        self.timeout = timeout

    def call(self, method, path, query=None, body=None, idempotency_key=None, binary=False):
        """Any route: call("GET", "/tickets", query={"status": "open"})"""
        search = urllib.parse.urlencode({k: v for k, v in (query or {}).items() if v is not None})
        headers = {"Authorization": f"Bearer {self.key}"}
        data = None
        if body is not None:
            data = json.dumps(body).encode("utf-8")
            headers["Content-Type"] = "application/json"
        if idempotency_key:
            headers["Idempotency-Key"] = idempotency_key
        # After a network error or a 5xx, nobody knows whether a write was done: it is sent again only when
        # that cannot do it twice (a read, a PUT, or open_ticket with its key). A 429 was refused before anything.
        repeatable = method in ("GET", "PUT") or (path == "/tickets" and bool(idempotency_key))
        for attempt in range(1, self.attempts + 1):
            wait = 2 ** (attempt - 1)
            request = urllib.request.Request(self.api + path + (f"?{search}" if search else ""), data=data, headers=headers, method=method)
            try:
                with urllib.request.urlopen(request, timeout=self.timeout) as response:
                    content = response.read()
                    return content if binary else json.loads(content)
            except urllib.error.HTTPError as error:
                text = error.read().decode("utf-8", "replace")
                retry = error.code == 429 or (repeatable and error.code in (502, 503, 504))
                if not retry or attempt == self.attempts:
                    try:
                        parsed = json.loads(text)
                    except ValueError:
                        parsed = None
                    message = parsed.get("error", text) if isinstance(parsed, dict) else text[:300]
                    raise DatickError(error.code, message, parsed) from None
                after = error.headers.get("Retry-After", "")
                wait = int(after) if after.isdigit() else wait
            except (urllib.error.URLError, TimeoutError, ConnectionError):
                if not repeatable or attempt == self.attempts:
                    raise
            time.sleep(wait)

    def all(self, name, **query):
        """Every item of a list, page after page: all("list_tickets", status="open")"""
        key, paging = LISTS[name]
        while True:
            page = getattr(self, name)(**query)
            yield from page[key]
            offset = int(query.get("offset") or 0) + len(page[key])
            if paging == "cursor" and page.get("next_cursor"):
                query["cursor"] = page["next_cursor"]
            elif paging == "offset" and page[key] and offset < page["total"]:
                query["offset"] = offset
            else:
                return

${methods}

def verify_webhook(secret, header, body, max_age=300):
    """Checks the X-Datick-Signature header of a webhook. body: the raw bytes received, before any parsing."""
    match = re.fullmatch(r"t=(\\d{1,12}),v1=([0-9a-f]{64})", header or "", re.ASCII)
    if not match:
        return False
    expected = hmac.new(secret.encode(), match[1].encode() + b"." + body, hashlib.sha256).hexdigest()
    return hmac.compare_digest(expected, match[2]) and abs(time.time() - int(match[1])) <= max_age
`;
}

const files = () => { const ops = operations(); return { 'datick-client.mjs': javascript(ops), 'datick_client.py': python(ops) }; };
if (require.main === module) {
  fs.mkdirSync(DIR, { recursive: true });
  for (const [name, text] of Object.entries(files())) { fs.writeFileSync(path.join(DIR, name), text); console.log(path.relative(process.cwd(), path.join(DIR, name))); }
  process.exit(0);
}
module.exports = { files, operations, DIR };

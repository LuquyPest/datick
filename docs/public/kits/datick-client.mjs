// Client of the Datick API v3 for JavaScript. Node.js 18 or newer, nothing to install: copy this file.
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
  listTickets: ['data', 'cursor'],
  listContacts: ['data', 'cursor'],
  listAssets: ['assets', 'offset'],
  listOrganizations: ['organizations', 'offset'],
  listArticles: ['data', 'cursor'],
  listObjectTypes: ['types', null],
  listObjects: ['objects', 'offset'],
  listProblems: ['problems', 'offset'],
  listChanges: ['changes', 'offset'],
  listLoans: ['loans', null],
  listContracts: ['contracts', 'offset'],
  listHooks: ['hooks', null],
};

export class DatickError extends Error {
  constructor(status, message, body) { super(`Datick answered ${status}: ${message}`); this.name = 'DatickError'; this.status = status; this.body = body; }
}

export class Datick {
  constructor(url, key, { attempts = 5, timeout = 30 } = {}) {
    this.api = `${url.replace(/\/+$/, '')}/api/v3`;
    this.key = key;
    this.attempts = attempts;
    this.timeout = timeout;
  }

  /** Any route: call('GET', '/tickets', { query: { status: 'open' } }) */
  async call(method, path, { query, body, idempotencyKey, binary = false } = {}) {
    const search = new URLSearchParams(Object.entries(query || {}).filter(([, v]) => v !== undefined && v !== null)).toString();
    const headers = { Authorization: `Bearer ${this.key}` };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (idempotencyKey) headers['Idempotency-Key'] = idempotencyKey;
    // After a network error or a 5xx, nobody knows whether a write was done: it is sent again only when
    // that cannot do it twice (a read, a PUT, or openTicket with its key). A 429 was refused before anything.
    const repeatable = method === 'GET' || method === 'PUT' || (path === '/tickets' && !!idempotencyKey);
    for (let attempt = 1; ; attempt++) {
      const last = attempt >= this.attempts;
      let response;
      try {
        response = await fetch(this.api + path + (search && `?${search}`), { method, headers, body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(this.timeout * 1000) });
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
    if (!Object.hasOwn(LISTS, list)) throw new Error(`Unknown list: ${list}`);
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

  /** GET /space */
  getSpace() { return this.call('GET', '/space'); }
  /** GET /tickets (read_tickets). Filters: status, contact_id, limit, cursor */
  listTickets(query) { return this.call('GET', '/tickets', { query }); }
  /** GET /tickets/{id} (read_tickets) */
  getTicket(id) { return this.call('GET', `/tickets/${Number(id)}`); }
  /** GET /tickets/{id}/attachments/{fileId} (read_tickets) */
  downloadAttachment(id, fileId) { return this.call('GET', `/tickets/${Number(id)}/attachments/${Number(fileId)}`, { binary: true }); }
  /** POST /tickets/{id}/close (close_tickets) */
  closeTicket(id, body = {}, options) { return this.call('POST', `/tickets/${Number(id)}/close`, { body, ...options }); }
  /** GET /contacts (read_contacts). Filters: q, limit, cursor */
  listContacts(query) { return this.call('GET', '/contacts', { query }); }
  /** GET /contacts/{id} (read_contacts) */
  getContact(id) { return this.call('GET', `/contacts/${Number(id)}`); }
  /** GET /stats (read_stats) */
  getStats() { return this.call('GET', '/stats'); }
  /** POST /tickets (create_tickets). Fields: requester, type, subject, message, priority, tags, cc, fields, notify */
  openTicket(body = {}, options) { return this.call('POST', '/tickets', { body, ...options }); }
  /** POST /tickets/{id}/reply (reply_tickets). Fields: message, anonymous */
  replyToTicket(id, body = {}, options) { return this.call('POST', `/tickets/${Number(id)}/reply`, { body, ...options }); }
  /** POST /tickets/{id}/notes (reply_tickets). Fields: message */
  addNote(id, body = {}, options) { return this.call('POST', `/tickets/${Number(id)}/notes`, { body, ...options }); }
  /** POST /tickets/{id}/resolve (update_tickets). Fields: solution */
  resolveTicket(id, body = {}, options) { return this.call('POST', `/tickets/${Number(id)}/resolve`, { body, ...options }); }
  /** PATCH /tickets/{id} (update_tickets). Fields: type, priority, stage, team_id, assignees_add, tags_add, fields, cc_add */
  updateTicket(id, body = {}, options) { return this.call('PATCH', `/tickets/${Number(id)}`, { body, ...options }); }
  /** POST /tickets/{id}/links (update_tickets). Fields: ticket_id, relation */
  linkTicket(id, body = {}, options) { return this.call('POST', `/tickets/${Number(id)}/links`, { body, ...options }); }
  /** DELETE /tickets/{id}/links/{other} (update_tickets) */
  unlinkTicket(id, other) { return this.call('DELETE', `/tickets/${Number(id)}/links/${Number(other)}`); }
  /** GET /assets (read_assets). Filters: type, status, serial, q, offset */
  listAssets(query) { return this.call('GET', '/assets', { query }); }
  /** GET /assets/{id} (read_assets) */
  getAsset(id) { return this.call('GET', `/assets/${Number(id)}`); }
  /** PUT /assets (write_assets). Fields: type, name, serial, status, location, organization, fields */
  putAsset(body = {}, options) { return this.call('PUT', '/assets', { body, ...options }); }
  /** GET /organizations (read_contacts). Filters: q, domain, offset */
  listOrganizations(query) { return this.call('GET', '/organizations', { query }); }
  /** GET /organizations/{id} (read_contacts) */
  getOrganization(id) { return this.call('GET', `/organizations/${Number(id)}`); }
  /** POST /organizations (write_contacts). Fields: name, domains, team_id, fields, notes */
  createOrganization(body = {}, options) { return this.call('POST', '/organizations', { body, ...options }); }
  /** PATCH /organizations/{id} (write_contacts). Fields: team_id, fields */
  updateOrganization(id, body = {}, options) { return this.call('PATCH', `/organizations/${Number(id)}`, { body, ...options }); }
  /** POST /contacts (write_contacts). Fields: email, name, organization_id */
  createContact(body = {}, options) { return this.call('POST', '/contacts', { body, ...options }); }
  /** PATCH /contacts/{id} (write_contacts). Fields: name, organization_id */
  updateContact(id, body = {}, options) { return this.call('PATCH', `/contacts/${Number(id)}`, { body, ...options }); }
  /** GET /articles (read_articles). Filters: q, status, visibility, lang, limit, cursor */
  listArticles(query) { return this.call('GET', '/articles', { query }); }
  /** GET /articles/{id} (read_articles) */
  getArticle(id) { return this.call('GET', `/articles/${Number(id)}`); }
  /** POST /articles (write_articles). Fields: title, content, category, visibility, status, lang */
  createArticle(body = {}, options) { return this.call('POST', '/articles', { body, ...options }); }
  /** PATCH /articles/{id} (write_articles). Fields: content */
  updateArticle(id, body = {}, options) { return this.call('PATCH', `/articles/${Number(id)}`, { body, ...options }); }
  /** GET /object-types (read_objects) */
  listObjectTypes() { return this.call('GET', '/object-types'); }
  /** GET /objects (read_objects). Filters: type_id, contact_id, organization_id, ticket_id, offset, q */
  listObjects(query) { return this.call('GET', '/objects', { query }); }
  /** GET /objects/{id} (read_objects) */
  getObject(id) { return this.call('GET', `/objects/${Number(id)}`); }
  /** POST /objects (write_objects). Fields: type_id, name, contact_id, fields */
  createObject(body = {}, options) { return this.call('POST', '/objects', { body, ...options }); }
  /** PATCH /objects/{id} (write_objects). Fields: fields */
  updateObject(id, body = {}, options) { return this.call('PATCH', `/objects/${Number(id)}`, { body, ...options }); }
  /** GET /problems (read_itsm). Filters: status, offset */
  listProblems(query) { return this.call('GET', '/problems', { query }); }
  /** GET /problems/{id} (read_itsm) */
  getProblem(id) { return this.call('GET', `/problems/${Number(id)}`); }
  /** POST /problems (write_itsm). Fields: title, symptoms, team_id */
  createProblem(body = {}, options) { return this.call('POST', '/problems', { body, ...options }); }
  /** PATCH /problems/{id} (write_itsm). Fields: status, workaround */
  updateProblem(id, body = {}, options) { return this.call('PATCH', `/problems/${Number(id)}`, { body, ...options }); }
  /** POST /problems/{id}/tickets (write_itsm). Fields: ticket_id */
  addTicketToProblem(id, body = {}, options) { return this.call('POST', `/problems/${Number(id)}/tickets`, { body, ...options }); }
  /** POST /problems/{id}/resolve (write_itsm). Fields: solution, resolve_tickets */
  resolveProblem(id, body = {}, options) { return this.call('POST', `/problems/${Number(id)}/resolve`, { body, ...options }); }
  /** GET /changes (read_itsm). Filters: status, offset */
  listChanges(query) { return this.call('GET', '/changes', { query }); }
  /** GET /changes/{id} (read_itsm) */
  getChange(id) { return this.call('GET', `/changes/${Number(id)}`); }
  /** POST /changes (write_itsm). Fields: title, risk, starts_at, ends_at, deploy_plan, rollback_plan */
  createChange(body = {}, options) { return this.call('POST', '/changes', { body, ...options }); }
  /** PATCH /changes/{id} (write_itsm). Fields: impact */
  updateChange(id, body = {}, options) { return this.call('PATCH', `/changes/${Number(id)}`, { body, ...options }); }
  /** POST /changes/{id}/status (write_itsm). Fields: status */
  setChangeStatus(id, body = {}, options) { return this.call('POST', `/changes/${Number(id)}/status`, { body, ...options }); }
  /** GET /loans (read_itsm). Filters: view, asset_id */
  listLoans(query) { return this.call('GET', '/loans', { query }); }
  /** POST /loans (write_itsm). Fields: asset_id, contact_id, starts_on, due_on, hand_over, ticket_id */
  createLoan(body = {}, options) { return this.call('POST', '/loans', { body, ...options }); }
  /** POST /loans/{id}/status (write_itsm). Fields: action, maintenance, note */
  setLoanStatus(id, body = {}, options) { return this.call('POST', `/loans/${Number(id)}/status`, { body, ...options }); }
  /** GET /contracts (read_itsm). Filters: organization_id, offset */
  listContracts(query) { return this.call('GET', '/contracts', { query }); }
  /** POST /contracts (write_itsm). Fields: organization_id, name, kind, quota, starts_on, ends_on, auto_renew */
  createContract(body = {}, options) { return this.call('POST', '/contracts', { body, ...options }); }
  /** PATCH /contracts/{id} (write_itsm). Fields: quota */
  updateContract(id, body = {}, options) { return this.call('PATCH', `/contracts/${Number(id)}`, { body, ...options }); }
  /** GET /hooks (manage_hooks) */
  listHooks() { return this.call('GET', '/hooks'); }
  /** POST /hooks (manage_hooks). Fields: event, url */
  subscribe(body = {}, options) { return this.call('POST', '/hooks', { body, ...options }); }
  /** DELETE /hooks/{id} (manage_hooks) */
  unsubscribe(id) { return this.call('DELETE', `/hooks/${Number(id)}`); }
}

/** Checks the X-Datick-Signature header of a webhook. body: the raw bytes received, before any parsing. */
export function verifyWebhook(secret, header, body, maxAge = 300) {
  const match = /^t=(\d{1,12}),v1=([0-9a-f]{64})$/.exec(header || '');
  if (!match) return false;
  const expected = createHmac('sha256', secret).update(`${match[1]}.`).update(body).digest();
  return timingSafeEqual(Buffer.from(match[2], 'hex'), expected) && Math.abs(Date.now() / 1000 - Number(match[1])) <= maxAge;
}

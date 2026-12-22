// Datick for Zapier (Zapier Platform CLI). Install it on your own Zapier account:
//   npm install && npx zapier-platform login && npx zapier-platform register "Datick" && npx zapier-platform push
// Triggers subscribe by themselves through the API v3 (/hooks); actions write through the API v3.
const crypto = require('crypto');

const api = (bundle, path) => `${String(bundle.authData.url).trim().replace(/\/+$/, '')}/api/v3${path}`;
const json = async (z, options) => (await z.request({ headers: { 'Content-Type': 'application/json' }, ...options })).json;

// ── The key of the space, and the address of the instance ──
const authentication = {
  type: 'custom',
  fields: [
    { key: 'url', label: 'Address of your Datick', type: 'string', required: true, placeholder: 'https://tickets.example.com' },
    { key: 'key', label: 'API key', type: 'password', required: true, helpText: 'Datick → API keys. Permissions: read_tickets, manage_hooks, and those of the actions you use.' },
  ],
  test: (z, bundle) => json(z, { url: api(bundle, '/space') }),
  connectionLabel: '{{name}}',
};
const addKey = (request, z, bundle) => {
  if (bundle.authData.key) request.headers.Authorization = `Bearer ${bundle.authData.key}`;
  return request;
};

// ── Triggers ──
const SAMPLE = { id: 87, status: 'open', subject: 'Order 1287 not received', priority: 'normal', type: 'request', created_at: '2026-11-18T09:12:00.000Z', event: 'ticket_open', ticketId: 87 };
// The signature: t=<time>,v1=<HMAC-SHA256 of "<time>.<body>">. Checked when Zapier hands over the secret
// of the subscription; in every case the ticket is read again from Datick, never taken from the call.
function forged(bundle) {
  const secret = bundle.subscribeData && bundle.subscribeData.secret;
  if (!secret) return false;
  const raw = bundle.rawRequest || {};
  const header = Object.entries(raw.headers || {}).find(([k]) => /^(http-)?x-datick-signature$/i.test(k));
  const m = /^t=(\d+),v1=([0-9a-f]{64})$/.exec(header ? header[1] : '');
  if (!m) return true;
  return !crypto.timingSafeEqual(Buffer.from(m[2], 'hex'), crypto.createHmac('sha256', secret).update(`${m[1]}.${raw.content}`).digest());
}
const trigger = (key, noun, label, description) => ({
  key, noun, display: { label, description },
  operation: {
    type: 'hook',
    performSubscribe: (z, bundle) => json(z, { method: 'POST', url: api(bundle, '/hooks'), body: { event: key, url: bundle.targetUrl } }),
    performUnsubscribe: (z, bundle) => json(z, { method: 'DELETE', url: api(bundle, `/hooks/${bundle.subscribeData.id}`) }),
    perform: async (z, bundle) => {
      const { ticketId, timestamp } = bundle.cleanedRequest;
      if (forged(bundle) || !Number.isInteger(ticketId)) return [];
      // A confidential ticket cannot be read: only its number is given
      const response = await z.request({ url: api(bundle, `/tickets/${ticketId}`), skipThrowForStatus: true });
      if (response.status !== 200 && response.status !== 404) throw new Error(`Datick answered ${response.status}`);
      return [{ ...(response.status === 200 ? response.json : {}), id: `${ticketId}-${timestamp}`, ticketId, event: key }];
    },
    performList: async (z, bundle) => (await json(z, { url: api(bundle, '/tickets?limit=3') })).data.map(t => ({ ...t, ticketId: t.id, event: key })),
    sample: SAMPLE,
  },
});

// ── Actions ──
const field = (key, label, more = {}) => ({ key, label, type: 'string', required: false, ...more });
const given = (data, keys) => Object.fromEntries(keys.filter(k => data[k] !== undefined && data[k] !== '').map(k => [k, data[k]]));
const create = (key, noun, label, description, inputFields, perform, sample) => ({ key, noun, display: { label, description }, operation: { inputFields, perform, sample } });

const creates = [
  create('open_ticket', 'Ticket', 'Open a Ticket', 'Opens a ticket on behalf of an e-mail address. Permission: create_tickets.', [
    field('email', 'E-mail of the requester', { required: true }), field('name', 'Name'), field('subject', 'Subject', { required: true }),
    field('message', 'Message', { type: 'text', required: true }), field('priority', 'Priority', { choices: ['low', 'normal', 'urgent'] }),
    field('idempotency_key', 'Unique reference', { helpText: 'The ID of the order, form entry… of the trigger. The same reference within 24 hours gives back the same ticket instead of a second one.' }),
  ], (z, bundle) => {
    const d = bundle.inputData;
    const headers = { 'Content-Type': 'application/json', ...(d.idempotency_key ? { 'Idempotency-Key': String(d.idempotency_key) } : {}) };
    return json(z, { method: 'POST', url: api(bundle, '/tickets'), headers, body: { requester: given(d, ['email', 'name']), ...given(d, ['subject', 'message', 'priority']) } });
  }, SAMPLE),
  create('reply_ticket', 'Reply', 'Reply to a Ticket', 'Sends a reply to the requester. Permission: reply_tickets.', [
    field('id', 'Ticket number', { type: 'integer', required: true }), field('message', 'Message', { type: 'text', required: true }),
  ], (z, bundle) => json(z, { method: 'POST', url: api(bundle, `/tickets/${Number(bundle.inputData.id)}/reply`), body: given(bundle.inputData, ['message']) }), { ok: true, note_id: 4211 }),
  create('add_note', 'Note', 'Add an Internal Note', 'Only the staff sees it. Permission: reply_tickets.', [
    field('id', 'Ticket number', { type: 'integer', required: true }), field('message', 'Note', { type: 'text', required: true }),
  ], (z, bundle) => json(z, { method: 'POST', url: api(bundle, `/tickets/${Number(bundle.inputData.id)}/notes`), body: given(bundle.inputData, ['message']) }), { ok: true, note_id: 4212 }),
  create('create_contact', 'Contact', 'Find or Create a Contact', 'A known address gives back its card. Permission: write_contacts.', [
    field('email', 'E-mail', { required: true }), field('name', 'Name'),
  ], async (z, bundle) => (await json(z, { method: 'POST', url: api(bundle, '/contacts'), body: given(bundle.inputData, ['email', 'name']) })).contact, { id: 7, display_name: 'Camille', email: 'client@example.com' }),
];

const triggers = [
  trigger('ticket_open', 'Ticket', 'New Ticket', 'Triggers when a ticket is opened.'),
  trigger('ticket_close', 'Ticket', 'Closed Ticket', 'Triggers when a ticket is closed.'),
  trigger('ticket_claim', 'Ticket', 'Claimed Ticket', 'Triggers when someone takes a ticket.'),
  trigger('ticket_priority', 'Ticket', 'Changed Priority', 'Triggers when the priority of a ticket changes.'),
];
const byKey = list => Object.fromEntries(list.map(x => [x.key, x]));

module.exports = {
  version: require('./package.json').version,
  platformVersion: require('./package.json').dependencies['zapier-platform-core'],
  authentication,
  beforeRequest: [addKey],
  triggers: byKey(triggers),
  creates: byKey(creates),
};

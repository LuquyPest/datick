import { readFileSync } from 'node:fs';
// Fake API data of the dashboard tests: used by the smoke test (tests/smoke.mjs) and by the
// README screenshots (tests/readme-shots.mjs).
export const now = Date.now(), iso = d => new Date(now - d * 60000).toISOString();
// v22.2: ratings received, the two first wait for someone
const RATINGS = [
  { id: 1, ticketId: 8, rating: 1, comment: 'Trois jours sans nouvelles, puis une réponse d\'une ligne.', at: iso(4300), subject: 'Commande 1287', owner: 'membre1', ticketStatus: 'closed', staff: 'Lina', organization: 'Acme', team: 'Support N2', low: true, state: 'new', assigneeId: null, assignee: null, note: null, doneAt: null, doneBy: null, contactedAt: null, contactedBy: null, rev: 0 },
  { id: 2, ticketId: 12, rating: 2, comment: null, at: iso(2000), subject: 'Accès au salon privé', owner: 'membre2', ticketStatus: 'closed', staff: 'Daryu', organization: null, team: null, low: true, state: 'new', assigneeId: null, assignee: null, note: null, doneAt: null, doneBy: null, contactedAt: null, contactedBy: null, rev: 0 },
  { id: 4, ticketId: 15, rating: 2, comment: 'Mauvais lien envoyé', at: iso(1500), subject: 'Clé de licence', owner: 'membre3', ticketStatus: 'closed', staff: 'Lina', organization: 'Acme', team: null, low: true, state: 'taken', assigneeId: '1', assignee: 'Daryu', note: 'Rappeler lundi', doneAt: null, doneBy: null, contactedAt: null, contactedBy: null, rev: 2 },
  { id: 3, ticketId: 21, rating: 5, comment: 'Parfait, merci !', at: iso(900), subject: 'Facture de mars', owner: 'membre1', ticketStatus: 'closed', staff: 'Daryu', organization: 'Acme', team: 'Facturation', low: false, state: 'new', assigneeId: null, assignee: null, note: null, doneAt: null, doneBy: null, contactedAt: null, contactedBy: null, rev: 0 },
];
const day = n => new Date(now + n * 864e5).toISOString().slice(0, 10); // v22.4: a day, so many days from now
const ticket = (id, o = {}) => ({ id, owner_id: '2000000000000000' + String(id).padStart(2, '0'), owner_tag: 'membre' + id, channel_id: '9' + id, claimed_by: null,
  status: 'open', stage: 'open', stage_changed_at: iso(30 * id), subject: 'Problème de paiement ' + id, priority: id % 3 ? 'normal' : 'urgent',
  last_message_at: iso(10 * id), created_at: iso(60 * id), closed_at: null, assignees: [{ user_id: '1', username: 'Daryu', avatar: null }],
  sla: id % 2 ? { hours: 2, elapsedMinutes: 150, state: 'breached', since: iso(150) } : { hours: 4, elapsedMinutes: 60, state: 'ok', since: iso(60) }, ...o });
export const days = n => Array.from({ length: n }, (_, i) => ({ date: new Date(now - (n - 1 - i) * 864e5).toISOString().slice(0, 10), count: (i * 7) % 5 + 1 }));
// v21.4: the cost of a ticket at a rate, and the figures of a block of a dashboard
const costOf = rate => ({ currency: 'EUR', ticket: { id: 1, subject: 'Problème de paiement 1', status: 'open', team: 'Paiements', createdAt: iso(60) }, fixedCents: 500, totalCents: rate / 2 + 500 + 890,
  time: [{ userId: '1', userTag: 'Daryu', seconds: 1800, rateCents: rate, cents: rate / 2, source: 'user', rates: { user: rate, team: null, space: 4500 }, entries: [{ id: 1, at: iso(50), seconds: 1800, running: false, manual: true, note: 'Appel avec la banque' }] }],
  extras: [{ id: 1, label: 'Remboursement des frais de port', amountCents: 890, by: 'Daryu', createdAt: iso(20) }] });
const boardFigures = w => ({
  count: { kind: 'count', metric: w.metric, count: { open: 27, unassigned: 6, mine: 4, waiting: 5, breached: 2, created: 31, closed: 28 }[w.metric] },
  chart: { kind: 'chart', days: days(w.filters?.days || 30).map(d => ({ day: d.date, created: d.count, closed: Math.max(0, d.count - 1) })) },
  list: { kind: 'list', tickets: [{ id: 1, subject: 'Problème de paiement 1', priority: 'urgent', created_at: iso(60) }, { id: 2, subject: 'Imprimante du 2e étage hors service', priority: 'normal', created_at: iso(3000) }] },
  sla: { kind: 'sla', ttoPct: 92, ttrPct: 81, tickets: 24 }, satisfaction: { kind: 'satisfaction', count: 9, average: 4.6, goodPct: 89, distribution: [0, 0, 1, 2, 6] }, fcr: { kind: 'fcr', pct: 46, first: 13, answered: 28 },
}[w.kind] || { error: 'Bloc inconnu' });
// Form of a service of the catalogue (v14): two steps, a condition, a help text, a colleague
const FORM = [{ key: 'kind', label: 'Matériel', type: 'radio', choices: ['Portable', 'Écran'], required: true, default: '', showIf: null },
  { key: 'model', label: 'Modèle souhaité', type: 'text', choices: [], required: true, default: '', showIf: { key: 'kind', equals: 'Portable' }, help: 'La référence, si tu la connais.' },
  { key: 'opt', label: 'Accessoires', type: 'multi', choices: ['Sac', 'Souris', 'Casque'], required: false, default: '', showIf: { match: 'any', rules: [{ key: 'kind', op: 'is', value: 'Portable' }, { key: 'kind', op: 'empty', value: '' }] } },
  { key: 'end', label: 'Livraison', type: 'step', choices: [], required: false, default: '', showIf: null, help: 'Dernière étape avant l\'envoi.' },
  { key: 'who', label: 'Pour qui', type: 'person', choices: [], required: true, default: '', showIf: null }, { key: 'when', label: 'Pour quand', type: 'date', choices: [], required: false, default: '', showIf: null },
  { key: 'quote', label: 'Devis', type: 'file', choices: [], required: false, default: '', showIf: null }];
const service = (id, o) => ({ id, name: '', icon: '', category: '', description: '', position: id, active: true, fields: [], askMessage: true, organizationIds: [], orgApproval: false, approverId: null, taskTemplateId: null, slaPolicyId: null, delayDays: null, extraTickets: [],
  address: '', addressOpen: false, followLink: false, draft: null, draftAt: null, draftBy: null, publishedAt: iso(50000), template: { subject: null, type: 'request', teamId: null, priority: null }, ...o });
const HARDWARE = service(1, { name: 'Demander du matériel', icon: '💻', category: 'Matériel', description: 'Un poste, un écran, un casque…', fields: FORM, askMessage: false, address: 'materiel', addressOpen: true, followLink: true, taskTemplateId: 1, slaPolicyId: 1, delayDays: 5,
  extraTickets: [{ title: 'Préparer le poste', type: 'request', priority: 'normal', teamId: 1, note: 'Installer la suite bureautique', showIf: { key: 'kind', equals: 'Portable' } }], template: { subject: 'Paiement', type: 'request', teamId: 1, priority: 'urgent' } });
const ARRIVAL = service(3, { name: 'Arrivée d\'un salarié', icon: '👋', category: 'Personnel', description: 'Préparer le poste et les accès.', approverId: '1', taskTemplateId: 1, delayDays: 5, fields: FORM.slice(0, 2) });
const { id: _id, position: _p, active: _a, draft: _d, draftAt: _da, draftBy: _db, publishedAt: _pa, ...ARRIVAL_TEXT } = ARRIVAL;
const CATALOG = [HARDWARE, service(2, { name: 'Signaler une panne', icon: '🛠️', category: 'Incidents', description: 'Quelque chose ne marche plus', template: { subject: null, type: 'incident', teamId: 1, priority: null } }),
  { ...ARRIVAL, draft: { ...ARRIVAL_TEXT, delayDays: 3, fields: FORM.slice(0, 3) }, draftAt: iso(120), draftBy: 'Lina' },
  service(4, { name: 'Demander un accès', icon: '🔑', category: 'Accès', active: false, publishedAt: null, organizationIds: [1] }), service(5, { name: 'Ancien formulaire de contact', category: 'Incidents', active: false })];
// Home page of the member space (v14): one block of each kind
const HOME = { page: { width: 'wide', blocks: [
  { id: 'a', type: 'banner', title: 'Bonjour, comment pouvons-nous t\'aider ?', text: 'Fais une demande, suis tes tickets ou trouve une réponse.', image: null, color: null, align: 'left', size: 'medium', button: 'Faire une demande', to: 'new', half: false },
  { id: 'b', type: 'search', title: '', hint: '', half: false },
  { id: 'c', type: 'services', title: 'Faire une demande', ids: [], columns: 3, grouped: false, other: true, half: false },
  { id: 'd', type: 'tickets', title: 'Mes derniers tickets', count: 5, half: true },
  { id: 'e', type: 'articles', title: 'Réponses fréquentes', category: '', count: 5, half: true },
  { id: 'f', type: 'status', title: 'État des services', half: true },
  { id: 'g', type: 'text', title: 'Horaires', text: 'Du lundi au vendredi, de 9 h à 18 h.', framed: true, half: true },
  { id: 'h', type: 'links', title: 'Liens utiles', columns: 3, half: false, items: [{ icon: '📄', label: 'Conditions de vente', description: 'Le document à jour', to: 'https://example.com/cgv' }, { icon: '🏢', label: 'Mon organisation', description: '', to: 'organization' }, { icon: '🖨️', label: 'Imprimante en panne', description: 'Le formulaire tout de suite', to: 'service:2' }] },
] }, status: { status: 'degraded', components: [{ id: 1, name: 'Site web', status: 'operational' }, { id: 2, name: 'Paiements', status: 'degraded' }], incidents: [{ id: 1, title: 'Paiements par carte ralentis' }] } };

// v15.4: changes around today, two of them at the same time
const inDays = (n, h = 20) => { const d = new Date(); d.setDate(d.getDate() + n); d.setHours(h, 0, 0, 0); return d.toISOString(); };
const CHANGES = [
  { id: 1, title: 'Migration de la base de données', status: 'pending', risk: 'high', startsAt: inDays(1), endsAt: inDays(1, 22), assigneeId: '1', assigneeName: 'Daryu', createdAt: iso(300), approvals: { total: 2, approved: 1 }, awaitsMe: true, conflicts: [2] },
  { id: 2, title: 'Remplacement du pare-feu', status: 'approved', risk: 'medium', startsAt: inDays(1, 21), endsAt: inDays(1, 23), assigneeId: '2', assigneeName: 'Lina', createdAt: iso(900), approvals: { total: 1, approved: 1 }, awaitsMe: false, conflicts: [1] },
  { id: 3, title: 'Nouvelle version du site', status: 'in_progress', risk: 'low', startsAt: inDays(0, 9), endsAt: inDays(0, 18), assigneeId: '2', assigneeName: 'Lina', createdAt: iso(2000), approvals: { total: 1, approved: 1 }, awaitsMe: false, conflicts: [] },
  { id: 4, title: 'Changer le fournisseur d’accès', status: 'draft', risk: 'medium', startsAt: null, endsAt: null, assigneeId: null, assigneeName: null, createdAt: iso(60), approvals: { total: 0, approved: 0 }, awaitsMe: false, conflicts: [] },
  { id: 5, title: 'Mise à jour des postes', status: 'done', risk: 'low', startsAt: inDays(-6), endsAt: inDays(-6, 23), assigneeId: '1', assigneeName: 'Daryu', createdAt: iso(20000), approvals: { total: 1, approved: 1 }, awaitsMe: false, conflicts: [] },
];
// v20.1: two cards of the same person, the look of the member space
const CARD1 = { id: 1, memberId: '200000000000000005', name: 'membre1', email: 'membre1@example.com', kinds: ['discord', 'email'], organizationId: 1, organization: 'Acme', createdAt: iso(90000), notes: true, tickets: 4, open: 1, lastAt: iso(30) };
const CARD2 = { id: 3, memberId: 'mail:0123456789abcdef01234569', name: 'Bruno Lefèvre', email: 'membre1@example.com', kinds: ['email'], organizationId: null, organization: null, createdAt: iso(9000), notes: false, tickets: 1, open: 0, lastAt: iso(8000) };
const LOOK = { name: 'Sunset FA', logo: null, color: '#0f766e', favicon: null }; // what a page opened from a link shows of the space (v22.5)
const BRAND = { spaceName: 'Sunset FA', icon: null, name: null, logo: null, favicon: null, color: '#e67e22', welcome: 'Bienvenue sur le support Sunset, réponse sous 24 h.', links: [{ label: 'Statut du service', url: 'https://status.example.com' }], termsText: null, termsUrl: null, privacyText: null, privacyUrl: 'https://example.com/confidentialite' };

// v22.1: the messages sent. tests/outgoing.json was written by utils/outgoing.js itself, on a made-up space
export const OUTGOING = JSON.parse(readFileSync(new URL('./outgoing.json', import.meta.url), 'utf8'));
export function outgoingSeen(id, { lang = 'fr', draft = {} } = {}) {
  if (OUTGOING.ways[id]) return { ways: OUTGOING.ways[id] };
  const m = OUTGOING.sheets[id], v = { id: 42, subject: 'Commande perdue', guild: 'Serveur Test', days: 7 }, put = s => s.replace(/\{(\w+)\}/g, (x, k) => v[k] ?? x);
  if (!m.parts.length) return { ways: { team: { title: 'Nouveau ticket #42 de Camille', body: 'Commande perdue' } } };
  const text = role => { const p = m.parts.find(x => x.role === role); return put(draft.texts?.[lang]?.[p.key] || p.standard[lang]); };
  const title = text('title'), body = put(draft.subjects?.[draft.subject] || draft.one || text('body')), footer = text('footer');
  return { ways: { discord: { embeds: [{ title, description: body, color: 0x6366f1, author: { name: 'Serveur Test · Ticket #42 — Commande perdue' }, footer: { text: footer } }] },
    email: { subject: '[#42] Commande perdue', html: `<p><strong>${title}</strong></p><p>${body}</p><p>${footer}</p>` }, web: { subject: 'Serveur Test : ticket #42', text: `${title}\n\n${body}` }, messaging: { text: `${title}\n${body}` } } };
}

// v22.3: the shared plannings, counted from today so nothing gets old
// v22.4: the board cut into lines (?rows=), its cells, the next tickets of one (?row=)
const lined = (() => {
  const T = (id, stage, o = {}) => ({ ...ticket(id, { stage, since: iso(60 * 26 * id), ...o }) });
  const two = [{ user_id: '1', username: 'Daryu', avatar: null }, { user_id: '2', username: 'Lina', avatar: null }], lina = [two[1]];
  const cells = [
    { row: '1', column: 'open', total: 12, tickets: [T(1, 'open', { team_id: 1, organization_id: 1, tags: [{ id: 1, name: 'Litige', color: 'rose' }] }), T(2, 'open', { assignees: two })] }, { row: '1', column: 'in_progress', total: 1, tickets: [T(3, 'in_progress')] },
    { row: '2', column: 'open', total: 1, tickets: [T(2, 'open', { assignees: two })] }, { row: '2', column: 'waiting', total: 2, tickets: [T(6, 'waiting', { assignees: lina }), T(7, 'waiting', { assignees: lina })] },
    { row: 'none', column: 's_1', total: 1, tickets: [T(8, 's_1', { assignees: [] })] }];
  return { cells, whole: { group: 'stage', rows: 'assignee', step: 10, total: 16, moreLines: 0, cells, columns: [{ key: 'open', total: 13, limit: 10, all: 13 }, { key: 'waiting', total: 2 }, { key: 'in_progress', total: 1 }, { key: 's_1', total: 1 }],
    lines: [{ key: '1', label: 'Daryu', me: true, total: 13 }, { key: '2', label: 'Lina', total: 3 }, { key: 'none', total: 1 }] } };
})();
const PLANNING = (() => {
  const at = (d, h) => { const x = new Date(); x.setDate(x.getDate() + d); x.setHours(h, 0, 0, 0); return x.toISOString(); };
  const people = [{ id: '2', name: 'Lina', hours: 4, why: null }, { id: '3', name: 'Sam', hours: 12.5, why: null }, { id: '4', name: 'Noé', hours: 0, why: 'absent' }, { id: '5', name: 'Maya', hours: 8, why: 'busy' }];
  const slot = (id, d, h, o = {}) => ({ id, key: `${id}:0`, occurrence: 0, planningId: 1, planning: 'Astreinte', title: 'Astreinte du soir', userId: '1', username: 'Daryu', skillId: null, skill: null, startsAt: at(d, h), endsAt: at(d, h + 4), weekly: false, until: null, version: 1, ...o });
  const rep = slot(1, 1, 18, { weekly: true, occurrence: 3, key: '1:3', version: 4 });
  const issue = (kind, s, o = {}) => ({ id: `${kind}:${s.key}`, kind, planningId: 1, planning: 'Astreinte', slot: s, people, ...o });
  const items = [issue('open', slot(11, 1, 8, { userId: null, username: null })), issue('absent', rep, { away: { startsAt: at(0, 0), endsAt: at(4, 0) } }), issue('overlap', slot(12, 2, 9), { other: { key: '20:0', title: 'Accueil du matin', planning: 'Accueil du siège', startsAt: at(2, 8), endsAt: at(2, 12) } }),
    issue('skill', slot(13, 3, 18, { skillId: 1, skill: 'Réseau' })), issue('uncovered', { startsAt: at(4, 14), endsAt: at(4, 18), title: 'Astreinte', skillId: null }), issue('overload', slot(14, 5, 8), { hours: 44.5, max: 40 }), issue('gone', slot(15, 6, 18, { userId: '9', username: 'Ancien' }))];
  const planning = { id: 1, name: 'Astreinte', description: 'Soirs et week-ends', userIds: ['1', '2', '3', '4', '5'], teamIds: [1], cover: 'calendar', calendarId: 1, maxHours: 40, version: 3 };
  const week = { id: 1, name: 'Semaine normale', version: 2, updatedAt: at(-3, 9), slots: [0, 1, 2, 3, 4].map(day => ({ day, start: '18:00', end: '22:00', title: 'Astreinte du soir', userId: day % 2 ? '2' : '1', skillId: null })).concat({ day: 5, start: '20:00', end: '08:00', title: 'Astreinte de nuit', userId: null, skillId: null }) };
  return {
    people,
    attention: { days: 14, plannings: 2, total: items.length, counts: Object.fromEntries(items.map(i => [i.kind, 1])), byPlanning: { 1: items.length }, items },
    record: { planning, people: [{ id: '1', name: 'Daryu' }, ...people.map(p => ({ id: p.id, name: p.name }))], teams: [{ id: 1, name: 'Niveau 1' }], upcoming: [items[0].slot, rep, items[2].slot, items[3].slot], repeated: [{ ...rep, until: at(60, 12).slice(0, 10), exceptions: [{ occurrence: 5, skipped: true, at: at(15, 18), startsAt: null, endsAt: null, username: null, userId: null }, { occurrence: 6, skipped: false, at: at(22, 18), startsAt: at(23, 19), endsAt: at(23, 22), username: 'Lina', userId: '2' }] }],
      weeks: [week], calendars: [{ id: 1, name: 'Bureau' }], covers: { id: 1, name: 'Bureau' }, canManage: true },
    history: { more: false, items: [
      { id: 9, kind: 'week_apply', detail: { name: 'Semaine normale', n: 12, from: at(7, 0).slice(0, 10), to: at(20, 0).slice(0, 10), batch: 'a1b2c3d4e5f6a7b8c9' }, by: 'Daryu', at: at(-1, 9), left: 11 },
      { id: 8, kind: 'slot_edit', detail: { title: 'Astreinte du soir', at: at(23, 19), end: at(23, 22), who: 'Lina', weekly: true, scope: 'one', was: { title: 'Astreinte du soir', at: at(22, 18), end: at(22, 22), who: 'Daryu', weekly: true } }, by: 'Lina', at: at(-2, 10) },
      { id: 7, kind: 'slot_skip', detail: { title: 'Astreinte du soir', at: at(15, 18), end: at(15, 22), who: 'Daryu', weekly: true, scope: 'one' }, by: 'Daryu', at: at(-3, 11) },
      { id: 6, kind: 'planning_edit', detail: { name: 'Astreinte', was: 'Astreintes' }, by: 'Daryu', at: at(-4, 11) }] },
    preview: { count: 2, already: 1, signature: 'abc', tz: 'Europe/Paris', items: [{ title: 'Astreinte du soir', userId: '1', skillId: null, startsAt: at(7, 18), endsAt: at(7, 22), already: true, username: 'Daryu' }, { title: 'Astreinte du soir', userId: '2', skillId: null, startsAt: at(8, 18), endsAt: at(8, 22), already: false, username: 'Lina', why: 'overload' }, { title: 'Astreinte de nuit', userId: null, skillId: null, startsAt: at(9, 20), endsAt: at(10, 8), already: false, username: null, why: null }] },
  };
})();
export const MOCK = {
  '/api/outgoing': OUTGOING.list,
  ...Object.fromEntries(Object.entries(OUTGOING.sheets).flatMap(([id, m]) => [[`/api/outgoing/${id}`, m], [`/api/outgoing/${id}/preview`, q => outgoingSeen(id, q.postDataJSON?.() || {})]])),
  '/api/eco-watch': {
    lastPollAt: iso(1), lastError: null, defaultChannelId: null, canManage: true, maxAlerts: 25, ranges: { kimsufi: 'Kimsufi' },
    datacenters: [{ code: 'gra', label: '🇫🇷 Gravelines' }],
    servers: [{ planCode: '24ska01', name: 'KS-A | Intel i7-6700k', range: 'kimsufi', price: 4.99, cpu: 'Intel i7-6700k', memory: '64 Go', available: true, priceTax: 5.99, setup: 4.99, price12: 4.74, price24: 4.49, cores: 4, threads: 8, frequency: 4, boost: 4.2, cpuScore: 8000, frame: 'OVH 1U', dualPower: false, sla: 99.9, antiDdos: 'standard', releaseYear: '2024', usages: ['gaming'], url: 'https://eco.ovhcloud.com/fr/kimsufi/ks-le-1/', productPage: true,
      options: { memory: [{ code: 'm', label: '64 Go DDR4 2133 MHz non ECC', price: 0, default: true }], storage: [{ code: 's', label: '2×480 Go SSD SATA · Soft RAID', price: 0, default: true }] },
      variants: [{ memoryLabel: '64 Go DDR4', storageLabel: '2×480 Go SSD', price: 4.99, datacenters: [{ datacenter: 'gra', availability: '1H-low', available: true }] }], datacenters: [{ datacenter: 'gra', available: true }] }],
    alerts: [{ id: 1, userId: '1', username: 'Daryu', label: '', planCodes: ['24ska01'], datacenters: ['gra'], maxPrice: 10, channelId: '900000000000000001', enabled: true, notifications: 0 }],
  },
  '/api/auth/me': { id: '1', username: 'Daryu', avatar: null, role: 'fondateur', guildId: '1', guildName: 'Sunset FA', permissions: [], isOwner: true, discord: true, ecoWatch: true, objects: true, telephony: true, liveChat: true, offlineReading: true },
  '/api/instance/info': { name: 'Datick', avatar: null, demo: true, privacyUrl: null, contactEmail: 'contact@example.com', discordLogin: true, providers: [{ id: 'google', label: 'Google' }] },
  '/api/catalog': { forms: { base: 'https://tickets.example.com/formulaire/123456789012345678/', mail: false }, services: CATALOG },
  // v19.2: what the services receive, and what waits for someone
  '/api/catalog/overview': { portal: true, services: [
    { id: 1, total: 58, month: 12, before: 9, open: 5, untaken: 2, asked: 0, lastAt: iso(45), hours: 6.4, rating: 4.6, problems: ['mail'] },
    { id: 2, total: 131, month: 21, before: 30, open: 3, untaken: 0, asked: 0, lastAt: iso(200), hours: 3.1, rating: 4.2, problems: [] },
    { id: 3, total: 7, month: 2, before: 2, open: 1, untaken: 0, asked: 1, lastAt: iso(900), hours: 71, rating: null, problems: [] },
    { id: 4, total: 0, month: 0, before: 0, open: 0, untaken: 0, asked: 0, lastAt: null, hours: null, rating: null, problems: [] },
    { id: 5, total: 14, month: 0, before: 1, open: 0, untaken: 0, asked: 0, lastAt: iso(60000), hours: 20, rating: 3.8, problems: [] }] },
  '/api/catalog/requests': { total: 4, rows: [
    { id: 87, subject: 'Matériel', requester: 'Camille Martin', service: { id: 1, name: 'Demander du matériel', icon: '💻' }, people: null, createdAt: iso(45), closedAt: null, state: 'untaken' },
    { id: 85, subject: 'Arrivée d\'un salarié', requester: 'Bruno Petit', service: { id: 3, name: 'Arrivée d\'un salarié', icon: '👋' }, people: null, createdAt: iso(900), closedAt: null, state: 'asked' },
    { id: 84, subject: 'Panne de l\'imprimante du deuxième étage', requester: 'Lina', service: { id: 2, name: 'Signaler une panne', icon: '🛠️' }, people: 'Daryu', createdAt: iso(1500), closedAt: null, state: 'taken' },
    { id: 71, subject: 'Matériel', requester: 'Sacha Blanc', service: null, people: 'Daryu', createdAt: iso(9000), closedAt: iso(7000), state: 'closed' }] },
  '/api/catalog/1/versions': { versions: [{ id: 3, by: 'Daryu', at: iso(1440), service: CATALOG[0] }, { id: 2, by: 'Lina', at: iso(9000), service: { ...CATALOG[0], description: 'Un poste', fields: FORM.slice(0, 2) } }, { id: 1, by: null, at: iso(40000), service: { ...CATALOG[0], name: 'Matériel', fields: [] } }] },
  '/api/form/123456789012345678/arrivee': { t: 'x.y', upload: { enabled: true, maxMb: 10, maxFiles: 5 }, space: { id: '123456789012345678', name: 'Sunset Shop', color: '#0f766e', welcome: 'Une question ? Écris-nous.', links: [{ label: 'Boutique', url: 'https://example.com' }] },
    service: { id: 3, name: 'Arrivée d\'un salarié', icon: '👋', description: 'Dis-nous qui arrive et ce qu\'il lui faut.', askMessage: true, delayDays: 5, approval: 'service', fields: FORM.filter(f => f.key !== 'who') } },
  '/api/form/123456789012345678/interne': { signIn: true, serviceId: 1 },
  '/api/member/guilds/123456789012345678/element/AbCdEfGh23456789': { element: { name: 'IMP-2E', typeName: 'Imprimante', typeIcon: '🖨️' } },
  '/api/member/guilds/123456789012345678/catalog': { people: [{ id: 3, name: 'Bruno Petit' }, { id: 4, name: 'Camille Martin' }], services: [{ id: 1, name: 'Demander du matériel', icon: '💻', category: 'Matériel', description: 'Un poste, un écran, un casque…', fields: FORM, askMessage: false, delayDays: 5, approval: 'org' }, { id: 2, name: 'Signaler une panne', icon: '🛠️', category: 'Incidents', description: 'Quelque chose ne marche plus', fields: [] }] },
  '/api/recurring': { recurring: [{ id: 1, name: 'Contrôle des sauvegardes', subject: null, content: 'Vérifier les sauvegardes de la nuit.', frequency: 'weekly', time: '09:00', weekday: 1, monthday: 1,
    timezone: 'Europe/Paris', serviceId: null, type: 'request', priority: 'normal', teamId: 1, skipIfOpen: true, active: true, nextRunAt: new Date(Date.now() + 86400000).toISOString(), lastRunAt: null, lastTicketId: null }] },
  '/api/organizations': [
    { id: 1, name: 'Acme', portalVisibility: 'manager', parentId: null, teamId: 1, managerId: '1', calendarId: 1, domains: ['acme.example'], fields: { Contrat: 'Support Or' }, notes: 'Client depuis 2024', contacts: 12, openTickets: 3 },
    { id: 2, name: 'Acme Lyon', parentId: 1, teamId: null, managerId: null, calendarId: null, domains: [], fields: {}, notes: '', contacts: 2, openTickets: 1 },
    { id: 3, name: 'Globex', parentId: null, teamId: null, managerId: null, calendarId: null, domains: ['globex.example'], fields: {}, notes: '', contacts: 5, openTickets: 0 }],
  '/api/organizations/1/activity': [{ id: 2, actor: 'Daryu', action: 'organization_save', label: 'Organisation enregistrée', at: iso(90) }],
  '/api/organizations/1/contracts': { contracts: [{ id: 1, organizationId: 1, name: 'Support Or 2027', kind: 'hours', quota: 1200, startsOn: '2026-01-01', endsOn: '2026-12-31', slaPolicyId: 1, calendarId: 1, alertPercent: 80, alertDays: 30, autoRenew: true, renewalOf: null, notes: '', state: 'active', used: 450, remaining: 750, percent: 38 }], active: null },
  '/api/organizations/1/portal': { portal: { name: 'Acme Support', logo: null, favicon: null, color: '#0b5394', welcome: null, links: [{ label: 'Intranet Acme', url: 'https://intranet.acme.example' }], termsText: null, termsUrl: 'https://acme.example/cgu', privacyText: null, privacyUrl: null }, under: BRAND },
  '/api/organizations/1/contacts': [{ id: 1, display_name: 'Paul Martin', email: 'paul@acme.example', org_manual: 0, org_portal_manager: 1, org_admin: 0, identity: 'mail:000000000000000000000001' }, { id: 4, display_name: 'Julie Petit', email: 'julie@acme.example', org_manual: 1, org_portal_manager: 0, org_admin: 1, identity: 'mail:000000000000000000000002' }],
  // v20.1: an organisation at a glance, what a domain changes, the clients overview
  '/api/organizations/1/overview': { figures: { open: 3, late: 1, month: 8, before: 5, hours: 6.5, rating: 4.4, ratings: 9 }, unread: false,
    tickets: [{ id: 1, subject: 'Imprimante du 2e étage', priority: 'urgent', by: 'Bruno', createdAt: iso(300), lastAt: iso(45), resolved: false }, { id: 9, subject: 'Nouveau poste pour Lina', priority: 'normal', by: 'Paul Martin', createdAt: iso(900), lastAt: iso(200), resolved: false }],
    people: [{ id: 1, name: 'Paul Martin', email: 'paul@acme.example', identity: 'mail:000000000000000000000001', manager: true, admin: false }, { id: 4, name: 'Julie Petit', email: 'julie@acme.example', identity: 'mail:000000000000000000000002', manager: false, admin: true }],
    contract: { id: 1, name: 'Support Or 2027', kind: 'hours', quota: 1200, used: 1020, percent: 85, endsOn: '2099-12-31', inherited: false } },
  '/api/organizations/1/domain-effect': { domains: ['acme.example', 'acme.test'], join: 4, moved: 1, leave: 0, publicOnes: [], taken: [] },
  '/api/organizations/0/domain-effect': { domains: ['gmail.com'], join: 6, moved: 0, leave: 0, publicOnes: ['gmail.com'], taken: [{ domain: 'globex.example', organization: 'Globex' }] },
  '/api/clients': { figures: { contacts: 214, loose: 31, organizations: 3, open: 18 },
    duplicates: [{ why: 'email', a: { ...CARD1, id: 1 }, b: CARD2 }, { why: 'name', a: { ...CARD2, id: 6, memberId: '200000000000000016', name: 'Paul Martin', email: null }, b: { ...CARD2, id: 7, memberId: '200000000000000017', name: 'Paul Martin', email: 'paul@acme.example' } }],
    apart: [{ a: { id: 8, memberId: '200000000000000018', name: 'Marie Durand' }, b: { id: 9, memberId: '200000000000000019', name: 'Marie Durand' }, by: 'Daryu', at: iso(4000) }],
    organizations: { unmanaged: [{ id: 2, name: 'Acme Lyon', contacts: 2, open: 1, gone: false }, { id: 3, name: 'Globex', contacts: 5, open: 0, gone: true }], unread: [{ id: 1, name: 'Acme', contacts: 12, open: 3 }], empty: [],
      domains: [{ domain: 'initech.example', contacts: 4, example: 'Nadia Benali' }], contracts: [{ id: 1, organizationId: 1, organization: 'Acme', name: 'Support Or 2027', percent: 85, days: 12, endsOn: '2027-01-04' }] },
    recent: [{ id: 5, actor: 'Daryu', action: 'contact_merge', label: 'Contacts fusionnés', at: iso(80), name: 'membre1', href: '/profils/200000000000000005' }, { id: 4, actor: 'Collègue', action: 'organization_save', label: 'Organisation enregistrée', at: iso(400), name: 'Acme', href: '/organisations/1' }] },
  '/api/clients/duplicates/1': { duplicates: [{ why: 'email', a: { ...CARD1, id: 1 }, b: CARD2 }] },
  '/api/profiles/200000000000000005/portal': { portal: true, blocked: false, organization: { id: 1, name: 'Acme', visibility: 'manager' }, ways: [
    { way: 'discord', label: 'membre1', signIn: null, opens: 'onServer', open: 1, tickets: 4, reply: 1, confirm: 0, orgTickets: 0, readsOrg: false, admin: false, home: 'space' },
    { way: 'email', label: 'membre1@example.com', signIn: 'mailOff', opens: null, open: 0, tickets: 1, reply: 0, confirm: 0, orgTickets: 11, readsOrg: true, admin: true, home: 'organization' }] },
  '/api/portal-home/overview': { enabled: true, url: 'https://ticket.example.com/espace', emailOpen: true, discord: true, mail: false, color: '#e67e22', logo: false, legal: false, home: { online: false, at: iso(60), by: 'Daryu' }, brand: BRAND,
    organizations: [{ id: 1, name: 'Acme', visibility: 'manager', managers: 0, admins: 1, branded: true, home: { online: true, at: iso(60), by: 'Daryu' } }, { id: 2, name: 'Acme Lyon', visibility: 'all', managers: 0, admins: 0, branded: false, home: null }] },
  '/api/chat': { slack: { configured: true, active: true, hasSecret: true, actionUrl: 'https://ticket.example.com/api/chat/slack/actions/1' }, teams: { configured: false, active: false, hasSecret: false } },
  '/api/notifications': { events: [], recipients: [], channels: [], rules: [
    { id: 1, event: 'member_reply', recipients: ['followers'], channels: ['dashboard'], emails: [], imposed: false, active: true },
    { id: 2, event: 'assigned', recipients: ['assignee'], channels: ['dashboard', 'discord'], emails: [], imposed: false, active: true },
    { id: 3, event: 'sla_breached', recipients: ['team', 'emails'], channels: ['dashboard', 'email'], emails: ['astreinte@example.com'], imposed: true, active: true }] },
  '/api/notifications/templates': { templates: [
    { key: 'closed.body', variables: [], texts: { fr: { default: 'Merci de nous avoir contactés. Ton ticket a été traité et fermé.', custom: 'Merci ! Ton ticket est fermé ; tu peux répondre pour le rouvrir.' }, en: { default: 'Thank you for contacting us.', custom: null }, es: { default: 'Gracias.', custom: null }, de: { default: 'Danke.', custom: null }, it: { default: 'Grazie.', custom: null }, pt: { default: 'Obrigado.', custom: null } } },
    { key: 'closed.title', variables: ['id'], texts: { fr: { default: 'Ticket #{id} fermé', custom: null }, en: { default: 'Ticket #{id} closed', custom: null }, es: { default: 'x', custom: null }, de: { default: 'x', custom: null }, it: { default: 'x', custom: null }, pt: { default: 'x', custom: null } } }] },
  '/api/notifications/prefs': { prefs: { member_reply: { dashboard: false } }, events: [], channels: [], rules: [
    { id: 1, event: 'member_reply', recipients: ['followers'], channels: ['dashboard'], emails: [], imposed: false, active: true },
    { id: 3, event: 'sla_breached', recipients: ['team'], channels: ['dashboard', 'email'], emails: [], imposed: true, active: true }] },
  '/api/rules': { simple: 1, rules: [{ id: 1, name: 'Clients VIP', position: 1, active: true, origin: null, triggers: ['created', 'member_reply'], match: 'all', stop: true,
    conditions: [{ field: 'channel', not: false, values: ['email'] }, { field: 'requester', not: false, values: ['@vip.test'] }, { match: 'any', conditions: [{ field: 'text', not: false, values: ['urgent, en panne'] }, { field: 'tag', not: false, values: [1] }] }],
    actions: [{ type: 'priority', value: 'urgent' }, { type: 'tagAdd', value: 1 }, { type: 'note', value: 'Client VIP : traiter avant midi' }, { type: 'notify', value: ['1'] }],
    // v12 (ROADMAP 2.5): a group of conditions, SINON, a limit, the runs
    elseActions: [{ type: 'note', value: 'Pas VIP : file habituelle' }], maxRuns: 3, stats: { runs: 12, tickets: 5, lastRunAt: '2026-12-01T10:00:00Z' }, hookUrl: null },
    { id: 3, name: 'Alerte supervision', position: 3, active: true, origin: null, triggers: ['webhook'], match: 'all', stop: false, conditions: [], actions: [{ type: 'priority', value: 'urgent' }, { type: 'sideMail', value: { address: 'astreinte@hebergeur.example', copies: ['noc@hebergeur.example'], subject: 'Alerte #{id}', text: 'Bonjour, une alerte vient d\'arriver.' } }], elseActions: [], maxRuns: null,
      stats: { runs: 7, tickets: 7, lastRunAt: '2026-12-21T08:00:00Z' }, failures: 2, lastFailure: { action: 'sideMail', ticketId: 1, reason: null, at: '2026-12-21T08:00:00Z' }, hookUrl: '/api/rule-hooks/123456789012345678/3/0123456789abcdef0123456789abcdef0123456789abcdef' },
    // v14.7: steps that wait, and in parallel
    { id: 4, name: 'Arrivée d\'un salarié', position: 4, active: true, origin: null, triggers: ['created'], match: 'all', stop: false, conditions: [], elseActions: [], running: 2, stats: { runs: 4, tickets: 4, lastRunAt: '2026-12-20T10:00:00Z' }, hookUrl: null,
      actions: [{ type: 'parallel', value: { branches: [
        { name: 'Matériel', actions: [{ type: 'approval', value: { approverId: '1', reason: 'Achat d\'un poste' } }, { type: 'wait', value: { for: 'approval', minutes: 2880, businessHours: true, then: 'stop' } }] },
        { name: 'Accès', actions: [{ type: 'tasks', value: 1 }, { type: 'wait', value: { for: 'tasks', minutes: null, businessHours: false, then: 'continue' } }] }] } },
      { type: 'wait', value: { for: 'delay', minutes: 1440, businessHours: false, then: 'continue' } }, { type: 'reply', value: 'Tout est prêt pour son arrivée.' }] },
    { id: 2, name: 'Relance du demandeur', position: 2, active: true, origin: null, triggers: ['time'], timer: { basis: 'last_staff', minutes: 2880, direction: 'after', businessHours: true }, match: 'all', stop: false,
      conditions: [{ field: 'stage', not: false, values: ['waiting'] }], actions: [{ type: 'reply', value: 'Bonjour, as-tu pu essayer notre solution ?' }],
      // v16.0: a draft beside the rule that goes on
      draft: { name: 'Relance du demandeur', triggers: ['time'], timer: { basis: 'last_staff', minutes: 1440, direction: 'after', businessHours: true }, match: 'all', stop: false, conditions: [{ field: 'stage', not: false, values: ['waiting'] }], actions: [{ type: 'reply', value: 'Bonjour, as-tu pu essayer notre solution ?' }], elseActions: [], maxRuns: null } }] },
  // v18.3: what they did
  '/api/automations/runs': { total: 8, rows: [
    ['rule', 1, 'Clients VIP', 'done', '2026-12-23T10:00:00Z', 1, 'Imprimante en panne', { trigger: 'created', branch: 'then', done: ['priority', 'tagAdd', 'note', 'notify'], failed: [] }],
    ['subjects', 7, 'Mots-clés : imprimante', 'done', '2026-12-23T09:42:00Z', 2, 'Accès au VPN', { trigger: 'created', branch: 'then', done: ['priority'], failed: [] }],
    ['rule', 1, 'Clients VIP', 'skipped', '2026-12-23T09:15:00Z', 3, 'Question de facture', { trigger: 'created', why: 'conditions', unmet: ['requester', 'text'] }],
    ['resolved', null, null, 'done', '2026-12-23T06:00:00Z', 4, 'Mot de passe oublié', { done: ['close'] }],
    ['sla', 1, 'Incidents urgents', 'done', '2026-12-22T16:20:00Z', 5, 'Serveur lent', { objective: 'ttr', percent: 80, done: ['notify'] }],
    ['rule', 3, 'Alerte supervision', 'failed', '2026-12-21T08:00:00Z', 6, 'Disque plein', { trigger: 'webhook', branch: 'then', done: ['priority'], failed: [{ action: 'sideMail', step: 'actions:1', reason: null }] }],
    ['rule', 4, 'Arrivée d\'un salarié', 'waiting', '2026-12-20T10:00:00Z', 7, 'Arrivée de Léa', { trigger: 'created', branch: 'then', done: ['approval', 'tasks'], failed: [] }],
    ['rule', 4, 'Arrivée d\'un salarié', 'stopped', '2026-12-19T10:00:00Z', 8, 'Arrivée de Tom', { trigger: 'created', branch: 'then', done: ['approval'], failed: [], reason: 'validation refusée ou annulée' }],
  ].map(([kind, refId, name, result, at, ticketId, subject, detail], i) => ({ id: 100 - i, kind, refId, name, result, at, ticketId, subject, detail, href: kind === 'rule' ? `/reglages/regles/${refId}` : null })) },
  // v18.0: everything the space does on its own
  // v20.3: the connections, their exchanges, and the pages where they are set
  '/api/integrations': { integrations: [
    { id: 'email', kind: 'email', group: 'requesters', name: null, state: 'watch', at: iso(2), okAt: iso(2), week: 214, failed: 0, problem: null, note: { code: 'quarantine', n: 3 }, href: '/reglages/integrations' },
    { id: 'whatsapp', kind: 'whatsapp', group: 'requesters', name: null, state: 'ok', at: iso(40), okAt: iso(40), week: 31, failed: 0, problem: null, note: null, href: '/reglages/canaux?branchement=whatsapp' },
    { id: 'messenger', kind: 'messenger', group: 'requesters', name: null, state: 'waiting', at: null, okAt: null, week: 0, failed: 0, problem: null, note: null, href: '/reglages/canaux?branchement=messenger' },
    { id: 'instagram', kind: 'instagram', group: 'requesters', name: null, state: 'off', at: null, okAt: null, week: 0, failed: 0, problem: null, note: null, href: '/reglages/canaux?branchement=instagram' },
    { id: 'telegram', kind: 'telegram', group: 'requesters', name: null, state: 'failed', at: iso(12), okAt: iso(3000), week: 9, failed: 4, problem: { reason: 'auth', at: iso(12) }, note: null, href: '/reglages/canaux?branchement=telegram' },
    { id: 'sms', kind: 'sms', group: 'requesters', name: null, state: 'off', at: null, okAt: null, week: 0, failed: 0, problem: null, note: null, href: '/reglages/canaux?branchement=sms' },
    { id: 'phone', kind: 'phone', group: 'requesters', name: null, state: 'ok', at: iso(5), okAt: iso(5), week: 18, failed: 0, problem: null, note: null, href: '/reglages/telephonie' },
    { id: 'widget', kind: 'widget', group: 'requesters', name: null, state: 'ok', at: iso(90), okAt: iso(90), week: 6, failed: 0, problem: null, note: null, href: '/reglages/widget' },
    { id: 'slack', kind: 'slack', group: 'team', name: null, state: 'ok', at: iso(20), okAt: iso(20), week: 52, failed: 0, problem: null, note: null, href: '/reglages/messageries?branchement=slack' },
    { id: 'teams', kind: 'teams', group: 'team', name: null, state: 'off', at: null, okAt: null, week: 0, failed: 0, problem: null, note: null, href: '/reglages/messageries?branchement=teams' },
    { id: 'github', kind: 'github', group: 'team', name: null, state: 'ok', at: iso(300), okAt: iso(300), week: 3, failed: 0, problem: null, note: null, href: '/reglages/outils?branchement=github' },
    { id: 'gitlab', kind: 'gitlab', group: 'team', name: null, state: 'off', at: null, okAt: null, week: 0, failed: 0, problem: null, note: null, href: '/reglages/outils?branchement=gitlab' },
    { id: 'jira', kind: 'jira', group: 'team', name: null, state: 'paused', at: null, okAt: null, week: 0, failed: 0, problem: null, note: null, href: '/reglages/outils?branchement=jira' },
    { id: 'crm', kind: 'crm', group: 'team', name: null, state: 'ok', at: iso(600), okAt: iso(600), week: 40, failed: 1, problem: null, note: null, href: '/reglages/outils?branchement=crm' },
    { id: 'monitoring:3', kind: 'monitoring', group: 'data', name: 'Prometheus production', state: 'watch', at: iso(30), okAt: iso(700), week: 12, failed: 1, problem: { reason: 'format', at: iso(30) }, note: null, href: '/reglages/supervision?branchement=3' },
    { id: 'webhook', kind: 'webhook', group: 'data', name: null, state: 'failed', at: iso(6), okAt: iso(900), week: 25, failed: 10, problem: { reason: 'stopped', at: null }, note: null, href: '/reglages/extensions?branchement=webhook' },
    { id: 'extension:1', kind: 'extension', group: 'data', name: 'Météo des sites', state: 'ok', at: iso(50), okAt: iso(50), week: 25, failed: 0, problem: null, note: null, href: '/reglages/extensions?branchement=1' },
    { id: 'api', kind: 'api', group: 'data', name: null, state: 'watch', at: iso(1), okAt: iso(1), week: 0, failed: 0, problem: null, note: { code: 'keys', n: 1 }, href: '/reglages/api', count: 3 },
  ] },
  '/api/integrations/exchanges': { total: 6, rows: [
    { id: 'x9', connector: 'telegram', refId: null, name: null, direction: 'out', what: 'message', label: null, result: 'failed', times: 4, at: iso(12), ticketId: null, reason: 'auth' },
    { id: 'mail7', connector: 'email', refId: null, name: null, direction: 'out', what: 'message', label: null, result: 'waiting', times: 2, at: iso(14), ticketId: 1, reason: 'unreachable' },
    { id: 'call3', connector: 'phone', refId: null, name: null, direction: 'in', what: 'call', label: 'missed', result: 'ok', times: 1, at: iso(20), ticketId: 1, reason: null },
    { id: 'x8', connector: 'monitoring', refId: 3, name: 'Prometheus production', direction: 'in', what: 'alert', label: null, result: 'refused', times: 1, at: iso(30), ticketId: null, reason: 'format' },
    { id: 'hook5', connector: 'webhook', refId: null, name: null, direction: 'out', what: 'event', label: 'ticket_open', result: 'failed', times: 9, at: iso(40), ticketId: 1, reason: 'server' },
    { id: 'x7', connector: 'slack', refId: null, name: null, direction: 'in', what: 'action', label: null, result: 'ok', times: 1, at: iso(44), ticketId: 1, reason: null },
  ] },
  '/api/monitoring-sources': { kinds: { alertmanager: 'Prometheus Alertmanager', grafana: 'Grafana', uptimekuma: 'Uptime Kuma', zabbix: 'Zabbix', generic: 'Générique (JSON)' }, sources: [
    { id: 3, name: 'Prometheus production', kind: 'alertmanager', subject: '', teamId: null, priority: 'urgent', autoClose: true, active: true, url: 'https://ticket.example.com/api/monitoring/1/3/exemple', lastAt: iso(30) } ] },
  '/api/dev-integrations': { github: { enabled: true, hasToken: true, repo: 'exemple/site', baseUrl: '', project: '', email: '', issueType: '', webhookUrl: 'https://ticket.example.com/api/dev-hooks/1/github/exemple' },
    gitlab: { enabled: false, hasToken: false, repo: '', baseUrl: '', project: '', email: '', issueType: '', webhookUrl: null }, jira: { enabled: false, hasToken: true, repo: '', baseUrl: 'https://exemple.atlassian.net', project: 'SUP', email: 'support@example.com', issueType: 'Task', webhookUrl: 'https://ticket.example.com/api/dev-hooks/1/jira/exemple' } },
  '/api/crm/settings': { provider: 'hubspot', instanceUrl: '', clientId: '', hasToken: true, hasSecret: false, portalId: '4242', dailySync: true, lastSync: { at: iso(600) } },
  '/api/automations': { automations: [
    ...[['1', 'Clients VIP', 'open', 12, '2026-12-23T10:00:00Z', [{ type: 'priority', value: 'urgent' }, { type: 'tagAdd', value: 1 }, { type: 'notify', value: ['1'] }]], ['4', 'Arrivée d\'un salarié', 'open', 4, '2026-12-20T10:00:00Z', [{ type: 'tasks', value: 1 }, { type: 'reply', value: 'Tout est prêt pour son arrivée.' }]]]
      .map(([id, name, moment, week, lastAt, actions]) => ({ id: `rule:${id}`, kind: 'rule', moment, name, active: true, draft: false, failures: 0, lastFailure: null, week, lastAt, href: `/reglages/regles/${id}`, rule: { actions, timer: null } })),
    { id: 'rule:3', kind: 'rule', moment: 'during', name: 'Alerte supervision', active: true, draft: false, failures: 2, lastFailure: { action: 'sideMail', ticketId: 1, reason: null, at: '2026-12-21T08:00:00Z' }, week: 7, lastAt: '2026-12-21T08:00:00Z', href: '/reglages/regles/3', rule: { actions: [{ type: 'priority', value: 'urgent' }], timer: null } },
    { id: 'rule:2', kind: 'rule', moment: 'time', name: 'Relance du demandeur', active: true, draft: true, failures: 0, lastFailure: null, week: 0, lastAt: null, href: '/reglages/regles/2', rule: { actions: [{ type: 'reply', value: 'Bonjour, as-tu pu essayer notre solution ?' }], timer: { basis: 'last_staff', minutes: 2880, direction: 'after', businessHours: true } } },
    { id: 'subjects', kind: 'subjects', moment: 'open', active: true, count: 1, week: 31, lastAt: '2026-12-23T09:42:00Z', href: '/reglages/sujets?partie=classement' },
    { id: 'sla:1', kind: 'sla', moment: 'during', name: 'Incidents urgents', active: true, levels: 2, week: 3, lastAt: '2026-12-22T16:20:00Z', href: '/reglages/objectifs-sla/1' },
    { id: 'silence', kind: 'silence', moment: 'time', active: true, warn: 24, close: 72, week: null, lastAt: null, href: '/reglages/fonctions?partie=relances' },
    { id: 'reminder', kind: 'reminder', moment: 'time', active: false, hours: 4, week: null, lastAt: null, href: '/reglages/fonctions?partie=relances' },
    { id: 'resolved', kind: 'resolved', moment: 'time', active: true, days: 7, week: 9, lastAt: '2026-12-23T06:00:00Z', href: '/reglages/cloture?partie=cloture' },
    { id: 'survey', kind: 'survey', moment: 'closed', active: true, minutes: 0, week: null, lastAt: null, href: '/satisfaction/enquete' },
    { id: 'retention', kind: 'retention', moment: 'closed', active: false, mode: 'off', months: 36, week: null, lastAt: null, href: '/reglages/donnees-personnelles?partie=conservation' },
    { id: 'recurring:1', kind: 'recurring', moment: 'date', name: 'Contrôle des sauvegardes', active: true, frequency: 'weekly', weekday: 1, monthday: 1, time: '09:00', lastAt: null, nextAt: '2026-12-28T08:00:00Z', week: 0, href: '/reglages/recurrents/1' },
  ] },
  '/api/sla-policies': { policies: [{ id: 1, name: 'Incidents urgents', position: 0, ttoMinutes: 60, ttrMinutes: 480, businessHours: true, active: true, conditions: { priorities: ['urgent'], types: ['incident'], subjects: [], channels: [] },
      escalations: [{ id: 1, objective: 'tto', percent: 50, notify: true, raisePriority: false, alertChannel: false, teamId: null, followerIds: [] }, { id: 2, objective: 'ttr', percent: 100, notify: true, raisePriority: true, alertChannel: true, teamId: 1, followerIds: ['1'] }] },
    { id: 2, name: 'Par défaut', position: 1, ttoMinutes: 480, ttrMinutes: 2880, nrtMinutes: 240, businessHours: true, active: true, conditions: { priorities: [], types: [], subjects: [], channels: [] }, escalations: [{ id: 3, objective: 'nrt', percent: 100, notify: true, raisePriority: false, alertChannel: false, teamId: null, followerIds: [] }] },
    { id: 3, name: 'Priorité urgente', position: 2, ttoMinutes: 30, ttrMinutes: 240, businessHours: false, active: true, conditions: { priorities: ['urgent'], types: [], subjects: [], channels: [] }, escalations: [] }] },
  '/api/calendars': { spaceCalendarId: 1, countries: ['FR', 'BE'], calendars: [{ id: 1, name: 'Support Paris', timezone: 'Europe/Paris', weekMinutes: 2580, usedBy: { space: true, chat: true, teams: ['Paiements'], organizations: [], contracts: ['Forfait annuel 40 h'] }, openNow: false, nextOpening: new Date(Date.now() + 3600000).toISOString(),
    hours: { mon: [['09:00', '12:00'], ['14:00', '18:00']], tue: [['09:00', '18:00']], wed: [['09:00', '18:00']], thu: [['09:00', '18:00']], fri: [['09:00', '17:00']], sat: [], sun: [] },
    closed: [{ from: '2026-12-25', to: '2026-12-25', label: 'Noël' }], outsideReply: true, outsideText: '' }] },
  // v19.0
  '/api/calendars/preview': { month: '2026-12', today: '2026-12-22', weekMinutes: 2580, openNow: false, nextOpening: '2026-12-23T08:00:00Z',
    days: Array.from({ length: 31 }, (_, i) => { const w = new Date(Date.UTC(2026, 11, i + 1)).getUTCDay(); return { date: `2026-12-${String(i + 1).padStart(2, '0')}`, closed: i === 24 ? 'Noël' : null, ranges: i === 24 || w % 6 === 0 ? [] : [['09:00', '18:00']] }; }),
    due: { startsAt: '2026-12-24T18:30:00Z', countsFrom: '2026-12-28T08:00:00Z', dueAt: '2026-12-28T16:00:00Z' } },
  '/api/sla/overview': { days: 30, total: { open: 24, soon: 2, late: 3, none: 4 }, month: { met: 180, missed: 14, justified: 3, rate: 94.2 },
    watch: [{ id: 1, subject: 'Problème de paiement', objective: 'ttr', state: 'warning', dueAt: iso(-42), minutes: 42, policy: 'Incidents urgents', team: 'Paiements', people: ['Daryu'] },
      { id: 8, subject: 'Commande 1287 non reçue', objective: 'tto', state: 'breached', dueAt: iso(95), minutes: 95, policy: 'Par défaut', team: null, people: [] },
      { id: 12, subject: 'Accès VPN', objective: 'ola', state: 'breached', dueAt: iso(1500), minutes: 1500, policy: 'Par défaut', team: 'Paiements', people: ['Marc'] }],
    attention: [{ kind: 'uncovered', count: 4 }, { kind: 'holidays', id: 1, name: 'Support Paris' }, { kind: 'silent', id: 3, name: 'Priorité urgente', count: 5 }],
    policies: [{ id: 1, name: 'Incidents urgents', active: true, businessHours: true, ttoMinutes: 60, nrtMinutes: null, ttrMinutes: 480, conditions: { priorities: ['urgent'], types: ['incident'], subjects: [], channels: [], organizations: [] }, levels: 2, open: 3, soon: 1, late: 0, month: { met: 40, missed: 2, justified: 1, rate: 97.6 } },
      { id: 2, name: 'Par défaut', active: true, businessHours: true, ttoMinutes: 480, nrtMinutes: 240, ttrMinutes: 2880, conditions: { priorities: [], types: [], subjects: [], channels: [], organizations: [] }, levels: 1, open: 15, soon: 1, late: 2, month: { met: 120, missed: 7, justified: 2, rate: 96 } },
      { id: 3, name: 'Priorité urgente', active: true, businessHours: false, ttoMinutes: 30, nrtMinutes: null, ttrMinutes: 240, conditions: { priorities: ['urgent'], types: [], subjects: [], channels: [], organizations: [] }, levels: 0, open: 0, soon: 0, late: 0, month: { met: 20, missed: 5, justified: 0, rate: 80 } }],
    teams: [{ id: 1, name: 'Paiements', olaMinutes: 240, calendarId: null, levels: 1, open: 6, soon: 0, late: 1, month: { met: 11, missed: 3, justified: 0, rate: 78.6 } }],
    statuses: [{ key: 'open', label: 'Ouvert', builtin: true, hours: 4, open: 9, soon: 1, late: 1 }, { key: 's_1', label: 'Chez le fournisseur', builtin: false, hours: 72, open: 2, soon: 0, late: 0 }],
    subjects: [{ subject: 'Paiement', hours: 2 }], calendar: { id: 1, name: 'Support Paris', openNow: false, nextOpening: '2026-12-23T08:00:00Z' } },
  '/api/sla/history': { total: 4, rows: [
    { id: 'breach:31', eventId: 31, kind: 'breach', at: '2026-12-22T15:10:00Z', ticketId: 8, subject: 'Commande 1287 non reçue', objective: 'tto', percent: null, lateMinutes: 95, running: true, result: null, done: [], policyId: 2, policy: 'Par défaut', team: null, justified: false, justifiedBy: null, justification: null },
    { id: 'escalation:12', eventId: 12, kind: 'escalation', at: '2026-12-22T14:02:00Z', ticketId: 1, subject: 'Problème de paiement', objective: 'ttr', percent: 75, result: 'done', done: ['notify', 'priority'], policyId: 1, policy: 'Incidents urgents', team: null, justified: false, justifiedBy: null, justification: null },
    { id: 'breach:28', eventId: 28, kind: 'breach', at: '2026-12-20T09:30:00Z', ticketId: 12, subject: 'Accès VPN', objective: 'ola', percent: null, lateMinutes: 310, running: false, result: null, done: [], policyId: 2, policy: 'Par défaut', team: 'Paiements', justified: true, justifiedBy: 'Daryu', justification: 'Panne du fournisseur' },
    { id: 'breach:20', eventId: 20, kind: 'breach', at: '2026-12-18T11:00:00Z', ticketId: 9, subject: null, objective: 'nrt', percent: null, lateMinutes: null, running: false, result: null, done: [], policyId: 2, policy: 'Par défaut', team: null, justified: false, justifiedBy: null, justification: null }] },
  '/api/sla/test': { ticket: { id: null, subject: 'Paiement', priority: 'urgent', type: 'incident', channel: 'email', organization: null, team: 'Paiements', openedAt: '2026-12-22T15:00:00Z' },
    via: 'criteria', contract: null, policy: { id: 1, name: 'Incidents urgents', businessHours: true }, calendar: { id: 1, name: 'Support Paris', timezone: 'Europe/Paris', from: 'space', empty: false },
    policies: [{ id: 1, name: 'Incidents urgents', written: false, state: 'chosen', criteria: [{ field: 'priorities', values: ['urgent'], ok: true }, { field: 'types', values: ['incident'], ok: true }] }, { id: 2, name: 'Par défaut', written: false, state: 'less_precise', criteria: [] }, { id: 3, name: 'Clients prioritaires', written: false, state: 'unmet', criteria: [{ field: 'priorities', values: ['urgent'], ok: true }, { field: 'channels', values: ['phone'], ok: false }] }],
    delays: [{ objective: 'tto', minutes: 60, startsAt: '2026-12-22T15:00:00Z', pausedMinutes: 0, dueAt: '2026-12-22T16:00:00Z', doneAt: null, state: 'ok', levels: [{ objective: 'tto', percent: 50, notify: true, followerIds: [], at: '2026-12-22T15:30:00Z', fired: false }] },
      { objective: 'ttr', minutes: 480, startsAt: '2026-12-22T15:00:00Z', pausedMinutes: 0, dueAt: '2026-12-23T14:00:00Z', doneAt: null, state: 'ok', levels: [{ objective: 'ttr', percent: 100, notify: true, raisePriority: true, followerIds: [], at: '2026-12-23T14:00:00Z', fired: false }] }],
    teamDelay: { objective: 'ola', minutes: 240, startsAt: '2026-12-22T15:00:00Z', pausedMinutes: 0, dueAt: '2026-12-23T10:00:00Z', doneAt: null, state: 'ok', levels: [], team: 'Paiements', calendar: 'Support Paris' },
    status: { stage: 'open', label: 'Ouvert', builtin: true, hours: 4, dueAt: '2026-12-22T19:00:00Z', state: 'ok', from: 'status' } },
  '/api/resolution/link': { brand: LOOK, space: 'Sunset FA', ticketId: 42, subject: 'Remboursement', solution: 'Le remboursement de 50 € est parti ce matin.', by: 'Daryu', resolvedAt: new Date().toISOString() },
  '/api/signature/link': { brand: LOOK, space: 'Sunset FA', title: 'Livraison — ticket #42 (Serveur)', document: 'Ce qui a été fait\nServeur installé, sauvegardes vérifiées.', hash: 'a'.repeat(64), signer: 'Claire Client', requestedBy: 'Daryu', expiresAt: new Date(Date.now() + 864e5).toISOString() },
  '/api/member/guilds/123456789012345678/organization': { organizations: [{ id: 1, name: 'Acme', admin: true, canRead: true, portalVisibility: 'manager', contracts: [{ name: 'Forfait annuel 40 h', kind: 'hours', quota: 40, used: 12.5, remaining: 27.5, percent: 31, startsOn: '2026-01-01', endsOn: '2026-12-31', state: 'active' }],
    assets: [{ id: 1, name: 'IMP-2E', type: 'Imprimante', status: 'in_use', serial: 'SN-1', location: '2e étage' }], tickets: [
      { id: 7, subject: 'Imprimante du 2e étage', status: 'open', stage: 'in_progress', assigned: true, todo: null, last: { from: 'client', at: iso(45) }, createdAt: iso(300), closedAt: null, by: 'Bruno' },
      { id: 5, subject: 'Imprimante bloquée', status: 'closed', stage: 'open', assigned: true, todo: null, last: { from: 'support', at: iso(20) }, createdAt: new Date(Date.now() - 864e5).toISOString(), closedAt: new Date().toISOString(), by: 'Paul' },
      { id: 4, subject: 'Accès au dossier partagé', status: 'closed', stage: 'open', assigned: true, todo: null, last: { from: 'support', at: iso(20000) }, createdAt: iso(22000), closedAt: iso(20000), by: 'Paul' }],
    stats: { open: 1, closed90: 6, avgHours: 4.5 } }] },
  // v12 (ROADMAP 3.5): the delegated administrator's contacts
  '/api/member/guilds/123456789012345678/organization/contacts': { max: 500, organizations: [{ id: 1, name: 'Acme', parentId: null, portalVisibility: 'manager' }], contacts: [
    { id: 1, name: 'Paul Martin', email: 'paul@acme.example', organizationId: 1, manager: true, admin: true, added: false, open: 1, lastAt: new Date(Date.now() - 36e5).toISOString(), self: true },
    { id: 2, name: 'Julie Petit', email: 'julie@acme.example', organizationId: 1, manager: false, admin: false, added: true, open: 0, lastAt: null, self: false }] },
  '/api/approvals/link': { brand: LOOK, space: 'Sunset FA', ticketId: 42, subject: 'Remboursement', requester: 'membre', open: true, reason: 'Geste commercial de 50 € sur la commande 1287', by: 'Daryu', approver: 'La cheffe' },
  // v12 (ROADMAP 2.6): fields and kept files with their access rules
  '/api/tickets/1/side': { blocked: null, known: [{ address: 'sav@fournisseur.example', name: 'SAV Écrans' }], conversations: [
    { id: 2, subject: 'Retour de l\'écran cassé', address: 'sav@fournisseur.example', name: 'SAV Écrans', copies: [{ address: 'atelier@fournisseur.example', name: null }], status: 'open', unread: 1, by: 'Daryu', createdAt: iso(300), lastAt: iso(20), messages: [
      { id: 3, direction: 'out', author: 'Daryu', content: 'Bonjour, un écran livré la semaine dernière est arrivé fendu. Pouvez-vous le reprendre et en renvoyer un ?', createdAt: iso(300), delivery: 'sent', deliveryError: null, sentFiles: ['photo-ecran.jpg'], files: [], hidden: [] },
      { id: 4, direction: 'in', author: 'Paul, SAV Écrans', content: 'Bonjour, bien sûr. Voici le bon de retour : le transporteur passe jeudi matin.', createdAt: iso(20), delivery: null, deliveryError: null, sentFiles: [], files: [{ id: 91, filename: 'bon-de-retour.pdf', type: 'application/pdf', size: 48000 }], hidden: [] }] },
    { id: 1, subject: 'Point relais fermé', address: 'agence@transport.example', name: null, copies: [], status: 'closed', unread: 0, by: 'Alice', createdAt: iso(2000), lastAt: iso(1500), messages: [
      { id: 1, direction: 'out', author: 'Alice', content: 'Le point relais est-il rouvert ?', createdAt: iso(2000), delivery: 'bounced', deliveryError: '552 Mailbox full', sentFiles: [], files: [], hidden: [] }] }] },
  '/api/tickets/1/attachments': [
    { id: 1, note_id: 4, filename: 'facture.pdf', content_type: 'application/pdf', size: 48213, created_at: iso(10), access: 'all', access_grade_ids: [], can_restrict: true },
    { id: 2, note_id: 4, filename: 'passeport.pdf', content_type: 'application/pdf', size: 120400, created_at: iso(10), access: 'grades', access_grade_ids: [1], can_restrict: true },
    { id: 3, note_id: 4, restricted: true }],
  '/api/fields': [
    { id: 1, label: 'N° de commande', type: 'text', required: true, subject: null, position: 0, active: true, var_name: null, variable: 'commande', view_access: 'all', view_grade_ids: [], edit_access: 'all', edit_grade_ids: [], editable: true },
    { id: 2, label: 'Score fraude', type: 'number', required: false, subject: null, position: 1, active: true, var_name: null, variable: 'score_fraude', view_access: 'grades', view_grade_ids: [1], edit_access: 'founders', edit_grade_ids: [], editable: true, tickets: 4 },
    { id: 3, label: 'Site', type: 'select', choices: ['Paris', 'Lyon', 'Nantes'], required: true, subject: 'Paiement', position: 2, active: true, var_name: null, variable: 'site', tickets: 12, view_access: 'all', view_grade_ids: [], edit_access: 'all', edit_grade_ids: [], editable: true },
    { id: 4, label: 'Matériel remis', type: 'multi', choices: ['Portable', 'Écran', 'Casque'], required: false, subject: null, position: 3, active: false, var_name: null, variable: 'materiel_remis', tickets: 0, view_access: 'all', view_grade_ids: [], edit_access: 'all', edit_grade_ids: [], editable: true }],
  '/api/recurring/preview': { dates: [1, 8, 15, 22, 29].map(d => new Date(Date.UTC(2027, 1, d, 8)).toISOString()) },
  '/api/tickets/1/flows': { flows: [
    { id: 7, rule: 'Arrivée d\'un salarié', status: 'running', reason: null, startedAt: new Date(Date.now() - 36e5).toISOString(), endedAt: null, steps: [
      { type: 'parallel', state: 'current', branches: [
        { name: 'Matériel', steps: [{ type: 'approval', state: 'done' }, { type: 'wait', state: 'current', for: 'approval', minutes: 2880, then: 'stop', until: new Date(Date.now() + 1728e5).toISOString() }] },
        { name: '', steps: [{ type: 'tasks', state: 'done' }, { type: 'wait', state: 'current', for: 'tasks', minutes: null, then: 'continue', until: null }] }] },
      { type: 'wait', state: 'todo', for: 'delay', minutes: 1440, then: 'continue', until: null }, { type: 'reply', state: 'todo' }] },
    { id: 5, rule: 'Relance du demandeur', status: 'stopped', reason: 'validation refusée ou annulée', startedAt: new Date(Date.now() - 2592e5).toISOString(), endedAt: new Date(Date.now() - 864e5).toISOString(), steps: [] }] },
  '/api/tickets/1/approvals': [{ id: 1, ticketId: 1, status: 'pending', reason: 'Rembourser 120 € hors délai', nextStage: 'in_progress', approver: { id: '2', email: null, name: 'Lina' }, requestedBy: 'Daryu', requestedById: '1', remindCount: 0, createdAt: new Date().toISOString() }],
  // v20: by what is expected (group, next)
  '/api/tickets/queue': { tickets: [ticket(1, { group: 'late', next: { type: 'reply', since: iso(190) }, reasons: [{ type: 'breached', minutes: 45 }, { type: 'member_waiting', minutes: 190 }] }), ticket(2, { group: 'late', next: { type: 'requester', since: iso(60) }, reasons: [{ type: 'warning', minutes: 20 }] }),
    ticket(4, { group: 'reply', assignees: [], next: { type: 'first', since: iso(75) }, reasons: [] }), ticket(8, { group: 'rest', next: { type: 'requester', since: iso(1500) }, subject: 'Accès au partage', owner_tag: 'claire@ext.test', reasons: [] })] },
  '/api/tickets/bulk/preview': { ready: [{ id: 1, subject: 'Problème de paiement 1', owner: 'membre1', text: 'Bonjour membre1, votre **ticket 1** est pris en charge.', actions: [{ type: 'assignSelf', state: 'same' }, { type: 'priority', value: 'urgent', state: 'do' }, { type: 'stage', value: 'waiting', name: 'En attente', state: 'refused', reason: 'Ce changement de statut n\'est pas prévu par le workflow' }] }, { id: 2, subject: 'Problème de paiement 2', owner: 'membre2', text: 'Bonjour membre2, votre **ticket 2** est pris en charge.', actions: [{ type: 'assignSelf', state: 'do' }, { type: 'priority', value: 'urgent', state: 'do' }] }],
    ignored: [{ id: 3, subject: 'Problème de paiement 3', owner: 'membre3', reason: 'Ticket fermé' }], hidden: 0 },
  '/api/tickets/bulk': { ok: true, affected: 2 },
  // v15.2: « Traiter à la suite » — ticket 1 is open by a colleague (/api/tickets/presence): it is passed over
  '/api/tickets/ids': { ids: [1, 2, 8], total: 3 },
  '/api/tickets/2': { ...ticket(2), subject: 'Facture introuvable dans mon espace', owner_tag: 'compta@ext.test', participants: [], stages: { open: true, waiting: true, in_progress: true }, transcript: null },
  '/api/tickets/1/requester': { memberId: '200000000000000005', total: 11, open: 1, contact: { name: 'Léa Martin', email: 'lea.martin@acme.example', since: iso(90000), kinds: ['discord', 'email'], organization: { id: 1, name: 'Acme' } }, tickets: [
    { id: 2, subject: 'Facture introuvable dans mon espace', status: 'open', stage: 'in_progress', priority: 'normal', created_at: iso(1500), closed_at: null, last_message_at: iso(40) },
    { id: 7, subject: 'Changer l\'adresse de livraison d\'une commande déjà partie', status: 'closed', stage: 'open', priority: 'normal', created_at: iso(30000), closed_at: iso(29000), last_message_at: iso(29000) }] },
  '/api/tickets/2/notes': [{ id: 21, author_id: '9', author_tag: 'compta@ext.test', content: 'Je ne trouve plus la facture de novembre.', source: 'user', created_at: iso(1500), hidden: [], secret_types: [] }],
  '/api/tickets/1/kb-search': [
    { id: 3, question: 'Comment suivre ma livraison ?', answer: 'Un lien de suivi part par e-mail **dès l\'envoi du colis**.', visibility: 'public', url: 'https://ticket.example/aide/123456789012345678/3' },
    { id: 5, question: 'Code promo des membres', answer: 'Le code est dans ton espace.', visibility: 'members', url: null }],
  '/api/dashboard/todo': { groups: [
    { key: 'late', total: 2, ids: [1, 2], items: [{ id: 1, subject: 'Problème de paiement 1', owner: 'membre1', reasons: [{ type: 'breached', minutes: 45 }, { type: 'member_waiting', minutes: 190 }] }, { id: 2, subject: 'Facture introuvable dans mon espace', owner: 'compta@ext.test', reasons: [{ type: 'warning', minutes: 20 }] }] },
    { key: 'waiting', total: 1, ids: [8], items: [{ id: 8, subject: 'Accès au partage', owner: 'claire@ext.test', reasons: [{ type: 'member_waiting', minutes: 65 }] }] },
    { key: 'unassigned', total: 7, teams: true, ids: [11, 12, 13, 14, 15, 16, 17], items: [11, 12, 13, 14, 15, 16, 17].map(i => ({ id: i, subject: `Imprimante en panne, bureau ${i}`, owner: `membre${i}`, reasons: i === 11 ? [{ type: 'urgent' }] : [] })) },
    { key: 'approvals', total: 3, items: [{ id: 'ticket-1', kind: 'ticket', title: 'Rembourser 120 € hors délai', by: 'Lina', at: iso(300), path: '/tickets/1?onglet=travail' }, { id: 'change-1', kind: 'change', title: 'Migration de la base de données', by: null, at: iso(2000), path: '/changements/1' }, { id: 'cab-1', kind: 'cab', title: 'Comité du jeudi', by: null, count: 2, at: iso(-3000), path: '/comite/1' }] },
    { key: 'tasks', total: 1, items: [{ id: 1, title: 'Rembourser la commande en double', dueAt: iso(1600), late: true, ticketId: 1, subject: 'Problème de paiement 1' }] },
    { key: 'reminders', total: 1, items: [{ id: 1, title: 'Rappeler la comptabilité', dueAt: iso(-30), ticketId: 8, subject: 'Accès au partage' }] }] },
  '/api/tickets/staff': [{ user_id: '1', username: 'Daryu', avatar: null, role: 'fondateur', availability: 'available', vacation_mode: 0 }, { user_id: '2', username: 'Lina', avatar: null, role: 'support', availability: 'available', vacation_mode: 0 }],
  '/api/teams': [{ id: 1, name: 'Paiements', color: 'amber', assignMode: 'round_robin', maxOpen: 5, subjects: ['Paiement'], tagIds: [1], members: [{ userId: '1', username: 'Daryu', open: 2 }], olaMinutes: 240, escalations: [{ id: 3, objective: 'ola', percent: 100, notify: true, raisePriority: false, alertChannel: false, teamId: null, followerIds: [] }] }],
  '/api/assets/settings': { enabled: true },
  '/api/asset-sources': { sources: [
    { id: 1, name: 'Intune', kind: 'intune', active: true, typeId: 1, devices: 42, lastRunAt: iso(120), lastError: null, running: false, result: { seen: 38, created: 3, linked: 1, ambiguous: 2, errors: 0 }, tenant: 'acme.onmicrosoft.com', clientId: '11111111-2222-3333-4444-555555555555', hasSecret: true },
    { id: 2, name: 'Ateliers', kind: 'glpi', active: true, typeId: 1, devices: 7, lastRunAt: iso(30), lastError: 'Plusieurs éléments ont le n° de série SN-9', running: false, result: null, url: 'https://ticket.example.com/api/inventory/123456789012345678/2/0123456789abcdef0123456789abcdef0123456789abcdef' }] },
  '/api/consumables': { consumables: [{ id: 1, name: 'Toner noir', reference: 'TN-2420', location: 'Réserve', stock: 1, alertAt: 2, notes: '', low: true }, { id: 2, name: 'Câble USB-C 2 m', reference: '', location: '', stock: 24, alertAt: 5, notes: '', low: false }] },
  '/api/consumables/1': { id: 1, name: 'Toner noir', reference: 'TN-2420', location: 'Réserve', stock: 1, alertAt: 2, notes: '', low: true, moves: [{ id: 2, delta: -1, stock: 1, reason: 'Imprimante de l’accueil', ticketId: 2, by: 'Daryu', at: iso(60) }, { id: 1, delta: 2, stock: 2, reason: 'Stock de départ', ticketId: null, by: 'Daryu', at: iso(9000) }] },
  '/api/assets/types': { statuses: ['in_use', 'in_stock', 'maintenance', 'retired'], relations: ['depends_on', 'installed_on', 'part_of'], types: [{ id: 1, name: 'Portable', icon: '💻', count: 1, fields: [{ key: 'systeme', label: 'Système', type: 'choice', options: ['Windows', 'macOS'] }] }] },
  '/api/assets': { total: 2, assets: [{ id: 1, typeId: 1, typeName: 'Portable', typeIcon: '💻', name: 'PC-COMPTA-07', status: 'in_use', serial: 'SN-123', location: 'Bât. A', ownerOrgId: 1, ownerOrgName: 'Acme', fields: { systeme: 'Windows' }, notes: '', loan: { person: 'Nadia Benali', dueOn: '2026-12-15', late: true } },
    { id: 2, typeId: 2, typeName: 'Logiciel', name: 'Suite bureautique', status: 'in_use', seats: 2, seatsUsed: 3, licenceExpiresOn: new Date(Date.now() + 10 * 864e5).toISOString().slice(0, 10), fields: {}, notes: '' }] },
  '/api/assets/loans': { loans: [
    { id: 4, assetId: 1, assetName: 'PC-COMPTA-07', typeIcon: '💻', state: 'late', contactId: 3, borrower: 'Nadia Benali', startsOn: '2026-12-01', dueOn: '2026-12-15', note: '', returnNote: '', ticketId: null },
    { id: 5, assetId: 2, assetName: 'Vidéoprojecteur', typeIcon: '📽️', state: 'booked', staffId: '2', borrower: 'Alice', startsOn: '2027-01-11', dueOn: '2027-01-12', note: '', returnNote: '', ticketId: 1 }] },
  '/api/assets/loans/available': { assets: [{ id: 1, name: 'PC-COMPTA-07', typeName: 'Portable', typeIcon: '💻', free: false }, { id: 2, name: 'Vidéoprojecteur', typeName: 'Matériel', typeIcon: '📽️', free: true }] },
  '/api/assets/loans/people': { people: [{ staffId: '2', name: 'Alice', detail: 'staff' }, { contactId: 3, name: 'Nadia Benali', detail: 'nadia@ext.test' }] },
  '/api/assets/1/loans': { loans: [
    { id: 4, assetId: 1, assetName: 'PC-COMPTA-07', state: 'late', contactId: 3, borrower: 'Nadia Benali', startsOn: '2026-12-01', dueOn: '2026-12-15', note: 'Chargeur et sacoche', returnNote: '', ticketId: 1 },
    { id: 6, assetId: 1, assetName: 'PC-COMPTA-07', state: 'booked', staffId: '2', borrower: 'Alice', startsOn: '2027-01-11', dueOn: '2027-01-15', note: '', returnNote: '', ticketId: null },
    { id: 2, assetId: 1, assetName: 'PC-COMPTA-07', state: 'returned', contactId: 5, borrower: 'Marc Petit', startsOn: '2026-10-05', dueOn: '2026-10-09', note: '', returnNote: 'RAS', ticketId: null }] },
  '/api/changes/blackouts': { blackouts: [{ id: 1, title: 'Clôture comptable', reason: 'Aucune coupure de la paie', startsAt: new Date(Date.now() - 864e5).toISOString(), endsAt: new Date(Date.now() + 5 * 864e5).toISOString() }] },
  '/api/assets/1': { sightings: [{ source: 'Intune', kind: 'intune', seenAt: iso(200), data: { name: 'PC-COMPTA-07', serial: 'SN-123', maker: 'Dell', model: 'Latitude 5450', os: 'Windows', osVersion: '10.0.26100', memory: 17179869184, disk: 512000000000, user: 'Nadia Benali', compliance: 'noncompliant', ownership: 'company', enrolledAt: '2026-03-02T08:00:00Z' } }], loanable: true, id: 1, typeId: 1, typeName: 'Portable', typeIcon: '💻', name: 'PC-COMPTA-07', status: 'in_use', serial: 'SN-123', location: 'Bât. A', ownerContactId: null, ownerOrgId: 1, ownerOrgName: 'Acme', fields: { systeme: 'Windows' }, notes: '', updatedAt: '2026-11-20T10:00:00Z',
    warrantyEndsOn: '2027-03-31', seats: 5, licenceExpiresOn: '2027-01-15', cost: 120, assignments: [{ id: 1, kind: 'contact', ref: '1', label: 'Paul Martin' }, { id: 2, kind: 'staff', ref: '1', label: 'Daryu' }],
    loan: { person: 'Nadia Benali', dueOn: '2026-12-15', late: true }, linked: { tickets: [{ id: 1, subject: 'Écran noir au démarrage', status: 'open', linkedAt: '2026-12-02T10:00:00Z' }], problems: [{ id: 1, title: 'Impression bloquée', status: 'open' }], changes: [] },
    relations: [{ id: 2, name: 'APP-PAIE', typeName: 'Logiciel', status: 'in_use', kind: 'depends_on', direction: 'out' }, { id: 5, name: 'Poste d’accueil', typeName: 'Service', status: 'in_use', kind: 'part_of', direction: 'in' }], createdAt: '2026-11-20T10:00:00Z', statusSince: '2026-12-01T10:00:00Z', repair: null, licences: [{ id: 2, name: 'Suite bureautique', seatId: 4, expiresOn: '2027-01-15' }],
    repairs: [{ id: 1, reason: 'Charnière cassée', provider: 'SAV Dell', reference: 'RMA-88', ticketId: 1, sentOn: '2026-11-22', expectedOn: '2026-11-29', returnedOn: '2026-11-30', outcome: 'fixed', cost: 89.5, note: 'Charnière et capot changés', by: 'Daryu', late: false }],
    history: [{ by: 'Daryu', changes: { statut: 'in_use', contact: 'Nadia Benali', 'fin de garantie': '2027-03-31', champs: 'modifiés' }, before: { statut: 'in_stock', 'fin de garantie': null, champs: [{ label: 'Système', from: 'macOS', to: 'Windows' }] }, at: '2026-12-01T10:00:00Z' }, { by: 'Daryu', changes: { statut: 'in_stock', réparation: 'fixed' }, before: { statut: 'maintenance' }, at: '2026-11-30T10:00:00Z' }, { by: 'Daryu', changes: { statut: 'maintenance', réparation: 'Charnière cassée' }, before: { statut: 'in_stock' }, at: '2026-11-22T10:00:00Z' }, { by: 'Daryu', changes: { relation: 'depends_on APP-PAIE' }, at: '2026-11-21T10:00:00Z' }, { by: 'Daryu', changes: { created: 'PC-COMPTA-07' }, at: '2026-11-20T10:00:00Z' }] },
  '/api/assets/1/map': { more: true, nodes: [{ id: 1, name: 'PC-COMPTA-07', typeName: 'Portable', typeIcon: '💻', status: 'in_use', level: 0 }, { id: 2, name: 'APP-PAIE', typeName: 'Logiciel', typeIcon: '', status: 'in_use', level: 1 }, { id: 3, name: 'SRV-01', typeName: 'Serveur', typeIcon: '🖥️', status: 'maintenance', level: 2 },
    { id: 4, name: 'BASE-PAIE', typeName: 'Base de données', typeIcon: '', status: 'in_use', level: 2 }, { id: 5, name: 'Poste d’accueil', typeName: 'Service', typeIcon: '', status: 'in_use', level: -1 }],
    edges: [{ from: 1, to: 2, kind: 'depends_on' }, { from: 2, to: 3, kind: 'installed_on' }, { from: 2, to: 4, kind: 'depends_on' }, { from: 5, to: 1, kind: 'part_of' }] },
  '/api/profiles/200000000000000005/activity': [{ id: 2, actor: 'Daryu', action: 'contact_update', label: 'Contact modifié', at: iso(40) }, { id: 1, actor: 'Collègue', action: 'member_labels', label: 'Étiquettes d\'un membre', at: iso(500) }],
  '/api/releases': { stages: ['preparation', 'test', 'deployment', 'verification'], releases: [{ id: 1, title: 'Version 4.2', status: 'test', changes: 2, steps: { total: 2, done: 1 }, rollbackPlan: '', review: '', assigneeId: '1', assigneeName: 'Daryu', startsAt: inDays(3), endsAt: inDays(3, 22) }, { id: 2, title: 'Version 4.1', status: 'done', changes: 4, steps: { total: 6, done: 6 }, rollbackPlan: '', review: 'Sans incident', startsAt: inDays(-20), endsAt: null, finishedAt: inDays(-20, 21) }] },
  '/api/releases/1': { next: { code: 'release_points', to: 'deployment', blockers: [{ code: 'points', count: 1 }] }, id: 1, title: 'Version 4.2', createdAt: iso(3000), description: '', status: 'test', rollbackPlan: 'Restaurer la sauvegarde', review: '', assigneeId: null, startsAt: null, endsAt: null,
    changes: [{ id: 3, title: 'Migration de la base', status: 'approved', risk: 'high' }], steps: [{ id: 1, stage: 'preparation', title: 'Sauvegarde vérifiée', done: true, doneBy: 'Daryu' }, { id: 2, stage: 'test', title: 'Recette', done: false }] },
  '/api/cab': { waiting: [{ meetingId: 1, meeting: 'Comité du mardi', meetingAt: '2026-11-24T14:00:00Z', changeId: 3, title: 'Migration de la base', risk: 'high', changeStatus: 'pending', startsAt: inDays(1), endsAt: inDays(1, 22) }], member: true, members: [{ userId: '1', username: 'Daryu' }], meetings: [{ id: 1, title: 'Comité du mardi', startsAt: '2026-11-24T14:00:00Z', status: 'planned', items: 1 }] },
  '/api/cab/meetings/1': { next: { code: 'meeting_decide', count: 1 }, id: 1, title: 'Comité du mardi', startsAt: '2026-11-24T14:00:00Z', status: 'planned', notes: '', items: 1,
    agenda: [{ changeId: 3, title: 'Migration de la base', changeStatus: 'pending', risk: 'high', decision: null, decisionNote: '', votes: [{ userId: '2', username: 'Alice', vote: 'for', comment: 'Testé en préproduction' }] }] },
  // v23.3: order, groups, what holds a state, maintenances, sendings, what waits
  '/api/status-page': { enabled: true, title: '', url: '/statut/123456789012345678', states: ['operational', 'degraded', 'partial_outage', 'major_outage', 'maintenance'], subscribers: { total: 15, confirmed: 12, chosen: 3 }, mailOn: true, changes: true, remind: [60, 180, 1440, 2880, 10080],
    components: [{ id: 1, name: 'Site web', group: 'Public', description: 'Boutique et espace client', status: 'operational', base: 'operational', held: [] },
      { id: 2, name: 'Messagerie', group: 'Interne', description: '', status: 'degraded', base: 'degraded', held: [] },
      { id: 3, name: 'Paiement', group: 'Public', description: 'Carte et virement', status: 'partial_outage', base: 'operational', held: [{ type: 'incident', id: 1, title: 'Paiements par carte indisponibles', status: 'partial_outage' }] }],
    maintenances: [
      { id: 4, title: 'Mise à jour du site', message: 'Le site sera arrêté quelques minutes.', startsAt: inDays(2, 21), endsAt: inDays(2, 23), status: 'planned', componentIds: [1], tell: true, remindMinutes: 1440, startedAt: null, endedAt: null, endMessage: '', version: 2, by: 'Daryu', change: { id: 2, title: 'Remplacement du pare-feu', status: 'approved', startsAt: inDays(3, 21), endsAt: inDays(3, 23), moved: true } },
      { id: 5, title: 'Remplacement des onduleurs', message: '', startsAt: iso(60), endsAt: iso(-20), status: 'running', componentIds: [2], tell: true, remindMinutes: null, startedAt: iso(60), endedAt: null, endMessage: '', version: 3, by: 'Lina', change: null },
      { id: 6, title: 'Nouveau serveur de fichiers', message: '', startsAt: inDays(9, 20), endsAt: inDays(9, 22), status: 'draft', componentIds: [], tell: false, remindMinutes: null, startedAt: null, endedAt: null, endMessage: '', version: 1, by: 'Daryu', change: null },
      { id: 3, title: 'Certificats renouvelés', message: '', startsAt: iso(9000), endsAt: iso(8940), status: 'done', componentIds: [1], tell: true, remindMinutes: null, startedAt: iso(9000), endedAt: iso(8940), endMessage: '', version: 4, by: 'Lina', change: null }],
    sent: [{ id: 9, kind: 'planned', source: 'maintenance', sourceId: 4, title: 'Mise à jour du site', recipients: 12, sent: 10, failed: 2, dropped: 0, waiting: 0, by: 'Daryu', at: iso(200) }, { id: 8, kind: 'opened', source: 'incident', sourceId: 1, title: 'Paiements par carte indisponibles', recipients: 12, sent: 12, failed: 0, dropped: 0, waiting: 0, by: 'Daryu', at: iso(90) }],
    attention: [{ code: 'mail_failed', count: 2 }, { code: 'change_moved', id: 4, title: 'Mise à jour du site', change: { id: 2, title: 'Remplacement du pare-feu' } }, { code: 'maintenance_ending', id: 5, title: 'Remplacement des onduleurs', at: iso(-20) }, { code: 'state_left', id: 2, title: 'Messagerie', status: 'degraded', at: iso(4000) }] },
  '/api/status-page/preview': () => { try { return { html: readFileSync(new URL('./screenshots/serveur/statut.html', import.meta.url), 'utf8') }; } catch { return { html: '<!DOCTYPE html><html lang="fr"><title>Statut</title><body><h1>État des services</h1></body></html>' }; } },
  '/api/status-page/maintenances/preview': q => { const b = q.postDataJSON() || {}; return { kind: b.kind || (b.id === 4 || b.id === 5 ? 'changed' : 'planned'), online: true, tell: b.tell !== false, subscribers: 12, near: b.kind ? [] : [{ id: 5, title: 'Remplacement des onduleurs', startsAt: iso(60), endsAt: iso(-20) }], mail: { subject: `Sunset FA — maintenance prévue : ${b.title || 'Mise à jour du site'}`, text: `Bonjour,\n\n${b.message || 'Le site sera arrêté quelques minutes.'}` } }; },
  '/api/status-page/components/1/preview': { online: true, subscribers: 12, mail: { subject: 'Sunset FA — Site web : Panne majeure', text: 'Bonjour,\n\n« Site web » : Panne majeure' } },
  '/api/status-page/history': q => (/before=/.test(q.url()) ? { more: false, items: [{ key: 'e1', what: 'state', component: 'Site web', status: 'operational', source: null, title: null, by: null, at: iso(20000) }] } : { more: true, items: [
    { key: 'n9', what: 'sent', kind: 'planned', title: 'Mise à jour du site', recipients: 12, by: 'Daryu', at: iso(200) }, { key: 'm7', what: 'maintenance', kind: 'planned', title: 'Mise à jour du site', sourceId: 4, by: 'Daryu', at: iso(200) },
    { key: 'e5', what: 'state', component: 'Paiement', status: 'partial_outage', source: 'incident', sourceId: 1, title: 'Paiements par carte indisponibles', by: 'Daryu', at: iso(300) }, { key: 'e4', what: 'state', component: 'Site web', status: 'maintenance', source: 'maintenance', sourceId: 3, title: 'Certificats renouvelés', by: null, at: iso(9000) }] }),
  '/api/teams/mine': [{ id: 1, name: 'Paiements', color: 'amber' }],
  '/api/skills': { languages: ['fr', 'en', 'es', 'de', 'it', 'pt'], skills: [{ id: 1, name: 'Réseau', staff: 1 }, { id: 2, name: 'Comptabilité', staff: 0 }],
    staff: [{ userId: '1', username: 'Daryu', languages: ['fr', 'en'], skills: [1] }], subjects: { Paiement: [2] } },
  '/api/teams/options': { subjects: ['Paiement', 'Bug en jeu'], tags: [{ id: 1, name: 'Litige' }] },
  // v16.1: the board counts every ticket of a status and gives the first ones
  '/api/tickets/board': Object.assign(q => { const p = new URL(q.url()).searchParams; return !p.get('rows') ? { ...MOCK['/api/tickets/board'] } : p.has('row') ? { group: 'stage', rows: 'assignee', cell: { row: p.get('row'), column: p.get('column'), total: 12, tickets: [ticket(31), ticket(32)] } } : lined.whole; }, { group: 'stage', step: 50, columns: [
    { key: 'open', total: 128, tickets: [ticket(1), ticket(2)] }, { key: 'waiting', total: 1, tickets: [ticket(3, { stage: 'waiting' })] },
    { key: 'in_progress', total: 1, tickets: [ticket(4, { stage: 'in_progress' })] }, { key: 's_1', total: 0, tickets: [] },
    { key: 'closed', total: 640, tickets: [ticket(5, { status: 'closed' })] }] }),
  '/api/grades': [
    { id: 1, name: 'Responsable', color: '#6366f1', parent_id: null, is_default: 0, permissions: ['view_tickets', 'claim_ticket', 'reply_ticket', 'close_ticket', 'manage_users'], user_count: 2 },
    { id: 2, name: 'Support', color: '#22c55e', parent_id: 1, is_default: 1, permissions: ['view_tickets', 'claim_ticket', 'reply_ticket'], user_count: 5 }],
  '/api/forms': [{ id: 1, name: 'Signaler un problème', subject: 'Paiement', active: 1, usedBy: [{ panelId: 1, panel: 'Accueil', button: 'Paiement', subject: 'Paiement', published: true }], fields: [{ id: 1, key: 'q1', label: 'Pseudo', type: 'text', choices: [], help: '', placeholder: 'Ton nom en jeu', required: true, min_length: null, max_length: 32 }, { id: 2, key: 'q2', label: 'Moyen de paiement', type: 'radio', choices: ['Carte', 'PayPal'], help: 'Celui de la commande', placeholder: '', required: true, min_length: null, max_length: null }, { id: 3, key: 'q3', label: 'Capture', type: 'file', choices: [], help: '', placeholder: '', required: false, min_length: null, max_length: null }] }, { id: 2, name: 'Recrutement', subject: null, active: 0, usedBy: [], fields: [] }],
  '/api/panels': [{ id: 1, name: 'Accueil', title: 'Besoin d\'aide ?', description: 'Choisis un sujet.', color: '#6366f1', image_url: '', footer_text: '', channel_id: '10', message_id: '20', display: 'buttons', placeholder: '', outdated: true,
    buttons: [{ id: 1, label: 'Paiement', emoji: '💳', style: 'primary', subject: 'Paiement', form_id: 1 }, { id: 2, label: 'Autre', emoji: '', style: 'secondary', subject: '', form_id: null }] }],
  '/api/stages': [
    { key: 'open', label: 'Ouvert', color: 'sky', kind: 'open', builtin: true, categoryId: '1', slaHours: 4 },
    { key: 'waiting', label: 'En attente', color: 'amber', kind: 'waiting', builtin: true, categoryId: '2', slaHours: 24 },
    { key: 'in_progress', label: 'En cours', color: 'emerald', kind: 'in_progress', builtin: true, categoryId: '3', slaHours: 8 },
    { key: 's_1', id: 1, label: 'Attente fournisseur', color: 'rose', kind: 'waiting', builtin: false, categoryId: null, slaHours: 48, position: 1 },
  ],
  '/api/email/addresses': { addresses: [{ id: 1, address: 'facturation@example.com', display_name: 'Facturation', subject: 'Paiement', tag_id: 1, reply_from: true }],
    subjects: ['Paiement', 'Bug en jeu'], tags: [{ id: 1, name: 'Litige' }] },
  '/api/telephony-settings': { enabled: true, provider: 'twilio', number: '+33644600000', accountSid: 'AC00000000000000000000000000000000', forwardTo: '+33612345678', ringSeconds: 20, greeting: 'Exemple, bonjour.', voicemail: true, missedTicket: true, useHours: true,
    authTokenSet: true, url: 'https://ticket.example.com/api/telephony/123456789012345678.exemple', lastCallAt: '2026-12-20T09:00:00.000Z', lastError: null },
  '/api/calls': { total: 3, calls: [
    { id: 3, direction: 'in', status: 'missed', phone: '+33611110003', name: 'Léa Martin', member: '200000000000000005', callee: null, agent: null, agentId: null, startedAt: iso(5), seconds: null, ticketId: null },
    { id: 2, direction: 'in', status: 'voicemail', phone: null, name: null, member: null, callee: null, agent: null, agentId: null, startedAt: iso(60), seconds: null, ticketId: 1 },
    { id: 1, direction: 'out', status: 'ended', phone: '+33611110001', name: null, member: null, callee: null, agent: 'Daryu', agentId: '1', startedAt: iso(300), seconds: 185, ticketId: null },
  ] },
  '/api/calls/3': { id: 3, direction: 'in', status: 'missed', phone: '+33611110003', name: 'Léa Martin', member: '200000000000000005', callee: null, agent: null, agentId: null, startedAt: iso(5), seconds: null, ticketId: null, tickets: [{ id: 1, subject: 'Problème de paiement 1', status: 'open' }],
    ticket: null, answeredAt: null, endedAt: iso(5), others: { total: 2, calls: [
      { id: 12, direction: 'in', status: 'ended', phone: '+33611110003', name: 'Léa Martin', member: '200000000000000005', callee: null, agent: 'Daryu', agentId: '1', startedAt: iso(3000), seconds: 312, ticketId: 8 },
      { id: 11, direction: 'in', status: 'missed', phone: '+33611110003', name: 'Léa Martin', member: '200000000000000005', callee: null, agent: null, agentId: null, startedAt: iso(9000), seconds: null, ticketId: null }] } },
  '/api/calls/agents': [{ id: '1', name: 'Daryu' }],
  '/api/calls/12': { id: 12, direction: 'in', status: 'ended', phone: '+33611110003', name: 'Léa Martin', member: '200000000000000005', callee: '+33644600000', agent: 'Daryu', agentId: '1', startedAt: iso(3000), answeredAt: iso(2999), endedAt: iso(2994), seconds: 312, ticketId: 8, tickets: [], ticket: { id: 8, subject: 'Commande 1287', status: 'open' }, others: { total: 0, calls: [] } },
  '/api/calls/4': { id: 4, direction: 'in', status: 'ringing', phone: '+33611110004', name: 'Paul Appelant', member: '200000000000000005', callee: null, agent: null, agentId: null, startedAt: iso(0), seconds: null, ticketId: null, tickets: [{ id: 1, subject: 'Problème de paiement 1', status: 'open' }] },
  '/api/messaging-settings': {
    whatsapp: { enabled: true, ack: true, reopenHours: 24, phoneNumberId: '106540352242922', url: 'https://ticket.example.com/api/messaging/whatsapp/123456789012345678.exemple', verifyToken: 'mot-de-verification', accessTokenSet: true, appSecretSet: true, lastInboundAt: '2026-12-20T09:00:00.000Z', lastError: null },
    messenger: { enabled: true, ack: true, reopenHours: 24, pageId: '104253000000000', url: 'https://ticket.example.com/api/messaging/messenger/123456789012345678.exemple', verifyToken: 'mot-messenger', pageTokenSet: true, appSecretSet: true, lastInboundAt: '2026-12-21T09:00:00.000Z', lastError: null },
    instagram: { enabled: false, ack: true, reopenHours: 24, url: null, pageTokenSet: false, appSecretSet: false, lastInboundAt: null, lastError: null },
    telegram: { enabled: true, ack: true, reopenHours: 24, username: 'exemple_bot', url: 'https://ticket.example.com/api/messaging/telegram/123456789012345678.exemple', botTokenSet: true, lastInboundAt: null, lastError: 'Envoi : Too Many Requests' },
    sms: { enabled: false, ack: true, reopenHours: 24, url: null, authTokenSet: false, tokenSet: false, lastInboundAt: null, lastError: null },
  },
  // v23.2: the live chat of the site
  '/api/live-chats': { offer: { on: true, open: true, why: null, next: null, people: 2 }, chats: [
    { ticketId: 31, subject: 'Chat du site', name: 'Camille Roy', startedAt: iso(9), lastSeenAt: iso(0), online: true, ended: false, state: 'waiting', waitingSince: iso(4), firstAnswerSeconds: null, read: null, last: { from: 'visitor', text: 'Bonjour, mon colis est bloqué depuis lundi, est-ce normal ?', at: iso(4) }, assignees: [] },
    { ticketId: 30, subject: 'Chat du site', name: 'Dominique', startedAt: iso(14), lastSeenAt: iso(0), online: true, ended: false, state: 'waiting', waitingSince: iso(7), firstAnswerSeconds: 40, read: true, last: { from: 'visitor', text: 'Oui, la référence est LX123.', at: iso(7) }, assignees: [{ id: '1', name: 'Daryu' }] },
    { ticketId: 29, subject: 'Chat du site', name: 'Alex Martin', startedAt: iso(25), lastSeenAt: iso(0), online: true, ended: false, state: 'talking', waitingSince: null, firstAnswerSeconds: 65, read: false, last: { from: 'staff', text: 'Je regarde avec le transporteur.', at: iso(1) }, assignees: [{ id: '2', name: 'Lina' }] },
    { ticketId: 28, subject: 'Chat du site', name: 'Sacha', startedAt: iso(90), lastSeenAt: iso(32), online: false, ended: false, state: 'gone', waitingSince: iso(40), firstAnswerSeconds: null, read: null, last: { from: 'visitor', text: 'Je repasse plus tard.', at: iso(40) }, assignees: [] },
    { ticketId: 25, subject: 'Chat du site', name: 'Maxime', startedAt: iso(1500), lastSeenAt: iso(1480), online: false, ended: true, state: 'ended', waitingSince: null, firstAnswerSeconds: 20, read: true, last: { from: 'staff', text: 'Avec plaisir, bonne journée !', at: iso(1481) }, assignees: [{ id: '2', name: 'Lina' }] }] },
  '/api/live-chats/count': { waiting: 2 },
  '/api/widget-settings/preview': q => { const s = q.postDataJSON()?.state || 'form'; try { return { html: readFileSync(new URL(`./screenshots/serveur/apercu-widget-${s}.html`, import.meta.url), 'utf8') }; } catch { return { html: '<p>Widget</p>' }; } },
  '/api/widget-settings': { chat: true, look: { label: 'Une question ?', title: 'Une question ?', intro: 'On te répond du lundi au vendredi.', away: '', color: '#0f766e', side: 'right' }, calendarId: 1, keepHours: 24, portalColor: '#5865f2',
    offer: { on: true, open: false, why: 'hours', next: new Date(now + 3600000).toISOString(), timezone: 'Europe/Paris', people: 2 }, enabled: true, token: '123456789012345678.exempleexempleexemple12', origins: ['https://example.com'], mailReady: true,
    snippet: '<script src="https://ticket.example.com/widget.js" data-datick-widget="123456789012345678.exempleexempleexemple12" async></script>',
    url: 'https://ticket.example.com/widget/123456789012345678.exempleexempleexemple12' },
  '/api/instance/ldap': { enabled: true, label: 'Annuaire', url: 'ldaps://annuaire.example.com:636', startTls: false, tlsVerify: true, ca: '', bindDn: 'cn=datick,dc=example,dc=com', baseDn: 'ou=people,dc=example,dc=com', loginAttr: 'uid', userFilter: '(objectClass=person)', mailAttr: 'mail', nameAttr: 'displayName,cn', group: '', contactsBase: '', contactsFilter: '(&(objectClass=person)(mail=*))', orgAttr: 'company,o', passwordSet: true, configured: true },
  '/api/instance/login-providers': {
    callbackBase: 'https://ticket.example.com/api/auth/oidc', discordApp: true,
    discord: { enabled: true, configured: true },
    google: { enabled: true, clientId: '1234-abcd.apps.googleusercontent.com', secretSet: true, configured: true, callbackUrl: 'https://ticket.example.com/api/auth/oidc/google/callback' },
    microsoft: { enabled: false, clientId: '', tenant: 'common', secretSet: false, configured: false, callbackUrl: 'https://ticket.example.com/api/auth/oidc/microsoft/callback' },
    oidc: { enabled: false, name: '', issuer: '', clientId: '', secretSet: false, configured: false, callbackUrl: 'https://ticket.example.com/api/auth/oidc/oidc/callback' },
  },
  '/api/roles': [
    { id: 1, name: 'Modération', color: '#ef4444', position: 0, members: [{ user_id: '2', username: 'Lina', avatar: null }], tags: [{ id: 1, name: 'Litige', color: '#f97316' }] },
    { id: 2, name: 'Comptabilité', color: '#22c55e', position: 1, members: [], tags: [] },
  ],
  // v12 (ROADMAP 4.4): API keys with rotation, expiry and service accounts
  '/api/api-keys': {
    enabled: true, maxDays: 365, maxGraceHours: 168,
    permissions: ['read_tickets', 'close_tickets', 'read_stats', 'read_reports', 'read_contacts', 'create_tickets', 'reply_tickets', 'update_tickets', 'read_assets', 'write_assets', 'read_itsm', 'write_itsm', 'read_restricted'],
    keys: [
      { id: 1, name: 'Intégration CRM', key_prefix: 'dtk_a1b2c3', permissions: ['read_tickets', 'create_tickets'], created_by: '1', last_used_at: new Date(Date.now() - 600000).toISOString(), last_used_ip: '203.0.113.7', allowed_ips: ['203.0.113.0/24'], expires_at: new Date(Date.now() + 10 * 86400000).toISOString(), active: true, created_at: '2026-09-01T08:00:00Z', rotated_at: new Date(Date.now() - 3600000).toISOString(), previous_until: new Date(Date.now() + 82800000).toISOString(), service_account_id: 1, service_account_name: 'Supervision', revoked_at: null, revoked_by: null, extension_name: null },
      { id: 2, name: 'Extension météo', key_prefix: 'dtk_d4e5f6', permissions: ['read_tickets'], created_by: '1', last_used_at: null, last_used_ip: null, expires_at: null, active: true, created_at: '2026-08-01T08:00:00Z', rotated_at: null, previous_until: null, service_account_id: null, service_account_name: null, revoked_at: null, revoked_by: null, extension_name: 'Météo' },
      { id: 3, name: 'Ancien script', key_prefix: 'dtk_0a0b0c', permissions: ['read_stats'], created_by: '1', last_used_at: null, last_used_ip: null, expires_at: null, active: false, created_at: '2026-05-01T08:00:00Z', rotated_at: null, previous_until: null, service_account_id: null, service_account_name: null, revoked_at: '2026-06-01T08:00:00Z', revoked_by: '1', extension_name: null },
      { id: 4, name: 'Power BI', key_prefix: 'dtk_b1b2b3', permissions: ['read_reports'], created_by: '1', last_used_at: new Date(Date.now() - 7200000).toISOString(), last_used_ip: '203.0.113.9', expires_at: new Date(Date.now() + 120 * 86400000).toISOString(), active: true, created_at: '2026-12-01T08:00:00Z', rotated_at: null, previous_until: null, service_account_id: null, service_account_name: null, revoked_at: null, revoked_by: null, extension_name: null },
    ],
    serviceAccounts: [
      { id: 1, name: 'Supervision', description: 'Alertes de la supervision réseau', owner_id: '2', owner_name: 'Lina', owner_staff: true, permissions: ['read_tickets', 'create_tickets'], active: true, active_keys: 1 },
      { id: 2, name: 'Ancien CRM', description: null, owner_id: '9', owner_name: null, owner_staff: false, permissions: ['read_contacts'], active: false, active_keys: 0 },
    ],
  },
  '/api/users': [
    { user_id: '1', username: 'Daryu', avatar: null, role: 'fondateur', grades: [], vacation_mode: 0, last_login: iso(2) },
    { user_id: '2', username: 'Lina', avatar: null, role: 'support', grades: [{ id: 2, name: 'Support', color: '#22c55e' }], vacation_mode: 0, last_login: iso(90) },
    { user_id: '3', username: 'Malo', avatar: null, role: 'support', grades: [], vacation_mode: 1, last_login: iso(9000) },
    { user_id: '4', username: 'Nouvel arrivant', avatar: null, role: 'nouveau', discord_has_role: 1, grades: [], vacation_mode: 0, last_login: iso(30) },
  ],
  // v16.3: one person, their real rights and the grade each comes from
  '/api/users/2': { user_id: '2', username: 'Lina', avatar: null, role: 'support', vacation_mode: false, first_login: iso(200000), last_login: iso(90),
    grades: [{ id: 2, name: 'Support', color: '#22c55e', by: 'Daryu', at: iso(190000) }], teams: [{ id: 1, name: 'Paiements', color: 'emerald' }], absences: [], languages: ['fr', 'en'], skills: [{ id: 1, name: 'Réseau' }],
    rights: { reason: 'grades', permissions: ['view_tickets', 'claim_ticket', 'reply_ticket', 'create_ticket', 'close_ticket', 'manage_participants', 'view_transcripts', 'manage_users', 'manage_grades', 'manage_settings', 'view_audit', 'manage_rules', 'manage_costs', 'approve_kb'].map((id, i) => ({ id, has: i < 3, from: i < 3 ? [{ id: 2, name: 'Support', color: '#22c55e' }] : [] })),
      grades: [{ id: 1, name: 'Responsable', color: '#6366f1', sees: false, own: false }, { id: 2, name: 'Support', color: '#22c55e', sees: true, own: true }], groups: [{ id: 1, name: 'Modération', color: '#ef4444', member: true, sees: true, tags: ['Litige'] }] } },
  '/api/users/1': { user_id: '1', username: 'Daryu', avatar: null, role: 'fondateur', vacation_mode: false, first_login: iso(300000), last_login: iso(2), grades: [], teams: [], absences: [], languages: ['fr'], skills: [], rights: { reason: 'founder', permissions: [], grades: [], groups: [] } },
  // v20.2: what waits in the team, a change tried before it is made, why a ticket is seen, what was changed
  '/api/team-care': { counts: { people: 6, founders: 1, grades: 2, teams: 2, away: 1 }, policy: 'founders',
    waiting: [{ id: '4', name: 'Nouvel arrivant', role: 'nouveau', since: iso(2000), discord: true }],
    invitations: { pending: [{ id: 2, email: 'nouveau@example.com', role: 'support', grade: 'Support', by: 'Daryu', at: iso(60), until: iso(-60 * 24), soon: true }], expired: [{ id: 5, email: 'oubli@example.com', role: 'support', grade: null, by: 'Daryu', at: iso(60 * 24 * 12), until: iso(60 * 24 * 5), soon: true }] },
    absences: [{ id: 1, userId: '2', name: 'Lina', from: iso(-60 * 24 * 2), to: iso(-60 * 24 * 9), reason: 'Vacances', active: false, open: 4 }, { id: 2, userId: '3', name: 'Malo', from: iso(3000), to: iso(-3000), reason: null, active: true, open: 0 }],
    noGrade: [{ id: '3', name: 'Malo', role: 'support' }], noTeam: [{ id: '2', name: 'Lina', role: 'support' }], idle: [{ id: '3', name: 'Malo', role: 'support', last: iso(60 * 24 * 120), open: 0 }],
    unsafe: [{ id: '1', name: 'Daryu', role: 'fondateur', blocked: true }, { id: '3', name: 'Malo', role: 'support', blocked: false }], groups: [{ id: 2, name: 'Comptabilité', problem: 'tags' }], emptyTeams: [{ id: 2, name: 'Nuit' }],
    guests: [{ id: 1, label: 'Maître Dupont', until: new Date(now + 864e5).toISOString(), uses: 2, last: iso(10) }] },
  '/api/team-care/history': { more: false, entries: [
    { id: 9, action: 'grade_permissions_update', by: 'Daryu', auto: false, at: iso(40), who: null, name: 'Support', from: null, to: null, added: ['close_ticket'], removed: ['view_audit'] },
    { id: 8, action: 'access_role_members', by: 'Daryu', auto: false, at: iso(300), who: null, name: 'Modération', from: null, to: null, added: ['Lina'], removed: ['Malo'] },
    { id: 7, action: 'user_role_change', by: 'Daryu', auto: false, at: iso(900), who: { id: '2', name: 'Lina' }, name: null, from: 'nouveau', to: 'support', added: [], removed: [] },
    { id: 6, action: 'grade_assign', by: 'Daryu', auto: false, at: iso(1000), who: { id: '2', name: 'Lina' }, name: 'Support', from: null, to: null, added: [], removed: [] },
    { id: 5, action: 'absence_start', by: 'system', auto: true, at: iso(3000), who: { id: '3', name: 'Malo' }, name: null, from: iso(3000), to: iso(-3000), added: [], removed: [] }] },
  '/api/team-care/people/2/preview': { role: { from: 'support', to: 'support' }, openBefore: 12, openAfter: 9, gains: ['close_ticket', 'manage_users'], losses: ['reply_ticket'], ticketsMore: 1, ticketsLess: 4 },
  '/api/team-care/people/2/tickets/8': { ticket: { id: 8, subject: 'Commande 1287' }, sees: false, why: [{ id: 'permission', ok: true }, { id: 'grade', ok: false, grade: 'Responsable' }] },
  '/api/team-care/groups/preview': { people: [{ userId: '3', username: 'Malo', gains: [], losses: [], ticketsMore: 0, ticketsLess: 5 }], tickets: 5, alone: false },
  '/api/grades/2/impact': { people: [{ userId: '2', username: 'Lina', gains: [], losses: ['reply_ticket'], seesMore: [], seesLess: [] }] },
  '/api/staff/2': { admin_id: '2', admin_tag: 'Lina', tickets_closed: 17, tickets_claimed: 20, avgRating: '4.5', avgResponseSeconds: 900, activity: [{ day: '2026-12-20', count: 3 }, { day: '2026-12-21', count: 5 }], recentTickets: [{ id: 5, owner_tag: 'cliente', subject: 'Imprimante en panne', priority: 'normal', closed_at: iso(300), created_at: iso(900) }] },
  '/api/tickets': { tickets: [1, 2, 3, 4, 5, 6].map(i => ticket(i, i === 1 ? { next: { type: 'reply', since: iso(190) } } : i === 5 ? { next: { type: 'requester', since: iso(1500) } } : i === 2 ? { ticket_type: 'incident', next: { type: 'first', since: iso(75) } } : i === 3 ? { objectives: { tto: { state: 'breached', dueAt: new Date(Date.now() - 1800000).toISOString(), minutesLate: 30 }, ttr: null } } : {})), total: 6, page: 1, pages: 1, priorityMatrix: true, types: { enabled: true, labels: { incident: 'Panne', request: 'Demande' } } },
  '/api/tickets/8': { ...ticket(8), emailProblem: { status: 'bounced', address: 'client@ext.test', reason: '550 5.1.1 User unknown', at: new Date(Date.now() - 3600000).toISOString() }, resolutionSettings: { enabled: true, autoCloseDays: 7 }, resolved_at: new Date(Date.now() - 3600000).toISOString(), resolution: 'Accès rétabli sur le partage Compta.', resolved_by_tag: 'Daryu', owner_id: 'mail:0123456789abcdef01234567', owner_tag: 'claire@ext.test', subject: 'Accès au partage', participants: [], stages: { open: true, waiting: true, in_progress: true }, transcript: null },
  // v14.9: a person on WhatsApp, more than 24 hours after their last message
  '/api/tickets/9': { ...ticket(9), owner_id: 'wa:0123456789abcdef01234567', owner_tag: 'Marc · +33611222333', subject: 'Livraison en retard', participants: [], assignees: [], tags: [], followLink: true, messaging: { channel: 'whatsapp', label: 'WhatsApp', open: false, until: new Date(Date.now() - 3600000).toISOString(), templates: true } },
  '/api/tickets/9/whatsapp-templates': { left: 2, templates: [
    { name: 'relance', language: 'fr', category: 'UTILITY', named: false, header: '', body: 'Bonjour {{1}}, du nouveau pour {{2}} ?', footer: 'Sunset Shop', fields: [{ part: 'body', key: '1' }, { part: 'body', key: '2' }] },
    { name: 'suivi', language: 'fr', category: 'UTILITY', named: true, header: 'Pour {{prenom}}', body: 'Ta commande est partie.', footer: '', fields: [{ part: 'header', key: 'prenom' }] }] },
  '/api/tickets/8/cc': { available: true, cc: [{ id: 1, address: 'adjoint@ext.test', name: 'Adjoint', added_by: 'email' }, { id: 2, address: 'rh@ext.test', name: null, added_by: 'Daryu', hidden: true }] },
  '/api/tickets/1': { ...ticket(1), side: { total: 2, unread: 1 }, fields: [{ id: 1, label: 'N° de commande', type: 'text', var_name: null, variable: 'commande', value: 'A-1287', editable: true }, { id: 2, label: 'Score fraude', type: 'number', var_name: null, variable: 'score_fraude', value: '12', editable: false }, { id: 3, label: 'Site', type: 'select', choices: ['Paris', 'Lyon', 'Nantes'], var_name: null, variable: 'site', value: 'Marseille', editable: true }, { id: 4, label: 'Matériel remis', type: 'multi', choices: ['Portable', 'Écran', 'Casque'], var_name: null, variable: 'materiel_remis', value: 'Portable', editable: true }, { id: 5, label: 'Livré le', type: 'date', choices: [], var_name: null, variable: 'livre_le', value: '2027-01-31', editable: true }, { id: 6, label: 'Vérifié', type: 'checkbox', choices: [], var_name: null, variable: 'verifie', value: 'non', editable: true }], masked_vars: ['note_interne'], objectives: { tto: { state: 'met', dueAt: new Date(Date.now() + 3600000).toISOString() }, nrt: { state: 'warning', dueAt: new Date(Date.now() + 900000).toISOString(), minutesLeft: 15 }, ttr: { state: 'warning', dueAt: new Date(Date.now() + 5400000).toISOString(), minutesLeft: 90 }, ola: { state: 'ok', dueAt: new Date(Date.now() + 7200000).toISOString(), minutesLeft: 120, teamId: 1 }, policyId: 1, contractId: 1, policyName: 'Incidents urgents', contract: { id: 1, name: 'Support Or 2027', organization: 'Acme', endsOn: '2026-12-01', ended: true, calendar: true } }, priorityMatrix: { enabled: true, matrix: [[1, 1, 1, 1, 2], [1, 1, 2, 2, 3], [2, 2, 3, 4, 4], [2, 3, 4, 5, 5], [3, 4, 5, 5, 5]] }, urgency: 4, impact: 3, priority_level: 4, resolutionSettings: { enabled: true, autoCloseDays: 7 }, ticket_type: 'incident', types: { enabled: true, labels: { incident: 'Panne', request: 'Demande' } }, participants: [], stages: { open: true, waiting: true, in_progress: true }, transcript: null,
    rating: { rating: 4, comment: 'Très rapide, merci !', rated_at: iso(5) } },
  '/api/tickets/1/notes': [
    { id: 1, ticket_id: 1, author_id: '20', author_tag: 'membre1', content: 'Bonjour, je n\'arrive pas à payer.', source: 'user', created_at: iso(50) },
    { id: 2, ticket_id: 1, author_id: '1', author_tag: 'Daryu', content: 'On regarde ça tout de suite.', source: 'reply', created_at: iso(40) },
    { id: 3, ticket_id: 1, author_id: '1', author_tag: 'Daryu', content: 'Note interne : vérifier Stripe', source: 'web', created_at: iso(30), pinned_at: iso(20), pinned_by_tag: 'Daryu' },
    { id: 4, ticket_id: 1, author_id: '2', author_tag: 'membre1', content: 'Voici la capture\nhttps://cdn.discordapp.com/attachments/111111111111111111/222222222222222222/capture.png?ex=ffffffff', source: 'user', created_at: iso(10) },
    // v12 (ROADMAP 4.10): a password masked on arrival, a card number still readable
    { id: 5, ticket_id: 1, author_id: '20', author_tag: 'membre1', content: 'Mon mot de passe : [🔒 ••••••]', source: 'user', created_at: iso(9), hidden: [{ id: 11, note_id: 5, type: 'password', readable: true }], secret_types: [] },
    { id: 6, ticket_id: 1, author_id: '20', author_tag: 'membre1', content: 'Carte 4242 4242 4242 4242', source: 'user', created_at: iso(8), hidden: [], secret_types: ['card'] }],
  '/api/tickets/1/translations': { translations: { 1: { from: 'es', text: 'Traduction affichée sous le message' } }, more: false }, // v12.4
  '/api/tickets/1/secrets': { mode: 'warn', secrets: [
    { id: 13, noteId: null, kind: 'request', type: null, label: 'Mot de passe du routeur', state: 'received', readable: true, by: 'Daryu', createdAt: iso(7), expiresAt: iso(-60), usedAt: iso(6) },
    { id: 12, noteId: null, kind: 'share', type: null, label: 'Accès VPN', state: 'waiting', readable: false, by: 'Daryu', createdAt: iso(8), expiresAt: iso(-1440), usedAt: null },
    { id: 11, noteId: 5, kind: 'masked', type: 'password', label: null, state: 'kept', readable: true, by: 'membre1', createdAt: iso(9), expiresAt: null, usedAt: null }] },
  '/api/tickets/1/secrets/11/reveal': { value: 'Azerty12!' },
  '/api/secrets/link': { brand: LOOK, space: 'Sunset FA', kind: 'share', label: 'Accès VPN', expiresAt: new Date(Date.now() + 864e5).toISOString() },
  '/api/secrets/open': { value: 'Tournesol-2027' },
  '/api/templates': [{ id: 1, name: 'Remboursement', content: 'Bonjour {{username}}', subject: 'paiement', scope: 'shared', suggested: true, mine: true, created_by_id: '1', created_by_tag: 'Daryu', editable: true, use_count: 3 },
    { id: 2, name: 'Dossier transmis', content: 'Bonjour {{username}}, ton dossier {{ticket_id}} est entre de bonnes mains.', subject: null, scope: 'shared', suggested: false, mine: false, editable: false, actions: { assignSelf: true, stage: 'waiting', tagId: 1 }, created_by_id: '2', created_by_tag: 'Lina', use_count: 12 }],
  // v20: a template tried on a ticket, and what happened on it
  '/api/tickets/1/template-preview': { text: 'Bonjour membre1, ton dossier 1 est entre de bonnes mains.', tooLong: false, actions: [{ type: 'assignSelf', state: 'same' }, { type: 'tag', value: 1, name: 'Litige', state: 'do' }, { type: 'stage', value: 'waiting', name: 'En attente', state: 'refused', reason: 'Ce changement de statut n\'est pas prévu par le workflow' }] },
  '/api/tickets/1/journal': { more: true, entries: [
    { id: 90, at: iso(4), action: 'ticket_stage', kind: 'change', label: 'Changement de statut', actor: 'Lina', auto: false, from: { text: 'Ouvert' }, to: { text: 'Attente fournisseur', own: true } },
    { id: 89, at: iso(9), action: 'ticket_priority', kind: 'change', label: 'Priorité modifiée', actor: 'Règle automatique', auto: true, rule: 'Litige : prévenir la modération', from: { text: 'Normal' }, to: { text: 'Urgent' } },
    { id: 85, at: iso(60), action: 'ticket_assign', kind: 'people', label: 'Attribution', actor: 'Daryu', auto: false, to: { text: 'Lina', own: true } },
    { id: 80, at: iso(1500), action: 'ticket_snooze', kind: 'change', label: 'Ticket mis en attente', actor: 'Daryu', auto: false, until: iso(-900) },
    { id: 71, at: iso(1600), action: 'ticket_open', kind: 'exchange', label: 'Ticket ouvert', actor: 'membre1', auto: false }] },
  '/api/dashboard/stats': { unclaimedTickets: 3, openTickets: 8, closedToday: 4, avgRating: 4.6, openedToday: 6, closedTickets: 112, totalRatings: 58, avgResponseSeconds: 1260, avgResolutionSeconds: 15600, claimRate: 63, totalTickets: 120, priorityBreakdown: { low: 2, normal: 5, urgent: 1 } },
  '/api/dashboard/activity': { opened: days(14), closed: days(14), unclaimed: days(14) },
  '/api/dashboard/heatmap': Array.from({ length: 24 }, (_, hour) => ({ hour, count: (hour * 3) % 7 })),
  '/api/email/signing': { domains: [{ domain: 'example.com', used: true, keys: [{ id: 1, active: false, checkedAt: null, dnsOk: null, record: { name: 'datick2612ab12._domainkey.example.com', value: 'v=DKIM1; k=rsa; p=MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAexemple' } }] }], // v12.4
    addresses: [{ address: 'support@example.com', used: true, certificate: { id: 2, name: 'Support Example', issuer: 'AC Exemple', expiresAt: '2027-11-02T00:00:00Z', expired: false } }, { address: 'facturation@example.com', used: true, certificate: null }] },
  '/api/email/quarantine': [{ id: 1, from_address: 'promo@pub.example', from_name: 'Promo', subject: 'Gagnez un voyage', excerpt: 'Cliquez ici pour gagner', reason: 'Signalé comme spam par le serveur de messagerie (score 9.1)', score: 9.1, received_at: new Date(Date.now() - 3600000).toISOString() }],
  '/api/tickets/pinned': [{ id: 8, subject: 'Commande 1287', status: 'open', priority: 'high', stage: 'open', owner_tag: 'client@ext.test' }],
  '/api/tickets/trash': { days: 30, items: [{ id: 5, subject: 'Doublon commande', owner_tag: 'client@ext.test', closed_at: new Date(Date.now() - 86400000 * 3).toISOString(), deleted_at: new Date(Date.now() - 86400000).toISOString(), deleted_by: 'Daryu', purge_at: new Date(Date.now() + 86400000 * 29).toISOString() }] },
  // v21.1: the search page and the palette (the page of one type has the same shape)
  '/api/search/recent': ['imprimante bureau 12', 'facture novembre'],
  '/api/search/results': { terms: ['commande'], groups: [
    { type: 'tickets', total: 7, capped: false, items: [{ id: 8, subject: 'Commande 1287', owner: 'client@ext.test', status: 'open', priority: 'urgent', at: iso(300) }, { id: 3, subject: null, owner: 'commande-pro', status: 'closed', priority: 'normal', at: iso(9000), field: { label: 'N° de commande', value: 'COMMANDE-77' } }] },
    { type: 'messages', total: 1000, capped: true, items: [{ id: 1, subject: 'Problème de paiement 1', owner: 'membre1', status: 'open', hits: 2, match: { id: 12, author_tag: 'membre1', source: 'user', created_at: iso(200), snippet: 'Ma commande n\'est toujours pas arrivée, le suivi ne bouge plus depuis lundi.' } }] },
    { type: 'contacts', total: 1, capped: false, items: [{ id: '200000000000000005', name: 'Claire Commande', email: 'claire@ext.test', organization: 'Acme', tickets: 4, open: 1 }] },
    { type: 'articles', total: 2, capped: false, items: [{ id: 3, question: 'Comment suivre ma commande ?', category: 'Livraison', published: true, excerpt: null }, { id: 5, question: 'Délais de livraison', category: null, published: false, excerpt: 'Une commande part sous 48 heures.' }] },
    { type: 'organizations', total: 1, capped: false, items: [{ id: 1, name: 'Commande & Cie', parent: 'Acme' }] },
    { type: 'assets', total: 1, capped: false, items: [{ id: 1, name: 'Poste des commandes', serial: 'SN-4521', location: 'Entrepôt', type: 'Portable' }] },
    { type: 'objects', total: 0, capped: false, items: [] }] },
  '/api/search': { tickets: [{ id: 8, subject: 'Commande 1287', status: 'open', owner_tag: 'client@ext.test' }], articles: [], organizations: [{ id: 1, name: 'Acme' }], assets: [] },
  '/api/ticket-views/pinned': [{ id: 3, name: 'Urgents VIP', filters: { status: 'open', priority: 'urgent' }, pinned: true }],
  '/api/ticket-views/share-options': { teams: [{ id: 1, name: 'Niveau 1' }], roles: [{ id: 2, name: 'Superviseurs' }], all: true },
  '/api/tickets/counts': { open: 12, to_answer: 5, mine: 4, unassigned: 3, following: 1, waiting: 2, in_progress: 5, urgent: 1, sla: 0, closed: 140, all: 152, 3: 1 },
  '/api/email/diagnostics': { level: 'bad', inbound: { mode: 'webhook', lastAt: new Date(Date.now() - 120000).toISOString(), received24h: 14, received7d: 96, created7d: 31, quarantined7d: 2, quarantineNow: 1 },
    outbound: { sent24h: 12, sent7d: 80, failed7d: 1, cancelled7d: 0, pendingNow: 1, oldestPendingMinutes: 20, lastSentAt: new Date(Date.now() - 600000).toISOString(), lastFailure: { at: new Date(Date.now() - 7200000).toISOString(), error: '550 5.1.1 User unknown' }, topErrors: [{ error: '550 5.1.1 User unknown', count: 1 }, { error: 'connect ETIMEDOUT 203.0.113.5:587', count: 2 }] },
    checks: [{ key: 'inbound', level: 'ok', label: 'Réception par webhook : dernier message reçu', at: new Date(Date.now() - 120000).toISOString() }, { key: 'failed', level: 'bad', label: 'Messages abandonnés sur 7 jours (voir la file d\'envoi)', count: 1 }, { key: 'pending', level: 'ok', label: 'File d\'envoi à jour', count: 1 }, { key: 'quarantine', level: 'warn', label: 'Messages mis en quarantaine sur 7 jours', count: 2 }] },
  '/api/email/outbox': { counts: { pending: 1, sending: 0, sent: 12, failed: 1, bounced: 1, cancelled: 0 }, items: [
    { id: 4, ticket_id: 8, to_address: 'client@ext.test', subject: 'Re: [Ticket #8] Commande 1287', status: 'bounced', attempts: 1, next_attempt_at: null, last_error: '550 5.1.1 User unknown', created_at: new Date(Date.now() - 5400000).toISOString(), sent_at: new Date(Date.now() - 5400000).toISOString() },
    { id: 3, ticket_id: 8, to_address: 'client@ext.test', subject: 'Re: [Ticket #8] Commande 1287', status: 'pending', attempts: 2, next_attempt_at: new Date(Date.now() + 900000).toISOString(), last_error: 'connect ETIMEDOUT 203.0.113.5:587', created_at: new Date(Date.now() - 1200000).toISOString(), sent_at: null },
    { id: 2, ticket_id: 5, to_address: 'ancien@ext.test', subject: 'Re: [Ticket #5] Accès VPN', status: 'failed', attempts: 1, next_attempt_at: null, last_error: '550 5.1.1 User unknown', created_at: new Date(Date.now() - 7200000).toISOString(), sent_at: null },
    { id: 1, ticket_id: 8, to_address: 'client@ext.test', subject: 'Re: [Ticket #8] Commande 1287', status: 'sent', attempts: 1, next_attempt_at: null, last_error: null, created_at: new Date(Date.now() - 86400000).toISOString(), sent_at: new Date(Date.now() - 86400000).toISOString() }] },
  '/api/webhook-deliveries': { counts: { pending: 1, sending: 0, delivered: 24, failed: 1, cancelled: 0 }, items: [
    { id: 3, delivery_id: 'b7d1c0a4-1f2e-4c55-9a51-0c3d2e1f4a10', target: 'space', ticket_id: 8, url: 'https://hooks.example.com/datick', event: 'ticket_reply', status: 'pending', attempts: 2, response_status: 503, last_error: 'HTTP 503', next_attempt_at: new Date(Date.now() + 300000).toISOString(), created_at: new Date(Date.now() - 600000).toISOString(), delivered_at: null },
    { id: 2, delivery_id: '4e0f5a7b-8c21-4d3e-b6a9-1f2e3d4c5b60', target: 'ext:1', ticket_id: 5, url: 'https://ext.example.com/hook', event: 'ticket_close', status: 'failed', attempts: 8, response_status: null, last_error: 'connect ECONNREFUSED', next_attempt_at: null, created_at: new Date(Date.now() - 172800000).toISOString(), delivered_at: null },
    { id: 1, delivery_id: '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d', target: 'space', ticket_id: 8, url: 'https://hooks.example.com/datick', event: 'ticket_open', status: 'delivered', attempts: 1, response_status: 200, last_error: null, next_attempt_at: null, created_at: new Date(Date.now() - 86400000).toISOString(), delivered_at: new Date(Date.now() - 86400000).toISOString() }] },
  '/api/staff/me/signature': { signature: 'Daryu — support Sunset' },
  '/api/instance/mail-oauth': { google: { clientId: 'gid.apps', secretSet: true, configured: true, callbackUrl: 'https://ticket.example/api/email/oauth/google/callback' },
    microsoft: { clientId: '', tenant: 'common', secretSet: false, configured: false, callbackUrl: 'https://ticket.example/api/email/oauth/microsoft/callback' } },
  '/api/ticket-retention': { mode: 'anonymize', months: 36, archiveMonths: 12, due: 42 },
  '/api/surveys/settings': { version: 3, message: { ask: 'Comment s\'est passée ton expérience avec notre équipe ?', link: 'Ton avis en une minute : https://datick.example.com/enquete#…', space: 'Sunset FA' }, delayMinutes: 1440, mode: 'builtin', externalUrl: '', questions: [{ id: 'q1', label: 'Le délai vous a-t-il convenu ?', type: 'yesno' }] },
  // v22.2: the page « Satisfaction »
  '/api/surveys/overview': { total: 31, comments: 12, average: 4.3, distribution: [{ rating: 1, count: 2 }, { rating: 2, count: 1 }, { rating: 3, count: 3 }, { rating: 4, count: 6 }, { rating: 5, count: 19 }], before: { total: 27, average: 4.1, ratePct: 58 }, threshold: 2, mode: 'builtin',
    survey: { sent: 40, answered: 26, ratePct: 65, questions: [{ id: 'q1', label: 'Le délai vous a-t-il convenu ?', type: 'yesno', answers: 18, yesPct: 81 }, { id: 'q1', label: 'Le support a-t-il été rapide ?', type: 'yesno', answers: 8, yesPct: 75, past: true }] },
    waiting: { new: 2, taken: 1, mine: 1, contacted: 4, oldest: iso(4300), first: RATINGS.slice(0, 2) } },
  '/api/surveys/versions': { current: 3, versions: [
    { number: 3, by: 'Daryu', at: iso(9000), sent: 22, answered: 14, settings: { delayMinutes: 1440, mode: 'builtin', externalUrl: '', questions: [{ id: 'q1', label: 'Le délai vous a-t-il convenu ?', type: 'yesno' }] } },
    { number: 2, by: 'Lina', at: iso(90000), sent: 18, answered: 12, settings: { delayMinutes: 0, mode: 'builtin', externalUrl: '', questions: [{ id: 'q1', label: 'Le support a-t-il été rapide ?', type: 'yesno' }] } },
    { number: 0, by: null, at: null, sent: 0, answered: 0, settings: { delayMinutes: 0, mode: 'builtin', externalUrl: '', questions: [] } }] },
  '/api/surveys/responses': req => { const low = new URL(req.url()).searchParams.get('basses') === '1', rows = RATINGS.filter(r => !low || r.low); return { rows, total: rows.length, threshold: 2 }; },
  '/api/surveys/responses/1': { ...RATINGS[0], ownerId: '200000000000000005', threshold: 2, version: 2, answers: [{ label: 'Le support a-t-il été rapide ?', type: 'yesno', value: false }, { label: 'Que pouvons-nous améliorer ?', type: 'text', value: 'Prévenir quand ça prend du temps' }],
    history: [], others: [{ id: 3, ticketId: 21, rating: 5, at: iso(80000) }] },
  '/api/surveys/stats': { days: 30, sent: 40, answered: 26, ratePct: 65, questions: [{ id: 'q1', label: 'Le délai vous a-t-il convenu ?', type: 'yesno', answers: 26, yesPct: 81 }] },
  '/api/analytics/scheduled': { mail: true, reports: [
    { id: 1, name: 'Hebdo direction', content: 'breakdown', options: null, by: 'organization', days: 7, format: 'xlsx', frequency: 'weekly', weekday: 1, monthday: 1, time: '08:00', timezone: 'Europe/Paris', recipients: ['direction@example.com', 'compta@example.com'], active: true, nextRunAt: iso(-1440), lastSentAt: iso(8640), ownerId: '1', ownerName: 'Daryu', last: { result: 'done', reason: null, mode: 'auto', at: iso(8640) } },
    { id: 2, name: 'Bilan clients', content: 'builder', options: { rows: 'organization', cols: null, measures: ['opened', 'ttrMetPct'], compare: true }, by: 'team', days: 30, format: 'pdf', frequency: 'monthly', weekday: 1, monthday: 5, time: '09:30', timezone: 'Europe/Paris', recipients: ['client@example.com'], active: true, nextRunAt: iso(-20000), lastSentAt: null, ownerId: '1', ownerName: 'Daryu', last: { result: 'failed', reason: 'refused', mode: 'auto', at: iso(23000) } },
  ], others: [
    { kind: 'weekly', active: true, nextRunAt: iso(-1440), last: { result: 'done', reason: null, mode: 'auto', at: iso(8640) } }, { kind: 'monthly', active: false, nextRunAt: null, last: null }, { kind: 'org', active: true, count: 2, nextRunAt: iso(-12000), last: null },
  ] },
  '/api/analytics/scheduled/preview': { subject: 'Mon espace — Hebdo direction', text: 'Bonjour,\n\nVoici le rapport « Hebdo direction » des 7 derniers jours (31 ticket(s)), en pièce jointe.\n\nCe rapport programmé se règle dans Analytiques → Rapports programmés.\n\n— Envoyé par Datick', total: 31, period: { from: iso(10080), to: iso(0) }, month: null, next: [iso(-1440), iso(-11520), iso(-21600)], stats: null,
    file: { name: 'rapport-team-2026-12-23.xlsx', size: 4821, format: 'xlsx' }, table: { header: ['Groupe', 'Tickets ouverts', 'Fermés', 'Encore ouverts', '1re réponse médiane (min)'], rows: [['Paiements', 14, 11, 3, 38], ['Technique', 10, 9, 1, 51], ['Sans équipe', 7, 3, 4, '']], more: 2 } },
  '/api/analytics/sendings': { total: 4, rows: [
    { id: 4, kind: 'scheduled', refId: 1, name: 'Hebdo direction', mode: 'auto', format: 'xlsx', recipients: [{ to: 'direction@example.com', ok: true }, { to: 'compta@example.com', ok: true }], total: 31, result: 'done', reason: null, at: iso(8640), known: true },
    { id: 3, kind: 'weekly', refId: null, name: null, mode: 'auto', format: null, recipients: [{ channel: '1' }], total: 31, result: 'done', reason: null, at: iso(8700), known: false },
    { id: 2, kind: 'scheduled', refId: 2, name: 'Bilan clients', mode: 'manual', format: 'pdf', recipients: [{ to: 'client@example.com', ok: false, why: 'refused' }], total: 90, result: 'failed', reason: 'refused', at: iso(23000), known: true },
    { id: 1, kind: 'org', refId: 1, name: 'Acme', mode: 'auto', format: 'pdf', recipients: [], total: null, result: 'failed', reason: 'no_email', at: iso(33000), known: false },
  ] },
  '/api/analytics/saved': { reports: [
    { id: 1, name: 'Délais des clients', shared: false, mine: true, ownerName: 'Daryu', options: { rows: 'organization', cols: null, measures: ['opened', 'ttrMetPct'], compare: false, days: 90 } },
    { id: 2, name: 'Canaux par mois', shared: true, mine: false, ownerName: 'Collègue', options: { rows: 'channel', cols: 'month', measures: ['opened'], compare: false, days: 365 } },
  ] },
  '/api/reports/weekly': { from: iso(10080), to: iso(0), opened: 31, closed: 27, unclaimed: 4, responseSeconds: 2520, resolutionSeconds: 34200, staff: [{ name: 'Daryu', closed: 18, claimed: 21, responseSeconds: 2280, rating: 4.6 }, { name: 'Collègue', closed: 9, claimed: 12, responseSeconds: null, rating: null }] },
  '/api/reports/monthly': { month: '2026-11', label: 'novembre 2026', opened: 128, closed: 119, daily: [], firstResponse: { answered: 120, unanswered: 8, medianMinutes: 42, avgMinutes: 95, within1h: 61 }, stages: [{ stage: 'open', label: 'Ouvert', slaHours: 4, measured: 128, breached: 9, medianMinutes: 38, compliance: 93 }],
    satisfaction: { total: 26, average: 4.4, distribution: [] }, staff: [{ name: 'Daryu', closed: 71, rating: 4.6 }, { name: 'Collègue', closed: 48, rating: null }], subjects: [{ subject: 'Paiement', n: 52 }, { subject: 'Connexion', n: 31 }] },
  '/api/analytics/breakdown': { by: 'team', days: 30, total: 31, truncated: false, rows: [
    { key: '1', label: 'Facturation', opened: 18, closed: 15, stillOpen: 3, firstResponseMedianMin: 42, resolutionMedianHours: 6.5, avgRating: 4.6, ratings: 9, timeHours: 7.5 },
    { key: '', label: 'Sans équipe', opened: 13, closed: 9, stillOpen: 4, firstResponseMedianMin: null, resolutionMedianHours: null, avgRating: null, ratings: 0, timeHours: 0 }] },
  // v12 (ROADMAP 3.7): report builder (with the previous period) and NOC mode
  '/api/analytics/builder': { rows: 'team', cols: null, measures: ['opened', 'firstResponseMedianMin', 'firstResponseP90Min'], compare: true,
    period: { from: iso(43200), to: iso(0) }, previous: { from: iso(86400), to: iso(43200), tickets: 25 }, total: 31, truncated: false, columns: null, moreLines: 0,
    lines: [
      { key: '1', label: 'Facturation', tickets: 18, total: { opened: 18, firstResponseMedianMin: 42, firstResponseP90Min: 185 }, prev: { opened: 14, firstResponseMedianMin: 55, firstResponseP90Min: 170 }, cells: null, prevCells: null },
      { key: '', label: 'Sans équipe', tickets: 13, total: { opened: 13, firstResponseMedianMin: null, firstResponseP90Min: null }, prev: { opened: 11, firstResponseMedianMin: null, firstResponseP90Min: null }, cells: null, prevCells: null }],
    grand: { total: { opened: 31, firstResponseMedianMin: 42, firstResponseP90Min: 185 }, prev: { opened: 25, firstResponseMedianMin: 55, firstResponseP90Min: 170 } } },
  '/api/analytics/noc': { generatedAt: iso(0), soonMinutes: 60, open: 27, unassigned: 6, waiting: 4, oldestWaitingAt: iso(95), breached: 2, atRisk: 3, urgent: 1,
    today: { opened: 12, closed: 9, answered: 10, firstResponseMedianMin: 18, firstResponseP90Min: 64 },
    oldest: [{ id: 41, subject: 'Imprimante du 2e étage hors service', createdAt: iso(95), team: 'Support N1' }],
    teams: [{ id: 1, name: 'Support N1', open: 19, unassigned: 4, breached: 2 }, { id: null, name: null, open: 8, unassigned: 2, breached: 0 }],
    incidents: [{ id: 3, title: 'Panne de la messagerie', state: 'identified', createdAt: iso(50), tickets: 7 }] },
  // v12 (ROADMAP 2.3): SLA history of a ticket, compliance report
  '/api/tickets/1/sla': { canJustify: true, events: [
    { id: 1, kind: 'pause', objective: null, at: iso(300), dueAt: null, minutes: null, justified: false, justification: null, justifiedBy: null, justifiedAt: null },
    { id: 2, kind: 'resume', objective: null, at: iso(240), dueAt: null, minutes: 60, justified: false, justification: null, justifiedBy: null, justifiedAt: null },
    { id: 3, kind: 'breach', objective: 'nrt', at: iso(120), dueAt: iso(120), minutes: null, justified: true, justification: 'Panne du fournisseur, attente de son retour', justifiedBy: 'Daryu', justifiedAt: iso(60) },
    { id: 4, kind: 'breach', objective: 'tto', at: iso(100), dueAt: iso(100), minutes: null, justified: false, justification: null, justifiedBy: null, justifiedAt: null }] },
  '/api/analytics/sla-compliance': { from: '2026-11-10', to: '2026-12-09', tickets: 42, truncated: false,
    objectives: { tto: { met: 38, missed: 4, justified: 1, rate: 92.7 }, nrt: { met: 60, missed: 5, justified: 2, rate: 95.2 }, ttr: { met: 30, missed: 6, justified: 0, rate: 83.3 }, ola: { met: 0, missed: 0, justified: 0, rate: null } },
    all: { met: 128, missed: 15, justified: 3, rate: 91.4 },
    byPolicy: [{ id: 1, name: 'Incidents urgents', all: { met: 40, missed: 8, justified: 1, rate: 85.1 } }, { id: 2, name: 'Par défaut', all: { met: 88, missed: 7, justified: 2, rate: 94.6 } }],
    byTeam: [{ id: null, name: null, all: { met: 20, missed: 2, justified: 0, rate: 90.9 } }, { id: 1, name: 'Support', all: { met: 108, missed: 13, justified: 3, rate: 91.5 } }],
    byContract: [{ id: null, name: null, all: { met: 90, missed: 10, justified: 2, rate: 91.8 } }, { id: 1, name: 'Support Or 2027 · Acme', all: { met: 38, missed: 5, justified: 1, rate: 90.5 } }],
    contracts: [{ id: 1, name: 'Support Or 2027', organization: 'Acme', startsOn: '2026-01-01', endsOn: '2026-12-31' }] },
  '/api/analytics/forecast': (() => {
    const at = n => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10), base = [9, 24, 21, 18, 19, 15, 6];
    const next = Array.from({ length: 14 }, (_, i) => { const e = base[new Date(Date.now() + i * 864e5).getUTCDay()]; return { date: at(i), expected: e + 0.4, low: Math.max(0, e - 6), high: e + 7, closed: false, open: 27 + i, present: i > 3 && i < 9 ? 4 : 6 }; });
    return { horizon: 14, today: at(0), known: 84, needed: 28, ready: true, open: 27, next, history: Array.from({ length: 28 }, (_, i) => ({ date: at(i - 28), count: base[new Date(Date.now() + (i - 28) * 864e5).getUTCDay()] + ((i * 7) % 5) - 2 })),
      total: { expected: 229, low: 205, high: 253 }, before: 214, change: 7, openAtEnd: 40, hours: { perTicket: 0.6, total: 137, timed: 312 }, staff: 6, error: 9 };
  })(),
  '/api/analytics/tickets': { total: 31, tickets: [
    { id: 128, subject: 'Paiement refusé', owner_tag: 'claire@client.example', assignees: 'Daryu', status: 'open', created_at: iso(30) },
    { id: 121, subject: 'Connexion impossible depuis ce matin avec le nouveau mot de passe', owner_tag: 'membre1', assignees: null, status: 'open', created_at: iso(400) },
    { id: 97, subject: null, owner_tag: 'membre2', assignees: 'Léa, Daryu', status: 'closed', created_at: iso(4000) },
  ] },
  '/api/analytics/volume': { opened: days(30), closed: days(30) },
  '/api/analytics/hourly': Array.from({ length: 24 }, (_, hour) => ({ hour, count: (hour * 5) % 9 })),
  '/api/analytics/subjects': [{ subject: 'Paiement', count: 12 }, { subject: 'Connexion', count: 7 }, { subject: 'Autre', count: 3 }],
  '/api/analytics/response-trend': days(30).map(d => ({ date: d.date, avgMinutes: d.count * 4 })),
  '/api/audit': { rows: [{ id: 1, actor_id: '1', actor_tag: 'Daryu', action: 'ticket_close', source: 'dashboard', ticket_id: 1, details: { reason: 'résolu' }, created_at: iso(5) },
    { id: 2, actor_id: '1', actor_tag: 'Daryu', action: 'helpdesk_import', source: 'dashboard', ticket_id: null, details: { source: 'zendesk', kind: 'contacts', created: 118, updated: 4, skipped: 0, errors: 2 }, created_at: iso(60) },
    { id: 3, actor_id: null, actor_tag: null, action: 'space_backup_failed', source: 'system', ticket_id: null, details: { target: 's3', auto: true, error: 'S3 envoi : HTTP 403 AccessDenied' }, created_at: iso(120) }], total: 3, page: 1, pages: 1 },
  // v20.4: state of the data, of the instance, and what a file or a setting would change
  '/api/data-health': { waiting: [
      { id: 'backup-unreadable', level: 'error', part: 'backup', at: iso(300), error: 'Archive incomplète : il manque des lignes' }, { id: 'import-refused', level: 'warn', part: 'imports', at: iso(2000), n: 2 },
      { id: 'retention-delete', level: 'warn', part: 'retention', n: 42 }, { id: 'test-old', level: 'info', part: 'test', at: iso(60 * 24 * 40) }],
    cards: { backup: { enabled: true, frequency: 'daily', hour: 3, weekday: 1, target: 's3', keep: 7, monthly: true, last: { at: iso(300), ok: true, error: null }, sent: { at: iso(300), size: 18874368 }, downloadedAt: null, check: { at: iso(300), ok: false, rows: null, files: null, error: 'Archive incomplète : il manque des lignes' } },
      imports: { runs: 2, last: { source: 'zendesk', kind: 'contacts', at: iso(2000), created: 118, updated: 4, refused: 2 } }, test: { exists: true, at: iso(60 * 24 * 40) },
      retention: { mode: 'delete', months: 36, archiveMonths: 12, due: 42, last: iso(1440) }, journal: { lines: 1840, checkedAt: iso(60), ok: true }, files: { files: 214, bytes: 1782579200, limitMb: 2000, share: 0.85 } } },
  '/api/instance/attention': { waiting: [{ id: 'offsite-failed', level: 'warn', error: 'La copie hors du serveur a échoué : clé d\'accès refusée' }, { id: 'jobs-late', level: 'warn', n: 1 }, { id: 'update-available', level: 'info' }] },
  '/api/imports/runs': { total: 2, rows: [
    { id: 2, source: 'zendesk', kind: 'contacts', format: 'csv', update: true, by: 'Daryu', at: iso(2000), finishedAt: iso(1999), created: 118, updated: 4, skipped: 0, refused: 2, lines: [{ line: 7, why: 'email' }, { line: 31, why: 'name' }], error: null },
    { id: 1, source: 'glpi', kind: 'tickets', format: 'csv', update: false, by: 'Daryu', at: iso(9000), finishedAt: iso(8999), created: 540, updated: 0, skipped: 12, refused: 0, lines: [], error: null }] },
  '/api/imports': { rows: 4, created: 2, updated: 0, skipped: 1, refusedCount: 1, errors: ['Ligne 4 : adresse e-mail manquante ou invalide'], refused: [{ line: 4, why: 'email' }], dryRun: true,
    sample: [{ line: 1, title: 'Alice Martin', who: 'alice@example.com', organization: 'Client A', result: 'create' }, { line: 2, title: 'Bruno Petit', who: 'bruno@example.com', organization: null, result: 'create' },
      { line: 3, title: 'Chloé Roy', who: 'chloe@example.com', organization: 'Client B', result: 'skip' }, { line: 4, title: 'Sans adresse', who: null, organization: null, result: 'refuse' }],
    analysis: { columns: [{ name: 'Ref', sample: '1001' }, { name: 'Courriel', sample: 'alice@example.com' }, { name: 'Nom complet', sample: 'Alice Martin' }, { name: 'Société', sample: 'Client A' }, { name: 'Couleur', sample: 'bleu' }],
      fields: [{ id: 'id', column: null, required: false }, { id: 'email', column: 'Courriel', required: true }, { id: 'name', column: null, required: false }, { id: 'organization', column: 'Société', required: false }] } },
  '/api/ticket-retention/preview': { due: 12, archived: 96, oldest: [{ id: 3, closedAt: '2023-02-01T10:00:00.000Z' }, { id: 8, closedAt: '2023-03-12T10:00:00.000Z' }] },
  '/api/config/import/preview': { from: 'Boutique', items: [{ id: 'tags:Litige', section: 'tags', name: 'Litige', kind: 'changed' }, { id: 'forms:Retour colis', section: 'forms', name: 'Retour colis', kind: 'added' }, { id: 'config:ticket_prefix', section: 'config', name: 'ticket_prefix', kind: 'changed', before: 'ticket', after: 'aide' }] },
  // v21: « Mon activité » (utils/myActivity.js) and the home page (utils/myDay.js)
  '/api/staff/me/activity': { period: '30',
    figures: { closed: 18, claimed: 21, replies: 64, tickets: 22, notes: 9, timeSeconds: 41400, responseMedian: 2520, responseMean: 3900, responses: 15, rating: 4.58, ratings: 12 },
    previous: { closed: 12, claimed: 21, replies: 71, tickets: 25, notes: 4, timeSeconds: 36000, responseMedian: 3600, responseMean: 4100, responses: 14, rating: 4.4, ratings: 9 },
    team: { closedPerMember: 14, responseMedian: 3300, rating: 4.3 }, openAssigned: 3, rank: { rank: 2, of: 6, handled: 21 },
    distribution: [0, 1, 0, 2, 9].map((count, i) => ({ rating: i + 1, count })),
    comments: [{ ticketId: 7, rating: 5, comment: 'Très rapide, merci !', at: iso(300), readable: true }, { ticketId: 9, rating: 2, comment: 'Trop long pour un simple échange.', at: iso(9000), readable: false }],
    recent: [{ id: 8, subject: 'Commande 1287', owner: 'client@ext.test', status: 'open', priority: 'urgent', at: iso(40) }, { id: 3, subject: null, owner: 'membre3', status: 'closed', priority: 'normal', at: iso(3000) }],
    days: Array.from({ length: 56 }, (_, i) => ({ day: new Date(now - (55 - i) * 864e5).toISOString().slice(0, 10), count: i % 7 > 4 ? 0 : (i * 5) % 13 })),
    weekly: Array.from({ length: 12 }, (_, i) => ({ week: new Date(now - (11 - i) * 7 * 864e5).toISOString().slice(0, 10), replies: (i * 7) % 11, closed: i % 4, rating: i % 3 ? 4 + (i % 2) * 0.5 : null })) },
  '/api/goals': { enabled: true, year: 2026, month: 12, target: 40, own: 40, defaultTarget: 50, achieved: 21, daysLeft: 8 },
  '/api/dashboard/today': { next: null, away: [{ userId: '2', username: 'Lina', until: iso(-3000) }], items: [
    { key: 'change-1', kind: 'change', title: 'Remplacement du pare-feu', at: iso(30), endsAt: iso(-90), path: '/changements/1' },
    { key: 'task-4', kind: 'task', title: 'Préparer le poste de Paul', at: iso(-60), ticketId: 8, subject: 'Commande 1287', path: '/tickets/8?onglet=travail' },
    { key: 'message-2', kind: 'message', title: 'Accès au partage', at: iso(-120), ticketId: 8, path: '/tickets/8' }] },
  '/api/dashboard/moves': { days: 3, total: 8, items: Array.from({ length: 8 }, (_, i) => ({ id: 20 + i, subject: i === 3 ? null : `Accès au dossier partagé ${i + 1}`, owner: 'claire@ext.test', status: 'open', at: iso(20 + i * 60), more: i ? 0 : 2,
    what: i ? [{ kind: 'reply', n: 1, actor: 'Lina', at: iso(20 + i * 60) }] : [{ kind: 'message', n: 2, actor: 'claire@ext.test', at: iso(20) }, { kind: 'event', action: 'ticket_priority', label: 'Priorité modifiée', n: 1, auto: true, at: iso(50) }] })) },
  '/api/incidents': [{ id: 1, title: 'Paiements par carte indisponibles', message: 'Notre prestataire est en panne, ne réessaie pas pour l’instant.', subjects: ['Paiement'], notify_on_resolve: true, created_by_tag: 'Daryu', created_at: iso(90), resolved_at: null, members: 7, tickets: 8,
    // v12 (ROADMAP 3.2): state and scope
    state: 'identified', public: true, organization_ids: [1], service_ids: [], component_ids: [], openTickets: 5, roles: { lead: { userId: '1', name: 'Daryu' } }, lastUpdate: { message: 'Le prestataire a trouvé la cause, retour prévu vers 15 h.', at: iso(30) } },
    { id: 2, title: 'Connexion lente', message: 'Résolu', subjects: null, notify_on_resolve: false, created_by_tag: 'Daryu', created_at: iso(5000), resolved_at: iso(4000), resolved_by_tag: 'Daryu', members: 3, tickets: 3, reviewed: true }],
  '/api/incidents/1': { next: { code: 'incident_monitor' }, id: 1, title: 'Paiements par carte indisponibles', message: 'Notre prestataire est en panne.', subjects: ['Paiement'], notify_on_resolve: true, created_by_tag: 'Daryu', created_at: iso(90), resolved_at: null, members: 7, tickets: 8, openTickets: 5,
    state: 'identified', public: true, organization_ids: [1], service_ids: [], component_ids: [3], hidden: 0, roles: { lead: { userId: '1', name: 'Daryu' } }, scope: { organizations: ['Acme'], services: [], components: ['Paiement'] },
    componentStates: [{ id: 3, name: 'Paiement', status: 'partial_outage', base: 'operational', hold: 'partial_outage', others: [{ type: 'incident', id: 7, title: 'Lenteurs chez l’hébergeur', status: 'degraded' }] }],
    linked: [{ id: 1, subject: 'Problème de paiement 1', status: 'open', owner_tag: 'client@ext.test', source: 'auto' }, { id: 8, subject: 'Commande 1287', status: 'open', owner_tag: 'claire@ext.test', source: 'manual' }],
    updates: [
      { id: 3, kind: 'update', state: 'identified', message: 'Le prestataire a trouvé la cause, retour prévu vers 15 h.', public: true, propagated: { tickets: 5, members: 5, subscribers: 12 }, authorTag: 'Daryu', createdAt: iso(30) },
      { id: 4, kind: 'role', propagated: { role: 'lead', name: 'Daryu' }, authorTag: 'Daryu', createdAt: iso(55) },
      { id: 2, kind: 'linked', message: '3', authorTag: 'Daryu', createdAt: iso(60) },
      { id: 1, kind: 'opened', state: 'investigating', message: 'Notre prestataire est en panne.', authorTag: 'Daryu', createdAt: iso(90) }] },
  '/api/incidents/2': { next: { code: 'incident_actions', count: 1 }, id: 2, title: 'Connexion lente', message: 'Résolu', subjects: null, notify_on_resolve: false, created_by_tag: 'Daryu', created_at: iso(5000), resolved_at: iso(4000), members: 3, tickets: 3, openTickets: 0, state: 'monitoring', public: false,
    organization_ids: [], service_ids: [], component_ids: [], hidden: 0, linked: [], roles: {}, scope: {}, updates: [{ id: 'action-1', kind: 'action', message: 'Acheter un routeur de secours', propagated: { name: 'Daryu' }, createdAt: iso(3000) }, { id: 9, kind: 'resolved', message: null, propagated: { members: 3 }, authorTag: 'Daryu', createdAt: iso(4000) }] },
  '/api/incidents/2/review': { figures: { duration: 1000, firstUpdate: 12, identified: 45, updates: 3, tickets: 3, members: 3 }, published: true, publishedAt: iso(3000), updatedAt: iso(3000), updatedBy: 'Daryu', summary: 'Le routeur du site a redémarré en boucle.', impact: 'Tout le bureau de Lyon, pendant la matinée.', cause: 'Alimentation usée.', good: 'Annonce faite en 12 minutes.', bad: 'Aucun matériel de secours sur place.',
    problem: { id: 1, title: 'Passerelle VPN saturée', status: 'known_error' }, actions: [{ id: 1, title: 'Acheter un routeur de secours', ownerId: '1', ownerTag: 'Daryu', dueOn: '2026-01-15', doneAt: null, late: true }, { id: 2, title: 'Changer l’alimentation', ownerId: null, ownerTag: null, dueOn: null, doneAt: iso(2000), late: false }] },
  // v19.5: the services together
  '/api/services/overview': { on: { incidents: true, problems: true, changes: true }, canManage: true, settings: { silence: 60, causeDays: 7 },
    now: [{ type: 'incident', id: 1, title: 'Paiements par carte indisponibles', status: 'identified', since: iso(90), people: 7, tickets: 5, lead: 'Daryu', last: null },
      { type: 'release', id: 3, title: 'Version 4.3 du portail', status: 'verification', since: iso(60), until: new Date(Date.now() + 36e5).toISOString(), mine: false, people: [] },
      { type: 'blackout', id: 1, title: 'Clôture comptable', since: iso(1440), until: inDays(5) }],
    attention: [{ key: 'incident_silent-1', type: 'incident', id: 1, title: 'Paiements par carte indisponibles', code: 'incident_silent', urgent: true, mine: true, since: iso(75) },
      { key: 'change_approve-1', type: 'change', id: 1, title: 'Migration de la base de données', code: 'change_approve', urgent: true, mine: true, people: ['Daryu'], since: null, at: inDays(1) },
      { key: 'release_blocked-1', type: 'release', id: 1, title: 'Version 4.2', code: 'release_blocked', urgent: true, mine: false, people: ['Lina'], since: null, at: inDays(1), why: { code: 'points', count: 1 } },
      { key: 'meeting_vote-1', type: 'meeting', id: 1, title: 'Comité du mardi', code: 'meeting_vote', count: 1, urgent: false, mine: true, since: null, at: inDays(2) },
      { key: 'problem_cause-2', type: 'problem', id: 2, title: 'Impression bloquée au 2e étage', code: 'problem_cause', urgent: false, mine: false, people: ['Lina'], tickets: 2, since: iso(14400) },
      { key: 'cross-1-2', type: 'change', id: 1, title: 'Migration de la base de données', code: 'change_cross', urgent: false, mine: true, people: ['Daryu'], other: { id: 2, title: 'Remplacement du pare-feu' }, at: inDays(1, 21), since: null },
      { key: 'action-1', type: 'incident', id: 2, title: 'Connexion lente', code: 'incident_action', text: 'Acheter un routeur de secours', urgent: false, mine: false, since: '2026-01-15', people: ['Lina'] }],
    next: [{ type: 'change', id: 1, title: 'Migration de la base de données', status: 'pending', at: inDays(1, 20), until: inDays(1, 22), people: ['Daryu'] }, { type: 'change', id: 2, title: 'Remplacement du pare-feu', status: 'approved', at: inDays(1, 21), until: inDays(1, 23), people: ['Lina'] }, { type: 'meeting', id: 1, title: 'Comité du mardi', at: inDays(2, 14) }] },
  '/api/services/templates': { templates: [{ id: 5, kind: 'change', name: 'Mise à jour du pare-feu', data: { title: 'Mise à jour du pare-feu', reason: 'Correctifs du trimestre', risk: 'medium', deployPlan: 'Basculer sur le second', rollbackPlan: 'Revenir au premier', tasks: ['Exporter la configuration'] }, by: 'Daryu' }] },
  '/api/services/links/incident/1': { incidents: [], problems: [{ id: 1, title: 'Passerelle VPN saturée', status: 'known_error', relation: null, via: null }], changes: [{ id: 2, title: 'Remplacement du pare-feu', status: 'approved', relation: 'cause', via: null }, { id: 1, title: 'Migration de la base de données', status: 'pending', relation: null, via: { type: 'problem', id: 1, title: 'Passerelle VPN saturée' } }], releases: [], tickets: { total: 8, open: 5, list: [] } },
  '/api/services/links/problem/1': { incidents: [{ id: 1, title: 'Paiements par carte indisponibles', status: 'identified', relation: null, via: null }], problems: [], changes: [], releases: [], tickets: { total: 2, open: 2, list: [] } },
  '/api/services/links/change/1': { incidents: [{ id: 1, title: 'Paiements par carte indisponibles', status: 'identified', relation: 'fix', via: null }], problems: [], changes: [], releases: [{ id: 1, title: 'Version 4.2', status: 'test', relation: null, via: null }], tickets: { total: 1, open: 1, list: [] } },
  '/api/services/links/release/1': { incidents: [], problems: [], changes: [{ id: 3, title: 'Migration de la base', status: 'approved', relation: null, via: null }], releases: [], tickets: null },
  '/api/services/links/meeting/1': { incidents: [], problems: [], changes: [{ id: 3, title: 'Migration de la base', status: 'pending', relation: null, via: null }], releases: [], tickets: null },
  '/api/services/history': { more: false, events: [
    { id: 'a9', at: iso(20), actor: 'Daryu', type: 'release', objectId: 1, title: 'Version 4.2', action: 'release_status', detail: { from: null, to: 'test' } },
    { id: 'i8', at: iso(30), actor: 'Daryu', type: 'incident', objectId: 1, title: 'Paiements par carte indisponibles', action: 'incident_update', detail: { to: 'identified', text: 'Le prestataire a trouvé la cause, retour prévu vers 15 h.' } },
    { id: 'a7', at: iso(40), actor: 'Lina', type: 'change', objectId: 1, title: 'Migration de la base de données', action: 'change_update', detail: { fields: ['deploy_plan', 'rollback_plan'] } },
    { id: 'i6', at: iso(50), actor: 'Daryu', type: 'incident', objectId: 1, title: 'Paiements par carte indisponibles', action: 'incident_record_linked', detail: { text: 'Passerelle VPN saturée', linked: { type: 'problem', id: 1, relation: 'problem' } } },
    { id: 'a5', at: iso(1500), actor: 'Daryu', type: 'problem', objectId: 1, title: 'Passerelle VPN saturée', action: 'problem_update', detail: { fields: ['cause'] } },
    { id: 'a4', at: iso(1600), actor: 'Daryu', type: 'change', objectId: 1, title: 'Migration de la base de données', action: 'change_status', detail: { from: 'draft', to: 'pending' } },
    { id: 'a3', at: iso(1700), actor: 'Daryu', type: 'meeting', objectId: 1, title: 'Comité du mardi', action: 'cab_meeting', detail: { to: 'planned' } }] },
  '/api/incidents/1/preview': { kind: 'update', state: 'identified', tickets: 5, people: 5, notice: { title: 'Mise à jour : Paiements par carte indisponibles', description: '**Cause identifiée**\nRetour à la normale en cours.', footer: 'Sunset FA' },
    page: { online: true, title: 'Paiements par carte indisponibles', stateLabel: 'Cause identifiée', message: 'Retour à la normale en cours.', components: [{ id: 3, name: 'Paiement', from: 'partial_outage', to: 'degraded', by: 'Lenteurs chez l’hébergeur' }], subscribers: 12, mail: { subject: 'Paiements par carte indisponibles', text: 'Retour à la normale en cours.' } }, matching: null },
  '/api/incidents/preview': { kind: 'open', state: 'investigating', tickets: 0, people: 0, notice: { title: 'Problème connu', description: '**Messagerie indisponible**\nLa messagerie ne répond plus depuis 9 h.' },
    page: { online: true, title: 'Messagerie indisponible', stateLabel: 'Recherche en cours', message: 'La messagerie ne répond plus depuis 9 h.', subscribers: 12, mail: { subject: 'Messagerie indisponible', text: 'La messagerie ne répond plus depuis 9 h.' } }, matching: 3 },
  '/api/incidents/of-ticket/1': [{ id: 1, title: 'Paiements par carte indisponibles', state: 'identified', lastUpdate: 'Le prestataire a trouvé la cause, retour prévu vers 15 h.', lastUpdateAt: iso(30) }],
  // v22.0: a channel that is gone, a warning later than the closing, 2FA not required, Slack not connected
  '/api/config/attention': { items: [
    { code: 'channel-gone', page: 'salons', part: 'journaux', tone: 'broken', fields: ['closeLogChannelId'] },
    { code: 'warning-late', page: 'fonctions', part: 'relances', tone: 'broken' },
    { code: 'no-slack', page: 'notifications', part: 'assigned', tone: 'broken' },
    { code: 'no-2fa', page: 'acces', part: 'double', tone: 'advice' },
    { code: 'secrets-off', page: 'acces', part: 'secrets', tone: 'advice' }] },
  '/api/config': { ticketButtons: ['take', 'reply', 'stage', 'priority', 'assign', 'wait', 'note', 'more'], ticketPrefix: 'ticket', welcomeMessage: 'Bonjour {user}, ton ticket est ouvert.', maxTicketsPerUser: 3, internalNotesEnabled: 1, leaderboardEnabled: 0, closeLogChannelId: '900000000000000009', staffReminderEnabled: 1, staffReminderHours: 4, userInactiveEnabled: 1, userInactiveWarnHours: 72, userInactiveCloseHours: 48, require2fa: 'none',
    aiEnabled: 1, intakeFormEnabled: 1, aiInstructions: 'Vouvoie le demandeur.', ticketSubjects: ['Paiement', 'Paiement › Remboursement', 'Compte', 'Autre'], subjectSla: { Paiement: 4 }, ticketTypesEnabled: true, ticketTypeLabels: { incident: 'Panne', request: 'Demande' }, subjectTypes: { Paiement: 'incident' }, priorityMatrixEnabled: true, priorityMatrix: null },
  '/api/member/guilds': [{ id: '123456789012345678', name: 'Sunset FA', icon: null, color: '#e67e22', welcome: 'Bienvenue sur le support Sunset, réponse sous 24 h.', kb: true, links: [{ label: 'Statut du service', url: 'https://status.example.com' }], terms: { text: 'Le support répond du lundi au vendredi.', url: null }, privacy: { text: null, url: 'https://example.com/confidentialite' }, dataRequests: true }],
  '/api/kb/123456789012345678': { space: { id: '123456789012345678', name: 'Sunset FA', logo: null, color: '#e67e22', links: [{ label: 'Statut du service', url: 'https://status.example.com' }], terms: { text: 'Le support répond du lundi au vendredi.', url: null }, privacy: { text: null, url: 'https://example.com/confidentialite' } }, articles: [
    { id: 3, question: 'Comment suivre ma livraison ?', answer: 'Le lien de suivi arrive par e-mail.', category: 'Commandes', updated_at: iso(600), created_at: iso(9000) },
    { id: 4, question: 'Mon paiement est refusé', answer: 'Vérifie que ta carte autorise les paiements en ligne.', category: '', updated_at: null, created_at: iso(9000) }] },
  '/api/kb/123456789012345678/articles/3': { space: { id: '123456789012345678', name: 'Sunset FA', logo: null, color: '#e67e22' },
    article: { id: 3, question: 'Comment suivre ma livraison ?', answer: 'Le lien de suivi arrive par e-mail, dès l\'envoi du colis.', category: 'Commandes', updated_at: iso(600), created_at: iso(9000) } },
  '/api/faq/insights': { feedback: [{ id: 1, faq_id: 1, question: 'Suivre ma commande', helpful: 0, comment: 'Il manque le lien vers le transporteur', created_at: iso(60) }, { id: 2, faq_id: 5, question: 'Code promo des membres', helpful: 1, comment: 'Très clair, merci', created_at: iso(4000), handled_at: iso(2000), handled_by_tag: 'Léa' }],
    // v19.3: each search has its state, and the article that answers it now
    useful: [], misses: [{ query: 'facture en double', misses: 4, last_at: iso(30), state: 'open', again: false, article: null, answer: null }, { query: 'samedi', misses: 7, last_at: iso(90), state: 'open', again: true, since: 2, by: 'Léa', at: iso(5000), article: null, answer: { id: 9, question: 'Horaires du support' } },
      { query: 'colis perdu', misses: 3, last_at: iso(9000), state: 'done', again: false, by: 'Léa', at: iso(3000), article: { id: 3, question: 'Comment suivre ma livraison ?' }, answer: null }, { query: 'azerty', misses: 1, last_at: iso(9000), state: 'ignored', again: false, by: 'Marc', at: iso(3000), article: null, answer: null }], review: [] },
  '/api/faq/overview': { searches: 2, articles: [{ id: 3, problems: ['image'], reads: 18, comments: 1 }, { id: 5, problems: [], reads: 4, comments: 0 }, { id: 7, problems: [], reads: 0, comments: 0 }, { id: 9, problems: [], reads: 9, comments: 0 }] },
  // v12 (ROADMAP 3.4): the notification centre (two on ticket 1: grouped)
  '/api/notifications/center': { unread: 2, more: false, items: [
    { id: 14, event: 'mention', kind: null, ticketId: 1, data: { ticketId: 1, by: 'Lina', excerpt: '@Daryu tu peux confirmer le remboursement ?' }, hidden: false, quiet: false, at: iso(5), read: false },
    { id: 13, event: 'approval', kind: null, ticketId: 1, data: { ticketId: 1, by: 'Lina' }, hidden: false, quiet: true, at: iso(50), read: false },
    { id: 12, event: 'assigned', kind: null, ticketId: 3, data: { ticketId: 3, by: 'Paul', subject: 'Problème de paiement 3' }, hidden: false, quiet: false, at: iso(300), read: true },
    { id: 11, event: 'followed', kind: 'kb', ticketId: null, data: { ticketId: null, kind: 'kb', title: 'Article à relire : Rembourser une commande', body: 'Sa date de relecture est arrivée' }, hidden: false, quiet: false, at: iso(1500), read: true }] },
  '/api/notifications/center/settings': { quiet: false, settings: { dndUntil: null, quietStart: '22:00', quietEnd: '07:00', timezone: 'Europe/Paris', digest: 'daily', digestHour: 8, lang: 'fr' } },
  '/api/faq': { enabled: true, kbPublic: true, kbUrl: 'https://ticket.example/aide/123456789012345678', approval: true, canApprove: true, entries: [
    // v12 (ROADMAP 3.1): an article in review, a change waiting, an article for some grades with its owner and review
    { id: 7, question: 'Réinitialiser la double authentification', answer: 'Écris au support avec une pièce d\'identité.', keywords: '', category: '', visibility: 'grades', view_grade_ids: [1], active: true, status: 'review', submitted_by_tag: 'Léa', owner_tag: 'Léa', review_at: '2020-01-01', shown_count: 0, solved_count: 0, view_count: 0 },
    { id: 9, question: 'Horaires du support', answer: 'De 9 h à 18 h.', keywords: 'horaires', category: '', visibility: 'members', active: true, status: 'published', pending_changes: { answer: 'De 8 h à 19 h, samedi compris.', by: 'Marc', byId: '2', at: iso(30) }, source_ticket_id: 8, shown_count: 0, solved_count: 0, view_count: 0 },
    { id: 3, question: 'Comment suivre ma livraison ?', answer: '## Le lien de suivi\nIl arrive **par e-mail**, dès l\'envoi du colis.\n\n1. Ouvre l\'e-mail\n2. Clique sur le lien\n\n> [!WARNING]\n> Le lien expire au bout de 30 jours.\n\n| Transporteur | Délai |\n| --- | --- |\n| Colissimo | 2 jours |\n| Chronopost | 24 h |', keywords: 'livraison, colis', category: 'Livraison › Suivi du colis', visibility: 'public', active: true, status: 'published', lang: 'fr', created_by_tag: 'Léa', owner_id: '1', owner_tag: 'Daryu', created_at: iso(9000), updated_at: iso(600), helpful_yes: 6, helpful_no: 2, shown_count: 12, solved_count: 5, view_count: 40 },
    { id: 5, question: 'Code promo des membres', answer: 'Code interne.', keywords: 'promo', category: '', visibility: 'members', active: true, helpful_yes: 1, helpful_no: 4, draft: { answer: 'Le code change chaque mois : il est dans la lettre des membres.' }, draft_at: iso(200), draft_by_tag: 'Léa', shown_count: 2, solved_count: 1, view_count: 0 }] },
  // v15.5: the versions of an article, what its readers said, its translations
  '/api/faq/3/revisions': [{ id: 12, question: 'Suivre ma livraison', answer: '## Le lien de suivi\nIl arrive par courrier, dès l\'envoi du colis.\n\n1. Ouvre l\'e-mail\n2. Clique sur le lien\n3. Attends', category: 'Livraison', created_at: iso(600), written_by_tag: 'Marc', written_at: iso(3000), note: 'Les étapes sont ajoutées', origin: null },
    { id: 11, question: 'Suivre ma livraison', answer: 'Le lien arrive par courrier.', category: 'Livraison', created_at: iso(3000) }],
  '/api/faq/3/feedback': [{ id: 1, helpful: 0, comment: 'Il manque le lien vers le transporteur', created_at: iso(60) }],
  '/api/faq/3/activity': [{ id: 1, actor: 'Léa', action: 'faq_update', label: 'Article modifié', at: iso(600) }],
  // v14: a home page of the member space; the smoke test serves it only to the addresses that name the space
  '/api/member/guilds/123456789012345678/home': { home: HOME },
  '/api/portal-home': { home: { enabled: true, page: HOME.page, updatedAt: iso(60), updatedBy: 'Daryu' }, starter: HOME.page, shared: null, pages: [{ organizationId: 0, enabled: true }, { organizationId: 1, enabled: false }], portalEnabled: true, color: '#e67e22',
    max: { blocks: 20, links: 12, services: 50, image: 400000, images: 3, title: 100, text: 4000, label: 60, description: 160 },
    services: [{ id: 1, name: 'Demander du matériel', icon: '💻', category: 'Matériel', description: 'Un poste, un écran, un casque…' }, { id: 2, name: 'Signaler une panne', icon: '🔧', category: 'Incidents', description: null }],
    articles: [{ id: 1, question: 'Comment changer mon mot de passe ?', category: 'Compte' }, { id: 2, question: 'Mon paiement est refusé', category: null }], status: HOME.status },
  '/api/member/guilds/123456789012345678/faq': [
    { id: 1, question: 'Comment changer mon mot de passe ?', answer: 'Va dans Réglages > Sécurité.' },
    { id: 2, question: 'Mon paiement est refusé', answer: 'Vérifie que ta carte autorise les paiements en ligne.' }],
  '/api/member/guilds/123456789012345678/form': { subjects: ['Paiement', 'Compte'], fields: [{ id: 1, label: 'N° de commande', type: 'number', required: true }, { id: 3, label: 'Site', type: 'select', choices: ['Paris', 'Lyon'], required: false }, { id: 6, label: 'Déjà client', type: 'checkbox', choices: [], required: false }], questions: ['Moyen de paiement ?'], intake: [{ key: 'q2', label: 'Moyen de paiement ?', type: 'radio', choices: ['Carte', 'PayPal'], help: '', placeholder: '', required: true, showIf: null, default: '' }] },
  '/api/v1/openapi.json': { openapi: '3.0.3', info: { title: 'API', version: '1', description: 'Accès aux tickets avec une clé `Authorization: Bearer`.' },
    servers: [{ url: 'https://ticket.example/api/v1' }],
    paths: { '/tickets/{id}': { get: { summary: 'Détail d’un ticket', description: 'Le ticket et ses messages.\n\nPermission', 'x-permission': 'read_tickets',
      parameters: [{ name: 'id', in: 'path', required: true, description: 'Numéro du ticket', schema: { type: 'integer' } }],
      responses: { 200: { content: { 'application/json': { example: { id: 42, status: 'open' } } } } } } } } },
  '/api/v2/openapi.json': { openapi: '3.0.3', info: { title: 'API v2', version: '2', description: 'Les listes répondent `{ "data": [...], "next_cursor": "…" }`.' },
    servers: [{ url: 'https://ticket.example/api/v2' }],
    paths: {
      '/space': { get: { summary: 'L’espace de la clé', description: 'Aucune permission requise.', 'x-permission': null, parameters: [], responses: { 200: { content: { 'application/json': { example: { id: '1', name: 'Support' } } } } } } },
      '/contacts': { get: { summary: 'Lister les contacts', description: 'Les fiches contacts.\n\nPermission', 'x-permission': 'read_contacts',
        parameters: [{ name: 'cursor', in: 'query', required: false, description: 'La valeur next_cursor', schema: { type: 'string' } }],
        responses: { 200: { content: { 'application/json': { example: { data: [], next_cursor: null } } } } } } },
    } },
  '/api/v3/openapi.json': { openapi: '3.0.3', info: { title: 'API v3', version: '3', description: 'Tout ce que fait la v2, plus l’écriture.' },
    servers: [{ url: 'https://ticket.example/api/v3' }],
    paths: {
      '/tickets': { post: { summary: 'Ouvrir un ticket', description: 'Ouvre un ticket au nom d\'une personne, identifiée par son adresse e-mail : comme si elle avait écrit au support (règles, équipe, attribution automatique, accusé de réception par e-mail si `notify` n\'est pas `false`). Facultatif : type (\`incident\` ou \`request\`, si l\'espace utilise les types ; sinon celui de son sujet), priorité, tags (par nom), copies, champs personnalisés (par identifiant). L\'en-tête `Idempotency-Key` évite un doublon si la requête est rejouée (24 h), même pendant que la première est encore en cours.\n\nPermission', 'x-permission': 'create_tickets', parameters: [],
        requestBody: { content: { 'application/json': { example: { requester: { email: 'client@example.com' }, subject: 'Commande 1287', message: 'Bonjour' } } } },
        responses: { 200: { content: { 'application/json': { example: { id: 87, status: 'open' } } } } } } },
    } },
  '/api/profile/whats-new': { seen: 'v2.15' },
  '/api/procedures': [{ id: 1, title: 'Vérification d’un paiement', subject: 'Paiement', active: true, steps: [{ id: 'a1b2c3d4', text: 'Demander la capture' }, { id: 'b2c3d4e5', text: 'Vérifier sur le tableau Stripe' }] }],
  '/api/tickets/1/procedures': [{ id: 1, title: 'Vérification d’un paiement', subject: 'Paiement', done: 1, total: 2, steps: [
    { id: 'a1b2c3d4', text: 'Demander la capture', checked: true, checked_by_tag: 'Daryu', checked_at: iso(20) }, { id: 'b2c3d4e5', text: 'Vérifier sur le tableau Stripe', checked: false }] }],
  '/api/tickets/1/tasks': { progress: { total: 3, done: 1 }, tasks: [
    { id: 1, ticketId: 1, title: 'Vérifier le paiement chez Stripe', description: '', assigneeId: '1', assigneeName: 'Daryu', teamId: null, plannedMinutes: 15, spentSeconds: 600, dueAt: null, state: 'done', visible: true, position: 1, doneAt: iso(30), doneBy: 'Daryu', createdAt: iso(100) },
    { id: 2, ticketId: 1, title: 'Rembourser la commande en double', description: '', assigneeId: null, assigneeName: null, teamId: null, plannedMinutes: 30, spentSeconds: 0, dueAt: new Date(Date.now() + 86400000).toISOString(), state: 'todo', visible: false, position: 2, doneAt: null, doneBy: null, createdAt: iso(90) },
    // v23.4: waits for the one before
    { id: 3, ticketId: 1, title: 'Prévenir la cliente du remboursement', description: '', assigneeId: '2', assigneeName: 'Lina', teamId: null, plannedMinutes: null, spentSeconds: 0, dueAt: null, state: 'todo', visible: false, position: 3, doneAt: null, doneBy: null, createdAt: iso(90), afterId: 2, afterTitle: 'Rembourser la commande en double', afterDays: 2, blocked: true, version: 1 }] },
  '/api/problems/settings': { enabled: true },
  '/api/changes/settings': { enabled: true },
  '/api/changes': { changes: CHANGES },
  '/api/changes/calendar': { changes: CHANGES.filter(c => c.startsAt), blackouts: [{ id: 1, title: 'Clôture comptable', reason: '', startsAt: inDays(1, 0), endsAt: inDays(4, 0) }] },
  '/api/changes/1/activity': [{ id: 1, actor: 'Daryu', action: 'change_update', label: 'Changement modifié', at: iso(30) }],
  '/api/changes/4': { ...CHANGES[3], next: { code: 'change_prepare', missing: ['deployPlan', 'rollbackPlan', 'risk', 'window', 'approver'] }, reason: '', description: '', deployPlan: '', rollbackPlan: '', risks: '', impact: '', riskAnswers: null, riskSuggested: null, blackoutReason: '', blackouts: [], conflicts: [], approvals: [], tasks: [], tickets: [], problems: [] },
  '/api/releases/1/activity': [{ id: 1, actor: 'Daryu', action: 'release_status', label: 'Étape de mise en production', at: iso(30) }],
  '/api/cab/meetings/1/activity': [{ id: 1, actor: 'Daryu', action: 'cab_meeting', label: 'Réunion du comité des changements', at: iso(30) }],
  '/api/changes/1': { next: { code: 'change_approve', mine: true, people: ['Daryu'] }, reason: 'La version actuelle n’est plus maintenue.', riskAnswers: { reach: 2, downtime: 1, rollback: 1, tested: 1, known: 2 }, riskSuggested: 'high', conflicts: [{ id: 2, title: 'Remplacement du pare-feu', status: 'approved', startsAt: inDays(1, 21), endsAt: inDays(1, 23), assigneeName: 'Lina' }], release: { id: 1, title: 'Version 4.2', status: 'test' }, cab: [{ meetingId: 1, title: 'Comité du mardi', startsAt: '2026-11-24T14:00:00Z', decision: null, note: '', votes: { for: 1, against: 0, reserve: 0 } }], blackoutReason: 'Correctif de sécurité', blackouts: [{ id: 1, title: 'Clôture comptable', startsAt: new Date().toISOString(), endsAt: new Date(Date.now() + 5 * 864e5).toISOString() }], id: 1, title: 'Migration de la base de données', description: 'Passage en MariaDB 11', deployPlan: '1. Sauvegarde 2. Bascule', rollbackPlan: 'Restaurer la sauvegarde de la nuit', risks: 'Coupure de 15 minutes', impact: 'Tout le support',
    risk: 'high', status: 'pending', assigneeId: '1', assigneeName: 'Daryu', teamId: null, startsAt: new Date(Date.now() + 86400000).toISOString(), endsAt: new Date(Date.now() + 93600000).toISOString(), createdAt: iso(300),
    approvals: [{ id: 1, approverId: '1', approverName: 'Daryu', decision: 'pending', comment: '', decidedAt: null }], tasks: [{ id: 1, title: 'Prévenir les utilisateurs', done: true }], tickets: [{ id: 1, subject: 'Problème de paiement', status: 'open' }], problems: [] },
  '/api/changes/ticket/1': { changes: [{ id: 1, title: 'Migration de la base de données', status: 'pending', startsAt: null }] },
  '/api/problems': { problems: [{ id: 1, title: 'Passerelle VPN saturée', status: 'known_error', tickets: 6, openTickets: 4, assigneeId: '1', assigneeName: 'Daryu', teamId: null, description: '', symptoms: '', cause: '', workaround: '', solution: '', createdAt: iso(600), resolvedAt: null },
    { id: 2, title: 'Impression bloquée au 2e étage', status: 'open', tickets: 2, openTickets: 2, assigneeId: null, assigneeName: null, teamId: null, description: '', symptoms: '', cause: '', workaround: '', solution: '', createdAt: iso(60), resolvedAt: null },
    { id: 3, title: 'Ancien certificat expiré', status: 'closed', tickets: 9, openTickets: 0, assigneeId: '1', assigneeName: 'Daryu', teamId: null, description: '', symptoms: '', cause: '', workaround: '', solution: 'Certificat renouvelé', createdAt: iso(9000), resolvedAt: iso(8000) }] },
  '/api/problems/1/activity': [{ id: 1, actor: 'Daryu', action: 'problem_update', label: 'Problème modifié', at: iso(30) }],
  '/api/problems/1': { next: { code: 'problem_fix' }, id: 1, title: 'Passerelle VPN saturée', description: 'Les connexions tombent en fin de matinée.', symptoms: 'Déconnexions toutes les 10 minutes', cause: 'Licence limitée à 50 sessions', workaround: 'Se reconnecter sur vpn2.example.com', solution: '', status: 'known_error',
    assigneeId: '1', assigneeName: 'Daryu', teamId: null, tickets: 2, openTickets: 2, createdAt: iso(600), resolvedAt: null, tasks: [{ id: 1, title: 'Commander 50 licences de plus', done: false }],
    linked: [{ id: 1, subject: 'Problème de paiement', status: 'open', owner_tag: 'Membre', resolved_at: null, created_at: iso(120) }] },
  '/api/problems/ticket/1': { problems: [{ id: 1, title: 'Passerelle VPN saturée', status: 'known_error', workaround: 'Se reconnecter sur vpn2.example.com' }] },
  '/api/dashboards': { boards: [{ id: 1, name: 'Suivi du support', description: 'Pour le point du lundi', sharing: 'team', teamId: 1, ownerId: '1', ownerName: 'Daryu', mine: true, updatedAt: iso(2000), issues: [],
    widgets: [{ kind: 'count', metric: 'open', title: '', filters: { days: 30 } }, { kind: 'count', metric: 'unassigned', title: '', filters: { days: 30 } }, { kind: 'satisfaction', title: '', filters: { days: 30 } }, { kind: 'list', title: 'Urgent à traiter', limit: 5, filters: { days: 30 } }] },
  { id: 2, name: 'Vue de la direction', description: null, sharing: 'space', teamId: null, ownerId: '2', ownerName: 'Lina', mine: false, updatedAt: iso(9000), widgets: [{ kind: 'sla', title: '', filters: { days: 30 } }, { kind: 'chart', title: '', filters: { days: 14 } }] },
  { id: 3, name: 'Ancienne équipe', description: null, sharing: 'private', teamId: null, ownerId: '1', ownerName: 'Daryu', mine: true, updatedAt: iso(90000), issues: [{ what: 'team', block: 0 }], widgets: [{ kind: 'count', metric: 'open', title: '', filters: { team: 99, days: 30 } }] }] },
  // v21.4: the figures follow the blocks asked for
  '/api/dashboards/data': q => ({ data: (q.postDataJSON()?.widgets || []).map(boardFigures) }),
  '/api/dashboards/tickets': { total: 2, tickets: [{ id: 1, subject: 'Problème de paiement 1', owner_tag: 'membre1', status: 'open', created_at: iso(60), assignees: 'Daryu' }, { id: 2, subject: 'Imprimante', owner_tag: 'membre2', status: 'open', created_at: iso(120), assignees: null }] },
  '/api/dashboards/1/versions': { versions: [{ id: 12, by: 'Daryu', at: iso(2000), name: 'Suivi du support', widgets: [{}, {}, {}, {}] }, { id: 11, by: 'Daryu', at: iso(9000), name: 'Suivi', widgets: [{ kind: 'count', metric: 'open', title: '', filters: { days: 30 } }] }] },
  '/api/dashboards/screens': { screens: [{ id: 5, name: 'Mur de l\'accueil', description: null, sharing: 'space', teamId: null, ownerId: '1', ownerName: 'Daryu', mine: true, updatedAt: iso(300), issues: [], widgets: [],
    settings: { views: [{ name: 'En ce moment', team: 1, blocks: ['open', 'waiting', 'breached', 'incidents', 'oldest'] }, { name: '', board: 1 }], seconds: 30, size: 'normal', levels: { waiting: { warn: 2, bad: 4 }, breached: { warn: null, bad: 1 } }, hideSubjects: true } }] },
  '/api/dashboards/screens/5/versions': { versions: [] },
  '/api/costs/settings': { currency: 'EUR', defaultRateCents: 4500, fixedCents: 500, userRates: { '1': 6000, '9': 4000 }, teamRates: {}, people: { '1': 'Daryu', '9': 'Ancien collègue' } },
  '/api/costs/settings/history': { history: [
    { id: 2, by: 'Daryu', at: iso(3000), settings: { currency: 'EUR', defaultRateCents: 4500, fixedCents: 500, userRates: { '1': 6000 }, teamRates: {} }, changes: [{ what: 'user', id: '1', name: 'Daryu', from: 5500, to: 6000 }, { what: 'fixed', from: 0, to: 500 }] },
    { id: 1, by: 'Lina', at: iso(90000), settings: { currency: 'EUR', defaultRateCents: 4500, fixedCents: 0, userRates: { '1': 5500 }, teamRates: {} }, changes: [{ what: 'default', from: 0, to: 4500 }] }] },
  '/api/costs/report': q => { const by = new URL(q.url()).searchParams.get('by') || 'organization', user = by === 'user'; return { currency: 'EUR', by, totalCents: 41250, sums: { seconds: 28800, timeCents: 36000, fixedCents: 2000, extraCents: 3250, unratedSeconds: user ? 7200 : 0 }, unrated: user ? [{ userId: '2', name: 'Lina', seconds: 7200, tickets: 2 }] : [],
    rows: [{ key: '1', label: { organization: 'Acme', ticket: '#1 Problème de paiement 1', user: 'Daryu', team: 'Paiements' }[by], tickets: 4, seconds: 28800, timeCents: 36000, fixedCents: 2000, extraCents: 3250, unratedSeconds: user ? 7200 : 0, totalCents: 41250 }] }; },
  '/api/costs/tickets/1': costOf(6000),
  '/api/costs/settings/try': { currency: { before: 'EUR', after: 'EUR' }, before: { totalCents: 41250, unratedSeconds: 7200 }, after: { totalCents: 48750, unratedSeconds: 0 }, changed: 3, read: 14, changes: [], people: [{ key: '2', label: 'Lina', before: 0, after: 7500 }], tickets: [{ key: '1', label: '#1 Problème de paiement 1', before: 4390, after: 5390 }], ticket: null },
  '/api/profile/ui-prefs': { listColumns: ['user', 'status', 'priority', 'assignee', 'team', 'organization', 'created'], ticketTabs: [8, 1, 2] },
  // v12.2: a tab tells the SLA state and the last message (preview on hover)
  '/api/tickets/brief': [{ id: 8, subject: 'Accès au partage', status: 'open', owner_tag: 'claire@ext.test', priority: 'urgent', sla: 'breached', last_message_at: iso(1), last: { source: 'user', author_tag: 'claire@ext.test', created_at: iso(1), excerpt: 'Toujours pas accès au partage Compta' } },
    { id: 1, subject: 'Commande 1287', status: 'open', owner_tag: 'client@ext.test', priority: 'normal', sla: null, last_message_at: iso(8), last: null },
    // last of the bar, with a badge: on a phone its hidden words must not widen the page (they did in v12.2.0)
    { id: 2, subject: 'Facture introuvable dans mon espace', status: 'open', owner_tag: 'compta@ext.test', priority: 'normal', sla: 'warning', last_message_at: iso(2), last: null }],
  '/api/tickets/drafts': [8],
  '/api/tickets/1/transitions': { enabled: true, options: [
    { stage: 'waiting', allowed: false, reason: 'Ce changement de statut demande qu\'une personne soit assignée' },
    { stage: 'in_progress', allowed: true }, { stage: 's_1', allowed: false, reason: 'Ce changement de statut n\'est pas prévu par le workflow' }] },
  '/api/workflow': { enabled: true,
    transitions: [{ from: 'open', to: 'in_progress', permission: 'claim_ticket', requireAssignee: false, requiredFields: [] },
      { from: 'in_progress', to: 'waiting', permission: null, requireAssignee: true, requiredFields: [1] }, { from: '*', to: 'open', permission: null, requireAssignee: false, requiredFields: [] }],
    stages: [{ key: 'open', label: 'Ouvert', color: 'sky', kind: 'open', builtin: true, categoryId: '1', slaHours: 4 }, { key: 'waiting', label: 'En attente', color: 'amber', kind: 'waiting', builtin: true, categoryId: '2', slaHours: 24 },
      { key: 'in_progress', label: 'En cours', color: 'emerald', kind: 'in_progress', builtin: true, categoryId: '3', slaHours: 8 }, { key: 's_1', id: 1, label: 'Attente fournisseur', color: 'rose', kind: 'waiting', builtin: false, categoryId: null, slaHours: 48, position: 1 }],
    fields: [{ id: 1, label: 'N° de commande' }], permissions: ['view_tickets', 'claim_ticket', 'reply_ticket', 'close_ticket', 'manage_settings'], unreachable: ['s_1'],
    scopes: { types: ['incident', 'request'], subjects: ['Paiement', 'Bug en jeu'], services: [{ id: 1, name: 'Nouveau poste' }], teams: [{ id: 1, name: 'Niveau 1' }], orgs: [{ id: 1, name: 'Acme', parentId: null }] },
    grades: [{ id: 1, name: 'Support' }],
    draft: { enabled: true, updatedAt: new Date(Date.now() - 3600000).toISOString(), by: 'Daryu', fromVersion: 2, unreachable: [],
      transitions: [{ from: 'open', to: 'in_progress', permission: 'claim_ticket', requireAssignee: false, requiredFields: [], scope: { types: ['incident'], subjects: [], services: [], teams: [1], orgs: [] } },
        { from: 'in_progress', to: 'waiting', permission: null, requireAssignee: true, requiredFields: [1], scope: { types: [], subjects: [], services: [], teams: [], orgs: [] } },
        { from: '*', to: 'open', permission: null, requireAssignee: false, requiredFields: [], scope: { types: [], subjects: [], services: [], teams: [], orgs: [] } }] } },
  '/api/workflow/simulate': { ticket: { id: 7 }, from: 'open', options: [{ stage: 'in_progress', allowed: true, via: 0 }, { stage: 'waiting', allowed: false, reason: 'Ce changement de statut n\'est pas prévu par le workflow' }] },
  '/api/workflow/versions': [{ id: 2, enabled: true, count: 3, note: null, by: 'Daryu', at: new Date(Date.now() - 86400000).toISOString() }, { id: 1, enabled: false, count: 0, note: null, by: 'Daryu', at: new Date(Date.now() - 2 * 86400000).toISOString() }],
  '/api/planning': { tasks: [{ id: 1, ticketId: 1, title: 'Préparer le poste de Léa', subject: 'Arrivée', dueAt: new Date(new Date().setHours(10, 0, 0, 0)).toISOString(), plannedMinutes: 60, state: 'todo', assigneeId: '1', assigneeName: 'Daryu' }],
    deadlines: [{ ticketId: 2, subject: 'Commande', dueAt: new Date(new Date().setHours(16, 0, 0, 0)).toISOString(), priority: 'urgent' }], absences: [],
    slots: [{ id: 1, key: '1:0', planningId: 1, planning: 'Astreinte', title: 'Astreinte du soir', userId: '1', username: 'Daryu', skillId: 1, skill: 'Réseau', startsAt: new Date(new Date().setHours(18, 0, 0, 0)).toISOString(), endsAt: new Date(new Date().setHours(22, 0, 0, 0)).toISOString(), weekly: true, until: null, occurrence: 0, version: 1 }], people: [{ id: '1', name: 'Daryu' }, { id: '2', name: 'Lina' }] },
  // v22.3: shared plannings, what is to be settled, typical weeks
  '/api/planning/attention': PLANNING.attention, '/api/planning/shared/1': PLANNING.record, '/api/planning/shared/1/people': { people: PLANNING.people }, '/api/planning/shared/1/history': PLANNING.history,
  '/api/planning/shared/1/weeks/1/preview': PLANNING.preview, '/api/planning/shared/1/weeks/1/apply': { ok: true, count: 2 },
  '/api/faq/tree': { categories: [{ id: 1, name: 'Livraison', parentId: null, position: 0, children: [{ id: 2, name: 'Suivi du colis', parentId: 1, position: 0, children: [] }] }, { id: 3, name: 'Compte', parentId: null, position: 1, children: [] }],
    articles: [{ id: 3, question: 'Comment suivre ma livraison ?', categoryId: 2, position: 0, status: 'published', visibility: 'public', active: true }, { id: 4, question: 'Changer mon mot de passe', categoryId: null, position: 0, status: 'draft', visibility: 'members', active: true }] },
  '/api/gdpr-register': { identity: { controller: 'Association Sunset', address: '', dpo: '', contact: 'dpo@example.com', notes: '' }, activities: 4, recipients: 3, markdown: '# Registre',
    list: [{ name: 'Support et suivi des demandes', purpose: 'Répondre aux demandes et les suivre', basis: 'Intérêt légitime', people: 'Demandeurs', data: ['Nom affiché', 'Messages'], channels: ['Discord', 'E-mail'], keep: '36 mois après la fermeture' }],
    to: ['Discord Inc. (messagerie)'], security: ['Droits par rôle'], missing: ['address', 'retention'],
    since: { at: '2026-11-03T09:00:00.000Z', activitiesAdded: ['Formulaires publics'], activitiesGone: [], recipientsAdded: ['Twilio (SMS)'], recipientsGone: [], keepChanged: ['Support et suivi des demandes'], identityChanged: ['contact'], any: true },
    history: [{ id: 2, kind: 'edit', by: 'Daryu', at: '2026-11-05T09:00:00.000Z', changes: [{ field: 'contact', from: null, to: 'dpo@example.com' }, { field: 'notes' }] }, { id: 1, kind: 'download', format: 'pdf', by: 'Daryu', at: '2026-11-03T09:00:00.000Z' }] },
  '/api/planning/shared': { plannings: [PLANNING.record.planning, { ...PLANNING.record.planning, id: 2, name: 'Accueil du siège', description: '', userIds: ['1', '2'], cover: 'none', version: 1 }] },
  '/api/task-templates': { templates: [{ id: 1, name: 'Arrivée d’un salarié', tasks: [{ title: 'Préparer le poste', plannedMinutes: 60, dueInDays: 2, visible: false, teamId: null, description: '' }, { title: 'Accueil le premier jour', plannedMinutes: null, dueInDays: null, visible: true, teamId: 1, assigneeId: '2', after: 0, afterDays: 3, description: '' }], version: 1 }] },
  '/api/tickets/1/time': { total: 3725, mine: 1800, running: { id: 3, seconds: 125, running: true }, byUser: [{ user_id: '1', user_tag: 'Daryu', seconds: 1925 }, { user_id: '2', user_tag: 'Collègue', seconds: 1800 }], entries: [] },
  '/api/tickets/time/running': { id: 3, ticket_id: 1, elapsed: 125, subject: 'Problème de paiement 1' },
  // v16.0: the reports that had no figures here
  '/api/analytics/quality': { days: 30, firstResponse: { tickets: 40, answered: 37, unanswered: 3, avgMinutes: 95, medianMinutes: 42, p90Minutes: 260, within1h: 61, within4h: 88, within24h: 100 },
    stages: [{ stage: 'open', label: 'Ouvert', slaHours: 4, measured: 38, ongoing: 2, medianMinutes: 55, p90Minutes: 300, breached: 4, compliance: 89 }, { stage: 'waiting', label: 'En attente', slaHours: 0, measured: 20, ongoing: 1, medianMinutes: 600, p90Minutes: 2100, breached: 0, compliance: null }],
    satisfaction: { total: 9, average: 4.3, distribution: [1, 2, 3, 4, 5].map((rating, i) => ({ rating, n: [0, 1, 0, 3, 5][i] })), comments: [{ rating: 5, comment: 'Rapide et clair', rated_at: iso(3000), ticket_id: 1, subject: 'Paiement', owner_tag: 'membre1' }] } },
  '/api/analytics/staff-compare': [{ rank: 1, userId: '1', username: 'Daryu', ticketsHandled: 21, totalNotes: 80, closures: 18, avgRating: '4.60', ratingCount: 6, avgFirstResponseMin: 38 }, { rank: 2, userId: '2', username: 'Collègue', ticketsHandled: 12, totalNotes: 31, closures: 9, avgRating: null, ratingCount: 0, avgFirstResponseMin: null }],
  '/api/analytics/compare': { period: '30d', current: { from: iso(43200), to: iso(0), opened: 40, closed: 36, replies: 111, reopened: 2, firstResponseMedianMin: 42, firstResponseP90Min: 260, resolutionMedianHours: 9.5, resolutionP90Hours: 41, satisfaction: 4.3, ratings: 9 }, previous: { from: iso(86400), to: iso(43200), opened: 34, closed: 35, replies: 98, reopened: 4, firstResponseMedianMin: 55, firstResponseP90Min: 300, resolutionMedianHours: 11, resolutionP90Hours: 44, satisfaction: 4.1, ratings: 7 } },
  '/api/analytics/reopens': { days: 30, scope: 'team', overall: { closures: 36, reopened: 2, rate: 5.6 }, bySubject: [{ key: 'Paiement', label: 'Paiement', closures: 12, reopened: 2, rate: 16.7 }], byAgent: [{ key: '1', label: 'Daryu', userId: '1', closures: 18, reopened: 1, rate: 5.6 }] },
  '/api/analytics/time': { days: 30, scope: 'team', total: 18000, byUser: [{ user_id: '1', user_tag: 'Daryu', seconds: 12000, tickets: 8, perTicket: 1500 }], bySubject: [{ subject: 'Paiement', seconds: 9000, tickets: 5, perTicket: 1800 }], top: [{ ticket_id: 1, subject: 'Paiement', seconds: 3725 }] },
  '/api/profiles': { members: [{ contact_id: 1, member_id: '200000000000000005', tag: 'membre1', email: 'membre1@example.com', kinds: ['discord', 'email'], tickets: 4, open: 1, notes: 2, last_at: iso(30), labels: ['VIP'], org_id: 1, org_name: 'Acme' }, { contact_id: 3, member_id: 'mail:0123456789abcdef01234569', tag: 'Nadia Benali', email: 'nadia@ext.test', kinds: ['email'], tickets: 2, open: 0, notes: 0, last_at: iso(9000), labels: [], org_id: null, org_name: null }], total: 2, page: 1, pages: 1 },
  '/api/profiles/200000000000000005': { member_id: '200000000000000005', tag: 'membre1', avatar: null, labels: ['VIP', 'Déjà remboursé'], fields: [{ label: 'N° de commande', value: '4242' }],
    stats: { tickets: 4, open: 1, first: iso(90000), last: iso(30), ratingAvg: 4.5, ratings: 2, timeSeconds: 5400, notes: 2 }, blacklist: null,
    tickets: [{ id: 1, subject: 'Problème de paiement 1', status: 'open', owner_id: '200000000000000005', created_at: iso(300) }, { id: 7, subject: 'Facture introuvable', status: 'closed', owner_id: 'mail:0123456789abcdef01234567', created_at: iso(9000) }],
    organization: { id: 1, name: 'Acme', manual: false, portalManager: false, orgAdmin: false, portalVisibility: 'manager' },
    contact: { id: 1, displayName: 'membre1', email: 'membre1@example.com', notes: 'Société Exemple, préfère l\'e-mail.', createdAt: iso(90000) },
    identities: [{ value: '200000000000000005', kind: 'discord', label: 'membre1', primary: true }, { value: 'mail:0123456789abcdef01234567', kind: 'email', label: 'membre1@example.com', primary: false }], blocked: [] },
  '/api/profiles/200000000000000005/posts': [{ id: 1, member_id: '200000000000000005', author_id: '1', author_tag: 'Daryu', content: 'Déjà remboursé deux fois, vérifier avant tout geste commercial.', pinned: true, created_at: iso(500), replies: [
    { id: 2, member_id: '200000000000000005', parent_id: 1, author_id: '2', author_tag: 'Collègue', content: 'Noté, merci.', created_at: iso(400) }] }],
  '/api/absences': { canManage: true, past: [], current: [{ id: 1, user_id: '1', username: 'Daryu', starts_at: iso(-60), ends_at: new Date(now + 6 * 864e5).toISOString(), reason: 'Vacances', state: 'active' }] },
  '/api/server-health': { checkedAt: iso(1), mode: 'channel', botInGuild: true, alertsEnabled: true, channelCount: { used: 120, limit: 500 },
    permissions: [{ key: 'ViewChannel', label: 'Voir les salons', why: 'Lire les salons de tickets et de logs', ok: true }, { key: 'ManageRoles', label: 'Gérer les rôles', why: 'Restreindre un ticket à certains grades ou le rendre confidentiel', ok: false }],
    channels: [{ field: 'close_log_channel_id', label: 'Logs de fermeture', id: '9', name: 'logs', ok: false, problem: 'Supprimé ou introuvable' }],
    roles: [{ field: 'support_role_ids', label: 'Rôle support', id: '8', name: 'Support', ok: true, problem: null }],
    categories: [{ field: 'ticket_category_id', label: 'Catégorie « Ouvert »', id: '7', name: 'Tickets', count: 50, limit: 50, overflow: [{ id: '6', name: 'Tickets 2', count: 4 }] }],
    problems: [{ id: 'perm:ManageRoles', text: 'Permission manquante : Gérer les rôles' }, { id: 'chan:x', text: 'Logs de fermeture : supprimé ou introuvable' }] },
  '/api/guest-invites': [{ id: 1, label: 'Maître Dupont', ticket_ids: [12, 45], include_notes: false, expires_at: new Date(now + 864e5).toISOString(), revoked_at: null, created_by_tag: 'Daryu', created_at: iso(60), last_used_at: iso(10), uses: 2, live: true }],
  '/api/guest/me': { brand: LOOK, label: 'Maître Dupont', expiresAt: new Date(now + 864e5).toISOString(), includeNotes: false, guildName: 'Sunset FA' },
  '/api/guest/tickets': [{ id: 12, subject: 'Litige commande', status: 'closed', owner_tag: 'membre1', created_at: iso(9000) }],
  '/api/member/me': { id: '9', username: 'membre9', avatar: null },
  '/api/member/login-options': { discord: true, email: true },
  '/api/member/tickets': [{ guild: { id: '123456789012345678', name: 'Sunset FA', icon: null }, tickets: [
    { id: 1, subject: 'Problème de paiement', status: 'open', stage: 'waiting', todo: 'reply', last: { from: 'support', at: iso(60) }, created_at: iso(120), closed_at: null, assigned: true, participant: false },
    { id: 2, subject: 'Ancienne commande', status: 'closed', stage: 'open', created_at: iso(9000), closed_at: iso(8000), assigned: true, participant: false, rating: 5 },
  ], orgTickets: [{ id: 7, subject: 'Imprimante du 2e étage', status: 'open', stage: 'in_progress', created_at: iso(300), closed_at: null, assigned: true, todo: null, last: { from: 'client', at: iso(45) }, requester: 'Bruno' }] }],
  '/api/member/approvals': [{ id: 4, guild: { id: '123456789012345678', name: 'Sunset FA' }, ticketId: 12, subject: 'Nouveau poste', requester: 'Julie', reason: 'Achat d\'un portable à 900 €', by: 'Lina', createdAt: iso(90) }],
  '/api/member/tickets/123456789012345678/1': { tasks: [{ title: 'Vérifier le paiement chez Stripe', state: 'done', dueAt: null }, { title: 'Rembourser la commande', state: 'todo', dueAt: null }], files: [{ id: 3, filename: 'facture-1287.pdf', size: 48213, created_at: new Date(Date.now() - 3600000).toISOString() }], upload: { enabled: true, maxMb: 10, maxFiles: 5, blocked: ['exe'] }, guild: { id: '123456789012345678', name: 'Sunset FA', icon: null, color: '#e67e22', welcome: 'Bienvenue sur le support Sunset, réponse sous 24 h.', links: [{ label: 'Statut du service', url: 'https://status.example.com' }], terms: { text: 'Le support répond du lundi au vendredi.', url: null }, privacy: { text: null, url: 'https://example.com/confidentialite' } },
    ticket: { id: 1, subject: 'Problème de paiement', status: 'open', stage: 'waiting', created_at: iso(120), assigned: true, participant: false, resolved_at: iso(30), resolution: 'Paiement validé de notre côté, réessaie maintenant.' },
    messages: [
      { id: 1, kind: 'me', author: null, content: 'Bonjour, je n’arrive pas à payer.', created_at: iso(120) },
      { id: 2, kind: 'staff', author: 'Support', content: 'Colis renvoyé, voici le suivi : https://example.com/suivi', created_at: iso(60) },
      { id: 3, kind: 'event', author: null, content: 'Ticket mis en attente', created_at: iso(50) },
    ] },
  // v13: custom objects
  '/api/objects/types': { canManage: true, canWrite: true, types: [
    { id: 1, name: 'Commande', plural: 'Commandes', icon: '📦', count: 2, readable: true, gradeIds: [1], fields: [{ key: 'montant', label: 'Montant', type: 'number', required: true }, { key: 'etat', label: 'État de la commande', type: 'choice', options: ['Payée', 'Expédiée'] }, { key: 'livree_le', label: 'Livrée le', type: 'date', watch: 7 }, { key: 'urgent', label: 'Urgent', type: 'checkbox' }, { key: 'suivi', label: 'Suivi', type: 'link' }, { key: 'vehicule', label: 'Véhicule', type: 'object', target: 2 }] },
    { id: 2, name: 'Véhicule', plural: 'Véhicules', icon: '🚚', count: 0, readable: true, gradeIds: [], version: 'b2', fields: [{ key: 'immatriculation', label: 'Immatriculation', type: 'text', required: true }, { key: 'controle', label: 'Contrôle technique avant le', type: 'date', watch: 30 }] }] },
  // v22.4: what waits, the import seen before it writes
  '/api/objects/attention': q => { const one = new URL(q.url()).searchParams.get('field'), groups = [
    { typeId: 1, key: 'livree_le', kind: 'date', label: 'Livrée le', total: 9, late: 1, items: [{ id: 1, name: 'CMD-1042', contactName: 'membre1', organizationName: 'Acme', on: day(-8), late: true }, { id: 2, name: 'CMD-1043', contactName: null, organizationName: null, on: day(4), late: false }] },
    { typeId: 2, key: 'immatriculation', kind: 'empty', label: 'Immatriculation', total: 1, late: 0, items: [{ id: 9, name: 'Camion 9', contactName: null, organizationName: 'Acme' }] }].filter(g => !one || g.key === one); return { total: groups.reduce((n, g) => n + g.total, 0), groups }; },
  '/api/objects/types/1/import/preview': { total: 5, created: 2, updated: 1, unchanged: 1, same: 1, errors: ['Ligne 6 : « Montant » : nombre « beaucoup » non compris'],
    columns: [{ header: 'Commande', target: 'name', sample: 'CMD-2001' }, { header: 'Prix', target: '', sample: '59,90' }, { header: 'E-mail', target: 'contact', sample: 'claire@ext.test' }, { header: 'État de la commande', target: 'field:etat', sample: 'Payée' }],
    rows: { create: [{ line: 2, name: 'CMD-2001', warnings: [] }, { line: 3, name: 'CMD-2002', warnings: ['contact « inconnu@ext.test » inconnu'] }], update: [{ line: 4, name: 'CMD-1042', warnings: [], id: 1, changes: { 'État de la commande': { before: 'Payée', after: 'Expédiée' }, contact_id: { before: 'membre1', after: 'Claire' } } }], same: [{ line: 5, name: 'CMD-1043', id: 2, warnings: [], changes: {} }], error: [{ line: 6, name: 'CMD-2003', error: '« Montant » : nombre « beaucoup » non compris' }] } },
  '/api/objects/types/1/import': { created: 2, updated: 1, unchanged: 1, same: 1, errors: ['Ligne 6 : « Montant » : nombre « beaucoup » non compris'] },
  '/api/objects': { total: 2, names: {}, objects: [{ id: 1, typeId: 1, typeName: 'Commande', typeIcon: '📦', name: 'CMD-1042', contactId: 1, contactName: 'membre1', organizationId: 1, organizationName: 'Acme', fields: { montant: 59.9, etat: 'Expédiée', livree_le: '2026-12-20' } }, { id: 2, typeId: 1, typeName: 'Commande', typeIcon: '📦', name: 'CMD-1043', contactId: null, contactName: null, organizationId: null, organizationName: null, fields: { montant: 12 } }] },
  '/api/objects/1': { id: 1, typeId: 1, typeName: 'Commande', typeIcon: '📦', name: 'CMD-1042', contactId: 1, contactName: 'membre1', organizationId: 1, organizationName: 'Acme', createdAt: iso(5000), updatedAt: iso(50), fields: { montant: 59.9, etat: 'Expédiée', livree_le: '2026-12-20', urgent: true, vehicule: 9 },
    names: { 9: { id: 9, name: 'Camion 9' } }, usedBy: [{ id: 2, name: 'CMD-1043', typeName: 'Commande' }], tickets: [{ id: 1, subject: 'Colis perdu', status: 'open' }], history: [{ by: 'Daryu', at: iso(50), changes: { 'État de la commande': { before: 'Payée', after: 'Expédiée' }, contact_id: { before: null, after: 'membre1' }, Urgent: { before: null, after: true } } }, { by: 'Lina', at: iso(300), changes: { ticket: { id: 1, linked: true, subject: 'Colis perdu' } } }, { by: 'Lina', at: iso(900), changes: { 'Véhicule': { before: null, after: 'Camion 9' } } }, { by: 'Daryu', at: iso(5000), changes: { created: true } }] },
  '/api/objects/ticket/1': { types: [{ id: 1, name: 'Commande', icon: '📦', fields: [{ key: 'montant', label: 'Montant', type: 'number', required: true }] }, { id: 2, name: 'Véhicule', icon: '🚚', fields: [] }], objects: [{ id: 1, typeId: 1, typeName: 'Commande', typeIcon: '📦', name: 'CMD-1042', fields: {}, waits: [{ key: 'livree_le', label: 'Livrée le', kind: 'date', on: day(-8), late: true }] }], suggested: [{ id: 2, typeId: 1, typeName: 'Commande', typeIcon: '📦', name: 'CMD-1043', fields: {} }] },
  '/api/test-space': { space: { id: '9123456789012345678', name: 'Sunset FA (essai)', createdAt: iso(3000) } }, // v13
  '/api/test-space/changes': { items: [
    { id: 'config:maxTicketsPerDay', section: 'config', name: 'maxTicketsPerDay', kind: 'changed', before: 3, after: 5, conflict: false, blocked: null },
    { id: 'config:lowRatingThreshold', section: 'config', name: 'lowRatingThreshold', kind: 'changed', before: 1, after: 3, conflict: true, blocked: null },
    { id: 'rules:Imprimantes urgentes', section: 'rules', name: 'Imprimantes urgentes', kind: 'added', conflict: false, blocked: null },
    { id: 'rules:Répartir les paiements', section: 'rules', name: 'Répartir les paiements', kind: 'changed', conflict: false, blocked: 'people' },
    { id: 'tags:Ancien', section: 'tags', name: 'Ancien', kind: 'removed', conflict: false, blocked: 'removed' },
  ] },
  '/api/config/history': { entries: [
    { id: 2, actor_id: '1', actor_tag: 'Daryu', source: 'settings', created_at: iso(10), changes: { maxTicketsPerDay: { before: 3, after: 5 }, webhookSecret: { secret: true } } },
    { id: 1, actor_id: '1', actor_tag: 'Daryu', source: 'import', created_at: iso(60), changes: { welcomeMessage: { before: null, after: 'Bienvenue !' } } },
  ], total: 2, page: 1, pages: 1 },
  '/api/tickets/presence': { 1: [{ userId: '2', username: 'Collègue', avatar: null, since: now }] },
  '/api/tickets/search': { results: [{ ticket: { id: 1, owner_tag: 'membre1', subject: 'Problème de paiement 1', status: 'open' }, hits: 2,
    match: { id: 11, author_tag: 'membre1', source: 'user', created_at: iso(30), snippet: 'Mon remboursement n’est pas arrivé' } }], total: 1, page: 1, pages: 1, terms: ['rembours'] },
  // v12 (ROADMAP 4.5): a journal changed outside Datick
  '/api/audit/chain': { started: true, reason: 'init', startedAt: iso(50000), sealed: 1840, pending: 0, running: false, head: { seq: 1840, hash: 'ab'.repeat(32) },
    lastCheck: { at: iso(60), ok: false, checked: 1840, redacted: 12, problems: { modified: 2, rollback: 1 }, samples: [{ type: 'modified', seq: 12, auditId: 12, action: 'ticket_close', at: '2026-12-01 10:00:00' }, { type: 'modified', seq: 40, auditId: 40, action: 'grade_assign', at: '2026-12-02 09:30:00' }] } },
  '/api/audit/stats': { days: 30, total: 132, actions: [{ action: 'ticket_close', n: 132 }], actors: [{ actor_id: '1', actor_tag: 'Daryu', source: 'dashboard', n: 132 }], sources: [{ source: 'dashboard', n: 132 }],
    timeline: [{ day: '2026-12-19', tickets: 60 }, { day: '2026-12-20', tickets: 72 }], hours: Array.from({ length: 24 }, (_, h) => ({ hour: h, n: h > 7 && h < 20 ? 14 - Math.abs(13 - h) : 0 })) },
  '/api/audit/meta': { actions: { ticket_close: { label: 'Ticket fermé', category: 'tickets' }, helpdesk_import: { label: 'Import depuis un autre outil', category: 'config' }, space_backup_failed: { label: 'Sauvegarde planifiée échouée', category: 'config' } }, categories: { tickets: 'Tickets', config: 'Configuration' }, sources: { dashboard: 'Dashboard', system: 'Système' }, views: { acces: 'Accès et droits', suppressions: 'Suppressions', donnees: 'Exports, imports et sauvegardes', alertes: 'Ce qui a échoué' } },
  '/api/instance/stats': { guilds: { total: 3, active: 2, suspended: 1 }, errors24h: 4,
    totals: { tickets: 340, openTickets: 12, opened30d: 80, closed30d: 75, staff: 9 },
    daily: Array.from({ length: 30 }, (_, i) => ({ day: new Date(now - (29 - i) * 864e5).toISOString().slice(0, 10), opened: (i * 7) % 6, closed: (i * 5) % 5 })),
    perGuild: [{ guild_id: '1', guild_name: 'Sunset FA', status: 'active', maintenance_mode: false, openTickets: 9, staff: 5, opened30d: 50, avgRating: 4.5 }] },
  '/api/instance/guilds': [{ guild_id: '9123456789012345678', guild_name: 'Support e-mail', guild_icon: null, owner_discord_id: '1', owner_discord_tag: 'Daryu', status: 'active', maintenance_mode: 0, member_count: null, discord: 0, created_at: iso(60) }, { guild_id: '1', guild_name: 'Sunset FA', discord: 1, guild_icon: null, owner_discord_id: '1', owner_discord_tag: 'Daryu', status: 'active', maintenance_mode: 0, member_count: 1200, created_at: iso(60 * 24 * 30) }],
  // v21.5: the spaces with what waits in each, the same error once, the providers with where they stand
  ...(() => {
    const G = '123456789012345678', FP = '4f1c0a9be27d35c8816e4f1c0a9be27d35c8816e', at = m => iso(m);
    const space = (o = {}) => ({ id: G, name: 'Sunset FA', icon: null, status: 'active', reason: null, maintenance: false, demo: false, testOf: null, owner: { id: '100000000000000001', name: 'Daryu' }, createdAt: at(60 * 24 * 400), memberCount: 1200,
      discord: { linked: true, serverId: G, present: true }, readable: true, usage: { tickets: 340, open: 12, opened30d: 80, closed30d: 75, staff: 9, founders: 2 }, lastActivityAt: at(12), errors: 0,
      storage: { bytes: 52428800, files: 214, limitMb: 2000, own: false }, schema: { version: 213, latest: 213 }, waiting: [], ...o });
    const mail = space({ id: '9123456789012345678', name: 'Support e-mail', memberCount: null, discord: { linked: false, serverId: null, present: null }, usage: { tickets: 41, open: 3, opened30d: 6, closed30d: 5, staff: 2, founders: 1 }, lastActivityAt: at(60 * 26), storage: { bytes: 193986560, files: 96, limitMb: 200, own: true }, waiting: [{ id: 'storage', level: 'warn', n: 93 }] });
    const lost = space({ id: '223456789012345678', name: 'Filiale Nord', usage: { tickets: 18, open: 4, opened30d: 0, closed30d: 0, staff: 1, founders: 0 }, discord: { linked: true, serverId: '223456789012345678', present: false }, lastActivityAt: at(60 * 24 * 120), errors: 1,
      waiting: [{ id: 'no-founder', level: 'error' }, { id: 'bot-absent', level: 'warn' }, { id: 'errors', level: 'warn', n: 1 }, { id: 'idle', level: 'info', at: at(60 * 24 * 120) }] });
    const calm = space(), daily = Array.from({ length: 30 }, (_, i) => ({ ago: 29 - i, opened: (i * 7) % 6, closed: (i * 5) % 7 }));
    const page = s => ({ ...s, test: null, daily: s.usage.opened30d ? daily : daily.map(d => ({ ...d, opened: 0, closed: 0 })), backup: { on: true, frequency: 'daily', lastAt: at(300), lastOk: true } });
    const group = (o = {}) => ({ id: FP, context: 'http', message: 'GET /api/tickets/:id → 502', n: 14, total: 14, day: 3, firstAt: at(60 * 24 * 4), lastAt: at(18), lastId: 912, state: 'open', handledAt: null, handledBy: null, note: '', spaces: [{ id: G, name: 'Sunset FA', n: 11 }, { id: null, name: null, n: 3 }], ...o });
    const groups = [group({ id: 'b'.repeat(40), context: 'jobs', message: 'Délai dépassé', n: 2, total: 6, day: 1, state: 'back', handledAt: at(60 * 30), handledBy: 'Daryu', note: 'relais redémarré', spaces: [{ id: null, name: null, n: 6 }] }), group()];
    return {
      '/api/instance/spaces': [lost, mail, calm],
      [`/api/instance/spaces/${G}`]: page(calm), '/api/instance/spaces/9123456789012345678': page(mail), '/api/instance/spaces/223456789012345678': page(lost),
      ...Object.fromEntries([G, '223456789012345678'].map(id => [`/api/instance/guilds/${id}/founders`, id === G ? [{ user_id: '100000000000000001', username: 'Daryu', last_login: at(40), isOwner: true, isInviter: true }, { user_id: '100000000000000002', username: 'Claire', last_login: null, isOwner: false, isInviter: false }] : []])),
      '/api/instance/error-groups': q => { const s = new URL(q.url()).searchParams.get('state'), list = s === 'handled' ? [] : groups; return { groups: list, total: list.length, counts: { open: 1, back: 1, handled: 0 }, entries: list.reduce((n, g) => n + g.n, 0), contexts: [{ context: 'http', n: 14 }, { context: 'jobs', n: 2 }], hourly: [{ ago: 2, n: 3 }, { ago: 7, n: 1 }] }; },
      [`/api/instance/error-groups/${FP}`]: { ...group(), days: [{ ago: 0, n: 3 }, { ago: 1, n: 6 }, { ago: 3, n: 5 }],
        entries: [912, 908, 905].map((id, i) => ({ id, guild_id: i === 1 ? null : G, guild_name: i === 1 ? null : 'Sunset FA', message: 'GET /api/tickets/:id → 502', stack: 'Error: Bad gateway\n    at request (/app/utils/http.js:41:11)', created_at: at(18 + i * 60) })) },
      '/api/instance/login-state': { password: { state: 'on', people: 7 }, discord: { state: 'on', lastTest: { at: at(60 * 24 * 3), ok: true, sure: true }, people: 9, lastUsedAt: at(35) },
        google: { state: 'refused', lastTest: { at: at(90), ok: false, sure: false }, people: 4, lastUsedAt: at(60 * 24 * 9) }, microsoft: { state: 'off', lastTest: null, people: 0, lastUsedAt: null }, oidc: { state: 'off', lastTest: null, people: 0, lastUsedAt: null },
        ldap: { state: 'on', people: 3, lastUsedAt: at(200) }, saml: { state: 'on', people: 1, lastUsedAt: null }, orgs: { state: 'on', n: 1, people: 0, lastUsedAt: null }, scim: { state: 'on', n: 2 }, mail: { state: 'on', n: 1 } },
      '/api/instance/extensions/usage': { Inventaire: [{ id: G, name: 'Sunset FA', active: true, version: '1.1.0' }, { id: '9123456789012345678', name: 'Support e-mail', active: false, version: '1.2.0' }] },
    };
  })(),
  '/api/instance/blocked': { ips: [{ limiter: 'auth', key: '203.0.113.9', ip: '203.0.113.9', path: '/api/auth/password-login', since: iso(6), resetAt: new Date(Date.now() + 540000).toISOString(), hits: 4, limiterLabel: 'Connexion (20 / 15 min)' }] },
  // v11.5: instance journal and error log (axe audit of these pages)
  '/api/extensions': {
    permissions: ['read_tickets', 'read_assets', 'read_itsm'], events: ['ticket_open', 'ticket_reply', 'asset_loan'],
    extensions: [
      { id: 1, name: 'Météo des sites', version: '1.0.0', active: true, permissions: ['read_tickets'], panel: null, webhook: { url: 'https://meteo.example.com/evenements', events: ['ticket_open', 'ticket_reply'] } },
    ],
    catalog: [
      { id: 'a1b2c3d4e5f6', name: 'Inventaire', version: '1.2.0', description: 'Le matériel du demandeur, à côté du ticket', panel: true, permissions: ['read_tickets', 'read_assets'], events: ['ticket_open', 'asset_loan'] },
      { id: 'b2c3d4e5f6a1', name: 'Météo des sites', version: '1.0.0', description: null, panel: true, permissions: ['read_tickets'], events: ['ticket_open', 'ticket_reply'] },
    ],
  },
  '/api/instance/extensions': { items: [
    { id: 'a1b2c3d4e5f6', name: 'Inventaire', version: '1.2.0', description: 'Le matériel du demandeur, à côté du ticket', panel: true, permissions: ['read_tickets', 'read_assets'], events: ['ticket_open'], hosts: ['extension.example.com'], source: 'https://extension.example.com/manifest.json', addedAt: '2026-12-10T09:00:00Z' },
  ] },
  '/api/instance/audit': { page: 1, pages: 1, rows: [{ id: 1, created_at: iso(30), actor_name: 'Daryu', action: 'backup.run', guild_id: null, details: { kind: 'instance' }, ip: '203.0.113.4' }] },
  '/api/instance/error-logs': { total: 1, hourly: [{ ago: 2, n: 1 }], contexts: [{ context: 'jobs', n: 1 }],
    rows: [{ id: 1, created_at: iso(120), context: 'jobs', guild_id: null, guild_name: null, message: 'Délai dépassé', stack: null }] },
  '/api/my-spaces/tickets': { spaces: [{ guildId: '123456789012345678', name: 'Daryu', role: 'fondateur', open: 2, tickets: [
    { id: 41, subject: 'Panne VPN siège', priority: 'urgent', stage: 'open', owner_tag: 'claire', created_at: new Date().toISOString(), last_message_at: new Date().toISOString(), resolved_at: null, mine: true },
    { id: 39, subject: 'Accès imprimante', priority: 'normal', stage: 'waiting', owner_tag: 'paul', created_at: new Date().toISOString(), last_message_at: null, resolved_at: null, mine: false }] }],
    skipped: [{ guildId: '223456789012345678', name: 'Filiale', reason: '2fa' }] },
  '/api/instance/discord-health': { checkedAt: new Date().toISOString(), discordConnected: true, guilds: [
    { guildId: '123456789012345678', name: 'Daryu', status: 'active', discord: true, botInGuild: true, problems: [{ id: 'perm:ManageRoles', text: 'Permission manquante : Gérer les rôles' }], panels: 1 },
    { guildId: '223456789012345678', name: 'Serveur en attente', status: 'pending', discord: true, problems: [] },
    { guildId: '323456789012345678', name: 'Espace e-mail', status: 'active', discord: false, problems: [] }] },
  '/api/instance/health': {
    now: Date.now(), discord: { ok: true, status: 'prêt', pingMs: 42, guilds: 2, user: 'Ticket Bot#0001' },
    database: { ok: true, ms: 2, pools: { global: { limit: 20, open: 4, idle: 3, waiting: 0 }, tenants: { pools: 2, limit: 10, open: 6, idle: 5, waiting: 0, busiest: null } } }, redis: { ok: true, ms: 1 },
    jobs: { counts: { waiting: 0, active: 0, delayed: 3, failed: 0 }, jobs: [{ name: 'backup-watch', schedule: '20 * * * *', last: { at: Date.now() - 600000, ok: true, durationMs: 3 }, next: Date.now() + 600000 }] },
    process: { uptimeS: 86400, node: 'v22.0.0', rssMb: 180, heapMb: 90, pid: 1 },
    schemas: { latest: 30, guilds: [{ guildId: '1', name: 'Sunset FA', version: 30 }] },
    backups: { configured: true, problems: [{ key: 'offsite-failed:1', text: 'La copie hors du serveur a échoué : clé d\'accès refusée' }],
      backup: { ok: true, at: Date.now() - 3600000, file: 'ticketbot-x.sql.gz.enc', bytes: 2400000, message: '' },
      files: { ok: true, at: Date.now() - 3600000, file: '', bytes: 0, message: '', files: 128, added: 3, size: 48000000 },
      verify: { ok: true, at: Date.now() - 3600000, file: 'ticketbot-x.sql.gz.enc', bytes: 2400000, message: '' },
      drill: { ok: true, at: Date.now() - 86400000 * 3, file: 'ticketbot-x.sql.gz.enc', bytes: 2400000, message: '', seconds: 42, databases: 4, tables: 590 },
      offsite: { ok: false, at: Date.now() - 1800000, file: 'x', bytes: 0, remote: 'b2', message: 'clé d\'accès refusée' } },
  },
  '/api/instance/update': { current: 'v3.0.7', latest: 'v3.1.0', available: true, url: 'https://github.com/LuquyPest/datick/releases/tag/v3.1.0', notes: '', checkedAt: Date.now() - 7200000, checkDisabled: false, updater: { connected: true, lastSeen: Date.now(), pinned: null, configured: true }, status: { state: 'done', at: Date.now() - 86400000 * 3, from: 'v3.0.6', now: 'v3.0.7' } },
  '/api/instance/demo': { enabled: true },
  '/api/installation': { needed: true },
  '/api/auth/invitation': { brand: LOOK, space: 'Sunset FA', email: 'nouveau@example.com', role: 'support', invitedBy: 'Daryu', expiresAt: iso(-60 * 24 * 6), signedIn: null, needsLogin: false },
  '/api/invitations': [
    { id: 2, email: 'nouveau@example.com', role: 'support', grade_id: 1, grade_name: 'Support', invited_by_tag: 'Daryu', created_at: iso(60), expires_at: iso(-60 * 24 * 6), accepted_at: null, revoked_at: null, status: 'pending' },
    { id: 1, email: 'ancien@example.com', role: 'fondateur', grade_id: null, grade_name: null, invited_by_tag: 'Daryu', created_at: iso(60 * 24 * 3), expires_at: iso(-60 * 24 * 4), accepted_at: iso(60 * 24 * 2), revoked_at: null, status: 'accepted' },
  ],
  '/api/config/setup-status': { done: 4, total: 8, items: [
    { id: 'discord', label: 'Discord : rôles du staff et catégorie des tickets', done: true, page: 'salons' }, { id: 'subjects', label: 'Sujets des tickets', done: true, page: 'sujets' }, { id: 'email', label: 'Tickets par e-mail', done: true, page: 'integrations' },
    { id: 'portal', label: 'Espace client sur le web', done: false, skipped: true, page: 'fonctions' }, { id: 'kb', label: 'Un article dans la base de connaissances', done: false, page: null, href: '/faq' },
    { id: 'team', label: 'Au moins deux personnes dans l\'équipe', done: true, page: 'equipe' }, { id: 'sla', label: 'Délais de traitement (SLA)', done: false, page: 'tickets' },
    { id: 'backup', label: 'Sauvegarde planifiée hors du serveur', done: false, page: 'sauvegarde' }, { id: 'security', label: 'Double authentification exigée', done: false, page: 'acces' }] },
  '/api/instance/org-sso': { organizations: [{ id: 1, name: 'Client A' }, { id: 2, name: 'Client B' }], providers: [
    { id: 'client-a', name: 'Client A (Entra ID)', type: 'oidc', enabled: true, domains: ['client-a.fr'], audience: 'members', autoCreate: false, role: 'nouveau', organizationId: 1, oidc: { issuer: 'https://login.microsoftonline.com/0000/v2.0', clientId: 'app-client-a', secretSet: true }, urls: { login: 'https://tickets.example.com/api/auth/sso/client-a/login', callback: 'https://tickets.example.com/api/auth/sso/client-a/callback', issuer: 'https://tickets.example.com/api/auth/sso/client-a/metadata', acs: 'https://tickets.example.com/api/auth/sso/client-a/acs' } },
    { id: 'client-b', name: 'Client B (Okta)', type: 'saml', enabled: true, domains: ['client-b.com'], audience: 'staff', autoCreate: true, role: 'support', organizationId: 2, required: true, breakGlass: ['u_0123456789abcdef01234567'], saml: { entryPoint: 'https://client-b.okta.com/app/sso/saml', idpIssuer: 'http://www.okta.com/exk1', idpCertSet: true, emailAttribute: 'email', nameAttribute: 'displayName' }, urls: { login: 'https://tickets.example.com/api/auth/sso/client-b/login', callback: 'https://tickets.example.com/api/auth/sso/client-b/callback', issuer: 'https://tickets.example.com/api/auth/sso/client-b/metadata', acs: 'https://tickets.example.com/api/auth/sso/client-b/acs' } },
  ] },
  '/api/instance/scim': { enabled: true, tokenSet: true, tokenAt: '2026-11-30T10:00:00.000Z', url: 'https://tickets.example.com/scim/v2', mappings: [{ group: 'Support N1', guildId: '123456789012345678', role: 'support' }, { group: 'Responsables', guildId: '123456789012345678', role: 'fondateur' }] },
  // v12 (ROADMAP 5.1): AI writing help
  '/api/instance/ai': { provider: 'anthropic', model: 'claude-opus-5-5', url: '', dailyLimit: 200, tokenSet: true },
  '/api/instance/ai/search': { url: 'https://api.mistral.ai/v1', model: 'mistral-embed', dailyLimit: 1000, tokenSet: true },
  '/api/ai/search': { available: true, enabled: true, ready: true, host: 'api.mistral.ai', model: 'mistral-embed', limit: 1000, used: 31, total: 4, indexed: 3 },
  '/api/faq/search': { ids: [5, 3] },
  '/api/ai': { available: true, enabled: true, ready: true, translate: true, provider: 'anthropic', host: 'api.anthropic.com', model: 'claude-opus-5-5', limit: 200, used: 12 },
  '/api/instance/storage': { defaultMb: 2000, disk: { freeBytes: 48318382080, totalBytes: 107374182400 }, last: { at: 1764572400000, files: 12, bytes: 5242880, recovered: 2, waiting: 3, missing: 1 }, spaces: [
    { id: '1', name: 'Support Sunset', files: 214, bytes: 1782579200, quotaMb: null, limitMb: 2000 }, { id: '2', name: 'Boutique', files: 3, bytes: 20480, quotaMb: 0, limitMb: 0 }] },
  '/api/instance/antivirus': { enabled: true, host: 'clamav', port: 3310, failClosed: false, reachable: true, version: 'ClamAV 1.4.2/27470/Mon Dec  1 09:00:00 2026', scanned: 1284, infected: 3, errors: 1, lastError: 'clamd ne répond pas', lastErrorAt: 1764572400000 },
  '/api/space-backup/schedule': { enabled: true, frequency: 'daily', weekday: 1, hour: 3, keep: 7, target: 's3', timezone: 'Europe/Paris',
    s3: { endpoint: 'https://s3.fr-par.scw.cloud', region: 'fr-par', bucket: 'datick-sauvegardes', prefix: 'support', accessKey: 'SCWEXAMPLE', secretSet: true },
    sftp: { host: '', port: 22, user: '', path: '', fingerprint: '', passwordSet: false, keySet: false }, passphraseSet: true, updatedBy: 'Fondatrice', updatedAt: '2026-11-30T10:00:00.000Z', verifyMonthly: true, lastCheck: { at: '2026-12-01T09:00:00.000Z', ok: true, rows: 48210, files: 214, error: null },
    runs: [{ id: 2, kind: 'scheduled', started_at: '2026-12-01T02:00:00.000Z', finished_at: '2026-12-01T02:01:10.000Z', ok: 1, name: 'datick-123456789012345678-20261201-020000000.datick', size: 18874368, removed: 1, error: null, check: { at: '2026-12-01T09:00:00.000Z', ok: true, rows: 48210, files: 214, error: null } },
      { id: 1, kind: 'manual', started_at: '2026-11-30T15:00:00.000Z', finished_at: '2026-11-30T15:00:05.000Z', ok: 0, name: null, size: null, removed: 0, error: 'S3 envoi : HTTP 403 AccessDenied' }] },
  '/api/instance/backup': { enabled: false, frequency: 'weekly', weekday: 1, hour: 4, keep: 4, target: 'sftp', timezone: 'Europe/Paris', verifyMonthly: false, lastCheck: null, passphraseSet: false, runs: [],
    s3: { endpoint: '', region: '', bucket: '', prefix: '', accessKey: '', secretSet: false }, sftp: { host: 'nas.example.com', port: 22, user: 'datick', path: 'sauvegardes', fingerprint: 'SHA256:exemple', passwordSet: true, keySet: false } },
  '/api/instance/email': { enabled: true, host: 'smtp.example.com', port: 587, user: 'datick', passwordSet: true, from: 'datick@example.com', fromName: 'Datick' },
  '/api/identity': { methods: ['password', 'totp'], confirmed: false },
  '/api/sessions': [{ sessionId: 'a', ip: '192.0.2.10', device: 'Chrome sur Windows', createdAt: iso(600), lastSeenAt: iso(1), isCurrent: true }, { sessionId: 'b', ip: '192.0.2.77', device: 'Safari sur iPhone', createdAt: iso(6000), lastSeenAt: iso(900), isCurrent: false }],
  '/api/profile': { profile: { userId: '1', username: 'Daryu', role: 'fondateur', bio: 'Support', bannerColor: '#6366f1', profilePictureUrl: null, discordAvatar: null, vacationMode: false, notifyAssignDm: true, notifyMentionDm: true, firstLogin: iso(60 * 24 * 90) },
    stats: { thisMonth: 12, lastMonth: 9, avgRating: 4.6, ratingCount: 20, avgResponseSeconds: 540, allTimeClosed: 120, allTimeClaimed: 140, rank: 1, totalStaff: 5 },
    heatmap: [], recentTickets: [] },
  '/api/profile/2fa': { enabled: true },
  // v21.2: what the account lacks, and where each notification arrives
  '/api/profile/security': { totp: true, recoveryCodes: 2, passkeys: 0, methods: 1, password: false, sessions: 2, required: false, items: [
    { id: 'signin-failed', level: 'warn', n: 4, at: iso(300) }, { id: 'recovery-low', level: 'warn', n: 2 }, { id: 'one-way', level: 'info' }, { id: 'passkey-none', level: 'info' }] },
  '/api/notifications/delivery': { quiet: false, settings: { dndUntil: null, quietStart: '22:00', quietEnd: '07:00', timezone: 'Europe/Paris', digest: 'daily', digestHour: 8, lang: 'fr' },
    ways: { dashboard: null, push: 'my-browser', discord: null, email: 'my-email', sms: 'instance-sms' }, events: [
      { id: 'assigned', fixed: false, mine: true, by: ['assignee'], ways: { dashboard: { state: 'on', set: true, imposed: true }, push: { state: 'missing', why: 'my-browser', set: false, imposed: true }, discord: { state: 'on', set: true, imposed: false }, email: { state: 'missing', why: 'my-email', set: true, imposed: false }, sms: { state: 'unused' } } },
      { id: 'member_reply', fixed: false, mine: true, by: ['assignees', 'followers'], ways: { dashboard: { state: 'off', why: 'mine', set: true, imposed: false }, push: { state: 'off', why: 'with-dashboard', set: false, imposed: false }, discord: { state: 'unused' }, email: { state: 'unused' }, sms: { state: 'missing', why: 'instance-sms', set: true, imposed: false } } },
      { id: 'closed', fixed: false, mine: false, by: ['org_manager'], ways: { dashboard: { state: 'on', set: true, imposed: false }, push: { state: 'missing', why: 'my-browser', set: false, imposed: false }, discord: { state: 'unused' }, email: { state: 'unused' }, sms: { state: 'unused' } } },
      { id: 'mention', fixed: true, mine: true, by: [], ways: { dashboard: { state: 'on', set: false, imposed: false }, push: { state: 'missing', why: 'my-browser', set: false, imposed: false }, discord: { state: 'on', set: true, imposed: false }, email: { state: 'unused' }, sms: { state: 'unused' } } },
      { id: 'other', fixed: true, mine: true, by: [], ways: { dashboard: { state: 'on', set: false, imposed: false }, push: { state: 'unused' }, discord: { state: 'unused' }, email: { state: 'unused' }, sms: { state: 'unused' } } }] },
  '/api/profile/login-methods': { account: { id: '1', displayName: 'Daryu', email: null, createdAt: iso(60 * 24 * 90) }, password: false, identities: [{ provider: 'discord', label: 'Discord', subject: '1', createdAt: iso(60 * 24 * 90), lastUsedAt: iso(30) }], available: [{ id: 'google', label: 'Google' }] },
  '/api/email': { filters: { blocked: 'pub.example', allowed: '', maxMb: 10, spamAction: 'quarantine', spamThreshold: 5 }, quarantineCount: 1, inbound: { mode: 'webhook', provider: 'mailgun', url: 'https://ticket.example/api/inbound/mailgun/123456789012345678.secret', signingKeySet: true, topicArn: '', lastInboundAt: new Date(Date.now() - 120000).toISOString() }, authMode: 'password', oauthAvailable: { google: true, microsoft: false }, oauthCallbacks: {}, enabled: true, address: 'support@example.com', displayName: 'Support', imapHost: 'imap.example.com', imapPort: 993, imapUser: 'support', imapPasswordSet: true,
    smtpHost: 'smtp.example.com', smtpPort: 587, smtpUser: 'support', smtpPasswordSet: true, lastFetchAt: new Date(Date.now() - 60000).toISOString(), lastError: null,
    attachments: { enabled: true, maxMb: 10, quotaMb: 500, retentionDays: 90, postDiscord: true, blocked: ['exe', 'bat'], usage: { files: 12, bytes: 8400000 } } },
  '/api/instance/metrics': { enabled: true, createdAt: Date.now() - 86400000, url: 'https://tickets.example.com/metrics' },
  '/api/instance/restore': { available: true, archives: [{ file: 'ticketbot-20261115-030000.sql.gz.enc', bytes: 2400000, at: Date.now() - 3600000 }], pending: null,
    last: { ok: true, at: Date.now() - 7200000, guildId: '1', file: 'ticketbot-20261114-030000.sql.gz.enc', request: 'x', message: '42 tables restaurées' }, previous: ['1'] },
  '/api/bot-import/scan': { category: { id: '21', name: 'Tickets' }, channels: [
    { channelId: '31', name: 'ticket-0042', owner: { id: '2', tag: 'lucas.m' }, adopted: false },
    { channelId: '32', name: 'ticket-0043', owner: null, adopted: false },
    { channelId: '33', name: 'ticket-0040', owner: null, adopted: true }] },
  '/api/config/public-stats': { stats: { days: 30, targetHours: 2, resolved: 184, firstResponseMedianMin: 23, withinTargetPct: 91, resolutionMedianMin: 260, satisfaction: { average: 4.7, count: 63 } }, messageUrl: 'https://discord.com/channels/1/2/3' },
};
// v15.3: an element nobody has
MOCK['/api/assets/2'] = { ...MOCK['/api/assets'].assets[1], loanable: true, status: 'in_stock', assignments: [], relations: [], history: [], sightings: [], linked: { tickets: [], problems: [], changes: [] }, loan: null };
// Ticket 8 (opened by e-mail, with copies): the same panels as ticket 1
for (const k of ['time', 'procedures', 'approvals']) MOCK[`/api/tickets/8/${k}`] = MOCK[`/api/tickets/1/${k}`];

// v13: the pages the accessibility checks did not reach yet
Object.assign(MOCK, {
  '/api/survey/link': { brand: LOOK, space: 'Sunset FA', ticketId: 8, subject: 'Commande 1287', questions: [{ id: 'q1', label: 'Le délai vous a-t-il convenu ?', type: 'yesno' }, { id: 'q2', label: 'Nous recommanderiez-vous ?', type: 'nps' }, { id: 'q3', label: 'Que pouvons-nous améliorer ?', type: 'text' }] },
  '/api/staff': [{ admin_id: '1', admin_tag: 'Daryu', tickets_closed: 42, tickets_claimed: 50, avgRating: '4.6', avgResponseSeconds: 1260, updated_at: iso(60), previous: { tickets_closed: 45, tickets_claimed: 41, avgRating: '4.4', avgResponseSeconds: 1500 } }, { admin_id: '2', admin_tag: 'Collègue', tickets_closed: 17, tickets_claimed: 20, avgRating: null, avgResponseSeconds: null, updated_at: iso(900), previous: { tickets_closed: 9, tickets_claimed: 12, avgRating: null, avgResponseSeconds: null } }],
  '/api/staff/1': { admin_tag: 'Daryu', tickets_closed: 42, tickets_claimed: 50, avgResponseSeconds: 1260, avgRating: '4.6', activity: [3, 0, 5, 2].map((count, i) => ({ day: `2026-12-0${i + 1}`, count })), recentTickets: [{ id: 8, subject: 'Commande 1287', owner_tag: 'client@ext.test' }] },
  '/api/transcripts': { total: 1, pages: 1, snapshots: [{ id: 1, ticket_id: 8, owner_tag: 'client@ext.test', subject: 'Commande 1287', message_count: 12, created_by_tag: 'Daryu', created_at: iso(300) }] },
  '/api/transcripts/authors': ['Daryu', 'Lina'],
  '/api/login-logs': [
    { id: 6, user_id: '1', username: 'Daryu', status: 'success', ip: '192.0.2.10', device: 'Firefox sur Linux', flags: [], created_at: iso(20) },
    { id: 5, user_id: '3', username: 'Lina', status: 'blocked', ip: '192.0.2.77', device: 'Chrome sur Windows', flags: ['blocked', 'repeated'], created_at: iso(90) },
    { id: 4, user_id: '3', username: 'Lina', status: '2fa_required', ip: '192.0.2.77', device: 'Chrome sur Windows', flags: ['unfinished'], created_at: iso(120) },
    { id: 3, user_id: '1', username: 'Daryu', status: 'success', ip: '192.0.2.11', device: 'Safari sur iPhone', flags: ['device'], created_at: iso(1500) },
    { id: 2, user_id: '3', username: 'Lina', status: 'success', ip: '192.0.2.12', device: 'Firefox sur Windows', flags: [], created_at: iso(20000) },
  ],
  '/api/newsletter/audience': { total: 5, reachable: 4, noDiscord: ['support@exemple.test'], away: ['Marc'] },
  '/api/newsletter': { total: 3, rows: [
    { id: 2, subject: 'Réunion de lundi', message: 'Rendez-vous lundi à 10 h dans le salon vocal.', status: 'scheduled', sendAt: iso(-4000), by: 'Daryu', createdAt: iso(30), startedAt: null, finishedAt: null, total: 0, sent: 0, failed: 0, retryable: 0, unsure: 0, remaining: 0 },
    { id: 1, subject: 'Nouveaux horaires', message: 'À partir de janvier, le support ouvre à 9 h.', status: 'done', sendAt: null, by: 'Daryu', createdAt: iso(2000), startedAt: iso(2000), finishedAt: iso(1999), total: 5, sent: 2, failed: 2, retryable: 1, unsure: 1, remaining: 0 },
    { id: 3, subject: null, message: 'Merci à tous pour cette année.', status: 'cancelled', sendAt: iso(5000), by: 'Lina', createdAt: iso(6000), startedAt: null, finishedAt: null, total: 0, sent: 0, failed: 0, retryable: 0, unsure: 0, remaining: 0 },
  ] },
  '/api/newsletter/1': { id: 1, subject: 'Nouveaux horaires', message: 'À partir de janvier, le support ouvre à **9 h**.', status: 'done', sendAt: null, by: 'Daryu', createdAt: iso(2000), startedAt: iso(2000), finishedAt: iso(1999), total: 5, sent: 2, failed: 2, retryable: 1, unsure: 1, remaining: 0, people: [
    { id: '2', name: 'Collègue', status: 'failed', error: 'closed', attempts: 1, at: iso(2000) }, { id: 'u_1', name: 'support@exemple.test', status: 'failed', error: 'no-discord', attempts: 1, at: iso(2000) },
    { id: '4', name: 'Nadia', status: 'unsure', error: null, attempts: 1, at: iso(1990) }, { id: '1', name: 'Daryu', status: 'sent', error: null, attempts: 1, at: iso(2000) }, { id: '3', name: 'Lina', status: 'sent', error: null, attempts: 1, at: iso(2000) }] },
  '/api/newsletter/2': { id: 2, subject: 'Réunion de lundi', message: 'Rendez-vous lundi à 10 h dans le salon vocal.', status: 'scheduled', sendAt: iso(-4000), by: 'Daryu', createdAt: iso(30), startedAt: null, finishedAt: null, total: 0, sent: 0, failed: 0, retryable: 0, unsure: 0, remaining: 0, people: [] },
  '/api/messages': [
    { id: 1, ticket_id: 8, subject: 'Suivi de commande', owner_tag: 'membre8', ticket_status: 'open', content: 'Votre colis est parti ce matin.', send_at: iso(-60), sender_tag: 'Daryu', sent: 0, editable: true },
    { id: 2, ticket_id: 1, subject: 'Problème de paiement 1', owner_tag: 'membre1', ticket_status: 'open', content: 'Le remboursement est-il bien arrivé ?', send_at: iso(-4320), sender_tag: 'Lina', sent: 0, editable: false },
    { id: 3, ticket_id: 7, subject: 'Facture introuvable', owner_tag: 'membre1', ticket_status: 'closed', content: 'Voici la facture demandée.', send_at: iso(-4330), sender_tag: 'Daryu', sent: 0, editable: true },
  ],
  '/api/blacklist': [
    { user_id: '200000000000000033', user_tag: 'spammeur', kind: 'discord', reason: 'Publicité', added_by_tag: 'Daryu', added_at: iso(4000), expires_at: null, tickets: 3, open: 1, last_ticket_at: iso(4100) },
    { user_id: 'mail:0123456789abcdef01234569', user_tag: 'Nadia Benali', kind: 'email', reason: null, added_by_tag: 'Lina', added_at: iso(900), expires_at: iso(-20000), tickets: 2, open: 0, last_ticket_at: iso(9000) },
  ],
  // v16.5
  '/api/tags': [
    { id: 1, name: 'Litige', color: '#f97316', created_at: iso(90000), tickets: 24, open: 5, lastAt: iso(60) },
    { id: 2, name: 'Contestation', color: '#ef4444', created_at: iso(80000), tickets: 6, open: 1, lastAt: iso(9000) },
    { id: 3, name: 'À rappeler', color: '#3b82f6', created_at: iso(500), tickets: 0, open: 0, lastAt: null },
  ],
  '/api/tags/2/usage': { id: 2, name: 'Contestation', color: '#ef4444', created_at: iso(80000), tickets: 6, open: 1, lastAt: iso(9000), usage: { rules: [{ id: 1, name: 'Litige : prévenir la modération' }], macros: [{ id: 2, name: 'Demander la preuve d\'achat' }], teams: [{ id: 1, name: 'Support N1' }], addresses: [], groups: [], views: 1 } },
  '/api/tags/2/merge': { from: { id: 2, name: 'Contestation', color: '#ef4444' }, into: { id: 1, name: 'Litige', color: '#f97316' }, tickets: 6, both: 2, rules: 1, macros: 1, teams: 1, addresses: 0, views: 1 },
  '/api/audit/actors': [{ id: '1', name: 'Daryu', n: 132 }],
  '/api/members/search': { people: [
    { id: '200000000000000005', name: 'membre1', email: 'membre1@example.com', identities: [{ id: '200000000000000005', kind: 'discord', tickets: 3 }, { id: 'mail:0123456789abcdef01234567', kind: 'email', tickets: 1 }] },
    { id: 'mail:0123456789abcdef01234569', name: 'Nadia Benali', email: 'nadia@ext.test', identities: [{ id: 'mail:0123456789abcdef01234569', kind: 'email', tickets: 2 }] },
  ] },
  '/api/members/200000000000000005': { userId: '200000000000000005', tag: 'membre1', tickets: 3, openTickets: 1, messages: 18, transcripts: 2, ratings: 1, participations: 0, blacklisted: false, journalEntries: 9 },
});
for (const k of MOCK['/api/api-keys'].keys) MOCK[`/api/api-keys/${k.id}`] = { ...k, created_by_name: 'Daryu', revoked_by_name: k.revoked_by ? 'Daryu' : null, maxGraceHours: 168, hooks: k.id === 1 ? ['ticket_open'] : [], activity: [{ id: 2, actor: 'Daryu', action: 'api_key_update', label: 'Clé API modifiée', at: iso(400) }, { id: 1, actor: 'Daryu', action: 'api_key_create', label: 'Clé API créée', at: iso(90000) }] }; // v16.5
MOCK['/api/tags/1/usage'] = { ...MOCK['/api/tags'][0], usage: { rules: [], macros: [], teams: [], addresses: [], groups: [{ id: 1, name: 'Modération' }], views: 0 } };

// 1×1 image served for attachment previews
export const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
// v19.4: what waits in the inventory, an element in repair, another one out of the inventory
{
  const due = n => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10), base = { typeId: 1, icon: '💻', detail: 'Portable', person: null, value: '', on: null, since: null, note: '', provider: '', orgId: null, quota: false, used: null, limit: null };
  const line = (kind, ref, name, more) => ({ ...base, kind, ref, assetId: ref, name, ...more });
  const groups = [
    { kind: 'loan_late', total: 1, items: [line('loan_late', 4, 'PC-COMPTA-07', { assetId: 1, person: 'Nadia Benali', on: due(-8) })] },
    { kind: 'repair', total: 1, items: [line('repair', 3, 'PC-ATELIER-02', { note: 'Ne démarre plus', provider: 'SAV Dell', on: due(-3), since: '2026-12-01T10:00:00Z' })] },
    { kind: 'seats', total: 1, items: [line('seats', 2, 'Suite bureautique', { icon: '', detail: 'Logiciel', used: 3, limit: 2 })] },
    { kind: 'warranty', total: 7, items: [line('warranty', 1, 'PC-COMPTA-07', { person: 'Nadia Benali', on: due(-12) }), line('warranty', 5, 'PC-ACCUEIL', { on: due(6) })] },
    { kind: 'contract', total: 1, items: [line('contract', 1, 'Support Or 2027', { assetId: null, icon: '', detail: 'Acme', on: due(9), orgId: 1, quota: true })] },
    { kind: 'stock', total: 1, items: [line('stock', 1, 'Toner noir', { assetId: null, icon: '', detail: 'TN-2420', used: 1, limit: 2 })] },
    { kind: 'owner', total: 2, items: [line('owner', 2, 'PC-RESERVE-11', { since: '2026-11-02T10:00:00Z' })] },
    { kind: 'unseen', total: 1, items: [line('unseen', 3, 'PC-ATELIER-02', { since: '2026-10-28T10:00:00Z' })] },
    { kind: 'serial', total: 2, items: [line('serial', 1, 'PC-COMPTA-07', { note: 'SN-123' }), line('serial', 5, 'PC-ACCUEIL', { note: 'SN-123' })] },
    { kind: 'source', total: 1, items: [line('source', 2, 'Ateliers', { assetId: null, icon: '', detail: 'glpi', note: 'Plusieurs éléments ont le n° de série SN-9' })] }];
  MOCK['/api/assets/attention'] = { groups, total: 18, aside: 1 };
  for (const g of groups) MOCK[`/api/assets/attention/${g.kind}`] = g;
  MOCK['/api/assets/attention/aside'] = { items: [line('support', 5, 'PC-ACCUEIL', { on: due(-40), until: due(20), by: 'Daryu', asideAt: '2026-12-13T10:00:00Z' })] };
  const plain = { ...MOCK['/api/assets/2'], typeId: 1, typeName: 'Portable', typeIcon: '💻', seats: null, licenceExpiresOn: null, fields: { systeme: 'Windows' }, loanable: false, licences: [], createdAt: '2026-03-02T10:00:00Z' };
  MOCK['/api/assets/5'] = { ...plain, id: 5, name: 'PC-ACCUEIL', status: 'in_use', serial: 'SN-123' };
  MOCK['/api/assets/3'] = { ...plain, id: 3, name: 'PC-ATELIER-02', status: 'maintenance', statusSince: '2026-12-01T10:00:00Z', ownerContactId: 3, ownerContactName: 'Nadia Benali', ownerSince: '2026-04-01T10:00:00Z',
    repair: { id: 3, reason: 'Ne démarre plus', provider: 'SAV Dell', reference: 'RMA-91', ticketId: 1, sentOn: '2026-12-01', expectedOn: due(-3), returnedOn: null, outcome: null, cost: null, note: '', by: 'Daryu', late: true } };
  MOCK['/api/assets/3'].repairs = [MOCK['/api/assets/3'].repair];
  MOCK['/api/assets/4'] = { ...plain, id: 4, name: 'PC-VENDU-01', status: 'retired', retiredOn: '2026-12-10', retiredReason: 'sold', retiredNote: 'Repris par le vendeur', repair: null, repairs: [] };
  MOCK['/api/assets/1/retire'] = MOCK['/api/assets/2/retire'] = MOCK['/api/assets/3/retire'] = { loan: false, booked: 1, licences: [{ id: 2, name: 'Suite bureautique' }], dependents: [{ id: 5, name: 'Poste d’accueil' }] };
}
// v19.4: an import seen before it writes, the imports done, licences and contracts, what a source would do
{
  const day = n => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10), row = (line, name, more) => ({ line, name, typeName: 'Portable', typeIcon: '💻', warnings: [], ...more });
  const col = (header, target, sample) => ({ header, target, sample });
  MOCK['/api/assets/import/preview'] = { created: 2, updated: 1, same: 4, total: 9, errors: ['Ligne 6 : type « Laptop » inconnu', 'Ligne 9 : fin de garantie : date « 32/13/2031 » non comprise'], unknownTypes: ['Laptop'],
    columns: [col('Type', 'type', 'Portable'), col('Nom', 'name', 'PC-COMPTA-08'), col('N° série', '', 'SN-808'), col('Système', 'field:systeme', 'Windows'), col('Utilisateur', 'contact', 'nadia@ext.test'), col('Garantie', 'warranty', '31/12/2031')],
    rows: { create: [row(2, 'PC-COMPTA-08', { serial: 'SN-808' }), row(3, 'PC-COMPTA-09', { serial: '', warnings: ['contact « absent@ext.test » inconnu'] })],
      update: [row(4, 'PC-COMPTA-07', { id: 1, changes: [{ label: 'statut', from: 'in_use', to: 'in_stock', status: true }, { label: 'fin de garantie', from: null, to: '2031-12-31' }, { field: 'Système', from: 'Windows', to: 'macOS' }] })],
      same: [row(5, 'PC-ACCUEIL', { id: 5, changes: [] })], error: [{ line: 6, name: 'LAP-01', error: 'type « Laptop » inconnu' }, { line: 9, name: 'PC-DATE', error: 'fin de garantie : date « 32/13/2031 » non comprise' }] } };
  MOCK['/api/assets/import'] = { created: 2, updated: 1, same: 4, errors: ['Ligne 9 : fin de garantie : date « 32/13/2031 » non comprise'], importId: 7 };
  MOCK['/api/assets/imports'] = { imports: [
    { id: 7, fileName: 'parc-siege.csv', by: 'Daryu', at: '2026-12-20T09:30:00Z', created: 42, updated: 3, same: 0, errors: 1, still: 42, undoneAt: null, undoneBy: null, removed: 0 },
    { id: 6, fileName: 'essai.csv', by: 'Alice', at: '2026-12-18T15:10:00Z', created: 12, updated: 0, same: 0, errors: 0, still: 0, undoneAt: '2026-12-18T15:14:00Z', undoneBy: 'Alice', removed: 12 }] };
  MOCK['/api/assets/imports/7/undo'] = { ok: true, removed: 40, kept: 2, updated: 3 };
  const licence = (id, name, seats, seatsUsed, more) => ({ id, name, typeName: 'Logiciel', typeIcon: '🔑', ownerOrgName: 'Acme', seats, seatsUsed, cost: null, licenceExpiresOn: null, ...more });
  const contract = (id, name, more) => ({ id, name, organizationId: 1, organizationName: 'Acme', kind: 'hours', quota: 600, used: 540, remaining: 60, percent: 90, startsOn: day(-300), endsOn: day(20), autoRenew: false, state: 'active', alertPercent: 80, alertDays: 30, ...more });
  MOCK['/api/assets/licences'] = {
    licences: [licence(2, 'Suite bureautique', 2, 3, { licenceExpiresOn: day(10), cost: 240 }), licence(8, 'Antivirus', 50, 44, { licenceExpiresOn: day(140), cost: 900 }), licence(9, 'Dessin technique', 5, 1, { ownerOrgName: null, cost: 2500 })],
    contracts: [contract(1, 'Support Or 2027'), contract(2, 'Interventions', { organizationName: 'Globex', kind: 'tickets', quota: 40, used: 10, remaining: 30, percent: 25, endsOn: day(200), autoRenew: true }), contract(3, 'Assistance', { organizationName: 'Initech', kind: 'unlimited', quota: null, used: 0, remaining: null, percent: null, endsOn: null })] };
  const seen = (name, serial, what, asset = null) => ({ name, serial, model: 'Dell Latitude 5450', user: 'Nadia Benali', what, asset });
  MOCK['/api/asset-sources/1/preview'] = { more: true, seen: 1, linked: 1, created: 2, ambiguous: 1, errors: 0, devices: [seen('LAPTOP-NEUF', 'SN-900', 'created'), seen('LAPTOP-ATELIER', 'SN-901', 'created'), seen('LAPTOP-NADIA', 'SN-123', 'linked', { id: 1, name: 'PC-COMPTA-07' }), seen('LAPTOP-CONNU', 'SN-902', 'seen', { id: 5, name: 'PC-ACCUEIL' }), seen('LAPTOP-DOUBLE', 'SN-9', 'ambiguous')] };
  MOCK['/api/asset-sources/1'] = { total: 60, devices: [{ id: 1, name: 'PC-COMPTA-07', typeIcon: '💻', serial: 'SN-123', status: 'in_use', model: 'Dell Latitude 5450', user: 'Nadia Benali', seenAt: '2026-12-22T08:00:00Z' }, { id: 5, name: 'PC-ACCUEIL', typeIcon: '💻', serial: 'SN-902', status: 'in_use', model: '', user: '', seenAt: '2026-12-21T08:00:00Z' }],
    runs: [{ id: 3, at: '2026-12-22T09:00:00Z', error: null, result: { seen: 38, created: 3, linked: 1, ambiguous: 2, errors: 0 } }, { id: 2, at: '2026-12-22T03:00:00Z', error: 'Connexion : pas de réponse de Microsoft', result: null }] };
}
// v23.4: the tasks of every ticket, one template before it is added, every contract
{
  const at = n => new Date(Date.now() + n * 864e5).toISOString(), day = n => at(n).slice(0, 10);
  const task = (id, ticketId, title, more) => ({ id, ticketId, subject: ticketId === 1 ? 'Commande payée deux fois' : 'Accès au dossier partagé', title, state: 'todo', assigneeId: null, assigneeName: null, teamId: null, teamName: null, dueAt: null, late: false, plannedMinutes: null, blocked: false, afterTitle: null, afterDays: null, doneAt: null, doneBy: null, version: 1, ...more });
  const mine = { assigneeId: '1', assigneeName: 'Daryu' }, lina = { assigneeId: '2', assigneeName: 'Lina' };
  MOCK.TASKS = [task(11, 1, 'Rembourser la commande en double', { ...mine, dueAt: at(-2), late: true, plannedMinutes: 30 }), task(12, 1, 'Prévenir la cliente du remboursement', { ...lina, blocked: true, afterTitle: 'Rembourser la commande en double', afterDays: 2 }),
    task(13, 2, 'Ouvrir l\'accès au dossier', { ...mine, teamId: 1, teamName: 'Paiements', dueAt: at(3) }), task(14, 2, 'Vérifier les droits hérités du dossier « Comptabilité générale et archives »')];
  const VIEW = { mine: t => t.assigneeId === '1', team: t => t.teamId === 1 || t.assigneeId === '1', late: t => t.late, blocked: t => t.blocked, nobody: t => !t.assigneeId, all: () => true };
  // The answer of the server for these tasks: view, search, filters
  MOCK.taskBoard = (tasks, params) => {
    const q = (params.get('q') || '').toLowerCase(), person = params.get('person'), todo = tasks.filter(t => t.state === 'todo');
    const rows = tasks.filter(t => t.state === (params.get('state') || 'todo') && VIEW[params.get('view') || 'mine'](t) && `${t.title} ${t.subject}`.toLowerCase().includes(q) && (!person || (person === 'none' ? !t.assigneeId : t.assigneeId === person)));
    return { total: rows.length, tasks: rows, counts: Object.fromEntries(Object.entries(VIEW).map(([k, f]) => [k, todo.filter(f).length])), hasTeam: true };
  };
  MOCK['/api/tasks'] = q => MOCK.taskBoard(MOCK.TASKS, new URL(q.url()).searchParams);
  MOCK['/api/tickets/1/tasks/preview'] = { template: { id: 1, name: 'Arrivée d’un salarié', version: 1 }, last: 3, room: 47, tasks: [
    { title: 'Préparer le poste', after: null, afterDays: null, dueAt: at(2), plannedMinutes: 60, assigneeId: null, assigneeName: null, teamName: null, visible: false },
    { title: 'Accueil le premier jour', after: 0, afterDays: 3, dueAt: null, plannedMinutes: null, assigneeId: '2', assigneeName: 'Lina', teamName: 'Paiements', visible: true }] };
  const contract = (id, name, more) => ({ id, name, organizationId: 1, organizationName: 'Acme', kind: 'hours', quota: 600, used: 540, remaining: 60, percent: 90, startsOn: day(-300), endsOn: day(20), slaPolicyId: 1, calendarId: null, autoRenew: false, renewalOf: null, nextId: null, daysLeft: 20, state: 'active',
    alertPercent: 80, alertDays: 30, version: 3, notes: 'Appeler la direction avant de renouveler.', flags: ['ending', 'low'], ...more });
  const list = [contract(1, 'Support Or 2027'), contract(2, 'Interventions', { organizationId: 2, organizationName: 'Globex', kind: 'tickets', quota: 40, used: 10, remaining: 30, percent: 25, endsOn: day(200), daysLeft: 200, autoRenew: true, flags: [] }),
    contract(3, 'Assistance', { organizationId: 3, organizationName: 'Initech', kind: 'unlimited', quota: null, used: 0, remaining: null, percent: null, endsOn: null, daysLeft: null, flags: [] }),
    contract(4, 'Migration de printemps', { organizationId: 2, organizationName: 'Globex', quota: 1200, used: 1350, remaining: 0, percent: 113, endsOn: day(90), daysLeft: 90, flags: ['over'] }),
    contract(5, 'Support Or 2028', { startsOn: day(21), endsOn: day(385), used: 0, remaining: 600, percent: 0, state: 'upcoming', daysLeft: null, flags: [] }), contract(6, 'Support Or 2026', { startsOn: day(-700), endsOn: day(-301), used: 480, remaining: 120, percent: 80, state: 'ended', daysLeft: null, flags: [], nextId: 1 })];
  MOCK['/api/contracts'] = { contracts: list, manage: true };
  const month = n => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - n); return d.toISOString().slice(0, 7); };
  const event = (id, kind, detail, by = 'Daryu', auto = false) => ({ id, kind, detail, by, auto, at: iso(id * 900) });
  MOCK['/api/contracts/1'] = { contract: list[0], months: [90, 30, 45, 60, 0, 75, 120, 45, 75].map((used, i) => ({ month: month(8 - i), used })), total: 540, ticketCount: 2, hidden: 3, runsOut: day(12),
    tickets: [{ id: 1, subject: 'Commande payée deux fois', owner: 'membre1', status: 'open', createdAt: iso(4000), used: 90 }, { id: 2, subject: 'Accès au dossier partagé', owner: 'membre2', status: 'closed', createdAt: iso(9000), used: 45 }],
    previous: { id: 6, name: 'Support Or 2026', startsOn: day(-700), endsOn: day(-301) }, next: null, sla: 'Priorité haute', calendar: null,
    history: [event(1, 'alert', { percent: 90 }, 'Datick', true), event(2, 'changed', { changes: [{ field: 'quota', from: 480, to: 600 }, { field: 'autoRenew', from: true, to: false }, { field: 'notes' }, { field: 'units', from: 'hours', to: 'hours' }] }), event(3, 'renewal', { from: 6 })] };
  MOCK['/api/contracts/5'] = { contract: list[4], months: [], tickets: [], hidden: 0, runsOut: null, previous: null, next: null, sla: null, calendar: null, history: [] };
  MOCK['/api/contracts/1/renewal'] = q => { const b = q.postDataJSON() || {}; const next = { name: 'Support Or 2027', kind: 'hours', quota: 600, startsOn: day(21), endsOn: day(341), autoRenew: false, slaPolicyId: 1, calendarId: null, alertPercent: 80, alertDays: 30, ...b };
    return { from: list[0], next, already: 0, gap: Math.max(0, Math.round((new Date(next.startsOn) - new Date(day(20))) / 864e5) - 1), overlaps: [{ id: 5, name: 'Support Or 2028', startsOn: day(21), endsOn: day(385) }] }; };
}

// v23.5: the requests of people about their data, how long everything is kept
{
  const day = n => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }, iso = n => new Date(Date.now() - n * 864e5).toISOString();
  const request = (id, kind, more) => ({ id, kind, origin: 'manual', state: 'open', receivedOn: day(-10), dueOn: day(20), daysLeft: 20, late: false, soon: false, extendedMonths: null, extensionReason: null, extendedAt: null, subjectId: '200000000000000005', subjectName: 'Nadia Benali', subjectRef: null, ticketId: null,
    message: null, identity: null, identityChecked: false, handledAt: null, handledNote: null, assigneeId: '1', assignee: 'Daryu', answer: null, answerChannel: null, answeredOn: null, proof: null, closedAt: null, erasedAt: null, clearedAt: null, version: 1, createdAt: iso(10), ...more });
  const checked = { at: iso(2), how: 'Rappel au numéro de la fiche', by: 'Daryu' };
  MOCK.PRIVACY = [
    request(1, 'erasure', { ticketId: 1, origin: 'ticket', message: 'Je quitte l\'association, efface mes données.', identity: checked, identityChecked: true, dueOn: day(4), daysLeft: 4, soon: true, version: 3 }),
    request(2, 'access', { subjectId: null, subjectName: 'Paul Durand', assigneeId: null, assignee: null, dueOn: day(-3), receivedOn: day(-34), daysLeft: -3, late: true }),
    request(3, 'rectification', { origin: 'portal', subjectName: 'membre2', message: 'Mon nom est mal écrit.' }),
    request(4, 'erasure', { state: 'answered', subjectId: null, subjectName: null, subjectRef: 'a1b2c3', erasedAt: iso(30), handledAt: iso(30), answerChannel: 'email', answeredOn: day(-30), closedAt: iso(30), receivedOn: day(-50), dueOn: day(-20), daysLeft: null }),
  ];
  const n = f => MOCK.PRIVACY.filter(f).length, events = [{ id: 3, kind: 'identity', detail: null, by: 'Daryu', auto: false, at: iso(2) }, { id: 2, kind: 'alert', detail: { daysLeft: 7 }, by: 'Datick', auto: true, at: iso(3) }, { id: 1, kind: 'created', detail: { origin: 'ticket' }, by: 'Daryu', auto: false, at: iso(10) }];
  const founders = [{ id: '1', name: 'Daryu' }, { id: '2', name: 'Lina' }];
  MOCK['/api/privacy/requests'] = { requests: MOCK.PRIVACY, settings: { memberRequests: false, alertDays: 7, keepMonths: 36 }, founders,
    counts: { open: n(r => r.state === 'open'), soon: n(r => r.soon), late: n(r => r.late), nobody: n(r => r.state === 'open' && !r.assigneeId), closed: n(r => r.state !== 'open'), all: MOCK.PRIVACY.length } };
  for (const r of MOCK.PRIVACY) MOCK[`/api/privacy/requests/${r.id}`] = { request: r, soon: r.soon, history: r.id === 4 ? [{ id: 9, kind: 'forgotten', detail: null, by: 'Datick', auto: true, at: iso(30) }, { id: 8, kind: 'erased', detail: { tickets: 3, messages: 2, files: 1 }, by: 'Daryu', auto: false, at: iso(30) }] : events, founders, others: r.id === 1 ? [{ id: 3, kind: 'rectification', state: 'open', receivedOn: day(-10) }] : [] };
  MOCK['/api/privacy/requests/start'] = { origin: 'ticket', ticketId: 1, ticketSubject: 'Problème de paiement 1', receivedOn: day(-5), subjectId: '200000000000000005', subjectName: 'Nadia Benali' };
  const counts = (tickets, openTickets, messages) => ({ tickets, openTickets, messages, transcripts: tickets, ratings: 1, participations: 0, journalEntries: 9 });
  MOCK['/api/privacy/requests/1/preview'] = { identities: [{ id: '200000000000000005', kind: 'discord', label: 'nadia', staff: false, counts: counts(3, 1, 18) }, { id: 'mail:0123456789abcdef01234567', kind: 'email', label: 'nadia@acme.example', staff: false, counts: counts(2, 0, 6) }] };
  MOCK['/api/privacy/settings'] = MOCK['/api/privacy/requests'].settings;
  MOCK['/api/privacy/keeping'] = { files: { days: 0, usage: { files: 24, bytes: 5e7 } }, requests: { months: 36, due: 0 },
    instance: [['transcriptDays', 0], ['auditLogDays', 365], ['loginLogsDays', 90], ['errorLogsDays', 30], ['sessionsDays', 90], ['instanceAuditDays', 365]].map(([id, days]) => ({ id, days })), fixed: [['calls', 365], ['deliveries', 30], ['closedLinks', 90], ['ruleRuns', 365]].map(([id, days]) => ({ id, days })) };
  MOCK['/api/privacy/keeping/preview'] = q => (new URL(q.url()).searchParams.has('files') ? { files: 7, bytes: 2.5e6 } : { requests: 2 });
  MOCK['/api/member/guilds/123456789012345678/privacy'] = { on: true, requests: [{ id: 5, kind: 'access', state: 'answered', receivedOn: day(-40), dueOn: day(-10), answeredOn: day(-20), message: 'Que gardez-vous sur moi ?', answer: 'Le fichier est joint à ton ticket.', extensionReason: null }, { id: 6, kind: 'rectification', state: 'open', receivedOn: day(-3), dueOn: day(27), answeredOn: null, message: 'Mon nom est mal écrit.', answer: null, extensionReason: null }] };
}

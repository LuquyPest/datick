// Screenshots of the README and the docs site (docs/public/images/): the production build with a fake API full of
// realistic data, in headless Chromium.   npm run build && npm run docs:screenshots
import { chromium } from 'playwright-core';
import { preview } from 'vite';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { now, iso, days, MOCK, PNG } from './fixtures.mjs';
import { VERSIONS } from '../src/data/patchnotes.js';

const OUT = path.resolve('../docs/public/images');
mkdirSync(OUT, { recursive: true });

const STAFF = [{ user_id: '1', username: 'Alex', avatar: null }, { user_id: '2', username: 'Inès', avatar: null }, { user_id: '3', username: 'Tom', avatar: null }];
const SUBJECTS = [
  ['Remboursement non reçu', 'lucas.m', 'urgent', 'open'], ['Impossible de me connecter', 'sarah_k', 'normal', 'in_progress'],
  ['Commande #4821 incomplète', 'enzo', 'normal', 'waiting'], ['Signalement d\'un joueur', 'maya', 'urgent', 'open'],
  ['Changer mon pseudo', 'noah.l', 'low', 'open'], ['Facture en double', 'jade', 'normal', 'in_progress'],
  ['Question sur l\'abonnement', 'hugo', 'low', 'waiting'], ['Bug sur la boutique', 'chloe', 'normal', 'open'],
  ['Compte suspendu par erreur', 'nathan', 'urgent', 'in_progress'], ['Demande de partenariat', 'lea.p', 'low', 'open'],
];
const tk = (i, [subject, owner, priority, stage]) => ({
  id: 140 + i, owner_id: `20000000000000${String(i).padStart(4, '0')}`, owner_tag: owner, channel_id: `9${i}`, claimed_by: null,
  status: 'open', stage, stage_changed_at: iso(25 * (i + 1)), subject, priority, last_message_at: iso(7 * (i + 1)), created_at: iso(45 * (i + 1)), closed_at: null,
  assignees: i % 3 === 2 ? [] : [STAFF[i % 2]],
  sla: i === 0 || i === 8 ? { hours: 2, elapsedMinutes: 150, state: 'breached', since: iso(150) } : i === 3 ? { hours: 2, elapsedMinutes: 100, state: 'warning', since: iso(100) } : { hours: 4, elapsedMinutes: 60, state: 'ok', since: iso(60) },
});
const TICKETS = SUBJECTS.map((s, i) => tk(i, s));
const T = TICKETS[0];

const DATA = {
  ...MOCK,
  // Installation guide: server picker, access roles
  '/api/auth/guilds': [
    { id: '1', name: 'Sunset FA', icon: null, iconUrl: null, status: 'active' },
    { id: '2', name: 'Mon serveur', icon: null, iconUrl: null, status: 'not_added' },
  ],
  '/api/discord/roles': [
    { id: '11', name: 'Support', color: '#3b82f6' }, { id: '12', name: 'Chef support', color: '#22c55e' }, { id: '13', name: 'Modération', color: '#f59e0b' },
  ],
  '/api/discord/categories': [{ id: '21', name: 'Tickets ouverts' }, { id: '22', name: 'Tickets en attente' }, { id: '23', name: 'Tickets en cours' }],
  '/api/discord/channels': [{ id: '31', name: 'logs-tickets', type: 0 }],
  '/api/auth/me': { id: '1', username: 'Alex', avatar: null, role: 'fondateur', guildId: '1', guildName: 'Sunset FA', permissions: [], isOwner: true },
  '/api/instance/info': { name: 'Support Bot', avatar: 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="#2f6feb"/><text x="32" y="42" font-family="Arial" font-size="30" font-weight="700" fill="#fff" text-anchor="middle">S</text></svg>'), demo: false, privacyUrl: null, contactEmail: null },
  '/api/instance/stats': { guilds: { total: 2, active: 2, suspended: 0 }, errors24h: 0,
    totals: { tickets: 1284, openTickets: 23, opened30d: 312, closed30d: 298, staff: 14 },
    daily: Array.from({ length: 30 }, (_, i) => ({ day: new Date(now - (29 - i) * 864e5).toISOString().slice(0, 10), opened: 7 + ((i * 5) % 9), closed: 6 + ((i * 7) % 8) })),
    perGuild: [
      { guild_id: '1', guild_name: 'Sunset FA', status: 'active', maintenance_mode: false, openTickets: 17, staff: 9, opened30d: 241, avgRating: 4.7 },
      { guild_id: '2', guild_name: 'Sunset Events', status: 'active', maintenance_mode: false, openTickets: 6, staff: 5, opened30d: 71, avgRating: 4.5 },
    ] },
  '/api/profile/whats-new': { seen: VERSIONS[0].version },
  '/api/profile/prefs': { splitView: false, tourDone: 'v1', newAgent: false },
  '/api/tickets': { tickets: TICKETS, total: 37, page: 1, pages: 2 },
  '/api/tickets/staff': STAFF.map(s => ({ ...s, role: 'support', availability: s.user_id === '3' ? 'away' : 'available', vacation_mode: 0 })),
  [`/api/tickets/${T.id}`]: { ...T, participants: [], stages: { open: true, waiting: true, in_progress: true }, transcript: null, rating: null, following: true, voiceUrl: null,
    assignees: [STAFF[0]], links: [], fields: [{ id: 1, label: 'N° de commande', value: '4821' }] },
  [`/api/tickets/${T.id}/notes`]: [
    { id: 1, author_id: T.owner_id, author_tag: T.owner_tag, content: 'Bonjour, j\'ai demandé un remboursement il y a 10 jours et je n\'ai toujours rien reçu.', source: 'user', created_at: iso(140) },
    { id: 2, author_id: '1', author_tag: 'Alex', content: 'Bonjour Lucas, je regarde ça tout de suite. Peux-tu m\'envoyer le numéro de ta commande ?', source: 'reply', created_at: iso(130), editable: true },
    { id: 3, author_id: T.owner_id, author_tag: T.owner_tag, content: 'C\'est la commande #4821, payée par carte.', source: 'user', created_at: iso(120) },
    { id: 4, author_id: '2', author_tag: 'Inès', content: '@Alex le paiement apparaît bien sur Stripe, le remboursement est parti hier.', source: 'web', created_at: iso(100), pinned_at: iso(90), pinned_by_tag: 'Alex' },
    { id: 5, author_id: '1', author_tag: 'Alex', content: 'Le remboursement a été envoyé hier : il arrive sous 3 à 5 jours ouvrés selon ta banque.', source: 'reply', created_at: iso(60), editable: true },
    { id: 6, author_id: T.owner_id, author_tag: T.owner_tag, content: 'Super, merci beaucoup pour votre réactivité !', source: 'user', created_at: iso(15) },
  ],
  [`/api/tickets/${T.id}/time`]: { total: 1520, mine: 1200, running: null, byUser: [{ user_id: '1', user_tag: 'Alex', seconds: 1200 }, { user_id: '2', user_tag: 'Inès', seconds: 320 }], entries: [] },
  [`/api/tickets/${T.id}/procedures`]: [{ id: 1, title: 'Vérification d’un remboursement', subject: 'Remboursement', done: 2, total: 3, steps: [
    { id: 'a', text: 'Retrouver la commande', checked: true, by: 'Alex', at: iso(110) }, { id: 'b', text: 'Vérifier sur Stripe', checked: true, by: 'Inès', at: iso(100) }, { id: 'c', text: 'Confirmer au membre', checked: false }] }],
  [`/api/tickets/${T.id}/similar`]: [],
  '/api/tickets/presence': { [T.id]: [{ userId: '2', username: 'Inès', avatar: null, since: now }] },
  // v12.2: tabs above the ticket (SLA state, « Nouveau » badge), a saved layout, a second ticket side by side
  '/api/profile/ui-prefs': { ticketTabs: [T.id, TICKETS[3].id, TICKETS[1].id], ticketLayouts: [{ name: 'Matin', ids: [T.id, TICKETS[3].id] }] },
  '/api/tickets/brief': [
    { id: T.id, subject: T.subject, status: 'open', owner_tag: T.owner_tag, priority: 'urgent', sla: 'breached', last_message_at: iso(15), last: null },
    { id: TICKETS[3].id, subject: TICKETS[3].subject, status: 'open', owner_tag: TICKETS[3].owner_tag, priority: 'urgent', sla: 'warning', last_message_at: null, last: null },
    { id: TICKETS[1].id, subject: TICKETS[1].subject, status: 'open', owner_tag: TICKETS[1].owner_tag, priority: 'normal', sla: null, last_message_at: iso(3), last: { source: 'user', author_tag: TICKETS[1].owner_tag, created_at: iso(3), excerpt: 'Toujours le même message d\'erreur après réinitialisation.' } },
  ],
  [`/api/tickets/${TICKETS[3].id}`]: { ...TICKETS[3], participants: [], stages: { open: true, waiting: true, in_progress: true }, transcript: null, rating: null, following: false, voiceUrl: null, links: [], fields: [] },
  [`/api/tickets/${TICKETS[3].id}/notes`]: [
    { id: 21, author_id: TICKETS[3].owner_id, author_tag: TICKETS[3].owner_tag, content: 'Un joueur insulte tout le monde dans #général depuis ce matin, captures à l\'appui.', source: 'user', created_at: iso(100) },
    { id: 22, author_id: '3', author_tag: 'Tom', content: 'Merci pour le signalement, on regarde les messages et on revient vers toi.', source: 'reply', created_at: iso(80), editable: true },
    { id: 23, author_id: '3', author_tag: 'Tom', content: 'Avertissement envoyé, sanction si ça recommence.', source: 'web', created_at: iso(70) },
  ],
  '/api/tickets/queue': { scope: 'mine', tickets: TICKETS.slice(0, 6).map((t, i) => ({ ...t, reasons: i === 0 ? [{ type: 'breached', minutes: 30 }, { type: 'urgent' }] : i === 1 ? [{ type: 'member_waiting', minutes: 42 }] : i === 3 ? [{ type: 'warning', minutes: 20 }, { type: 'urgent' }] : [] })) },
  '/api/dashboard/stats': { openTickets: 37, closedTickets: 1284, unclaimedTickets: 5, avgRating: 4.7, totalRatings: 412, avgResponseSeconds: 1260, avgResolutionSeconds: 15600,
    claimRate: 92, openedToday: 14, closedToday: 11, priorityBreakdown: { low: 9, normal: 21, urgent: 7 } },
  '/api/dashboard/activity': { opened: days(14).map((d, i) => ({ ...d, count: 8 + ((i * 5) % 7) })), closed: days(14).map((d, i) => ({ ...d, count: 7 + ((i * 3) % 6) })), unclaimed: days(14).map((d, i) => ({ ...d, count: (i * 2) % 4 })) },
  '/api/dashboard/recent': TICKETS.slice(0, 8).map(t => ({ id: t.id, owner_tag: t.owner_tag, subject: t.subject, status: t.status, priority: t.priority, created_at: t.created_at })),
  '/api/dashboard/pending': TICKETS.slice(0, 3),
  '/api/dashboard/top-staff': [['1', 'Alex', 48, 52, 40, 190], ['2', 'Inès', 41, 45, 33, 158], ['3', 'Tom', 29, 31, 20, 92]].map(([admin_id, admin_tag, tickets_closed, tickets_claimed, total_ratings, s]) => ({ admin_id, admin_tag, tickets_closed, tickets_claimed, total_ratings, avgRating: (s / total_ratings).toFixed(1), updated_at: iso(5) })),
  '/api/dashboard/leaderboard': { enabled: true, staff: [{ userId: '1', username: 'Alex', ticketsHandled: 52, avgRating: 4.8 }, { userId: '2', username: 'Inès', ticketsHandled: 45, avgRating: 4.7 }, { userId: '3', username: 'Tom', ticketsHandled: 31, avgRating: 4.6 }] },
  '/api/analytics/compare': { period: 'month',
    current: { from: new Date(now - 28 * 864e5).toISOString(), to: new Date(now).toISOString(), opened: 312, closed: 298, replies: 1104, reopened: 9, firstResponseMedianMin: 18, resolutionMedianHours: 3.2, satisfaction: 4.7, ratings: 141 },
    previous: { from: new Date(now - 59 * 864e5).toISOString(), to: new Date(now - 31 * 864e5).toISOString(), opened: 276, closed: 251, replies: 930, reopened: 14, firstResponseMedianMin: 27, resolutionMedianHours: 4.1, satisfaction: 4.5, ratings: 118 } },
  // v14.9: a conversation of WhatsApp, silent for more than 24 hours
  '/api/tickets/9/notes': [
    { id: 91, author_id: 'wa:0123456789abcdef01234567', author_tag: 'Marc · +33611222333', content: 'Bonjour, ma livraison devait arriver hier.', source: 'user', created_at: iso(2900) },
    { id: 92, author_id: '1', author_tag: 'Alex', content: 'Bonjour Marc, je demande au transporteur et je te tiens au courant.', source: 'reply', created_at: iso(2880), editable: true },
  ],
  '/api/tickets/9': { ...MOCK['/api/tickets/9'], created_at: iso(2900), last_message_at: iso(2880) },
  '/api/tickets/board': q => (new URL(q.url()).searchParams.has('rows') ? MOCK['/api/tickets/board'](q) : ({ group: 'stage', step: 50, columns: [...['open', 'waiting', 'in_progress'].map(key => { const tickets = TICKETS.filter(t => t.stage === key); return { key, total: tickets.length, tickets, ...(key === 'in_progress' ? { limit: 2, all: tickets.length } : {}) }; }), { key: 'closed', total: 0, tickets: [] }] })),
  '/api/messages': [[1, 60, 'Bonjour, ton remboursement est parti ce matin.'], [3, 1500, 'Bonjour, as-tu reçu le reste de ta commande ?'], [7, 1620, 'Ton abonnement se termine demain. Veux-tu le garder ?']].map(([i, m, content], n) => ({ id: n + 1, ticket_id: TICKETS[i - 1].id, subject: TICKETS[i - 1].subject, owner_tag: TICKETS[i - 1].owner_tag, ticket_status: 'open', content, send_at: iso(-m), sender_tag: n === 1 ? 'Inès' : 'Alex', sent: 0, editable: n !== 1 })),
  '/api/tickets/time/running': null,
};

// README pictures, in the « Pro » interface (Profil → Affichage → Interface)
const PRO = { skin: 'pro' };
const part = id => async page => page.locator(`section[aria-labelledby="partie-${id}"]`); // v22.0: one part of a settings page, open
const SHOTS = [
  // [file, path, { theme, skin, viewport, after }]
  ['dashboard', '/', PRO],
  ['kanban', '/kanban', PRO], ['messages-programmes', '/messages', { ...PRO, viewport: { width: 1440, height: 620 } }],
  ['ticket', `/tickets/${T.id}`, { ...PRO, storage: { [`ticket_seen_${T.id}`]: String(now - 30 * 60000) } }],
  ['tickets-cote-a-cote', `/tickets/${T.id}?avec=${TICKETS[3].id}`, { ...PRO, storage: { [`ticket_seen_${T.id}`]: String(now - 30 * 60000) } }],
  ['split-view', '/tickets', { ...PRO, prefs: { splitView: true }, after: async page => { await page.locator('table tr', { hasText: T.subject }).first().click(); await page.waitForTimeout(1200); } }],
  ['instance', '/instance/overview', PRO],
  ['member-portal', '/espace/123456789012345678/1', PRO],
  ['dashboard-light', '/', { ...PRO, theme: 'light' }],
  // The clients' side (v14): home page and its editor, a form with its own address
  ['accueil-clients', '/espace?guild=123456789012345678', PRO],
  ['accueil-clients-reglages', '/reglages/accueil-clients', PRO],
  ['formulaire', '/reglages/formulaires/1', PRO], ['panel', '/reglages/panels/1', PRO], // v16.2
  ['equipe-personne', '/reglages/equipe/2?onglet=droits', PRO], ['grade', '/reglages/grades/2', PRO], // v16.3
  ['champ', '/reglages/champs/3', PRO], ['workflow', '/reglages/workflow', { ...PRO, viewport: { width: 1440, height: 1000 }, after: page => page.getByRole('list', { name: 'Statuts', exact: true }).getByRole('button').nth(1).click() }], // v16.4
  ['cle-api', '/reglages/api/1', PRO], ['tag', '/reglages/tags/2', { ...PRO, after: page => page.getByLabel('Tag à garder').selectOption('1') }], // v16.5
  ['formulaire-public', '/formulaire/123456789012345678/arrivee', { ...PRO, anonymous: true, viewport: { width: 1100, height: 640 } }],
  ['ticket-mobile', `/tickets/${T.id}`, { ...PRO, viewport: { width: 390, height: 844 }, mobile: true }],
  // Guides of the v7 functions (v8): data of the smoke test's fixtures
  ['planning', '/planning', PRO],
  ['organisations', '/organisations/1', PRO],
  ['probleme', '/problemes/1', PRO],
  ['competences', '/equipe?tab=competences', PRO],
  ['parc', '/parc/1', PRO],
  ['prets', '/parc/1?onglet=prets', { ...PRO, after: page => page.getByRole('button', { name: 'Prêter ou réserver' }).waitFor() }], // v14.2, a tab since v15.3
  ['tiers', '/tickets/1?onglet=tiers', { ...PRO, after: async page => { await page.getByRole('button', { name: /Retour de l'écran/ }).click(); await page.getByText('Voici le bon de retour').waitFor(); } }],
  ['prevision', '/analytics?tab=forecast', { ...PRO, viewport: { width: 1280, height: 1000 }, after: page => page.waitForTimeout(1800) }],
  ['changements', '/changements/1', PRO],
  ['mises-en-production', '/mises-en-production/1', PRO],
  ['comite', '/comite/1', PRO],
  ['rapports', '/analytics?tab=reports', PRO],
  // v14.7 to v15.0
  ['regles-blocs', '/reglages/regles/4?etape=actions:0', { ...PRO, viewport: { width: 1440, height: 1000 } }],
  ['connaissances', '/faq', PRO], // v15.5
  ['connaissances-versions', '/faq/3?onglet=versions', PRO],
  ['parc-sources', '/parc?vue=sources', { ...PRO, after: page => page.getByText('Lire maintenant').first().waitFor() }],
  ['consommables', '/parc?vue=consommables', { ...PRO, after: async page => { await page.getByRole('button', { name: /^Toner noir/ }).click(); } }],
  ['revue-incident', '/incidents?incident=2', { ...PRO, viewport: { width: 1300, height: 1000 }, top: 'text=Aucun matériel de secours sur place.' }],
  ['modele-whatsapp', '/tickets/9', { ...PRO, viewport: { width: 1440, height: 1200 }, after: async page => { await page.getByRole('button', { name: 'Envoyer un modèle WhatsApp' }).first().click(); await page.getByLabel('Modèle approuvé').selectOption({ index: 1 }); await page.getByLabel(/À la place de.*1/).fill('Marc'); await page.getByLabel(/À la place de.*2/).fill('ta livraison'); } }],
  ['suivi-lien', '/suivi/123456789012345678/1', { ...PRO, anonymous: true, viewport: { width: 1100, height: 800 } }],
  ['hors-ligne', '/offline.html', { ...PRO, viewport: { width: 1100, height: 900 }, after: async page => {
    const ticket = { key: `1:1:${T.id}`, id: T.id, space: 'Sunset FA', keptAt: Date.now(), subject: T.subject, requester: T.owner_tag, closed: false, createdAt: T.created_at,
      messages: DATA[`/api/tickets/${T.id}/notes`].map(n => ({ who: n.author_tag, at: n.created_at, text: n.content, internal: n.source === 'web', system: false })) };
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.evaluate(t => new Promise(ok => { const r = indexedDB.open('datick-offline', 1); r.onsuccess = () => { const tx = r.result.transaction('tickets', 'readwrite'); tx.objectStore('tickets').put(t); tx.oncomplete = () => { r.result.close(); ok(); }; }; }), ticket);
    await page.reload(); await page.addStyleTag({ content: FONT }); await page.locator('#kept li button').click(); await page.waitForTimeout(300); await page.evaluate(() => document.activeElement.blur());
  } }],
  // v21
  ['activite', '/activite', PRO],
  ['recherche', '/search?q=commande', PRO],
  ['profil-securite', '/reglages/profil?partie=securite', PRO],
  ['appel', '/appels/3', PRO],
  ['newsletter', '/newsletter/1', PRO],
  ['tableau-modifier', '/tableaux/1/modifier', PRO],
  ['ecran-mural', '/tableaux/ecrans/5', PRO],
  ['instance-espaces', '/instance/guilds', PRO],
  ['instance-erreur', '/instance/errors/4f1c0a9be27d35c8816e4f1c0a9be27d35c8816e', PRO],
  ['instance-connexion', '/instance/login', PRO],
  // v22
  ['message-envoye', '/reglages/messages-envoyes/welcome', PRO],
  ['satisfaction', '/satisfaction', PRO],
  ['planning-commun', '/planning/communs/1', PRO],
  ['kanban-lignes', '/kanban?groupe=stage&lignes=assignee', PRO],
  ['objets-a-traiter', '/objets?vue=a-traiter', PRO],
  ['pages-clients', '/reglages/pages-clients?page=approval', PRO],
  // v23
  ['boutons-ticket', '/reglages/salons?partie=boutons', PRO],
  ['chats', '/chats', PRO],
  ['statut-maintenances', '/incidents?vue=page-de-statut&partie=maintenances', PRO],
  ['taches', '/taches?vue=toutes', PRO],
  ['contrat', '/contrats/1', PRO],
  ['donnees-personnelles', '/reglages/donnees-personnelles?partie=demandes&vue=toutes', PRO],
  // Installation guide
  ['install-login', '/login', { ...PRO, anonymous: true, viewport: { width: 1100, height: 720 }, crop: 'div.max-w-sm' }],
  ['install-servers', '/select-guild', { ...PRO, me: { guildId: null, role: null }, viewport: { width: 1100, height: 720 }, crop: 'div.max-w-lg' }],
  ['install-roles', '/reglages/acces?partie=roles', { ...PRO, viewport: { width: 1300, height: 900 }, element: part('roles'), config: {
    supportRoleIds: ['11'], chiefRoleIds: ['12'], ticketCategoryId: '21', waitingCategoryId: '22', inProgressCategoryId: '23', ticketMode: 'auto', ticketSubjects: ['Paiement', 'Compte', 'Signalement', 'Autre'] } }],
  ['install-categories', '/reglages/salons?partie=forme', { ...PRO, viewport: { width: 1300, height: 1000 }, element: part('forme'), config: {
    supportRoleIds: ['11'], chiefRoleIds: ['12'], ticketCategoryId: '21', waitingCategoryId: '22', inProgressCategoryId: '23', ticketMode: 'auto', slaOpenHours: 4, slaWaitingHours: 48, slaInProgressHours: 24 } }],
];

// The people of the fixtures under the names of this script, and no date before the incident it follows
const shown = body => JSON.stringify(body).replaceAll('Daryu', 'Alex').replaceAll('"dueOn":"2026-01-15"', `"dueOn":"${new Date(now + 20 * 864e5).toISOString().slice(0, 10)}"`).replaceAll('"doneAt":null,"late":true}', '"doneAt":null,"late":false}');
// The container has no bold for « system-ui »: a font close to what a computer shows
const FONT = 'html, body, button, input, select, textarea { font-family: Inter, "Liberation Sans", Arial, sans-serif !important; }';

const server = await preview({ preview: { host: '127.0.0.1', port: 4176, strictPort: true, proxy: {} }, logLevel: 'error' });
const base = 'http://127.0.0.1:4176';
const browser = await chromium.launch({ args: ['--lang=fr-FR'], env: { ...process.env, LANGUAGE: 'fr', LANG: 'fr_FR.UTF-8' }, ...(process.env.CHROME ? { executablePath: process.env.CHROME } : {}) });

const ONLY = process.env.SHOTS ? process.env.SHOTS.split(',') : null;
for (const [name, p, o = {}] of SHOTS) {
  if (ONLY && !ONLY.includes(name)) continue;
  const page = await browser.newPage({ viewport: o.viewport || { width: 1440, height: 900 }, isMobile: !!o.mobile, hasTouch: !!o.mobile, locale: 'fr-FR', deviceScaleFactor: o.mobile ? 2 : 1 });
  await page.addInitScript(([t, sk, st]) => { localStorage.setItem('theme', t); localStorage.setItem('uiLang', 'fr'); localStorage.setItem('uiSkinV2', sk); for (const [k, v] of Object.entries(st)) localStorage.setItem(k, v); }, [o.theme || 'dark', o.skin || 'classic', o.storage || {}]);
  await page.route(u => u.pathname.startsWith('/api/'), route => {
    const u = new URL(route.request().url());
    if (o.anonymous && (u.pathname.endsWith('/auth/me') || u.pathname === '/api/member/me')) return route.fulfill({ status: 401, contentType: 'application/json', body: '{}' });
    if (u.pathname === '/api/attachment') return route.fulfill({ status: 200, contentType: 'image/png', body: PNG });
    if (u.pathname.endsWith('/auth/me') && o.me) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ...DATA['/api/auth/me'], ...o.me }) });
    if (u.pathname === '/api/config' && o.config) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ...DATA['/api/config'], ...o.config }) });
    if (u.pathname === '/api/profile/prefs' && o.prefs) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ...DATA['/api/profile/prefs'], ...o.prefs }) });
    const closedList = u.pathname === '/api/tickets' && u.searchParams.get('status') === 'closed';
    const body = u.pathname.endsWith('/presence') && route.request().method() === 'POST'
      ? { viewers: [{ userId: '2', username: 'Inès', avatar: null, since: now }] }
      : closedList ? { tickets: [], total: 0, page: 1, pages: 1 }
        : typeof DATA[u.pathname] === 'function' ? DATA[u.pathname](route.request()) : u.pathname in DATA ? DATA[u.pathname] : (route.request().method() === 'GET' ? [] : { ok: true });
    route.fulfill({ status: 200, contentType: 'application/json', body: shown(body) });
  });
  await page.goto(base + p, { waitUntil: 'networkidle' });
  await page.addStyleTag({ content: FONT });
  await page.waitForTimeout(1200);
  if (o.after) await o.after(page);
  // Pages that follow the latest message open scrolled down: shown from the top
  await page.evaluate(() => document.querySelectorAll('main, main section, main [class*="overflow-y-auto"]').forEach(el => el.scrollTo(0, 0)));
  // top: what the picture is about, brought to the middle of the page
  if (o.top) await page.locator(o.top).locator('visible=true').first().evaluate(el => el.scrollIntoView({ block: 'center' }));
  await page.waitForTimeout(300);
  if (o.element) {
    const el = await o.element(page);
    await el.scrollIntoViewIfNeeded();
    await page.waitForTimeout(300);
    await el.screenshot({ path: path.join(OUT, `${name}.png`) });
  } else if (o.crop) {
    // The content block with a margin around it
    const box = await page.locator(o.crop).first().boundingBox();
    const m = 40;
    await page.screenshot({ path: path.join(OUT, `${name}.png`), clip: { x: Math.max(0, box.x - m), y: Math.max(0, box.y - m), width: box.width + 2 * m, height: box.height + 2 * m } });
  } else {
    await page.screenshot({ path: path.join(OUT, `${name}.png`) });
  }
  console.log('✓', name);
  await page.close();
}

await browser.close();
await server.close();

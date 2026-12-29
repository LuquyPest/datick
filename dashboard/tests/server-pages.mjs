// The public pages written by the server, not by React (v13): status page, web widget, QR label and its
// sheet, conversation downloaded by a member. Their real code runs with a made-up space, and each page
// is written in tests/screenshots/serveur/ for smoke.mjs to check like the others.
// Runs in its own process, before the browser: what the code asks for (database, settings, packages of
// the server) is replaced here, so it needs neither a database nor the server's node_modules.
import Module, { createRequire, isBuiltin } from 'node:module';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../..');
const OUT = path.join(HERE, 'screenshots', 'serveur');
const GUILD = '123456789012345678', CODE = 'AbCdEfGh23456789';
const now = new Date(), ago = h => new Date(now - h * 3600000);

const day = i => ({ day: ago(24 * (89 - i)).toISOString().slice(0, 10), pct: i === 70 ? 91.2 : i === 80 ? 98.5 : 100, down: i === 70 || i === 80 ? 3600 : 0 });
const component = (id, name, status, description = '', group = '') => ({ id, name, status, description, group, availability: { pct: 99.88, days: Array.from({ length: 90 }, (_, i) => day(i)) } });
const VIEW = { title: 'État des services', status: 'partial_outage',
  components: [component(1, 'Site web', 'operational', '', 'Boutique'), component(2, 'Paiement', 'partial_outage', 'Carte et virement', 'Boutique'), component(3, 'Messagerie', 'degraded'), component(4, 'Sauvegardes', 'maintenance'), component(5, 'Téléphonie', 'major_outage')],
  maintenances: [
    { id: 5, title: 'Remplacement des onduleurs', message: '', status: 'running', startsAt: ago(1), endsAt: ago(-1), components: ['Sauvegardes'], endMessage: '' },
    { id: 4, title: 'Mise à jour du site', message: 'Le site sera arrêté quelques minutes.', status: 'planned', startsAt: ago(-50), endsAt: ago(-52), components: ['Site web'], endMessage: '' },
    { id: 3, title: 'Certificats renouvelés', message: '', status: 'cancelled', startsAt: ago(150), endsAt: ago(149), components: ['Site web'], endMessage: 'Reportée à la semaine prochaine.' }],
  incidents: [
    { id: 1, title: 'Paiements refusés', message: 'Certaines cartes sont refusées.', createdAt: ago(3), resolvedAt: null, state: 'identified', components: ['Paiement'], updates: [{ state: 'identified', message: 'Cause trouvée', at: ago(1) }] },
    { id: 2, title: 'Coupure du site', message: 'Site inaccessible.', createdAt: ago(80), resolvedAt: ago(78), resolvedMessage: 'Serveur remplacé.', state: 'resolved', components: [], updates: [] }] };

const router = () => { const routes = []; const r = { routes }; for (const m of ['get', 'post', 'put', 'patch', 'delete', 'use', 'all']) r[m] = (p, ...f) => { routes.push([m, p, f.at(-1)]); return r; }; return r; };
const express = Object.assign(router, { Router: router, urlencoded: () => null, json: () => null });
const db = async sql => (/portal_color/.test(sql) ? [{ portal_color: '#5865f2' }] : /qr_code/.test(sql) ? [{ qr_code: CODE }] : []);
const STUBS = {
  'utils/globalDb': { globalQuery: async () => [{ guild_id: GUILD, guild_name: 'Sunset FA', status: 'active' }] },
  'utils/tenantDb': { getTenantDb: () => db },
  'utils/config': { config: { webServerBaseUrl: 'https://support.example.com' } },
  'utils/rateLimit': { allowBurst: async () => true },
  'utils/statusPage': { publicView: async () => VIEW, settings: async () => ({ enabled: true, title: 'État des services' }), listComponents: async () => VIEW.components, choiceOf: async () => ({ id: 1, componentIds: [2] }) },
  'utils/webWidget': { resolveToken: async () => ({ guildId: GUILD, db, settings: { enabled: true, domains: [] } }), stamp: () => 'x', frameAncestors: () => '*' },
  'utils/instanceMail': { mailSettings: async () => ({ enabled: true }) },
  'utils/requesterFiles': { uploadRules: async () => ({ enabled: true, maxMb: 10 }) },
  'utils/widgetBot': { publicTree: async () => null },
  'utils/portalBranding': { brandingFor: async () => ({ name: 'Sunset FA', links: [{ label: 'Site', url: 'https://example.com' }], terms: { text: 'Conditions du service.' }, privacy: { url: 'https://example.com/vie-privee' } }) },
  'utils/assets': { enabled: async () => true },
};
// The packages of the server are not there in the CI (this job only installs the dashboard): none of
// them writes these pages, so each one is replaced by an object that accepts everything
const anything = new Proxy(function () {}, { get: (t, k) => (k === Symbol.toPrimitive ? () => '' : k === 'then' ? undefined : anything), apply: () => anything, construct: () => anything });
const load = Module._load;
Module._load = function (request, parent, ...rest) {
  if (request === 'express') return express;
  if (request === 'qrcode') return { toString: async () => '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8"><path d="M0 0h3v3H0zM5 0h3v3H5zM0 5h3v3H0z"/></svg>' };
  if (request.startsWith('.') && parent?.filename) {
    const key = path.relative(ROOT, path.resolve(path.dirname(parent.filename), request)).replace(/\.js$/, '');
    if (STUBS[key]) return STUBS[key];
    if (key === 'utils/memberPortal') return { ...load.call(this, request, parent, ...rest), portalUrl: () => 'https://support.example.com', portalEnabled: async () => true, openingForm: async () => ({ subjects: ['Paiement', 'Compte'] }) };
    if (key === 'utils/assetQr') return { ...load.call(this, request, parent, ...rest), byCode: async () => ({ id: 7, name: 'IMP-2E', typeName: 'Imprimante', typeIcon: '' }) };
  }
  if (!/^[./]/.test(request) && !isBuiltin(request)) return anything;
  return load.call(this, request, parent, ...rest);
};

const need = createRequire(path.join(ROOT, 'web/routes/index.js'));
// Calls the handler of a route and gives the page it sends
async function ask(mod, url, params = {}, query = {}) {
  const r = mod.routes ? mod : Object.values(mod).find(x => x?.routes?.some(([m, p]) => m === 'get' && p === url));
  const handler = r.routes.find(([m, p]) => m === 'get' && p === url)[2];
  return new Promise((ok, no) => {
    const res = { code: 200 };
    for (const k of ['type', 'set', 'setHeader', 'removeHeader', 'vary']) res[k] = () => res;
    res.status = c => { res.code = c; return res; };
    res.send = body => (res.code === 200 ? ok(String(body)) : no(new Error(`${url} : ${res.code} ${body}`)));
    res.end = () => no(new Error(`${url} : ${res.code}`));
    const req = { params, query: { lang: 'fr', ...query }, ip: '127.0.0.1', session: {}, get: () => 'fr', acceptsLanguages: () => 'fr' };
    Promise.resolve(handler(req, res, no)).catch(no);
  });
}

// The preview of the widget, by its own route (POST /api/widget-settings/preview)
async function preview(body) {
  const { settings } = need('./widget.js');
  const handler = settings.routes.find(([m, p]) => m === 'post' && p === '/preview')[2];
  return new Promise((ok, no) => { const res = { status: () => res, json: r => (r.html ? ok(r.html) : no(new Error(JSON.stringify(r)))) }; Promise.resolve(handler({ body, guildId: GUILD, guildDb: db }, res, no)).catch(no); });
}

if (!existsSync(path.join(ROOT, 'web/routes'))) { console.error('server-pages : code du serveur introuvable'); process.exit(1); }
mkdirSync(OUT, { recursive: true });
const html = {
  statut: await ask(need('./statusPublic.js'), '/statut/:guildId', { guildId: GUILD }),
  'statut-choix': await ask(need('./statusPublic.js'), '/statut/:guildId/abonnement', { guildId: GUILD }, { t: 'lien-de-l-exemple' }), // v23.3
  widget: await ask(need('./widget.js'), '/widget/:token', { token: 'jeton' }),
  etiquette: await ask(need('./assetQr.js'), '/q/:guildId/:code', { guildId: GUILD, code: CODE }),
  etiquettes: await need('../../utils/assetQr.js').sheet(db, GUILD, [{ id: 7, name: 'IMP-2E', typeName: 'Imprimante', serial: 'SN-1' }, { id: 8, name: 'PC-14', typeName: 'Ordinateur' }], { spaceName: 'Sunset FA', texts: { labels: 'Étiquettes' }, lang: 'fr' }),
  // v23.2: what the settings show of the widget, and a site that carries it (its script at /__serveur/widget-script)
  ...Object.fromEntries(await Promise.all(['form', 'chat', 'talk', 'away'].map(async state => [`apercu-widget-${state}`, await preview({ look: { title: 'Une question ?', intro: 'On te répond du lundi au vendredi.', color: '#0f766e' }, state })]))),
  'site-widget': '<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Boutique</title></head><body style="font-family:system-ui"><main><h1>Boutique</h1><p>Un site qui porte le widget.</p><a href="/page-2">Une autre page</a></main><script src="http://127.0.0.1:4175/widget.js" data-datick-widget="jeton"></script></body></html>',
  'widget-script': need('../widgetClient.js').HOST,
  conversation: need('../../utils/memberPortal.js').memberTranscriptHtml({ guild: { name: 'Sunset FA' }, ticket: { id: 8, subject: 'Commande 1287', created_at: ago(50), closed_at: ago(2) }, messages: [
    { kind: 'me', content: 'Bonjour, ma commande n’est pas arrivée.', created_at: ago(49) }, { kind: 'staff', author: 'Daryu', content: 'Je regarde.', created_at: ago(48) }, { kind: 'event', content: 'Ticket fermé', created_at: ago(2) }] }, 'membre9', 'fr'),
};
for (const [name, body] of Object.entries(html)) writeFileSync(path.join(OUT, `${name}.html`), body);
console.log(`${Object.keys(html).length} pages du serveur écrites`);
process.exit(0);

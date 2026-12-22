// Read-only feed for the reporting tools (v14.5): OData 4, the format Power BI and Excel read on their own.
//   GET /api/odata/                       the list of tables       /api/odata/$metadata   their description
//   GET /api/odata/tickets                rows ($select, $filter, $orderby, $top, $skip, $count), 5000 a page
//   GET /api/odata/tickets?$format=csv    the same as a CSV file
// An API key with « read_reports », and nothing else: as the password of a basic sign-in (what these tools
// offer; any user name), or as a bearer. What the tables hold: utils/biData.js.
const express = require('express');
const router = express.Router();
const v1 = require('./apiV1');
const BI = require('../../utils/biData');
const { parse } = require('../../utils/odataFilter');
const { csvCell } = require('../../utils/csv');

const CSV_MAX = 100000;
const EDM = { int: 'Edm.Int64', number: 'Edm.Double', text: 'Edm.String', date: 'Edm.DateTimeOffset' };
const xml = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
const fail = (res, status, message) => res.status(status).json({ error: { code: String(status), message } });
const rootOf = req => `${req.protocol}://${req.get('host')}/api/odata`;

router.use((req, res, next) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') return fail(res, 405, 'Lecture seule');
  const basic = /^Basic\s+(\S+)$/i.exec(req.headers.authorization || '');
  if (basic) {
    const pair = Buffer.from(basic[1], 'base64').toString('utf8');
    req.headers.authorization = `Bearer ${pair.slice(pair.indexOf(':') + 1).trim()}`;
  }
  res.set({ 'OData-Version': '4.0', 'Cache-Control': 'private, no-store' });
  // Without it, Power BI and Excel do not ask for the key
  const send = res.status.bind(res);
  res.status = code => { if (code === 401) res.set('WWW-Authenticate', 'Basic realm="Datick", charset="UTF-8"'); return send(code); };
  next();
});
router.use(v1.apiKeyAuth, (req, res, next) => (req.apiKey.permissions.has('read_reports') ? next() : fail(res, 403, 'Permission requise : read_reports')));

router.get('/', (req, res) => res.json({
  '@odata.context': `${rootOf(req)}/$metadata`,
  value: Object.keys(BI.TABLES).map(name => ({ name, kind: 'EntitySet', url: name })),
}));

router.get('/\\$metadata', (req, res) => {
  const types = Object.entries(BI.TABLES).map(([name, t]) => `<EntityType Name="${name}"><Key><PropertyRef Name="${t.columns[0][0]}"/></Key>${
    t.columns.map(([c, type], i) => `<Property Name="${xml(c)}" Type="${EDM[type]}"${i ? '' : ' Nullable="false"'}/>`).join('')}</EntityType>`).join('');
  const sets = Object.keys(BI.TABLES).map(name => `<EntitySet Name="${name}" EntityType="Datick.${name}"/>`).join('');
  res.type('application/xml').send(`<?xml version="1.0" encoding="utf-8"?><edmx:Edmx Version="4.0" xmlns:edmx="http://docs.oasis-open.org/odata/ns/edmx"><edmx:DataServices><Schema Namespace="Datick" xmlns="http://docs.oasis-open.org/odata/ns/edm">${types}<EntityContainer Name="Container">${sets}</EntityContainer></Schema></edmx:DataServices></edmx:Edmx>`);
});

const whole = (v, max) => { if (v === undefined) return null; const n = /^\d{1,9}$/.test(String(v)) ? Number(v) : NaN; return n <= max ? n : NaN; };
// → the options of utils/biData.js, or { error }
function options(table, q) {
  const known = ['$select', '$filter', '$orderby', '$top', '$skip', '$count', '$format', '$skiptoken'];
  const odd = Object.keys(q).find(k => k.startsWith('$') && !known.includes(k));
  if (odd) return { error: `${odd.slice(0, 30)} n'est pas pris en charge`, status: 501 };
  if (Object.values(q).some(v => typeof v !== 'string')) return { error: 'Paramètres invalides' };
  const out = { orderBy: [] };
  if (q.$select && q.$select !== '*') {
    out.columns = [...new Set(q.$select.split(',').map(s => s.trim()))];
    if (out.columns.some(c => !BI.columnOf(table, c))) return { error: '$select : colonne inconnue' };
  }
  if (q.$orderby) {
    for (const part of q.$orderby.split(',').slice(0, 5)) {
      const m = /^\s*(\w+)(?:\s+(asc|desc))?\s*$/i.exec(part);
      if (!m || !BI.columnOf(table, m[1])) return { error: '$orderby : colonne inconnue' };
      out.orderBy.push([m[1], /desc/i.test(m[2] || '') ? 'DESC' : 'ASC']);
    }
  }
  if (q.$filter) { const f = parse(table, q.$filter); if (f.error) return f; out.filter = f; }
  out.top = whole(q.$top, 1e9); out.offset = whole(q.$skip, 1e8) ?? 0;
  if (Number.isNaN(out.top) || Number.isNaN(out.offset)) return { error: '$top et $skip : des nombres entiers' };
  if (q.$skiptoken !== undefined) {
    if (!out.orderBy.length && q.$skiptoken.length <= 200) out.after = q.$skiptoken; else return { error: '$skiptoken invalide' };
  }
  return out;
}

const table = handler => async (req, res) => {
  try {
    const t = BI.tableOf(req.params.table);
    if (!t) return fail(res, 404, 'Table inconnue');
    const o = options(t, req.query);
    if (o.error) return fail(res, o.status || 400, o.error);
    await handler(req, res, req.params.table, o);
  } catch (err) { console.error('odata:', err.message); if (!res.headersSent) fail(res, 500, 'Erreur serveur'); }
};

router.get('/:table/\\$count', table(async (req, res, name, o) => res.type('text/plain').send(String(await BI.count(req.guildDb, name, o.filter)))));

router.get('/:table', table(async (req, res, name, o) => {
  if (req.query.$format === 'csv') {
    const rows = await BI.read(req.guildDb, name, { ...o, limit: Math.min(o.top ?? CSV_MAX, CSV_MAX) });
    const header = o.columns || BI.TABLES[name].columns.map(c => c[0]);
    res.set({ 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="${name}.csv"` });
    return res.send('\uFEFF' + [header, ...rows.map(r => header.map(c => r.row[c]))].map(r => r.map(csvCell).join(',')).join('\r\n'));
  }
  const limit = Math.min(o.top ?? BI.PAGE, BI.PAGE);
  const rows = limit ? await BI.read(req.guildDb, name, { ...o, limit: limit + 1 }) : [];
  const shown = rows.slice(0, limit);
  const out = { '@odata.context': `${rootOf(req)}/$metadata#${name}${o.columns ? `(${o.columns.join(',')})` : ''}` };
  if (req.query.$count === 'true') out['@odata.count'] = await BI.count(req.guildDb, name, o.filter);
  out.value = shown.map(r => r.row);
  // More rows, and more asked for: where the next page starts (after the last key; by position when sorted)
  if (rows.length > limit && (o.top === null || o.top > limit)) {
    const next = new URLSearchParams(req.query);
    if (o.top !== null) next.set('$top', String(o.top - limit));
    if (o.orderBy.length) next.set('$skip', String(o.offset + limit));
    else { next.delete('$skip'); next.set('$skiptoken', String(shown[shown.length - 1].key)); }
    out['@odata.nextLink'] = `${rootOf(req)}/${name}?${next}`;
  }
  res.set('Content-Type', 'application/json; odata.metadata=minimal; charset=utf-8').send(JSON.stringify(out));
}));

module.exports = router;

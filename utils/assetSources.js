// Inventory filled by itself (v14.8): Microsoft Intune, read through Microsoft Graph, and the GLPI
// agent, which posts to a secret address. Reading only: Datick never controls a computer, never
// installs anything on it (no RMM).
// - Each device a source sees is a « sighting » tied to one element of the inventory: the one it was
//   already tied to, else the only one with the same serial number, else a new element of the
//   source's type. What the team wrote is never replaced: only an empty serial number or an empty
//   contact is filled. What the source says is kept apart and shown in its own block.
// - The secret of the address and the Intune key are sealed in the database (utils/secretBox.js).
const crypto = require('crypto');
const zlib = require('zlib');
const { promisify } = require('util');
const { seal, open } = require('./secretBox');
const { parseJsonField } = require('./jsonField');
const A = require('./assets');

const KINDS = ['intune', 'glpi'];
const KEPT_RUNS = 30, MAX_SOURCES = 10, MAX_DEVICES = 50000, MAX_PAGES = 500, MAX_BODY = 5 * 1024 * 1024, MAX_INFLATED = 40 * 1024 * 1024;
const GRAPH = 'https://graph.microsoft.com/', LOGIN = 'https://login.microsoftonline.com/';
const http = { fetch: (...a) => fetch(...a), wait: ms => new Promise(r => setTimeout(r, ms)) }; // replaced by the tests
const str = (v, max) => (typeof v === 'string' || typeof v === 'number' ? String(v).replace(/[\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max) : '');
const num = v => { const n = Number(v); return Number.isFinite(n) && n > 0 && n < 1e18 ? n : null; };
const dateOf = v => { const t = Date.parse(v); return Number.isFinite(t) && t > Date.parse('2000-01-01') && t < Date.now() + 864e5 ? new Date(Math.min(t, Date.now())) : null; };
const base = () => String(require('./config').config.webServerBaseUrl || '').replace(/\/$/, '');
const actorOf = s => ({ id: 'system', username: s.name, tag: s.name, source: 'system' });

// Serial numbers the makers never filled: they would tie different computers together
const NO_SERIAL = /^(?:to be filled.*|default string|system serial number|not (?:specified|applicable|available)|none|unknown|n\/?a|invalid|chassis serial number|empty|oem|[0x.\- ]*|(.)\1+|0?123456789\w*)$/i;
const goodSerial = v => { const s = str(v, 100); return s.length >= 4 && !NO_SERIAL.test(s) ? s : ''; };

// ── Sources ──
const settingsOf = s => { try { return JSON.parse(open(s.settings)) || {}; } catch { return {}; } };
function shape(s, guildId) {
  const c = settingsOf(s);
  return {
    id: s.id, name: s.name, kind: s.kind, active: !!Number(s.active), typeId: s.type_id || null, devices: Number(s.devices || 0),
    lastRunAt: s.last_run_at || null, lastError: s.last_error || null, result: parseJsonField(s.last_result, null), running: isRunning(s),
    ...(s.kind === 'intune' ? { tenant: c.tenant || '', clientId: c.clientId || '', hasSecret: !!c.clientSecret } : { url: c.secret ? `${base()}/api/inventory/${guildId}/${s.id}/${c.secret}` : null }),
  };
}
const isRunning = s => !!s.running_since && Date.now() - new Date(s.running_since).getTime() < 30 * 60 * 1000;
async function listSources(db, guildId) {
  return (await db('SELECT s.*, (SELECT COUNT(*) FROM asset_sightings x WHERE x.source_id = s.id AND x.asset_id IS NOT NULL) AS devices FROM asset_sources s ORDER BY s.name, s.id')).map(s => shape(s, guildId));
}
async function saveSource(db, id, input = {}) {
  const [cur] = id ? await db('SELECT * FROM asset_sources WHERE id = ?', [id]) : [];
  if (id && !cur) return { error: 'Source introuvable', status: 404 };
  const kind = cur ? cur.kind : input.kind;
  if (!KINDS.includes(kind)) return { error: `Source : ${KINDS.join(', ')}` };
  const name = str(input.name, 60);
  if (!name) return { error: 'Nom de la source requis' };
  const typeId = Number(input.typeId) || 0;
  if (!(await db('SELECT 1 FROM asset_types WHERE id = ?', [typeId])).length) return { error: 'Type d\'élément introuvable' };
  const c = cur ? settingsOf(cur) : {};
  if (kind === 'intune') {
    const tenant = str(input.tenant, 100), clientId = str(input.clientId, 100);
    if (!/^[a-z0-9][a-z0-9.-]+$/i.test(tenant)) return { error: 'Annuaire (locataire) invalide' };
    if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(clientId)) return { error: 'ID d\'application invalide' };
    const secret = typeof input.clientSecret === 'string' ? input.clientSecret.trim().slice(0, 500) : '';
    // The key goes with one application: another application or directory needs its own
    if (!secret && (!c.clientSecret || c.tenant !== tenant || c.clientId !== clientId)) return { error: 'Secret de l\'application requis' };
    Object.assign(c, { tenant, clientId }, secret ? { clientSecret: secret } : {});
  } else if (!c.secret || input.newSecret) c.secret = crypto.randomBytes(24).toString('hex');
  const active = input.active === false ? 0 : 1;
  if (cur) {
    await db('UPDATE asset_sources SET name = ?, type_id = ?, active = ?, settings = ?, last_error = NULL WHERE id = ?', [name, typeId, active, seal(JSON.stringify(c)), id]);
    return { ok: true, id };
  }
  const [{ n }] = await db('SELECT COUNT(*) AS n FROM asset_sources');
  if (Number(n) >= MAX_SOURCES) return { error: `${MAX_SOURCES} sources au plus` };
  return { ok: true, id: (await db('INSERT INTO asset_sources (name, kind, type_id, active, settings) VALUES (?, ?, ?, ?, ?)', [name, kind, typeId, active, seal(JSON.stringify(c))])).insertId };
}
// The elements stay: only the tie to the source goes
async function deleteSource(db, id) {
  const r = await db('DELETE FROM asset_sources WHERE id = ?', [id]);
  return r.affectedRows ? { ok: true } : { error: 'Source introuvable', status: 404 };
}
// What the sources say of an element (its view)
async function ofAsset(db, assetId) {
  const rows = await db('SELECT x.data, x.seen_at, s.name, s.kind FROM asset_sightings x JOIN asset_sources s ON s.id = x.source_id WHERE x.asset_id = ? ORDER BY x.seen_at DESC LIMIT 10', [assetId]).catch(() => []);
  return rows.map(r => ({ source: r.name, kind: r.kind, seenAt: r.seen_at, data: parseJsonField(r.data, {}) || {} }));
}

// ── One device ──
// d: { externalId, name, serial, email, seenAt, data } → 'created' | 'linked' | 'seen' | 'ambiguous' | 'busy' | { error }
async function apply(db, source, d) {
  const externalId = str(d.externalId, 150), serial = goodSerial(d.serial), seen = d.seenAt || new Date();
  const data = Object.fromEntries(Object.entries(d.data).filter(([, v]) => v !== '' && v !== null && v !== undefined));
  const [tied] = await db('SELECT asset_id, data FROM asset_sightings WHERE source_id = ? AND external_id = ?', [source.id, externalId]);
  if (tied?.asset_id) {
    await db('UPDATE asset_sightings SET data = ?, seen_at = ? WHERE source_id = ? AND external_id = ?', [JSON.stringify(d.partial ? { ...(parseJsonField(tied.data, {}) || {}), ...data } : data), seen, source.id, externalId]);
    await fill(db, source, tied.asset_id, serial, d.email);
    return 'seen';
  }
  if (d.partial || !str(d.name, 150)) return { error: 'inventaire complet attendu' };
  // The row is taken first: the same device sent twice at once never makes two elements
  const claim = tied
    ? await db('UPDATE asset_sightings SET claimed_at = NOW() WHERE source_id = ? AND external_id = ? AND asset_id IS NULL AND claimed_at < NOW() - INTERVAL 1 MINUTE', [source.id, externalId])
    : await db('INSERT IGNORE INTO asset_sightings (source_id, external_id, data, seen_at, claimed_at) VALUES (?, ?, ?, ?, NOW())', [source.id, externalId, '{}', seen]);
  if (!claim.affectedRows) return 'busy';
  const release = () => db('DELETE FROM asset_sightings WHERE source_id = ? AND external_id = ? AND asset_id IS NULL', [source.id, externalId]);
  try {
    const same = serial ? await db('SELECT id FROM assets WHERE serial = ? LIMIT 2', [serial]) : [];
    if (same.length > 1) { await release(); return 'ambiguous'; } // two elements carry it: the team settles it
    let assetId = same[0]?.id, how = 'linked';
    if (!assetId) {
      const r = await A.createAsset(db, { typeId: source.type_id, name: str(d.name, 150), serial }, actorOf(source));
      if (r.error) { await release(); return r; }
      assetId = r.id; how = 'created';
    }
    await db('UPDATE asset_sightings SET asset_id = ?, data = ?, seen_at = ? WHERE source_id = ? AND external_id = ?', [assetId, JSON.stringify(data), seen, source.id, externalId]);
    await fill(db, source, assetId, serial, d.email);
    return how;
  } catch (err) { await release().catch(() => null); throw err; }
}
// Only what the team left empty
async function fill(db, source, assetId, serial, email) {
  const [a] = await db('SELECT serial, owner_contact_id FROM assets WHERE id = ?', [assetId]);
  if (!a) return;
  const patch = {};
  if (!a.serial && serial) patch.serial = serial;
  if (!a.owner_contact_id && email) {
    const [c] = await db('SELECT id FROM contacts WHERE email = ? LIMIT 1', [String(email).toLowerCase()]);
    if (c) patch.ownerContactId = c.id;
  }
  if (Object.keys(patch).length) await A.updateAsset(db, assetId, patch, actorOf(source));
}

// ── Microsoft Intune (Graph, application permission DeviceManagementManagedDevices.Read.All) ──
async function graph(url, options, what) {
  for (let attempt = 0; ; attempt++) {
    let res;
    try { res = await http.fetch(url, { ...options, redirect: 'error', signal: AbortSignal.timeout(30000) }); } catch { throw new Error(`${what} : pas de réponse de Microsoft`); }
    if ((res.status === 429 || res.status === 503) && attempt < 4) {
      await http.wait(Math.min(120, Math.max(1, Number(res.headers.get('retry-after')) || 10)) * 1000);
      continue;
    }
    const body = await res.json().catch(() => null);
    if (res.ok && body) return body;
    if (res.status === 403) throw new Error('Accès refusé : donne à l\'application la permission DeviceManagementManagedDevices.Read.All, avec le consentement d\'un administrateur');
    // Microsoft's own code (« AADSTS7000215 », « Unauthorized »), never its whole message
    const code = str(/AADSTS\d+/.exec(String(body?.error_description || ''))?.[0] || (typeof body?.error === 'string' ? body.error : body?.error?.code), 60);
    throw new Error(`${what} : réponse ${res.status}${code ? ` (${code})` : ''}`);
  }
}
const intuneDevice = m => ({
  externalId: m.id, name: m.deviceName || m.serialNumber, serial: m.serialNumber, email: str(m.emailAddress || m.userPrincipalName, 190), seenAt: dateOf(m.lastSyncDateTime),
  data: { name: str(m.deviceName, 150), serial: str(m.serialNumber, 100), maker: str(m.manufacturer, 100), model: str(m.model, 100), os: str(m.operatingSystem, 100), osVersion: str(m.osVersion, 100),
    user: str(m.userDisplayName || m.userPrincipalName, 150), disk: num(m.totalStorageSpaceInBytes), compliance: str(m.complianceState, 40), ownership: str(m.managedDeviceOwnerType, 40), enrolledAt: dateOf(m.enrolledDateTime)?.toISOString() || null },
});
// Its devices, a page at a time
async function* intunePages(source) {
  const c = settingsOf(source);
  if (!c.clientSecret) throw new Error('Secret de l\'application requis');
  const token = (await graph(`${LOGIN}${encodeURIComponent(c.tenant)}/oauth2/v2.0/token`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: c.clientId, client_secret: c.clientSecret, scope: `${GRAPH}.default`, grant_type: 'client_credentials' }).toString() }, 'Connexion')).access_token;
  if (!token) throw new Error('Connexion : pas de jeton');
  let url = `${GRAPH}v1.0/deviceManagement/managedDevices`;
  const visited = new Set();
  for (let page = 0; url && page < MAX_PAGES; page++) {
    visited.add(url);
    const body = await graph(url, { headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' } }, 'Appareils');
    // The next page is Microsoft's own: the token goes nowhere else
    const next = body['@odata.nextLink'];
    url = typeof next === 'string' && next.startsWith(GRAPH) && !visited.has(next) ? next : null;
    yield { devices: (Array.isArray(body.value) ? body.value : []).filter(m => m?.id).map(intuneDevice), more: !!url };
  }
}
async function readIntune(db, source) {
  const out = { seen: 0, created: 0, linked: 0, ambiguous: 0, errors: 0 };
  let n = 0;
  for await (const { devices } of intunePages(source)) {
    for (const d of devices) {
      if (++n > MAX_DEVICES) return out;
      const r = await apply(db, source, d);
      if (typeof r === 'string' && r in out) out[r]++; else out.errors++;
    }
  }
  return out;
}
// v19.4: what a reading would do, from its first page, without writing anything
async function preview(db, id) {
  const [source] = await db("SELECT * FROM asset_sources WHERE id = ? AND kind = 'intune'", [id]);
  if (!source) return { error: 'Source introuvable', status: 404 };
  let page;
  try { page = (await intunePages(source).next()).value || { devices: [], more: false }; } catch (err) { return { error: String(err.message).slice(0, 250), status: 502 }; }
  const out = { more: page.more, seen: 0, linked: 0, created: 0, ambiguous: 0, errors: 0, devices: [] }, coming = new Set();
  for (const d of page.devices) {
    const serial = goodSerial(d.serial), name = str(d.name, 150);
    const [tied] = await db('SELECT a.id, a.name FROM asset_sightings x JOIN assets a ON a.id = x.asset_id WHERE x.source_id = ? AND x.external_id = ?', [id, str(d.externalId, 150)]);
    const same = !tied && serial ? await db('SELECT id, name FROM assets WHERE serial = ? LIMIT 2', [serial]) : [];
    // A second device with the same number joins the element the first one creates
    const what = tied ? 'seen' : same.length > 1 ? 'ambiguous' : same.length || (serial && coming.has(serial)) ? 'linked' : name ? 'created' : 'errors';
    if (what === 'created' && serial) coming.add(serial);
    out[what]++;
    if (out.devices.length < 200) out.devices.push({ name, serial, model: [d.data.maker, d.data.model].filter(Boolean).join(' '), user: d.data.user || '', what, asset: tied || (same.length === 1 ? same[0] : null) });
  }
  return { ok: true, ...out };
}
// The devices a source knows, the last seen first, and its last readings
async function detail(db, id, { q = '', offset = 0 } = {}) {
  const [source] = await db('SELECT kind FROM asset_sources WHERE id = ?', [id]);
  if (!source) return { error: 'Source introuvable', status: 404 };
  const term = str(q, 100), like = `%${term.replace(/[\\%_]/g, m => `\\${m}`)}%`;
  const from = `FROM asset_sightings x JOIN assets a ON a.id = x.asset_id JOIN asset_types t ON t.id = a.type_id WHERE x.source_id = ?${term ? ' AND (a.name LIKE ? OR a.serial LIKE ?)' : ''}`, params = [id, ...(term ? [like, like] : [])];
  const [{ n }] = await db(`SELECT COUNT(*) AS n ${from}`, params);
  const rows = await db(`SELECT a.id, a.name, a.serial, a.status, t.icon AS type_icon, x.data, x.seen_at ${from} ORDER BY x.seen_at DESC, a.id LIMIT 50 OFFSET ?`, [...params, Math.max(0, Number(offset) || 0)]);
  const runs = await db('SELECT id, result, error, finished_at FROM asset_source_runs WHERE source_id = ? ORDER BY id DESC LIMIT ?', [id, KEPT_RUNS]);
  return {
    ok: true, total: Number(n),
    devices: rows.map(r => { const d = parseJsonField(r.data, {}) || {}; return { id: r.id, name: r.name, typeIcon: r.type_icon || '', serial: r.serial || '', status: r.status, model: [d.maker, d.model].filter(Boolean).join(' '), user: d.user || '', seenAt: r.seen_at }; }),
    runs: runs.map(r => ({ id: r.id, at: r.finished_at, error: r.error || null, result: parseJsonField(r.result, null) })),
  };
}
// Reads a source now; one reading at a time. → { ok, result } | { error }
async function run(db, id) {
  const taken = await db("UPDATE asset_sources SET running_since = NOW() WHERE id = ? AND kind = 'intune' AND (running_since IS NULL OR running_since < NOW() - INTERVAL 30 MINUTE)", [id]);
  if (!taken.affectedRows) return { error: 'Lecture déjà en cours', status: 409 };
  let result = null, error = null;
  try {
    const [source] = await db('SELECT * FROM asset_sources WHERE id = ?', [id]);
    result = await readIntune(db, source);
  } catch (err) { error = String(err.message).slice(0, 250); }
  await db('UPDATE asset_sources SET running_since = NULL, last_run_at = NOW(), last_error = ?, last_result = COALESCE(?, last_result) WHERE id = ?', [error, result && JSON.stringify(result), id]);
  await db('INSERT INTO asset_source_runs (source_id, result, error) VALUES (?, ?, ?)', [id, result && JSON.stringify(result), error]);
  await db('DELETE FROM asset_source_runs WHERE source_id = ? AND id NOT IN (SELECT id FROM (SELECT id FROM asset_source_runs WHERE source_id = ? ORDER BY id DESC LIMIT ?) AS kept)', [id, id, KEPT_RUNS]);
  return error ? { error, status: 502 } : { ok: true, result };
}
// Every six hours, the active Intune sources of the spaces whose inventory is on
async function runSources() {
  const { getTenantDb } = require('./tenantDb');
  for (const { guild_id } of await require('./guildScan').getActiveGuilds()) {
    const db = getTenantDb(guild_id);
    if (!(await A.enabled(db).catch(() => false))) continue;
    for (const { id } of await db("SELECT id FROM asset_sources WHERE kind = 'intune' AND active = 1").catch(() => [])) await run(db, id).catch(err => console.error('parc, source:', guild_id, err.message));
  }
}

// ── GLPI agent ──
// Its body is JSON, compressed or not, as its Content-Type says
async function decode(body, contentType) {
  if (!Buffer.isBuffer(body) || !body.length) return null;
  const type = String(contentType || '').toLowerCase(), opts = { maxOutputLength: MAX_INFLATED };
  let raw = body;
  try {
    if (type.includes('zlib')) raw = await promisify(zlib.inflate)(body, opts);
    else if (type.includes('gzip')) raw = await promisify(zlib.gunzip)(body, opts);
    const v = JSON.parse(raw.toString('utf8'));
    return v && typeof v === 'object' && !Array.isArray(v) ? v : null;
  } catch { return null; }
}
const EXPIRATION = 24; // hours between two inventories
// Only the inventory: every other task of the agent is turned off
const CONTACT = { status: 'ok', expiration: EXPIRATION, disabled: ['collect', 'deploy', 'esx', 'netdiscovery', 'netinventory', 'remoteinventory', 'wakeonlan'], tasks: { inventory: { server: 'glpi', version: '10.0.0' } } };
const first = v => (Array.isArray(v) ? v[0] : v) || {};
function glpiDevice(m) {
  const c = m.content && typeof m.content === 'object' ? m.content : {};
  const hw = first(c.hardware), bios = first(c.bios), os = first(c.operatingsystem);
  const users = (Array.isArray(c.users) ? c.users : []).map(u => str(u?.login, 100)).filter(Boolean);
  const user = str(hw.lastloggeduser, 100) || users[0] || '';
  const mb = num(hw.memory);
  return {
    externalId: m.deviceid, name: str(hw.name, 150), serial: bios.ssn, email: user.includes('@') ? user : '', partial: m.partial === true || m.partial === 1,
    data: { name: str(hw.name, 150), serial: str(bios.ssn, 100), maker: str(bios.smanufacturer, 100), model: str(bios.smodel, 100), os: str(os.full_name || os.name, 150), osVersion: str(os.version, 100),
      arch: str(os.arch, 40), chassis: str(hw.chassis_type, 60), memory: mb && mb * 1024 * 1024, user, agent: str(c.versionclient, 80) },
  };
}
// → { status, body } answered to the agent
async function receive({ db, sourceId, secret, body, contentType }) {
  const [source] = await db("SELECT * FROM asset_sources WHERE id = ? AND kind = 'glpi' AND active = 1", [sourceId]);
  const want = source ? settingsOf(source).secret : null, given = Buffer.from(String(secret || ''));
  if (!want || given.length !== want.length || !crypto.timingSafeEqual(given, Buffer.from(want))) return { status: 404, body: { status: 'error', message: 'unknown source' } };
  const refuse = (message, status = 400) => ({ status, body: { status: 'error', message, expiration: EXPIRATION } });
  const m = await decode(body, contentType);
  if (!m) return refuse('JSON expected');
  if (m.action === 'contact') return { status: 200, body: CONTACT };
  if (m.action !== 'inventory') return refuse('unsupported action');
  if (m.itemtype && m.itemtype !== 'Computer') return refuse('only computers');
  if (!str(m.deviceid, 150)) return refuse('deviceid expected');
  const r = await apply(db, source, glpiDevice(m));
  const error = r === 'ambiguous' ? 'several elements have this serial number' : r?.error || null;
  await db('UPDATE asset_sources SET last_run_at = NOW(), last_error = ? WHERE id = ?', [r === 'ambiguous' ? `Plusieurs éléments ont le n° de série ${goodSerial(glpiDevice(m).serial)}` : error, source.id]);
  if (r === 'busy') return refuse('already being read', 503);
  return error ? refuse(error) : { status: 200, body: { status: 'ok', expiration: EXPIRATION } };
}

module.exports = { KINDS, MAX_BODY, http, listSources, saveSource, deleteSource, ofAsset, apply, run, runSources, preview, detail, receive, goodSerial };

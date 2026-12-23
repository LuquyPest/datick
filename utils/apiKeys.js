// API keys of a space (v12, ROADMAP 4.4, conception/v12.md §3.32).
// A key is tb_<guildId>_<64 hex>; only its SHA-256 is kept. On top of what came before (permissions,
// optional expiry, revocation):
// - Rotation: a key gets a new secret; the previous one keeps working for a grace period (0 to 7
//   days), so a client can be updated without an outage. A request made with it is answered with
//   the header « X-Datick-Key-Rotated: true ».
// - Service accounts: a non-human identity (« CRM », « Supervision ») with a person responsible for
//   it and its own permissions. Its keys take the account's permissions, act under its name in the
//   log, and stop as soon as the account is disabled.
// - Expiry: preset lifetimes, a longest lifetime for the space (api_key_max_days, 0 = none), and a
//   notification to the founders (and the account's responsible person) 14 days, then 1 day, before.
const crypto = require('crypto');
const { parseJsonField } = require('./jsonField');

const VALID_PERMS = ['read_tickets', 'close_tickets', 'read_stats', 'read_reports', 'read_contacts', 'create_tickets', 'reply_tickets', 'update_tickets', 'read_assets', 'write_assets', 'read_objects', 'write_objects', 'write_contacts', 'read_articles', 'write_articles', 'read_itsm', 'write_itsm', 'manage_hooks', 'read_restricted'];
const MAX_GRACE_HOURS = 168;
const WARN_DAYS = [14, 1];
const MAX_ACCOUNTS = 50;

const hashKey = raw => crypto.createHash('sha256').update(raw).digest('hex');
const cleanPerms = v => [...new Set((Array.isArray(v) ? v : []).filter(p => VALID_PERMS.includes(p)))];
const err = (message, status = 400) => Object.assign(new Error(message), { status });

function newSecret(guildId) {
  const secret = crypto.randomBytes(32).toString('hex');
  const raw = `tb_${guildId}_${secret}`;
  return { raw, prefix: secret.slice(0, 8), hash: hashKey(raw) };
}

async function maxDays(db) {
  const [c] = await db('SELECT api_key_max_days FROM guild_config WHERE id = 1').catch(() => []);
  return Number(c?.api_key_max_days) || 0;
}

// Expiry of a new key: { expiresInDays } (1 to 3650) or { expiresAt } (a future date). With a
// longest lifetime set for the space, a key must expire, at the latest after that many days.
async function cleanExpiry(db, { expiresAt, expiresInDays } = {}, now = new Date()) {
  let at = null;
  if (expiresInDays !== undefined && expiresInDays !== null && expiresInDays !== '') {
    const d = Number(expiresInDays);
    if (!Number.isInteger(d) || d < 1 || d > 3650) return { error: 'Durée de validité invalide (1 à 3650 jours)' };
    at = new Date(now.getTime() + d * 86400000);
  } else if (expiresAt) {
    at = new Date(expiresAt);
    if (typeof expiresAt !== 'string' || isNaN(at) || at <= now) return { error: 'Date d\'expiration invalide (doit être dans le futur)' };
  }
  const max = await maxDays(db);
  if (max) {
    const limit = new Date(now.getTime() + max * 86400000 + 60000);
    if (!at) return { error: `Une clé de cet espace doit expirer, au plus tard dans ${max} jours` };
    if (at > limit) return { error: `Une clé de cet espace expire au plus tard dans ${max} jours` };
  }
  return { value: at };
}

// ── Addresses a key may be used from (v14.6): « 203.0.113.7 », « 203.0.113.0/24 », IPv6 alike; empty: anywhere ──
const MAX_IPS = 20;
function cleanIps(input) {
  const list = [...new Set((Array.isArray(input) ? input : String(input ?? '').split(/[\s,;]+/)).map(x => String(x).trim()).filter(Boolean))];
  if (list.length > MAX_IPS) return { error: `${MAX_IPS} adresses au plus` };
  const net = require('net');
  for (const entry of list) {
    const [addr, bits, more] = entry.split('/'), v = net.isIP(addr);
    if (!v || more !== undefined || (bits !== undefined && (!/^\d{1,3}$/.test(bits) || Number(bits) > (v === 4 ? 32 : 128)))) return { error: `Adresse IP invalide : ${entry.slice(0, 50)}` };
  }
  return { value: list };
}
// The same reading of the lists as the space's own (web/middleware/guild.js)
function ipAllowed(row, ip) {
  const list = parseJsonField(row.allowed_ips, []) || [];
  if (!list.length) return true;
  const { buildAllowlist, isAllowed } = require('../web/middleware/guild');
  return isAllowed(buildAllowlist(list), String(ip || ''));
}
async function setIps(db, id, input) {
  const r = cleanIps(input);
  if (r.error) throw err(r.error);
  const u = await db('SELECT name FROM api_keys WHERE id = ? AND active = 1', [Number(id)]);
  if (!u.length) throw err('Clé introuvable, révoquée ou expirée', 404);
  await db('UPDATE api_keys SET allowed_ips = ? WHERE id = ?', [r.value.length ? JSON.stringify(r.value) : null, Number(id)]);
  return { name: u[0].name, allowedIps: r.value };
}

// The name and the permissions of a key (v16.5): not those of an extension, which go with it, nor the
// permissions of a service account's key, which are the account's
async function update(db, id, { name, permissions }) {
  const [k] = await db('SELECT k.id, k.name, k.permissions, k.service_account_id, e.id AS extension_id FROM api_keys k LEFT JOIN extensions e ON e.api_key_id = k.id WHERE k.id = ? AND k.active = 1', [Number(id)]);
  if (!k) throw err('Clé introuvable, révoquée ou expirée', 404);
  if (k.extension_id) throw err('Cette clé appartient à une extension : elle change avec elle');
  const out = {};
  if (name !== undefined) {
    if (typeof name !== 'string' || !name.trim() || name.length > 100) throw err('Nom requis (100 caractères au plus)');
    out.name = name.trim();
  }
  if (permissions !== undefined) {
    if (k.service_account_id) throw err('Les droits de cette clé sont ceux de son compte de service');
    if (!Array.isArray(permissions)) throw err('Droits invalides');
    out.permissions = cleanPerms(permissions);
  }
  const before = cleanPerms(parseJsonField(k.permissions, []));
  for (const [c, v] of Object.entries(out)) await db(`UPDATE api_keys SET ${c} = ? WHERE id = ?`, [c === 'permissions' ? JSON.stringify(v) : v, k.id]);
  return { name: out.name || k.name, renamed: out.name && out.name !== k.name ? k.name : null,
    added: (out.permissions || before).filter(p => !before.includes(p)), removed: out.permissions ? before.filter(p => !out.permissions.includes(p)) : [] };
}

// ── Authentication (routes/apiV1.js, shared by v2 and v3) ──
// → { row, permissions:Set, label, viaPrevious } or null
async function authenticate(db, raw) {
  const h = hashKey(raw);
  const [row] = await db(
    `SELECT k.id, k.name, k.permissions, k.created_by, k.service_account_id, k.allowed_ips, k.key_hash = ? AS current,
            sa.name AS sa_name, sa.permissions AS sa_permissions, sa.active AS sa_active
     FROM api_keys k LEFT JOIN service_accounts sa ON sa.id = k.service_account_id
     WHERE (k.key_hash = ? OR (k.previous_hash = ? AND k.previous_until > NOW()))
       AND k.active = 1 AND (k.expires_at IS NULL OR k.expires_at > NOW())
     LIMIT 1`, [h, h, h]);
  if (!row) return null;
  if (row.service_account_id && !Number(row.sa_active)) return null; // account disabled (or deleted)
  const perms = row.service_account_id ? parseJsonField(row.sa_permissions, []) : parseJsonField(row.permissions, []);
  return {
    row,
    permissions: new Set(cleanPerms(perms)),
    label: row.service_account_id ? `Service · ${row.sa_name}` : `API · ${row.name}`,
    viaPrevious: !Number(row.current),
  };
}

// ── Keys ──
// Every key, the extensions' ones included (marked: they live and rotate with their extension)
async function list(db) {
  const keys = await db(`SELECT k.id, k.name, k.key_prefix, k.permissions, k.allowed_ips, k.created_by, k.last_used_at, k.last_used_ip, k.expires_at, k.active, k.created_at,
      k.rotated_at, IF(k.previous_until > NOW(), k.previous_until, NULL) AS previous_until, k.service_account_id, sa.name AS service_account_name,
      sa.permissions AS service_account_permissions, k.revoked_at, k.revoked_by, e.name AS extension_name
    FROM api_keys k LEFT JOIN service_accounts sa ON sa.id = k.service_account_id LEFT JOIN extensions e ON e.api_key_id = k.id
    ORDER BY k.active DESC, k.created_at DESC`);
  return keys.map(({ service_account_permissions, allowed_ips, ...k }) => ({
    ...k, allowed_ips: parseJsonField(allowed_ips, []) || [], permissions: k.service_account_id ? parseJsonField(service_account_permissions, []) : parseJsonField(k.permissions, []),
  }));
}

async function create(db, guildId, { name, permissions, expiresAt, expiresInDays, serviceAccountId, allowedIps }, actorId) {
  if (!name || typeof name !== 'string' || !name.trim() || name.length > 100) throw err('Nom requis (100 caractères au plus)');
  let account = null;
  if (serviceAccountId !== undefined && serviceAccountId !== null && serviceAccountId !== '') {
    [account] = await db('SELECT id, name, active FROM service_accounts WHERE id = ?', [Number(serviceAccountId)]);
    if (!account) throw err('Compte de service introuvable', 404);
    if (!Number(account.active)) throw err('Ce compte de service est désactivé');
  }
  const exp = await cleanExpiry(db, { expiresAt, expiresInDays });
  if (exp.error) throw err(exp.error);
  const ips = cleanIps(allowedIps);
  if (ips.error) throw err(ips.error);
  const perms = account ? [] : cleanPerms(permissions); // an account's key takes the account's permissions
  const k = newSecret(guildId);
  const r = await db('INSERT INTO api_keys (name, key_hash, key_prefix, permissions, created_by, expires_at, service_account_id, allowed_ips) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    [name.trim(), k.hash, k.prefix, JSON.stringify(perms), String(actorId), exp.value, account ? account.id : null, ips.value.length ? JSON.stringify(ips.value) : null]);
  return { id: Number(r.insertId), key: k.raw, prefix: k.prefix, name: name.trim(), permissions: perms, expiresAt: exp.value, serviceAccount: account ? { id: account.id, name: account.name } : null };
}

// New secret; the previous one works graceHours more (0 = stops now). The expiry stays.
async function rotate(db, guildId, id, graceHours = 24) {
  const g = Number(graceHours);
  if (!Number.isInteger(g) || g < 0 || g > MAX_GRACE_HOURS) throw err(`Délai de transition invalide (0 à ${MAX_GRACE_HOURS} heures)`);
  const k = newSecret(guildId);
  // Only an active key that is not an extension's (those rotate with their extension)
  const r = await db(`UPDATE api_keys SET previous_hash = IF(? > 0, key_hash, NULL), previous_until = IF(? > 0, NOW() + INTERVAL ? HOUR, NULL),
      key_hash = ?, key_prefix = ?, rotated_at = NOW(), expiry_warned_days = NULL
    WHERE id = ? AND active = 1 AND (expires_at IS NULL OR expires_at > NOW()) AND id NOT IN (SELECT api_key_id FROM extensions WHERE api_key_id IS NOT NULL)`,
  [g, g, g, k.hash, k.prefix, Number(id)]);
  if (!r.affectedRows) throw err('Clé introuvable, révoquée ou expirée', 404);
  const [row] = await db('SELECT name, previous_until FROM api_keys WHERE id = ?', [Number(id)]);
  return { id: Number(id), key: k.raw, prefix: k.prefix, name: row?.name, previousUntil: row?.previous_until || null };
}

// The previous secret stops now (the rotation is finished on the client's side)
async function endGrace(db, id) {
  const r = await db('UPDATE api_keys SET previous_hash = NULL, previous_until = NULL WHERE id = ? AND previous_hash IS NOT NULL', [Number(id)]);
  if (!r.affectedRows) throw err('Aucune ancienne clé en transition', 404);
  return { ok: true };
}

async function revoke(db, id, actorId) {
  const [key] = await db('SELECT name FROM api_keys WHERE id = ?', [Number(id)]);
  if (!key) throw err('Clé introuvable', 404);
  await db('UPDATE api_keys SET active = 0, previous_hash = NULL, previous_until = NULL, revoked_at = IFNULL(revoked_at, NOW()), revoked_by = IFNULL(revoked_by, ?) WHERE id = ?', [String(actorId), Number(id)]);
  return key;
}

// ── Service accounts ──
async function isStaff(db, userId) {
  const [u] = await db('SELECT 1 AS x FROM dashboard_users WHERE user_id = ?', [String(userId || '')]);
  return !!u;
}

async function listAccounts(db) {
  const rows = await db(`SELECT sa.id, sa.name, sa.description, sa.owner_id, u.username AS owner_name, u.user_id IS NOT NULL AS owner_staff, sa.permissions, sa.active,
      sa.created_by, sa.created_at, sa.disabled_at,
      (SELECT COUNT(*) FROM api_keys k WHERE k.service_account_id = sa.id AND k.active = 1 AND (k.expires_at IS NULL OR k.expires_at > NOW())) AS active_keys
    FROM service_accounts sa LEFT JOIN dashboard_users u ON u.user_id = sa.owner_id ORDER BY sa.active DESC, sa.name`);
  return rows.map(r => ({ ...r, permissions: parseJsonField(r.permissions, []), owner_staff: !!Number(r.owner_staff), active: !!Number(r.active), active_keys: Number(r.active_keys) }));
}

async function cleanAccount(db, input, partial = false) {
  const out = {};
  if (!partial || input.name !== undefined) {
    if (typeof input.name !== 'string' || !input.name.trim() || input.name.length > 100) throw err('Nom requis (100 caractères au plus)');
    out.name = input.name.trim();
  }
  if (input.description !== undefined) {
    if (input.description !== null && (typeof input.description !== 'string' || input.description.length > 300)) throw err('Description trop longue (300 caractères au plus)');
    out.description = input.description ? input.description.trim() : null;
  }
  if (!partial || input.ownerId !== undefined) {
    // The person responsible must be staff of this space
    if (!(await isStaff(db, input.ownerId))) throw err('La personne responsable doit faire partie du staff de cet espace');
    out.owner_id = String(input.ownerId);
  }
  if (!partial || input.permissions !== undefined) out.permissions = JSON.stringify(cleanPerms(input.permissions));
  return out;
}

async function createAccount(db, input, actorId) {
  const [{ n }] = await db('SELECT COUNT(*) AS n FROM service_accounts');
  if (Number(n) >= MAX_ACCOUNTS) throw err(`${MAX_ACCOUNTS} comptes de service au plus`);
  const v = await cleanAccount(db, input);
  const r = await db('INSERT INTO service_accounts (name, description, owner_id, permissions, created_by) VALUES (?, ?, ?, ?, ?)',
    [v.name, v.description ?? null, v.owner_id, v.permissions, String(actorId)]);
  return { id: Number(r.insertId), ...v, permissions: JSON.parse(v.permissions) };
}

async function updateAccount(db, id, input) {
  const [acc] = await db('SELECT id FROM service_accounts WHERE id = ?', [Number(id)]);
  if (!acc) throw err('Compte de service introuvable', 404);
  const v = await cleanAccount(db, input, true);
  if (input.active !== undefined) {
    v.active = input.active ? 1 : 0;
    v.disabled_at = input.active ? null : new Date();
  }
  const cols = Object.keys(v).filter(c => ['name', 'description', 'owner_id', 'permissions', 'active', 'disabled_at'].includes(c));
  if (cols.length) await db(`UPDATE service_accounts SET ${cols.map(c => `${c} = ?`).join(', ')} WHERE id = ?`, [...cols.map(c => v[c]), Number(id)]);
  return { ok: true, changed: cols };
}

// Deleting an account revokes its keys first
async function deleteAccount(db, id, actorId) {
  const [acc] = await db('SELECT id, name FROM service_accounts WHERE id = ?', [Number(id)]);
  if (!acc) throw err('Compte de service introuvable', 404);
  await db('UPDATE api_keys SET active = 0, previous_hash = NULL, previous_until = NULL, revoked_at = IFNULL(revoked_at, NOW()), revoked_by = IFNULL(revoked_by, ?) WHERE service_account_id = ?', [String(actorId), acc.id]);
  await db('DELETE FROM service_accounts WHERE id = ?', [acc.id]);
  return acc;
}

// ── Expiry warnings (daily) ──
// Each active key that expires within 14 days, then within 1 day, is announced once at each step to
// the founders and to its service account's responsible person.
async function warnExpiring(db, guildId) {
  const rows = await db(`SELECT k.id, k.name, k.expires_at, k.expiry_warned_days, sa.owner_id, sa.name AS sa_name,
      GREATEST(0, CEIL(TIMESTAMPDIFF(MINUTE, NOW(), k.expires_at) / 1440)) AS days_left
    FROM api_keys k LEFT JOIN service_accounts sa ON sa.id = k.service_account_id
    LEFT JOIN extensions e ON e.api_key_id = k.id
    WHERE k.active = 1 AND e.id IS NULL AND k.expires_at > NOW() AND k.expires_at <= NOW() + INTERVAL ? DAY`, [WARN_DAYS[0]]).catch(() => []);
  if (!rows.length) return 0;
  const founders = (await db("SELECT user_id FROM dashboard_users WHERE role = 'fondateur'").catch(() => [])).map(r => String(r.user_id));
  const { sendToUser } = require('./sse');
  let sent = 0;
  for (const k of rows) {
    const left = Number(k.days_left);
    const step = WARN_DAYS.filter(d => left <= d).at(-1); // 14, or 1 once a day or less is left
    if (step === undefined || (k.expiry_warned_days !== null && Number(k.expiry_warned_days) <= step)) continue;
    // Only one request marks a step (two servers running the task at once)
    const r = await db('UPDATE api_keys SET expiry_warned_days = ? WHERE id = ? AND (expiry_warned_days IS NULL OR expiry_warned_days > ?)', [step, k.id, step]);
    if (!r.affectedRows) continue;
    const who = [...new Set([...founders, ...(k.owner_id ? [String(k.owner_id)] : [])])];
    const name = k.sa_name ? `${k.name} (${k.sa_name})` : k.name;
    for (const uid of who) {
      sendToUser(guildId, uid, 'followed', { ticketId: null, kind: 'api_key', link: '/api-keys', title: 'Clé d\'API qui expire bientôt',
        body: left <= 1 ? `« ${name} » expire dans moins d'un jour : fais-la tourner ou crée une nouvelle clé` : `« ${name} » expire dans ${left} jours : fais-la tourner ou crée une nouvelle clé` });
    }
    sent++;
  }
  return sent;
}

async function runExpiryWarnings() {
  const { getActiveGuilds } = require('./guildScan');
  const { getTenantDb } = require('./tenantDb');
  for (const { guild_id } of await getActiveGuilds().catch(() => [])) {
    await warnExpiring(getTenantDb(guild_id), guild_id).catch(e => console.error(`clés d'API [${guild_id}]`, e.message));
  }
}

module.exports = { update,
  VALID_PERMS, MAX_GRACE_HOURS, WARN_DAYS, MAX_ACCOUNTS, hashKey, newSecret, cleanPerms, cleanExpiry, maxDays,
  cleanIps, ipAllowed, setIps, authenticate, list, create, rotate, endGrace, revoke,
  listAccounts, createAccount, updateAccount, deleteAccount, warnExpiring, runExpiryWarnings,
};

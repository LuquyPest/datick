// SCIM 2.0 provisioning of the staff accounts (v9, conception/v9.md §3.4; RFC 7643 and 7644). At the
// level of the instance, like SAML: the identity provider (Entra ID, Okta, Authentik, Keycloak…)
// creates, changes and disables Datick accounts; an account created here signs in with SAML (its
// verified address attaches the identity). A group gives rights only when the owner of the
// instance mapped it to a space and a role; leaving it removes what SCIM gave, never a membership
// added by hand nor a founder.
//
// Settings (instance_settings « scim »): { enabled, tokenHash, tokenAt, mappings: [{ group, guildId, role }] }
// Tables (bootstrap.js): scim_users (account ↔ externalId), scim_groups, scim_group_members.
const crypto = require('crypto');
const { globalQuery } = require('./globalDb');
const { getSetting, setSetting } = require('./instanceSettings');

const KEY = 'scim';
const ROLES = ['support', 'fondateur'];
const SCHEMA = {
  user: 'urn:ietf:params:scim:schemas:core:2.0:User',
  group: 'urn:ietf:params:scim:schemas:core:2.0:Group',
  list: 'urn:ietf:params:scim:api:messages:2.0:ListResponse',
  patch: 'urn:ietf:params:scim:api:messages:2.0:PatchOp',
  error: 'urn:ietf:params:scim:api:messages:2.0:Error',
};
const EMAIL_RE = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/;
const SNOWFLAKE = /^\d{17,20}$/;
const MAX_PAGE = 200;

class ScimError extends Error {
  constructor(status, detail, scimType) { super(detail); this.status = status; this.scimType = scimType; }
}
const errorBody = e => ({ schemas: [SCHEMA.error], status: String(e.status || 500), ...(e.scimType ? { scimType: e.scimType } : {}), detail: e.message });

// ── Settings (owner of the instance) ──
async function load() {
  const s = await getSetting(KEY, {});
  return { enabled: !!s.enabled, tokenHash: s.tokenHash || null, tokenAt: s.tokenAt || null, mappings: Array.isArray(s.mappings) ? s.mappings : [] };
}
async function publicSettings() {
  const s = await load();
  const base = String(require('./config').config.webServerBaseUrl || '').replace(/\/$/, '');
  return { enabled: s.enabled, tokenSet: !!s.tokenHash, tokenAt: s.tokenAt, mappings: s.mappings, url: `${base}/scim/v2` };
}
async function save(input) {
  const s = await load();
  const mappings = [];
  for (const m of Array.isArray(input?.mappings) ? input.mappings.slice(0, 100) : []) {
    const group = String(m?.group || '').trim().slice(0, 200);
    const guildId = String(m?.guildId || '');
    const role = ROLES.includes(m?.role) ? m.role : 'support';
    if (!group) continue;
    if (!SNOWFLAKE.test(guildId) || guildId === require('./demo').DEMO_GUILD_ID) return { error: `Espace invalide pour le groupe « ${group} »` };
    const [g] = await globalQuery('SELECT guild_id FROM guilds WHERE guild_id = ?', [guildId]);
    if (!g) return { error: `Espace introuvable pour le groupe « ${group} »` };
    mappings.push({ group, guildId, role });
  }
  const enabled = !!input?.enabled;
  if (enabled && !s.tokenHash) return { error: 'Génère d\'abord un jeton' };
  await setSetting(KEY, { ...s, enabled, mappings });
  if (JSON.stringify(mappings) !== JSON.stringify(s.mappings)) await resyncAll().catch(err => console.error('scim resync:', err.message));
  return { value: await publicSettings() };
}
// A new token, shown once: only its SHA-256 is kept
async function newToken() {
  const token = `scim_${crypto.randomBytes(32).toString('base64url')}`;
  const s = await load();
  await setSetting(KEY, { ...s, tokenHash: crypto.createHash('sha256').update(token).digest('hex'), tokenAt: new Date().toISOString() });
  return token;
}
async function authorized(header) {
  const s = await load();
  const m = /^Bearer\s+(\S{20,200})$/i.exec(String(header || ''));
  if (!s.enabled || !s.tokenHash || !m) return false;
  const a = crypto.createHash('sha256').update(m[1]).digest();
  return crypto.timingSafeEqual(a, Buffer.from(s.tokenHash, 'hex'));
}

const audit = (action, details) => globalQuery('INSERT INTO instance_audit_log (actor_id, actor_name, action, details) VALUES (?, ?, ?, ?)',
  ['scim', 'SCIM', action, JSON.stringify(details).slice(0, 4000)]).catch(() => null);
const iso = d => (d ? new Date(d).toISOString() : undefined);
const base = () => `${String(require('./config').config.webServerBaseUrl || '').replace(/\/$/, '')}/scim/v2`;

// ── Users ──
async function userRow(id) {
  const [r] = await globalQuery(`SELECT a.id, a.email, a.display_name, a.disabled, a.created_at, a.instance_owner, s.external_id, s.user_name, s.updated_at
    FROM scim_users s JOIN accounts a ON a.id = s.account_id WHERE s.account_id = ?`, [String(id)]);
  return r || null;
}
function userResource(r) {
  return {
    schemas: [SCHEMA.user], id: r.id, ...(r.external_id ? { externalId: r.external_id } : {}),
    userName: r.user_name || r.email, displayName: r.display_name, name: { formatted: r.display_name },
    emails: r.email ? [{ value: r.email, type: 'work', primary: true }] : [], active: !Number(r.disabled),
    meta: { resourceType: 'User', created: iso(r.created_at), lastModified: iso(r.updated_at || r.created_at), location: `${base()}/Users/${r.id}` },
  };
}
// What a SCIM User says → { email, name, externalId, active }
function readUser(body, current = {}) {
  const emails = Array.isArray(body?.emails) ? body.emails : [];
  const email = String((emails.find(e => e?.primary) || emails[0])?.value || body?.userName || current.email || '').trim().toLowerCase();
  const name = String(body?.displayName || body?.name?.formatted || [body?.name?.givenName, body?.name?.familyName].filter(Boolean).join(' ') || current.display_name || email).trim().slice(0, 100);
  return { email, userName: String(body?.userName || current.user_name || email).trim().slice(0, 254), name, externalId: body?.externalId !== undefined ? String(body.externalId).slice(0, 255) : current.external_id ?? null, active: body?.active === undefined ? !Number(current.disabled ?? 0) : body.active !== false && body.active !== 'False' && body.active !== 'false' };
}
async function isProtectedOwner(accountId) {
  const [r] = await globalQuery('SELECT instance_owner FROM accounts WHERE id = ?', [accountId]);
  return !!Number(r?.instance_owner);
}
async function setActive(accountId, active) {
  if (!active && await isProtectedOwner(accountId)) throw new ScimError(403, 'Le propriétaire de l\'instance ne peut pas être désactivé par SCIM');
  const r = await globalQuery('UPDATE accounts SET disabled = ? WHERE id = ? AND disabled <> ?', [active ? 0 : 1, accountId, active ? 0 : 1]);
  if (r.affectedRows && !active) {
    await require('./sessionsRevoke').revokeAllSessions(accountId).catch(() => null);
    await audit('scim_user_disable', { account: accountId });
  } else if (r.affectedRows) await audit('scim_user_enable', { account: accountId });
  // A disabled account keeps no access given by SCIM; turned back on, its groups give them again
  if (r.affectedRows) await syncMemberships(accountId);
}

// v11: an organisation's own SCIM token (utils/orgSso.js) only acts on its domains
const domainOfEmail = e => String(e || '').toLowerCase().split('@')[1] || '';
function inScope(scope, email) { return !scope || (scope.domains || []).includes(domainOfEmail(email)); }
async function scopedRow(id, scope) {
  const r = await userRow(id);
  if (!r || !inScope(scope, r.email)) throw new ScimError(404, 'Utilisateur introuvable');
  return r;
}

async function createUser(body, scope = null) {
  const u = readUser(body);
  if (!EMAIL_RE.test(u.email)) throw new ScimError(400, 'userName ou emails : une adresse e-mail est attendue', 'invalidValue');
  if (!inScope(scope, u.email)) throw new ScimError(403, `Adresse hors des domaines de « ${scope.name} »`);
  const [existing] = await globalQuery('SELECT id FROM accounts WHERE email = ?', [u.email]);
  let id = existing?.id;
  if (id) {
    const [linked] = await globalQuery('SELECT 1 AS x FROM scim_users WHERE account_id = ?', [id]);
    if (linked) throw new ScimError(409, 'Un utilisateur SCIM a déjà cette adresse', 'uniqueness');
    // v12: an organisation's token adopts an existing account only on a proven domain, never a
    // founder's nor the instance owner's (it could then turn it off)
    if (scope) {
      const [acc] = await globalQuery('SELECT instance_owner FROM accounts WHERE id = ?', [id]);
      const O = require('./orgSso');
      if (!scope.verifiedDomains?.[domainOfEmail(u.email)]) throw new ScimError(403, `Un compte existe déjà avec cette adresse et le domaine de « ${scope.name} » n'est pas vérifié`);
      if (Number(acc?.instance_owner) || await O.foundsASpace(id)) throw new ScimError(403, 'Ce compte ne peut pas être géré par le SCIM d\'une organisation');
    }
    // The account exists (invitation): SCIM takes it over, its history stays
    await globalQuery('UPDATE accounts SET email_verified = 1 WHERE id = ?', [id]);
  } else {
    id = `u_${crypto.randomBytes(12).toString('hex')}`;
    await globalQuery('INSERT INTO accounts (id, email, email_verified, display_name) VALUES (?, ?, 1, ?)', [id, u.email, u.name]);
  }
  await globalQuery('INSERT INTO scim_users (account_id, external_id, user_name, updated_at) VALUES (?, ?, ?, NOW())', [id, u.externalId, u.userName]);
  await audit('scim_user_create', { account: id, email: u.email, adopted: !!existing });
  if (!u.active) await setActive(id, false);
  return userResource(await userRow(id));
}

async function replaceUser(id, body, scope = null) {
  const current = await scopedRow(id, scope);
  const u = readUser(body, current);
  if (!EMAIL_RE.test(u.email)) throw new ScimError(400, 'Adresse e-mail invalide', 'invalidValue');
  if (!inScope(scope, u.email)) throw new ScimError(403, `Adresse hors des domaines de « ${scope.name} »`);
  if (u.email !== current.email) {
    const [taken] = await globalQuery('SELECT id FROM accounts WHERE email = ? AND id <> ?', [u.email, id]);
    if (taken) throw new ScimError(409, 'Un autre compte a déjà cette adresse', 'uniqueness');
  }
  await globalQuery('UPDATE accounts SET email = ?, email_verified = 1, display_name = ? WHERE id = ?', [u.email, u.name, id]);
  await globalQuery('UPDATE scim_users SET external_id = ?, user_name = ?, updated_at = NOW() WHERE account_id = ?', [u.externalId, u.userName, id]);
  await setActive(id, u.active);
  return userResource(await userRow(id));
}

// PATCH: the forms the providers send (Entra: path-less value objects, « True »/« False » strings)
function applyUserPatch(current, ops) {
  const out = {
    userName: current.user_name || current.email, displayName: current.display_name, externalId: current.external_id,
    emails: [{ value: current.email, primary: true }], active: !Number(current.disabled),
  };
  const set = (path, value) => {
    const p = String(path || '').toLowerCase();
    if (p === 'active') out.active = !(value === false || String(value).toLowerCase() === 'false');
    else if (p === 'displayname' || p === 'name.formatted') out.displayName = String(value ?? '');
    else if (p === 'username') out.userName = String(value ?? '');
    else if (p === 'externalid') out.externalId = value === null ? null : String(value);
    else if (/^emails(\[.*\])?(\.value)?$/.test(p)) out.emails = [{ value: String(Array.isArray(value) ? value[0]?.value : value?.value ?? value), primary: true }];
    else if (p === 'name.givenname' || p === 'name.familyname') { /* the displayed name is what counts */ }
    else throw new ScimError(400, `Attribut non pris en charge : ${path}`, 'invalidPath');
  };
  for (const op of ops) {
    const kind = String(op?.op || '').toLowerCase();
    if (!['add', 'replace'].includes(kind)) throw new ScimError(400, `Opération non prise en charge sur un utilisateur : ${op?.op}`, 'invalidSyntax');
    if (op.path) set(op.path, op.value);
    else if (op.value && typeof op.value === 'object') for (const [k, v] of Object.entries(op.value)) set(k, v);
  }
  return out;
}
async function patchUser(id, body, scope = null) {
  const current = await scopedRow(id, scope);
  const ops = Array.isArray(body?.Operations) ? body.Operations : null;
  if (!ops) throw new ScimError(400, 'Operations attendues', 'invalidSyntax');
  return replaceUser(id, applyUserPatch(current, ops), scope);
}

async function deleteUser(id, scope = null) {
  await scopedRow(id, scope);
  // Kept as a disabled account: the tickets keep their author
  await setActive(id, false);
  await globalQuery('DELETE FROM scim_group_members WHERE account_id = ?', [id]);
  await globalQuery('DELETE FROM scim_users WHERE account_id = ?', [id]);
  await syncMemberships(id);
  await audit('scim_user_delete', { account: id });
}

// filter: only « attr eq "value" » (what every provider sends to look a resource up)
function parseFilter(filter, allowed) {
  if (!filter) return null;
  const m = /^\s*([A-Za-z.]+)\s+eq\s+"((?:[^"\\]|\\.)*)"\s*$/.exec(String(filter));
  if (!m || !allowed[m[1].toLowerCase()]) throw new ScimError(400, 'Filtre non pris en charge (attribut eq "valeur")', 'invalidFilter');
  return { column: allowed[m[1].toLowerCase()], value: m[2].replace(/\\(.)/g, '$1') };
}
const paging = q => ({ start: Math.max(1, parseInt(q.startIndex) || 1), count: Math.min(MAX_PAGE, Math.max(0, parseInt(q.count) || 100)) });
const listBody = (resources, total, start) => ({ schemas: [SCHEMA.list], totalResults: total, startIndex: start, itemsPerPage: resources.length, Resources: resources });

async function listUsers(q, scope = null) {
  const f = parseFilter(q.filter, { username: 's.user_name', externalid: 's.external_id', 'emails.value': 'a.email' });
  const { start, count } = paging(q);
  const conds = [], params = [];
  if (f) { conds.push(`${f.column} = ?`); params.push(f.column === 'a.email' ? f.value.toLowerCase() : f.value); }
  if (scope) { conds.push("SUBSTRING_INDEX(a.email, '@', -1) IN (?)"); params.push(scope.domains.length ? scope.domains : ['-']); }
  const where = conds.length ? `WHERE ${conds.join(' AND ')}` : '';
  const [{ n }] = await globalQuery(`SELECT COUNT(*) AS n FROM scim_users s JOIN accounts a ON a.id = s.account_id ${where}`, params);
  const rows = await globalQuery(`SELECT a.id, a.email, a.display_name, a.disabled, a.created_at, s.external_id, s.user_name, s.updated_at
    FROM scim_users s JOIN accounts a ON a.id = s.account_id ${where} ORDER BY a.created_at, a.id LIMIT ? OFFSET ?`, [...params, count, start - 1]);
  return listBody(rows.map(userResource), Number(n), start);
}

// ── Groups ──
async function groupRow(id) {
  const [g] = await globalQuery('SELECT * FROM scim_groups WHERE id = ?', [String(id)]);
  return g || null;
}
async function groupResource(g) {
  const members = await globalQuery('SELECT m.account_id, a.display_name FROM scim_group_members m JOIN accounts a ON a.id = m.account_id WHERE m.group_id = ? ORDER BY a.display_name', [g.id]);
  return {
    schemas: [SCHEMA.group], id: g.id, displayName: g.display_name, ...(g.external_id ? { externalId: g.external_id } : {}),
    members: members.map(m => ({ value: m.account_id, display: m.display_name, $ref: `${base()}/Users/${m.account_id}` })),
    meta: { resourceType: 'Group', created: iso(g.created_at), lastModified: iso(g.updated_at || g.created_at), location: `${base()}/Groups/${g.id}` },
  };
}
const memberIds = list => [...new Set((Array.isArray(list) ? list : []).map(m => String(m?.value || '')).filter(Boolean))];
async function setMembers(groupId, ids, { add = [], remove = [] } = {}) {
  const before = (await globalQuery('SELECT account_id FROM scim_group_members WHERE group_id = ?', [groupId])).map(r => r.account_id);
  let after = ids ? ids : before;
  after = [...new Set([...after, ...add])].filter(id => !remove.includes(id));
  // Only accounts SCIM knows
  const known = after.length ? new Set((await globalQuery('SELECT account_id FROM scim_users WHERE account_id IN (?)', [after])).map(r => r.account_id)) : new Set();
  const unknown = after.filter(id => !known.has(id));
  if (unknown.length) throw new ScimError(400, `Membre inconnu : ${unknown[0]}`, 'invalidValue');
  const gone = before.filter(id => !after.includes(id)), added = after.filter(id => !before.includes(id));
  if (gone.length) await globalQuery('DELETE FROM scim_group_members WHERE group_id = ? AND account_id IN (?)', [groupId, gone]);
  for (const id of added) await globalQuery('INSERT IGNORE INTO scim_group_members (group_id, account_id) VALUES (?, ?)', [groupId, id]);
  await globalQuery('UPDATE scim_groups SET updated_at = NOW() WHERE id = ?', [groupId]);
  for (const id of [...gone, ...added]) await syncMemberships(id);
  if (added.length || gone.length) await audit('scim_group_members', { group: groupId, added, removed: gone });
}

async function createGroup(body) {
  const name = String(body?.displayName || '').trim().slice(0, 200);
  if (!name) throw new ScimError(400, 'displayName attendu', 'invalidValue');
  const [dup] = await globalQuery('SELECT id FROM scim_groups WHERE display_name = ?', [name]);
  if (dup) throw new ScimError(409, 'Un groupe porte déjà ce nom', 'uniqueness');
  const id = crypto.randomUUID();
  await globalQuery('INSERT INTO scim_groups (id, display_name, external_id, updated_at) VALUES (?, ?, ?, NOW())', [id, name, body?.externalId ? String(body.externalId).slice(0, 255) : null]);
  await audit('scim_group_create', { group: id, name });
  await setMembers(id, memberIds(body?.members));
  return groupResource(await groupRow(id));
}
async function replaceGroup(id, body) {
  const g = await groupRow(id);
  if (!g) throw new ScimError(404, 'Groupe introuvable');
  const name = String(body?.displayName || g.display_name).trim().slice(0, 200);
  await globalQuery('UPDATE scim_groups SET display_name = ?, external_id = ?, updated_at = NOW() WHERE id = ?', [name, body?.externalId !== undefined ? String(body.externalId).slice(0, 255) : g.external_id, id]);
  // A rename changes which mapping applies: every member is recomputed
  await setMembers(id, memberIds(body?.members));
  if (name !== g.display_name) for (const r of await globalQuery('SELECT account_id FROM scim_group_members WHERE group_id = ?', [id])) await syncMemberships(r.account_id);
  return groupResource(await groupRow(id));
}
async function patchGroup(id, body) {
  const g = await groupRow(id);
  if (!g) throw new ScimError(404, 'Groupe introuvable');
  const ops = Array.isArray(body?.Operations) ? body.Operations : null;
  if (!ops) throw new ScimError(400, 'Operations attendues', 'invalidSyntax');
  for (const op of ops) {
    const kind = String(op?.op || '').toLowerCase();
    const p = String(op?.path || '');
    const filtered = /^members\[value eq "([^"]+)"\]$/i.exec(p);
    if (/^displayname$/i.test(p) || (!p && op?.value?.displayName)) {
      const name = String(p ? op.value : op.value.displayName).trim().slice(0, 200);
      await globalQuery('UPDATE scim_groups SET display_name = ?, updated_at = NOW() WHERE id = ?', [name, id]);
      for (const r of await globalQuery('SELECT account_id FROM scim_group_members WHERE group_id = ?', [id])) await syncMemberships(r.account_id);
    } else if (kind === 'add' && /^members$/i.test(p)) await setMembers(id, null, { add: memberIds(op.value) });
    else if (kind === 'replace' && /^members$/i.test(p)) await setMembers(id, memberIds(op.value));
    else if (kind === 'remove' && filtered) await setMembers(id, null, { remove: [filtered[1]] });
    else if (kind === 'remove' && /^members$/i.test(p)) await setMembers(id, op.value ? null : [], { remove: memberIds(op.value) });
    else if (/^externalid$/i.test(p)) await globalQuery('UPDATE scim_groups SET external_id = ? WHERE id = ?', [op.value ? String(op.value).slice(0, 255) : null, id]);
    else throw new ScimError(400, `Opération non prise en charge sur un groupe : ${op?.op} ${p}`, 'invalidPath');
  }
  return groupResource(await groupRow(id));
}
async function deleteGroup(id) {
  const g = await groupRow(id);
  if (!g) throw new ScimError(404, 'Groupe introuvable');
  const members = (await globalQuery('SELECT account_id FROM scim_group_members WHERE group_id = ?', [id])).map(r => r.account_id);
  await globalQuery('DELETE FROM scim_group_members WHERE group_id = ?', [id]);
  await globalQuery('DELETE FROM scim_groups WHERE id = ?', [id]);
  for (const a of members) await syncMemberships(a);
  await audit('scim_group_delete', { group: id, name: g.display_name });
}
async function listGroups(q) {
  const f = parseFilter(q.filter, { displayname: 'display_name', externalid: 'external_id' });
  const { start, count } = paging(q);
  const where = f ? `WHERE ${f.column} = ?` : '';
  const params = f ? [f.value] : [];
  const [{ n }] = await globalQuery(`SELECT COUNT(*) AS n FROM scim_groups ${where}`, params);
  const rows = await globalQuery(`SELECT * FROM scim_groups ${where} ORDER BY display_name LIMIT ? OFFSET ?`, [...params, count, start - 1]);
  const out = [];
  for (const g of rows) out.push(q.excludedAttributes === 'members' ? { schemas: [SCHEMA.group], id: g.id, displayName: g.display_name } : await groupResource(g));
  return listBody(out, Number(n), start);
}

// ── Memberships: the spaces and roles a person's groups give ──
async function desiredFor(accountId) {
  const { mappings } = await load();
  const groups = (await globalQuery('SELECT g.display_name FROM scim_group_members m JOIN scim_groups g ON g.id = m.group_id WHERE m.account_id = ?', [accountId])).map(r => r.display_name);
  const out = new Map(); // guildId → role (founder wins)
  for (const m of mappings) {
    if (!groups.includes(m.group)) continue;
    if (out.get(m.guildId) !== 'fondateur') out.set(m.guildId, m.role);
  }
  return out;
}
async function syncMemberships(accountId) {
  const { getTenantDb } = require('./tenantDb');
  const [acct] = await globalQuery('SELECT display_name, disabled FROM accounts WHERE id = ?', [accountId]);
  const desired = acct && !Number(acct.disabled) && (await globalQuery('SELECT 1 AS x FROM scim_users WHERE account_id = ?', [accountId])).length ? await desiredFor(accountId) : new Map();
  const { mappings } = await load();
  const spaces = new Set([...mappings.map(m => m.guildId), ...desired.keys()]);
  for (const gid of spaces) {
    const db = getTenantDb(gid);
    const [row] = await db('SELECT role, approved_by FROM dashboard_users WHERE user_id = ?', [accountId]).catch(() => []);
    const want = desired.get(gid);
    if (want) {
      if (!row) {
        await db("INSERT INTO dashboard_users (user_id, username, avatar, role, discord_has_role, approved_by, approved_at) VALUES (?, ?, NULL, ?, 0, 'scim', NOW())", [accountId, String(acct.display_name).slice(0, 100), want]);
        await audit('scim_member_add', { account: accountId, guild: gid, role: want });
      } else if (row.approved_by === 'scim' && row.role !== want) {
        await db('UPDATE dashboard_users SET role = ? WHERE user_id = ?', [want, accountId]);
        await audit('scim_member_role', { account: accountId, guild: gid, role: want });
      }
    } else if (row && row.approved_by === 'scim') {
      // What SCIM gave, SCIM takes back; a membership added by hand stays
      await db("DELETE FROM dashboard_users WHERE user_id = ? AND approved_by = 'scim'", [accountId]);
      await audit('scim_member_remove', { account: accountId, guild: gid });
    }
  }
}
async function resyncAll() {
  for (const r of await globalQuery('SELECT account_id FROM scim_users')) await syncMemberships(r.account_id);
}

// ── Discovery ──
const serviceProviderConfig = () => ({
  schemas: ['urn:ietf:params:scim:schemas:core:2.0:ServiceProviderConfig'],
  documentationUri: 'https://docs.bot.daryu.xyz/guide/instance#provisionnement-scim-2-0',
  patch: { supported: true }, bulk: { supported: false, maxOperations: 0, maxPayloadSize: 0 },
  filter: { supported: true, maxResults: MAX_PAGE }, changePassword: { supported: false }, sort: { supported: false }, etag: { supported: false },
  authenticationSchemes: [{ type: 'oauthbearertoken', name: 'Jeton', description: 'Jeton généré dans Instance → Connexion → SCIM 2.0', primary: true }],
  meta: { resourceType: 'ServiceProviderConfig', location: `${base()}/ServiceProviderConfig` },
});
const resourceTypes = () => [
  { schemas: ['urn:ietf:params:scim:schemas:core:2.0:ResourceType'], id: 'User', name: 'User', endpoint: '/Users', schema: SCHEMA.user, meta: { resourceType: 'ResourceType', location: `${base()}/ResourceTypes/User` } },
  { schemas: ['urn:ietf:params:scim:schemas:core:2.0:ResourceType'], id: 'Group', name: 'Group', endpoint: '/Groups', schema: SCHEMA.group, meta: { resourceType: 'ResourceType', location: `${base()}/ResourceTypes/Group` } },
];
const schemas = () => [
  { id: SCHEMA.user, name: 'User', attributes: ['userName', 'displayName', 'name', 'emails', 'active', 'externalId'].map(name => ({ name, type: name === 'active' ? 'boolean' : name === 'name' || name === 'emails' ? 'complex' : 'string', multiValued: name === 'emails', required: name === 'userName', mutability: 'readWrite', returned: 'default', uniqueness: name === 'userName' ? 'server' : 'none' })) },
  { id: SCHEMA.group, name: 'Group', attributes: [{ name: 'displayName', type: 'string', multiValued: false, required: true, mutability: 'readWrite', returned: 'default', uniqueness: 'server' }, { name: 'members', type: 'complex', multiValued: true, required: false, mutability: 'readWrite', returned: 'default', uniqueness: 'none' }] },
];

module.exports = {
  KEY, ROLES, SCHEMA, ScimError, errorBody, load, publicSettings, save, newToken, authorized,
  createUser, replaceUser, patchUser, deleteUser, listUsers, userRow, userResource,
  createGroup, replaceGroup, patchGroup, deleteGroup, listGroups, groupRow, groupResource,
  syncMemberships, resyncAll, serviceProviderConfig, resourceTypes, schemas,
};

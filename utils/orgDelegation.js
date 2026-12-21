// Delegated administrator on the client side (v12, ROADMAP 3.5, conception/v12.md §3.25).
// The staff marks a contact of an organisation as its administrator (Profiles → Organisation,
// founders and « Paramètres »). In the member space, « Mon organisation », that person manages the
// contacts of their organisation and of its sub-organisations: adds a colleague by e-mail, marks or
// unmarks a manager (who reads the organisation's tickets when it is set to « its managers »),
// takes someone out of the organisation. Never: another administrator, themselves, a contact of
// another organisation, the organisation's settings. Every change is in the space's journal.
// A contact added this way, and the administrator themselves, may sign in to the member space by
// e-mail, even when the space does not open e-mail sign-in to everyone (utils/memberPortal.js memberGuilds).
const { EMAIL_RE, ownerIdFor } = require('./emailTickets');

const MAX_CONTACTS = 500;

// The organisations this member administers (with their sub-organisations), and their own contact ids
async function adminScope(db, ids) {
  const rows = await db(`SELECT DISTINCT c.id AS contact_id, c.organization_id FROM contact_identities ci JOIN contacts c ON c.id = ci.contact_id
    WHERE ci.value IN (?) AND c.org_admin = 1 AND c.organization_id IS NOT NULL`, [ids]).catch(() => []);
  const orgs = new Set();
  for (const r of rows) {
    orgs.add(Number(r.organization_id));
    for (const s of await db('SELECT id FROM organizations WHERE parent_id = ?', [r.organization_id]).catch(() => [])) orgs.add(Number(s.id));
  }
  const self = (await db('SELECT DISTINCT contact_id FROM contact_identities WHERE value IN (?)', [ids]).catch(() => [])).map(r => Number(r.contact_id));
  return { orgs: [...orgs], self };
}

async function listContacts(db, orgIds) {
  if (!orgIds.length) return [];
  const rows = await db(`SELECT c.id, c.display_name, c.email, c.organization_id, c.org_portal_manager, c.org_admin, c.org_added_by, c.org_added_at,
      (SELECT COUNT(*) FROM contact_identities ci JOIN tickets t ON t.owner_id = ci.value WHERE ci.contact_id = c.id AND t.status = 'open' AND t.deleted_at IS NULL) AS open,
      (SELECT MAX(COALESCE(t.last_message_at, t.created_at)) FROM contact_identities ci JOIN tickets t ON t.owner_id = ci.value WHERE ci.contact_id = c.id AND t.deleted_at IS NULL) AS last_at
    FROM contacts c WHERE c.organization_id IN (?) ORDER BY c.display_name LIMIT ${MAX_CONTACTS}`, [orgIds]);
  return rows.map(r => ({
    id: r.id, name: r.display_name, email: r.email || null, organizationId: r.organization_id,
    manager: !!Number(r.org_portal_manager), admin: !!Number(r.org_admin), added: !!r.org_added_by,
    open: Number(r.open) || 0, lastAt: r.last_at || null,
  }));
}

// { email, name } → { contact } | { error, status }: a new contact, or one without an organisation
async function addContact(db, orgId, input, byContactId) {
  const email = String(input?.email || '').trim().toLowerCase();
  const name = String(input?.name || '').trim().slice(0, 100);
  if (!EMAIL_RE.test(email) || email.length > 254) return { status: 400, error: 'badEmail' };
  const [{ n }] = await db('SELECT COUNT(*) AS n FROM contacts WHERE organization_id = ?', [orgId]);
  if (Number(n) >= MAX_CONTACTS) return { status: 409, error: 'tooMany' };
  const value = ownerIdFor(email);
  const [known] = await db(`SELECT c.id, c.organization_id FROM contacts c WHERE c.id = (SELECT contact_id FROM contact_identities WHERE value = ?)
    OR c.email = ? ORDER BY c.id LIMIT 1`, [value, email]);
  let id;
  if (known) {
    if (known.organization_id && Number(known.organization_id) !== Number(orgId)) return { status: 409, error: 'elsewhere' };
    if (Number(known.organization_id) === Number(orgId)) return { status: 409, error: 'already' };
    id = known.id;
    await db('UPDATE contacts SET organization_id = ?, org_manual = 1, org_added_by = ?, org_added_at = NOW(), email = COALESCE(email, ?) WHERE id = ?', [orgId, byContactId, email, id]);
  } else {
    const r = await db('INSERT INTO contacts (display_name, email, seed, organization_id, org_manual, org_added_by, org_added_at) VALUES (?, ?, ?, ?, 1, ?, NOW())',
      [name || email, email, value, orgId, byContactId]);
    id = r.insertId;
    await db("INSERT IGNORE INTO contact_identities (value, contact_id, kind, label) VALUES (?, ?, 'email', ?)", [value, id, email]);
    await db('INSERT INTO email_contacts (owner_id, address, name) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE name = COALESCE(name, VALUES(name))', [value, email, name || null]).catch(() => null);
  }
  await require('./organizations').refreshOpenTickets(db, { contactId: id }).catch(() => null);
  // Their spaces in the member space are computed again at the next page
  await require('./redis').getRedis().del(`memberguilds:${require('./webRequesters').webOwnerIdFor(email)}`).catch(() => null);
  return { contact: (await listContacts(db, [orgId])).find(c => c.id === Number(id)) };
}

// The contact, when this administrator may change it: in scope, not themselves, not an administrator
async function editable(db, scope, contactId) {
  const [c] = await db('SELECT id, display_name, email, organization_id, org_admin FROM contacts WHERE id = ?', [Number(contactId)]);
  if (!c || !scope.orgs.includes(Number(c.organization_id))) return { status: 404, error: 'contactNotFound' };
  if (scope.self.includes(Number(c.id))) return { status: 403, error: 'notYourself' };
  if (Number(c.org_admin)) return { status: 403, error: 'notAdmin' };
  return { contact: c };
}

async function setManager(db, contactId, on) {
  await db('UPDATE contacts SET org_portal_manager = ? WHERE id = ?', [on ? 1 : 0, contactId]);
}

// Out of the organisation (placed by hand: the e-mail domain does not bring them back)
async function removeContact(db, contact) {
  await db('UPDATE contacts SET organization_id = NULL, org_manual = 1, org_portal_manager = 0, org_added_by = NULL, org_added_at = NULL WHERE id = ?', [contact.id]);
  await require('./organizations').refreshOpenTickets(db, { contactId: contact.id }).catch(() => null);
  if (contact.email) await require('./redis').getRedis().del(`memberguilds:${require('./webRequesters').webOwnerIdFor(contact.email)}`).catch(() => null);
}

// May this e-mail member use the space although e-mail sign-in is not open to everyone? (added by
// their organisation's administrator, or that administrator)
async function addedByOrg(db, ids) {
  const [r] = await db(`SELECT 1 FROM contact_identities ci JOIN contacts c ON c.id = ci.contact_id
    WHERE ci.value IN (?) AND (c.org_added_by IS NOT NULL OR c.org_admin = 1) AND c.organization_id IS NOT NULL LIMIT 1`, [ids]).catch(() => []);
  return !!r;
}

// Staff side (web/routes/profiles.js)
async function setAdmin(db, contactId, on) {
  await db('UPDATE contacts SET org_admin = ? WHERE id = ?', [on ? 1 : 0, contactId]);
  const [c] = await db('SELECT email FROM contacts WHERE id = ?', [contactId]);
  if (c?.email) await require('./redis').getRedis().del(`memberguilds:${require('./webRequesters').webOwnerIdFor(c.email)}`).catch(() => null);
}

module.exports = { MAX_CONTACTS, adminScope, listContacts, addContact, editable, setManager, removeContact, addedByOrg, setAdmin };

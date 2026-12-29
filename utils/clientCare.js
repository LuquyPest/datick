// v20.1 (conception/v20-portail.md): what waits for someone among the contacts and the organisations,
// and what the page of an organisation says at a glance. Nothing is changed here but the pairs of
// cards set apart (« these are two people »).
//   vis     visibilityFilter(…, 't.visibility_grade_id'): the tickets this person may see
//   manage  they manage the settings: every contact, and the organisations; the others only read the
//           contacts of the tickets they see, as in the directory (utils/contacts.js)
const { PUBLIC_DOMAINS } = require('./organizations');

const MAX_GROUPS = 50, MAX_SAME = 5, MAX_ROWS = 100;
const rows = (db, sql, params) => db(sql, params).catch(() => []);
const SEEN = vis => ({ sql: `EXISTS (SELECT 1 FROM contact_identities vci JOIN tickets t ON t.owner_id = vci.value WHERE vci.contact_id = c.id AND ${vis.sql})`, params: vis.params });

// ── Contacts written down twice ──
// The same address on two cards, or the same full name (a first name alone says nothing)
async function cardsOf(db, ids, { vis, manage }) {
  if (!ids.length) return new Map();
  const seen = SEEN(vis);
  const list = await db(`SELECT c.id, c.display_name, c.email, c.organization_id, c.created_at, (c.notes IS NOT NULL AND c.notes <> '') AS has_notes, o.name AS org_name,
      COALESCE((SELECT ci.value FROM contact_identities ci WHERE ci.contact_id = c.id AND ci.value = c.seed), (SELECT MIN(ci.value) FROM contact_identities ci WHERE ci.contact_id = c.id)) AS member_id,
      (SELECT GROUP_CONCAT(DISTINCT ci.kind ORDER BY ci.kind) FROM contact_identities ci WHERE ci.contact_id = c.id) AS kinds
    FROM contacts c LEFT JOIN organizations o ON o.id = c.organization_id WHERE c.id IN (?) ${manage ? '' : `AND ${seen.sql}`}`, [ids, ...(manage ? [] : seen.params)]);
  if (!list.length) return new Map();
  const counts = await db(`SELECT ci.contact_id, COUNT(*) AS n, SUM(t.status = 'open') AS open, MAX(COALESCE(t.last_message_at, t.created_at)) AS last_at
    FROM contact_identities ci JOIN tickets t ON t.owner_id = ci.value WHERE ci.contact_id IN (?) AND ${vis.sql} GROUP BY ci.contact_id`, [list.map(c => c.id), ...vis.params]);
  return new Map(list.filter(c => c.member_id).map(c => {
    const n = counts.find(x => x.contact_id === c.id);
    return [Number(c.id), { id: c.id, memberId: c.member_id, name: c.display_name, email: c.email || null, kinds: String(c.kinds || '').split(',').filter(Boolean), organizationId: c.organization_id || null, organization: c.org_name || null,
      createdAt: c.created_at, notes: !!Number(c.has_notes), tickets: Number(n?.n) || 0, open: Number(n?.open) || 0, lastAt: n?.last_at || null }];
  }));
}
const pairKey = (a, b) => (a < b ? `${a}-${b}` : `${b}-${a}`);
async function duplicates(db, ctx, { contactId = null } = {}) {
  let mails, names;
  const ADDRESSES = `SELECT LOWER(c.email) AS k, c.id FROM contacts c WHERE c.email LIKE '%@%'
    UNION SELECT LOWER(ci.label), ci.contact_id FROM contact_identities ci WHERE ci.kind IN ('email', 'web') AND ci.label LIKE '%@%'`;
  const FULL = "c.display_name LIKE '_% _%' AND c.display_name NOT LIKE '%@%'";
  if (contactId) { // one card: the others that look like it
    mails = await rows(db, `SELECT x.k, GROUP_CONCAT(DISTINCT x.id ORDER BY x.id) AS ids FROM (${ADDRESSES}) x
      WHERE x.k IN (SELECT y.k FROM (${ADDRESSES}) y WHERE y.id = ?) GROUP BY x.k HAVING COUNT(DISTINCT x.id) > 1`, [contactId]);
    names = await rows(db, `SELECT GROUP_CONCAT(c.id ORDER BY c.id) AS ids FROM contacts c WHERE ${FULL} AND c.display_name = (SELECT d.display_name FROM contacts d WHERE d.id = ?) HAVING COUNT(*) BETWEEN 2 AND ${MAX_SAME}`, [contactId]);
  } else {
    mails = await rows(db, `SELECT x.k, GROUP_CONCAT(DISTINCT x.id ORDER BY x.id) AS ids FROM (${ADDRESSES}) x GROUP BY x.k HAVING COUNT(DISTINCT x.id) > 1 LIMIT ${MAX_GROUPS}`);
    names = await rows(db, `SELECT GROUP_CONCAT(c.id ORDER BY c.id) AS ids FROM contacts c WHERE ${FULL} GROUP BY c.display_name HAVING COUNT(*) BETWEEN 2 AND ${MAX_SAME} LIMIT ${MAX_GROUPS}`);
  }
  const pairs = new Map();
  for (const [list, why] of [[mails, 'email'], [names, 'name']]) {
    for (const g of list) {
      const ids = String(g.ids || '').split(',').map(Number).filter(Boolean).slice(0, MAX_SAME);
      for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) if (!pairs.has(pairKey(ids[i], ids[j]))) pairs.set(pairKey(ids[i], ids[j]), { a: ids[i], b: ids[j], why });
    }
  }
  let list = [...pairs.values()];
  if (contactId) list = list.filter(p => p.a === Number(contactId) || p.b === Number(contactId));
  if (!list.length) return [];
  const apart = new Set((await rows(db, 'SELECT contact_a, contact_b FROM contact_not_duplicates')).map(r => pairKey(r.contact_a, r.contact_b)));
  list = list.filter(p => !apart.has(pairKey(p.a, p.b)));
  const cards = await cardsOf(db, [...new Set(list.flatMap(p => [p.a, p.b]))], ctx);
  // The same name in two different organisations: two people, most of the time
  return list.map(p => ({ why: p.why, a: cards.get(p.a), b: cards.get(p.b) }))
    .filter(p => p.a && p.b && (p.why === 'email' || !p.a.organizationId || !p.b.organizationId || p.a.organizationId === p.b.organizationId));
}
async function setApart(db, a, b, by, ctx) {
  const [x, y] = [Number(a), Number(b)].sort((m, n) => m - n);
  if (!(x > 0) || !(y > 0) || x === y || (await cardsOf(db, [x, y], ctx)).size !== 2) return { error: 'Contact introuvable', status: 404 };
  await db('INSERT INTO contact_not_duplicates (contact_a, contact_b, by_id, by_tag) VALUES (?, ?, ?, ?) ON DUPLICATE KEY UPDATE by_id = VALUES(by_id), by_tag = VALUES(by_tag)', [x, y, by?.id || null, by?.tag || null]);
  return { ok: true, a: x, b: y };
}
async function bringBack(db, a, b, ctx) {
  const [x, y] = [Number(a), Number(b)].sort((m, n) => m - n);
  if ((await cardsOf(db, [x, y], ctx)).size !== 2) return { error: 'Contact introuvable', status: 404 };
  await db('DELETE FROM contact_not_duplicates WHERE contact_a = ? AND contact_b = ?', [x, y]);
  return { ok: true, a: x, b: y };
}
async function apartList(db, ctx) {
  const list = await rows(db, 'SELECT contact_a, contact_b, by_tag, created_at FROM contact_not_duplicates ORDER BY created_at DESC LIMIT 50');
  const cards = await cardsOf(db, [...new Set(list.flatMap(r => [r.contact_a, r.contact_b]))], ctx);
  return list.map(r => ({ a: cards.get(r.contact_a), b: cards.get(r.contact_b), by: r.by_tag, at: r.created_at })).filter(r => r.a && r.b)
    .map(r => ({ ...r, a: { id: r.a.id, memberId: r.a.memberId, name: r.a.name }, b: { id: r.b.id, memberId: r.b.memberId, name: r.b.name } }));
}

// ── Organisations ──
// People of one company without an organisation: their domain could gather them. Never a public mailbox.
async function looseDomains(db) {
  const pub = [...PUBLIC_DOMAINS];
  return (await rows(db, `SELECT LOWER(SUBSTRING_INDEX(c.email, '@', -1)) AS domain, COUNT(*) AS n, MIN(c.display_name) AS example FROM contacts c
    WHERE c.organization_id IS NULL AND c.org_manual = 0 AND c.email LIKE '%@%' AND LOWER(SUBSTRING_INDEX(c.email, '@', -1)) NOT IN (?)
      AND LOWER(SUBSTRING_INDEX(c.email, '@', -1)) NOT IN (SELECT domain FROM organization_domains)
    GROUP BY domain HAVING n > 1 ORDER BY n DESC, domain LIMIT ${MAX_GROUPS}`, [pub])).map(r => ({ domain: r.domain, contacts: Number(r.n), example: r.example }));
}
// What to watch in the contracts: consumed past its threshold, or its end near and no renewal
async function contractsToWatch(db) {
  const C = require('./contracts'), today = C.ymd(new Date());
  const list = await rows(db, `SELECT c.id, c.organization_id, c.name, c.alert_percent, c.alert_days, c.ends_on, c.auto_renew, c.kind, c.quota, c.starts_on, o.name AS org, EXISTS (SELECT 1 FROM contracts n WHERE n.renewal_of = c.id) AS renewed FROM contracts c JOIN organizations o ON o.id = c.organization_id
    WHERE c.starts_on <= ? AND (c.ends_on IS NULL OR c.ends_on >= ?) ORDER BY o.name LIMIT 500`, [today, today]);
  const out = [];
  for (const c of list) {
    const quota = c.kind === 'unlimited' ? null : Number(c.quota) || null, limit = Number(c.alert_percent ?? 80);
    const percent = quota && limit ? Math.round(100 * await C.usage(db, c) / quota) : null;
    const end = C.ymd(c.ends_on), days = end ? Math.round((new Date(`${end}T00:00:00`) - new Date(`${today}T00:00:00`)) / 864e5) : null;
    const ending = days !== null && !Number(c.auto_renew) && !Number(c.renewed) && Number(c.alert_days) > 0 && days <= Number(c.alert_days);
    if ((percent !== null && percent >= limit) || ending) out.push({ id: c.id, organizationId: c.organization_id, organization: c.org, name: c.name, percent: percent !== null && percent >= limit ? percent : null, days: ending ? days : null, endsOn: end });
  }
  return out.slice(0, MAX_ROWS);
}
async function organizationsToWatch(db) {
  const orgs = await rows(db, `SELECT o.id, o.name, o.manager_id, o.portal_visibility, (SELECT COUNT(*) FROM contacts c WHERE c.organization_id = o.id) AS contacts,
      (SELECT COUNT(*) FROM contacts c WHERE c.organization_id = o.id AND c.org_portal_manager = 1) AS managers,
      (SELECT COUNT(*) FROM tickets t WHERE t.organization_id = o.id AND t.status = 'open' AND t.deleted_at IS NULL) AS open,
      (SELECT COUNT(*) FROM organization_domains d WHERE d.organization_id = o.id) AS domains,
      (SELECT COUNT(*) FROM dashboard_users u WHERE u.user_id = o.manager_id AND u.role IN ('support', 'fondateur')) AS there
    FROM organizations o ORDER BY open DESC, o.name`);
  const line = o => ({ id: o.id, name: o.name, contacts: Number(o.contacts), open: Number(o.open) });
  return {
    // « gone »: the person in charge is no longer in the team
    unmanaged: orgs.filter(o => !Number(o.there)).map(o => ({ ...line(o), gone: !!o.manager_id })),
    unread: orgs.filter(o => o.portal_visibility === 'manager' && !Number(o.managers)).map(line),
    empty: orgs.filter(o => !Number(o.contacts) && !Number(o.domains)).map(line),
  };
}

async function overview(db, ctx) {
  const seen = SEEN(ctx.vis);
  const [[c], dup, apart] = await Promise.all([
    db(`SELECT COUNT(*) AS n, SUM(c.organization_id IS NULL) AS loose FROM contacts c ${ctx.manage ? '' : `WHERE ${seen.sql}`}`, ctx.manage ? [] : seen.params),
    duplicates(db, ctx), apartList(db, ctx)]);
  const [o] = await db('SELECT COUNT(*) AS n FROM organizations');
  const [t] = await db(`SELECT COUNT(*) AS n, SUM(t.organization_id IS NOT NULL) AS org FROM tickets t WHERE t.status = 'open' AND ${ctx.vis.sql}`, ctx.vis.params);
  const out = { figures: { contacts: Number(c.n), loose: Number(c.loose) || 0, organizations: Number(o.n), open: Number(t.n) }, duplicates: dup.slice(0, MAX_ROWS), apart, organizations: null };
  if (!ctx.manage) return out;
  const { unmanaged, unread, empty } = await organizationsToWatch(db);
  return { ...out, organizations: { unmanaged: unmanaged.slice(0, MAX_ROWS), unread: unread.slice(0, MAX_ROWS), empty: empty.slice(0, MAX_ROWS), domains: await looseDomains(db), contracts: await contractsToWatch(db) } };
}

// What was done lately on the contacts and the organisations, with the name of the organisation
const ACTIONS = ['contact_add', 'contact_merge', 'contact_detach', 'contact_not_duplicate', 'contact_organization', 'contact_portal_manager', 'contact_org_admin', 'org_contact_add', 'org_contact_remove', 'org_contact_manager',
  'organization_save', 'organization_delete', 'organization_import', 'organization_portal', 'portal_home', 'contract_save', 'contract_renew', 'contract_delete'];
async function recent(db, limit = 15) {
  const labels = require('./audit').ACTIONS;
  const list = await db('SELECT id, actor_tag, action, target_type, target_id, created_at FROM audit_log WHERE action IN (?) ORDER BY id DESC LIMIT ?', [ACTIONS, limit]);
  const of = type => list.filter(r => r.target_type === type).map(r => Number(r.target_id)).filter(Boolean);
  const [orgIds, contactIds] = [of('organization'), of('contact')];
  const orgs = orgIds.length ? await db('SELECT id, name FROM organizations WHERE id IN (?)', [orgIds]) : [];
  const people = contactIds.length ? await db('SELECT c.id, c.display_name AS name, (SELECT MIN(ci.value) FROM contact_identities ci WHERE ci.contact_id = c.id) AS value FROM contacts c WHERE c.id IN (?)', [contactIds]) : [];
  return list.map(r => {
    const o = r.target_type === 'organization' && orgs.find(x => x.id === Number(r.target_id)), p = r.target_type === 'contact' && people.find(x => x.id === Number(r.target_id));
    return { id: r.id, actor: r.actor_tag, action: r.action, label: labels[r.action]?.[0] || r.action, at: r.created_at, name: o?.name || p?.name || null,
      href: o ? `/organisations/${o.id}` : p?.value ? `/profils/${encodeURIComponent(p.value)}` : null };
  });
}

// ── The page of an organisation, at a glance: itself and its sub-organisations ──
async function organization(db, id, vis) {
  const [o] = await db('SELECT id, portal_visibility FROM organizations WHERE id = ?', [id]);
  if (!o) return null;
  const family = (await db('SELECT id FROM organizations WHERE id = ? OR parent_id = ?', [id, id])).map(r => r.id);
  const mine = `t.organization_id IN (?) AND t.merged_into IS NULL AND ${vis.sql}`, params = [family, ...vis.params];
  const [[n], [rating], open, people, contract] = await Promise.all([
    db(`SELECT SUM(t.status = 'open') AS open, SUM(t.status = 'open' AND ${require('./slaPolicies').OBJECTIVE_BREACHED_SQL}) AS late, SUM(t.created_at >= NOW() - INTERVAL 30 DAY) AS month,
        SUM(t.created_at >= NOW() - INTERVAL 60 DAY AND t.created_at < NOW() - INTERVAL 30 DAY) AS before_month,
        AVG(CASE WHEN t.closed_at >= NOW() - INTERVAL 90 DAY THEN TIMESTAMPDIFF(MINUTE, t.created_at, t.closed_at) END) AS minutes FROM tickets t WHERE ${mine}`, params),
    db(`SELECT ROUND(AVG(r.rating), 1) AS average, COUNT(*) AS n FROM ticket_ratings r JOIN tickets t ON t.id = r.ticket_id WHERE r.rated_at >= NOW() - INTERVAL 90 DAY AND ${mine}`, params),
    db(`SELECT t.id, t.subject, t.priority, t.owner_tag, t.created_at, t.last_message_at, t.resolved_at FROM tickets t WHERE t.status = 'open' AND ${mine} ORDER BY COALESCE(t.last_message_at, t.created_at) DESC LIMIT 5`, params),
    db(`SELECT c.id, c.display_name, c.email, c.org_portal_manager, c.org_admin, (SELECT MIN(ci.value) FROM contact_identities ci WHERE ci.contact_id = c.id) AS identity
      FROM contacts c WHERE c.organization_id = ? AND (c.org_portal_manager = 1 OR c.org_admin = 1) ORDER BY c.org_admin DESC, c.display_name LIMIT 10`, [id]),
    require('./contracts').activeFor(db, id),
  ]);
  return {
    figures: { open: Number(n.open) || 0, late: Number(n.late) || 0, month: Number(n.month) || 0, before: Number(n.before_month) || 0, hours: n.minutes == null ? null : Math.round(Number(n.minutes) / 6) / 10,
      rating: rating?.average != null ? Number(rating.average) : null, ratings: Number(rating?.n) || 0 },
    tickets: open.map(t => ({ id: t.id, subject: t.subject, priority: t.priority, by: t.owner_tag, createdAt: t.created_at, lastAt: t.last_message_at || t.created_at, resolved: !!t.resolved_at })),
    people: people.map(p => ({ id: p.id, name: p.display_name, email: p.email || null, identity: p.identity, manager: !!Number(p.org_portal_manager), admin: !!Number(p.org_admin) })),
    contract: contract && { id: contract.id, name: contract.name, kind: contract.kind, quota: contract.quota, used: contract.used, percent: contract.percent, endsOn: contract.endsOn, inherited: contract.organizationId !== Number(id) },
    unread: o.portal_visibility === 'manager' && !people.some(p => Number(p.org_portal_manager)),
  };
}

// How many people a list of domains would bring in, and take out, before it is saved
async function domainEffect(db, id, domains) {
  const list = [...new Set(String(domains || '').split(/[\s,;]+/).map(d => d.trim().toLowerCase().replace(/^@/, '')).filter(Boolean))].slice(0, 20);
  const D = "LOWER(SUBSTRING_INDEX(c.email, '@', -1))";
  const [[join], [leave]] = await Promise.all([
    list.length ? db(`SELECT COUNT(*) AS n, SUM(c.organization_id IS NOT NULL) AS moved FROM contacts c WHERE c.org_manual = 0 AND c.email LIKE '%@%' AND ${D} IN (?) AND (c.organization_id IS NULL OR c.organization_id <> ?)`, [list, id]) : [{ n: 0 }],
    db(`SELECT COUNT(*) AS n FROM contacts c WHERE c.org_manual = 0 AND c.organization_id = ? ${list.length ? `AND (c.email IS NULL OR ${D} NOT IN (?))` : ''}`, list.length ? [id, list] : [id])]);
  const taken = list.length ? await db('SELECT d.domain, o.name FROM organization_domains d JOIN organizations o ON o.id = d.organization_id WHERE d.domain IN (?) AND d.organization_id <> ?', [list, id]) : [];
  return { domains: list, join: Number(join?.n) || 0, moved: Number(join?.moved) || 0, leave: Number(leave?.n) || 0, publicOnes: list.filter(d => PUBLIC_DOMAINS.has(d)), taken: taken.map(t => ({ domain: t.domain, organization: t.name })) };
}

module.exports = { duplicates, setApart, bringBack, overview, recent, organization, domainEffect };

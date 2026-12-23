// v20.1: what a contact sees in the member space, and why — told to the team by the very functions
// the member space uses (utils/memberPortal.js, portalHome.js, orgDelegation.js), so that the answer
// cannot differ from the page. Numbers only: no title of a ticket, nothing the reader could not know.
const P = require('./memberPortal');

// The tickets a person finds depend on the way they come in: a Discord account shows those opened
// there, an e-mail address those written from it (by e-mail or on the web).
async function through(db, way, member) {
  const ids = P.memberIds(member);
  const own = await db(`SELECT t.id, t.status, t.merged_into, t.resolved_at, COALESCE((SELECT ts.kind FROM ticket_stages ts WHERE CONCAT('s_', ts.id) = t.stage), t.stage) AS stage
    FROM tickets t WHERE (t.owner_id IN (?) OR t.id IN (SELECT ticket_id FROM ticket_participants WHERE user_id IN (?))) AND t.deleted_at IS NULL ORDER BY t.id DESC LIMIT 200`, [ids, ids]);
  const list = await require('./memberTodo').withTodo(db, own);
  const scope = await P.orgScope(db, ids);
  const [org] = scope.length ? await db('SELECT COUNT(*) AS n FROM tickets t WHERE t.organization_id IN (?) AND t.visibility_grade_id IS NULL AND t.deleted_at IS NULL AND t.owner_id NOT IN (?)', [scope, ids]) : [{ n: 0 }];
  const { orgs: admin } = await require('./orgDelegation').adminScope(db, ids);
  const orgIds = await require('./portalHome').orgIdsOf(db, ids);
  const homes = await db('SELECT organization_id FROM portal_homes WHERE enabled = 1 AND organization_id IN (?)', [[...orgIds, 0]]);
  const home = [...orgIds, 0].find(id => homes.some(h => Number(h.organization_id) === id));
  return { ...way, open: list.filter(t => t.status === 'open').length, tickets: list.length, reply: list.filter(t => t.todo === 'reply').length, confirm: list.filter(t => t.todo === 'confirm').length,
    orgTickets: Number(org.n), readsOrg: scope.length > 0, admin: admin.length > 0, home: home === undefined ? 'list' : home === 0 ? 'space' : home === orgIds[0] ? 'organization' : 'parent' };
}

// card: utils/contacts.js resolve()
async function viewOf(db, card) {
  const [cfg] = await db('SELECT member_portal_enabled, portal_email_open FROM guild_config WHERE id = 1');
  const portal = await P.portalEnabled(db), emailOpen = Number(cfg?.portal_email_open) === 1;
  const { config } = require('./config');
  const discordOn = !!(config.clientId && config.dashboard?.discordClientSecret), mailOn = !!(await require('./instanceMail').mailSettings().catch(() => null))?.enabled;
  const ways = [];
  for (const i of card.identities.filter(x => x.kind === 'discord').slice(0, 5)) ways.push(await through(db, { way: 'discord', label: i.label || i.value, signIn: discordOn ? null : 'discordOff', opens: 'onServer' }, { id: i.value }));
  const addresses = [...new Set([card.contact?.email, ...card.identities.filter(x => ['email', 'web'].includes(x.kind)).map(x => x.label)].map(x => String(x || '').trim().toLowerCase()).filter(x => x.includes('@')))].slice(0, 5);
  for (const email of addresses) {
    const member = { id: require('./webRequesters').webOwnerIdFor(email), email };
    const sso = await require('./orgSso').requiredFor(email, 'members').catch(() => null);
    const invited = await require('./orgDelegation').addedByOrg(db, P.memberIds(member));
    ways.push(await through(db, { way: 'email', label: email, signIn: sso ? 'sso' : mailOn ? null : 'mailOff', opens: emailOpen ? 'emailOpen' : invited ? 'invited' : null }, member));
  }
  const blocked = card.identities.length ? await Promise.all(card.identities.map(i => require('./guildScan').isBlacklistedIn(db, i.value))) : [];
  const [org] = card.contact ? await db('SELECT o.id, o.name, o.portal_visibility FROM contacts c JOIN organizations o ON o.id = c.organization_id WHERE c.id = ?', [card.contact.id]) : [];
  return { portal, blocked: blocked.some(Boolean), organization: org ? { id: org.id, name: org.name, visibility: org.portal_visibility || 'none' } : null, ways };
}

// ── The settings of the member space, at a glance (Réglages → Espace client) ──
async function overview(db) {
  const [cfg] = await db('SELECT member_portal_enabled, portal_email_open, portal_color, portal_logo, portal_terms_text, portal_terms_url, portal_privacy_text, portal_privacy_url FROM guild_config WHERE id = 1');
  const { config } = require('./config');
  const pages = await db('SELECT h.organization_id, h.enabled, h.updated_at, h.updated_by, o.name FROM portal_homes h LEFT JOIN organizations o ON o.id = h.organization_id ORDER BY h.organization_id');
  const orgs = await db(`SELECT o.id, o.name, o.portal_visibility, (SELECT COUNT(*) FROM contacts c WHERE c.organization_id = o.id AND c.org_portal_manager = 1) AS managers,
      (SELECT COUNT(*) FROM contacts c WHERE c.organization_id = o.id AND c.org_admin = 1) AS admins,
      EXISTS (SELECT 1 FROM organization_portal p WHERE p.organization_id = o.id AND COALESCE(p.name, p.logo, p.favicon, p.color, p.welcome, p.links, p.terms_text, p.terms_url, p.privacy_text, p.privacy_url) IS NOT NULL) AS branded
    FROM organizations o ORDER BY o.name`);
  const page = id => { const p = pages.find(x => Number(x.organization_id) === id); return p ? { online: !!Number(p.enabled), at: p.updated_at, by: p.updated_by } : null; };
  return {
    enabled: await P.portalEnabled(db), url: P.portalUrl(), emailOpen: Number(cfg?.portal_email_open) === 1,
    discord: !!(config.clientId && config.dashboard?.discordClientSecret), mail: !!(await require('./instanceMail').mailSettings().catch(() => null))?.enabled,
    color: cfg?.portal_color || null, logo: !!cfg?.portal_logo, legal: !!(cfg?.portal_terms_text || cfg?.portal_terms_url || cfg?.portal_privacy_text || cfg?.portal_privacy_url), home: page(0),
    organizations: orgs.map(o => ({ id: o.id, name: o.name, visibility: o.portal_visibility || 'none', managers: Number(o.managers), admins: Number(o.admins), branded: !!Number(o.branded), home: page(o.id) }))
      .filter(o => o.visibility !== 'none' || o.admins || o.branded || o.home),
  };
}

// The look, as a member receives it: that of the space, or of an organisation (its own values, its
// parent's, then the space's). `draft`: values typed and not saved yet, over the rest
async function brand(db, orgId, client, guildId) {
  const B = require('./portalBranding');
  const layers = [];
  if (orgId) {
    const [o] = await db('SELECT id, parent_id FROM organizations WHERE id = ?', [orgId]);
    if (!o) return null;
    for (const id of [o.parent_id].filter(Boolean)) layers.push(await B.getOrgPortal(db, id));
  }
  const space = await B.brandingFor(db);
  const under = B.merge([...layers, { ...space, termsText: space.terms?.text, termsUrl: space.terms?.url, privacyText: space.privacy?.text, privacyUrl: space.privacy?.url }]);
  const g = client?.guilds?.cache?.get(guildId);
  const [row] = await require('./globalDb').globalQuery('SELECT guild_name FROM guilds WHERE guild_id = ?', [guildId]).catch(() => []);
  return { ...under, spaceName: g?.name || row?.guild_name || guildId, icon: g?.iconURL?.({ size: 64 }) || null };
}

module.exports = { viewOf, overview, brand };

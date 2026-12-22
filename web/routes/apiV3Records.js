// API v3, the records around the tickets (v12.4): organisations, contacts and articles — read and
// written with the same rules as the dashboard (utils/organizations.js, utils/contacts.js,
// routes/faq.js). A key never deletes here. With the validation of articles on, what a key publishes
// waits for a validator, like the work of someone who does not validate.
const orgs = require('../../utils/organizations');
const contacts = require('../../utils/contacts');
const v2 = require('./apiV2');
const { recordEvent } = require('../../utils/audit');

const ORG_OUT = { id: 4, name: 'Acme', parent_id: null, team_id: 2, manager_id: null, domains: ['acme.example'], fields: { Contrat: 'Or' }, notes: '', contacts: 12, open_tickets: 1 };
const orgOut = o => ({ id: o.id, name: o.name, parent_id: o.parentId, team_id: o.teamId, manager_id: o.managerId, domains: o.domains, fields: o.fields, notes: o.notes, contacts: o.contacts, open_tickets: o.openTickets });
const CONTACT_OUT = { id: 7, display_name: 'Camille', email: 'client@example.com', organization_id: 4, created_at: '2026-10-02T08:00:00.000Z', identities: [{ value: 'mail:3f0c9a1b2c3d4e5f60718293', kind: 'email', label: 'client@example.com' }] };
const ARTICLE_OUT = { id: 3, title: 'Suivre ma livraison', content: 'Le lien arrive par e-mail…', keywords: 'colis, suivi', category: 'Livraison', visibility: 'public', status: 'published', active: true, lang: 'fr', organization_id: null, team_id: null, pending: false, created_at: '2026-10-02T08:00:00.000Z', updated_at: '2026-11-02T08:00:00.000Z' };
const articleOut = a => ({ id: a.id, title: a.question, content: a.answer, keywords: a.keywords || '', category: a.category || '', visibility: a.visibility, status: a.status, active: !!a.active, lang: a.lang || null,
  organization_id: a.organization_id || null, team_id: a.team_id || null, pending: !!a.pending_changes, created_at: a.created_at, updated_at: a.updated_at || null });
const ID = what => [{ name: 'id', type: 'integer', description: `Identifiant ${what}` }];

module.exports = (endpoint, actorOf) => {
  // ── Organisations ──
  const ORG_KEYS = { name: 'name', parent_id: 'parentId', team_id: 'teamId', manager_id: 'managerId', domains: 'domains', fields: 'fields', notes: 'notes' };
  const orgInput = body => {
    const b = body && typeof body === 'object' ? body : {};
    if (b.domains !== undefined && !Array.isArray(b.domains)) return { error: 'domains : une liste' };
    if (b.fields !== undefined && (!b.fields || typeof b.fields !== 'object' || Array.isArray(b.fields))) return { error: 'fields : un objet' };
    return { value: Object.fromEntries(Object.entries(ORG_KEYS).filter(([k]) => b[k] !== undefined).map(([k, to]) => [to, b[k]])) };
  };
  async function saveOrg(req, res, id, input) {
    const [same] = input.name ? await req.guildDb('SELECT id FROM organizations WHERE name = ? AND id <> ?', [String(input.name).replace(/\s+/g, ' ').trim().slice(0, 100), id || 0]) : [];
    if (same) return res.status(409).json({ error: 'Une organisation porte déjà ce nom', id: same.id });
    const r = await orgs.saveOrg(req.guildDb, id, input);
    if (r.error) return res.status(r.status || 400).json({ error: r.error });
    const out = await orgs.orgOf(req.guildDb, r.id);
    await recordEvent(req.guildDb, { actor: actorOf(req), action: 'organization_save', targetType: 'organization', targetId: r.id, details: { name: out.name } });
    res.json(orgOut(out));
  }
  endpoint({
    method: 'get', path: '/organizations', perm: 'read_contacts', summary: 'Lister les organisations',
    description: 'Par nom, 200 au plus par page : filtres `q` (nom) et `domain` (domaine exact), `offset`.',
    query: [{ name: 'q', type: 'string', description: 'Nom' }, { name: 'domain', type: 'string', description: 'Domaine exact' }, { name: 'offset', type: 'integer', description: 'Décalage' }],
    example: { total: 1, organizations: [ORG_OUT] }, errors: [],
  }, async (req, res) => {
    const str = k => (typeof req.query[k] === 'string' ? req.query[k].trim().toLowerCase() : '');
    const q = str('q'), domain = str('domain'), offset = Math.max(0, parseInt(req.query.offset) || 0);
    const list = (await orgs.listOrgs(req.guildDb)).filter(o => (!q || o.name.toLowerCase().includes(q)) && (!domain || o.domains.includes(domain)));
    res.json({ total: list.length, organizations: list.slice(offset, offset + 200).map(orgOut) });
  });
  endpoint({
    method: 'get', path: '/organizations/{id}', perm: 'read_contacts', summary: 'Lire une organisation',
    description: 'L\'organisation, ses domaines et ses champs.', params: ID('de l\'organisation'), example: ORG_OUT, errors: [404],
  }, async (req, res) => {
    const o = await orgs.orgOf(req.guildDb, parseInt(req.params.id) || 0);
    if (!o) return res.status(404).json({ error: 'Organisation introuvable' });
    res.json(orgOut(o));
  });
  endpoint({
    method: 'post', path: '/organizations', perm: 'write_contacts', summary: 'Créer une organisation',
    description: 'Seul `name` est requis. Les contacts des `domains` y sont rattachés. Un nom déjà pris répond 409 avec l\'`id` de l\'organisation existante.',
    body: { name: 'Acme', domains: ['acme.example'], team_id: 2, fields: { Contrat: 'Or' }, notes: '' }, example: ORG_OUT, errors: [400, 409],
  }, async (req, res) => {
    const i = orgInput(req.body);
    if (i.error) return res.status(400).json({ error: i.error });
    await saveOrg(req, res, null, i.value);
  });
  endpoint({
    method: 'patch', path: '/organizations/{id}', perm: 'write_contacts', summary: 'Modifier une organisation',
    description: 'Change ce qui est donné, le reste ne bouge pas. `domains` et `fields` remplacent la liste entière.',
    params: ID('de l\'organisation'), body: { team_id: 3, fields: { Contrat: 'Platine' } }, example: ORG_OUT, errors: [400, 404, 409],
  }, async (req, res) => {
    const cur = await orgs.orgOf(req.guildDb, parseInt(req.params.id) || 0);
    if (!cur) return res.status(404).json({ error: 'Organisation introuvable' });
    const i = orgInput(req.body);
    if (i.error) return res.status(400).json({ error: i.error });
    await saveOrg(req, res, cur.id, { ...cur, ...i.value });
  });

  // ── Contacts ──
  const contactView = async (db, id) => {
    const [c] = await db('SELECT id, display_name, email, organization_id, created_at FROM contacts WHERE id = ?', [id]);
    return c ? (await v2.shapeContacts(db, [c]))[0] : null;
  };
  const orgIdOf = async (db, v) => {
    if (v === undefined || v === null) return { value: v };
    const [o] = Number.isInteger(v) && v > 0 ? await db('SELECT id FROM organizations WHERE id = ?', [v]) : [];
    return o ? { value: o.id } : { error: 'organization_id : organisation inconnue' };
  };
  endpoint({
    method: 'post', path: '/contacts', perm: 'write_contacts', summary: 'Créer un contact',
    description: 'La fiche d\'une adresse e-mail, avant son premier ticket. Si l\'adresse a déjà une fiche, elle est renvoyée telle quelle (`created: false`) : modifie-la avec `PATCH`. Sans `organization_id`, le domaine de l\'adresse décide.',
    body: { email: 'client@example.com', name: 'Camille', organization_id: 4 }, example: { created: true, contact: CONTACT_OUT }, errors: [400],
  }, async (req, res) => {
    const db = req.guildDb, b = req.body || {};
    const { EMAIL_RE, ownerIdFor, upsertContact } = require('../../utils/emailTickets');
    const email = typeof b.email === 'string' ? b.email.trim().toLowerCase() : '';
    if (!EMAIL_RE.test(email) || email.length > 254) return res.status(400).json({ error: 'email : adresse e-mail invalide' });
    const name = typeof b.name === 'string' ? b.name.replace(/[\r\n\t"<>]+/g, ' ').trim().slice(0, 100) : '';
    const org = await orgIdOf(db, b.organization_id);
    if (org.error) return res.status(400).json({ error: org.error });
    const seed = ownerIdFor(email);
    const find = async () => (await db('SELECT id FROM contacts WHERE id = (SELECT contact_id FROM contact_identities WHERE value = ?) OR email = ? OR seed = ? ORDER BY id LIMIT 1', [seed, email, seed]))[0]?.id;
    let id = await find(), created = false;
    if (!id) {
      const r = await db('INSERT IGNORE INTO contacts (display_name, email, seed) VALUES (?, ?, ?)', [name || email, email, seed]); // two at once: the seed is unique
      created = r.affectedRows === 1;
      id = created ? r.insertId : await find();
      await db("INSERT IGNORE INTO contact_identities (value, contact_id, kind, label) VALUES (?, ?, 'email', ?)", [seed, id, email]);
      if (created) {
        await upsertContact(db, email, name || null);
        await orgs.setContactOrg(db, id, org.value || null, { auto: org.value === undefined });
        await recordEvent(db, { actor: actorOf(req), action: 'contact_add', targetType: 'contact', targetId: id, details: { email } });
      }
    }
    res.json({ created, contact: await contactView(db, id) });
  });
  endpoint({
    method: 'patch', path: '/contacts/{id}', perm: 'write_contacts', summary: 'Modifier un contact',
    description: 'Change ce qui est donné : `name`, `email` (l\'adresse affichée ; vide pour l\'effacer), `organization_id` (`null` : aucune).',
    params: ID('du contact'), body: { name: 'Camille Martin', organization_id: 4 }, example: CONTACT_OUT, errors: [400, 404],
  }, async (req, res) => {
    const db = req.guildDb, b = req.body || {};
    const cur = await contactView(db, parseInt(req.params.id) || 0);
    if (!cur) return res.status(404).json({ error: 'Contact introuvable' });
    for (const k of ['name', 'email']) if (b[k] !== undefined && typeof b[k] !== 'string') return res.status(400).json({ error: `${k} : un texte` });
    const org = await orgIdOf(db, b.organization_id);
    if (org.error) return res.status(400).json({ error: org.error });
    const r = await contacts.update(db, { contact: cur }, { displayName: b.name, email: b.email });
    if (r.error) return res.status(r.status || 400).json({ error: r.error });
    if (org.value !== undefined) await orgs.setContactOrg(db, cur.id, org.value);
    await recordEvent(db, { actor: actorOf(req), action: 'contact_update', targetType: 'contact', targetId: cur.id, details: { fields: ['name', 'email', 'organization_id'].filter(k => b[k] !== undefined) } });
    res.json(await contactView(db, cur.id));
  });

  // ── Articles ──
  const ARTICLE_KEYS = { title: 'question', content: 'answer', keywords: 'keywords', category: 'category', visibility: 'visibility', status: 'status', active: 'active', lang: 'lang', organization_id: 'organization_id', team_id: 'team_id' };
  const articleInput = body => Object.fromEntries(Object.entries(ARTICLE_KEYS).filter(([k]) => body?.[k] !== undefined).map(([k, to]) => [to, body[k]]));
  // Articles kept for some grades: only with the key permission « read_restricted »
  const allowed = req => (req.apiKey.permissions.has('read_restricted') ? '1=1' : "visibility <> 'grades'");
  const articleOf = async req => (await req.guildDb(`SELECT * FROM faq_entries WHERE id = ? AND ${allowed(req)}`, [parseInt(req.params.id) || 0]))[0];
  const writer = req => ({ db: req.guildDb, guildId: req.guildId, actor: actorOf(req), by: { id: null, name: req.apiKey.label }, canApprove: false });
  const refuseGrades = (input, res) => (input.visibility === 'grades' ? (res.status(400).json({ error: 'visibility : members, public, staff, organization, team' }), true) : false);
  endpoint({
    method: 'get', path: '/articles', perm: 'read_articles', summary: 'Lister les articles',
    description: 'La base de connaissances, brouillons compris, du plus récent au plus ancien. Filtres `q` (titre, mots-clés), `status` (draft, review, published), `visibility`, `lang`. Les articles réservés à des grades demandent aussi `read_restricted`.',
    query: [{ name: 'q', type: 'string', description: 'Titre ou mots-clés' }, { name: 'status', enum: ['draft', 'review', 'published'], description: 'État' }, { name: 'visibility', type: 'string', description: 'Visibilité' }, { name: 'lang', type: 'string', description: 'Langue' }, ...v2.PAGE_QUERY],
    example: { data: [ARTICLE_OUT], next_cursor: null }, errors: [400],
  }, async (req, res) => {
    const p = v2.pageParams(req, res);
    if (!p) return;
    const where = [allowed(req)], params = [];
    for (const k of ['status', 'visibility', 'lang']) if (typeof req.query[k] === 'string' && req.query[k]) { where.push(`${k} = ?`); params.push(req.query[k]); }
    const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 100) : '';
    if (q) { const like = `%${q.replace(/[\\%_]/g, m => `\\${m}`)}%`; where.push('(question LIKE ? OR keywords LIKE ?)'); params.push(like, like); }
    if (p.after) { where.push('id < ?'); params.push(p.after); }
    const out = v2.page(await req.guildDb(`SELECT * FROM faq_entries WHERE ${where.join(' AND ')} ORDER BY id DESC LIMIT ?`, [...params, p.limit + 1]), p.limit);
    res.json({ ...out, data: out.data.map(articleOut) });
  });
  endpoint({
    method: 'get', path: '/articles/{id}', perm: 'read_articles', summary: 'Lire un article',
    description: 'L\'article, son texte en Markdown.', params: ID('de l\'article'), example: ARTICLE_OUT, errors: [404],
  }, async (req, res) => {
    const a = await articleOf(req);
    if (!a) return res.status(404).json({ error: 'Article introuvable' });
    res.json(articleOut(a));
  });
  endpoint({
    method: 'post', path: '/articles', perm: 'write_articles', summary: 'Créer un article',
    description: '`title` (200 caractères) et `content` (Markdown, 5000) sont requis. `status` vaut `draft` par défaut : rien ne paraît sans le demander. Si l\'espace valide ses articles, `published` devient `review`.',
    body: { title: 'Suivre ma livraison', content: 'Le lien arrive par e-mail…', category: 'Livraison', visibility: 'public', status: 'published', lang: 'fr' }, example: ARTICLE_OUT, errors: [400],
  }, async (req, res) => {
    const input = { status: 'draft', ...articleInput(req.body) };
    if (refuseGrades(input, res)) return;
    const r = await require('./faq').createEntry(writer(req), input);
    if (r.error) return res.status(400).json({ error: r.error });
    res.json(articleOut(r.row));
  });
  endpoint({
    method: 'patch', path: '/articles/{id}', perm: 'write_articles', summary: 'Modifier un article',
    description: 'Change ce qui est donné ; la version d\'avant est gardée. Si l\'espace valide ses articles, la modification d\'un article publié attend un valideur (`pending: true`) et les lecteurs voient encore l\'ancien texte.',
    params: ID('de l\'article'), body: { content: 'Nouveau texte…' }, example: ARTICLE_OUT, errors: [400, 404],
  }, async (req, res) => {
    const a = await articleOf(req);
    if (!a) return res.status(404).json({ error: 'Article introuvable' });
    const input = articleInput(req.body);
    if (refuseGrades(input, res)) return;
    const r = await require('./faq').updateEntry(writer(req), a, input);
    if (r.error) return res.status(400).json({ error: r.error });
    res.json(articleOut(r.row));
  });

  // ── Custom objects (v13) ── types kept to some grades: only with « read_restricted »
  const O = require('../../utils/objects');
  const objectTypes = async req => (await O.listTypes(req.guildDb)).filter(t => !t.gradeIds.length || req.apiKey.permissions.has('read_restricted'));
  const objectOut = o => ({ id: o.id, type_id: o.typeId, type: o.typeName, name: o.name, contact_id: o.contactId, organization_id: o.organizationId, fields: o.fields, created_at: o.createdAt, updated_at: o.updatedAt });
  const OBJECT_OUT = { id: 12, type_id: 1, type: 'Commande', name: 'CMD-1042', contact_id: 7, organization_id: null, fields: { montant: 59.9, etat: 'Expédiée' }, created_at: '2026-12-22T08:00:00.000Z', updated_at: '2026-12-22T08:00:00.000Z' };
  const saveObject = async (req, res, id, body) => {
    const input = { typeId: body.type_id, name: body.name, contactId: body.contact_id, organizationId: body.organization_id, fields: body.fields };
    const types = await objectTypes(req);
    const r = await O.save(req.guildDb, types, id, input, actorOf(req));
    if (r.error) return res.status(r.status || 400).json({ error: r.error });
    if (r.changed) await recordEvent(req.guildDb, { actor: actorOf(req), action: 'object_save', targetType: 'object', targetId: r.id, details: { id: r.id, created: !id } });
    res.json(objectOut(await O.get(req.guildDb, types, r.id)));
  };
  endpoint({
    method: 'get', path: '/object-types', perm: 'read_objects', summary: 'Lister les types d\'objets',
    description: 'Les types définis par l\'espace et leurs champs. `key` est le nom à utiliser dans `fields`. Un type réservé à des grades demande aussi `read_restricted`.',
    example: { types: [{ id: 1, name: 'Commande', plural: 'Commandes', fields: [{ key: 'montant', label: 'Montant', type: 'number', required: false }] }] }, errors: [],
  }, async (req, res) => res.json({ types: (await objectTypes(req)).map(({ id, name, plural, fields }) => ({ id, name, plural, fields })) }));
  endpoint({
    method: 'get', path: '/objects', perm: 'read_objects', summary: 'Lister les objets',
    description: 'Par nom, 200 au plus par page. Filtres : `type_id`, `q` (nom et champs), `contact_id`, `organization_id`, `ticket_id`, `offset`.',
    query: [['type_id', 'Type'], ['contact_id', 'Contact'], ['organization_id', 'Organisation'], ['ticket_id', 'Ticket lié'], ['offset', 'Décalage']].map(([name, description]) => ({ name, type: 'integer', description })).concat({ name: 'q', type: 'string', description: 'Nom ou valeur d\'un champ' }),
    example: { total: 1, objects: [OBJECT_OUT] }, errors: [],
  }, async (req, res) => {
    const s = k => (typeof req.query[k] === 'string' && req.query[k] ? req.query[k] : null);
    // A ticket the API does not show: as if nothing were linked to it
    if (s('ticket_id') && !(await req.guildDb(`SELECT 1 FROM tickets WHERE id = ? AND ${require('./apiV1').NOT_CONFIDENTIAL}`, [parseInt(s('ticket_id')) || 0])).length) return res.json({ total: 0, objects: [] });
    const r = await O.list(req.guildDb, await objectTypes(req), { typeId: s('type_id'), q: s('q') || '', contactId: s('contact_id'), organizationId: s('organization_id'), ticketId: s('ticket_id'), limit: 200, offset: s('offset') });
    res.json({ total: r.total, objects: r.objects.map(objectOut) });
  });
  endpoint({
    method: 'get', path: '/objects/{id}', perm: 'read_objects', summary: 'Lire un objet', description: 'L\'objet et ses champs.', params: ID('de l\'objet'), example: OBJECT_OUT, errors: [404],
  }, async (req, res) => {
    const o = await O.get(req.guildDb, await objectTypes(req), parseInt(req.params.id) || 0);
    if (!o) return res.status(404).json({ error: 'Objet introuvable' });
    res.json(objectOut(o));
  });
  endpoint({
    method: 'post', path: '/objects', perm: 'write_objects', summary: 'Créer un objet',
    description: '`type_id` et `name` sont requis, ainsi que les champs marqués requis par le type.',
    body: { type_id: 1, name: 'CMD-1042', contact_id: 7, fields: { montant: 59.9, etat: 'Expédiée' } }, example: OBJECT_OUT, errors: [400],
  }, (req, res) => saveObject(req, res, null, req.body || {}));
  endpoint({
    method: 'patch', path: '/objects/{id}', perm: 'write_objects', summary: 'Modifier un objet',
    description: 'Change ce qui est donné, champ par champ. `null` vide un champ. Le type ne change pas.',
    params: ID('de l\'objet'), body: { fields: { etat: 'Livrée' } }, example: OBJECT_OUT, errors: [400, 404],
  }, (req, res) => saveObject(req, res, parseInt(req.params.id) || -1, req.body || {}));
};

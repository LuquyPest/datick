// v20: the daily work on the tickets. Who has to write next (filter, counter, saved view, « Ma file »),
// what an action on several tickets would do before it is done, the team and the wait date on several
// tickets, and a template sent to several tickets with its variables and its actions.
module.exports.testDailyTickets = async function testDailyTickets({ check, req, db, G, sessions, mkSession }) {
  const P = 'v20.0: ';
  const F = '100000000000200001', S = '100000000000200002', X = '100000000000200003', M = '200000000000200001';
  const say = r => JSON.stringify([r.status, r.body]).slice(0, 900);
  for (const [k, id, name, role] of [['V20F', F, 'v20f', 'fondateur'], ['V20S', S, 'v20s', 'support'], ['V20X', X, 'v20x', 'support']]) {
    await db('INSERT INTO dashboard_users (user_id, username, role) VALUES (?, ?, ?)', [id, name, role]);
    await mkSession(k, { user: { id, username: name, role }, currentGuildId: G });
  }
  const as = k => (method, path, body) => req(method, path, { sid: sessions[k], body });
  const f = as('V20F'), s = as('V20S'), x = as('V20X');
  // S answers and takes tickets, does not close them; X only reads
  const gid = (await db("INSERT INTO grades (name) VALUES ('Grade v20')")).insertId, low = (await db("INSERT INTO grades (name) VALUES ('Lecture v20')")).insertId;
  for (const p of ['view_tickets', 'reply_ticket', 'claim_ticket']) await db('INSERT INTO grade_permissions (grade_id, permission) VALUES (?, ?)', [gid, p]);
  await db("INSERT INTO grade_permissions (grade_id, permission) VALUES (?, 'view_tickets')", [low]);
  await db('INSERT INTO user_grades (user_id, grade_id, assigned_by_id, assigned_by_tag) VALUES (?, ?, \'x\', \'x\'), (?, ?, \'x\', \'x\')', [S, gid, X, low]);
  const team = (await db("INSERT INTO teams (name) VALUES ('Équipe v20')")).insertId, tag = (await db("INSERT INTO ticket_tags (name, color) VALUES ('Tag v20', '#6366f1')")).insertId;
  const T = {}, made = [];
  const ticket = async (key, more = {}) => {
    const row = { owner_id: M, owner_tag: 'nadia', channel_id: `1000000000002001${10 + made.length}`, subject: 'v20', status: 'open', ...more };
    T[key] = (await db(`INSERT INTO tickets (${Object.keys(row).join()}) VALUES (${Object.keys(row).map(() => '?').join()})`, Object.values(row))).insertId;
    made.push(T[key]);
  };
  const wrote = (key, source, ago) => db('INSERT INTO ticket_notes (ticket_id, author_id, author_tag, content, source, created_at) VALUES (?, ?, ?, ?, ?, NOW() - INTERVAL ? MINUTE)', [T[key], source === 'user' ? M : F, 'x', 'texte', source, ago]);
  const fields = [], templates = [];
  let policy = null;
  try {
    await ticket('waits'); await wrote('waits', 'reply', 90); await wrote('waits', 'user', 60); await wrote('waits', 'web', 5); // an internal note is not an answer
    await ticket('fresh');
    await ticket('ours'); await wrote('ours', 'user', 90); await wrote('ours', 'reply', 30);
    await ticket('later', { snoozed_until: new Date(Date.now() + 86400e3) }); await wrote('later', 'user', 10);
    await ticket('closed', { status: 'closed' }); await wrote('closed', 'user', 10);
    await ticket('secret', { visibility_grade_id: -1 }); await wrote('secret', 'user', 10);
    const name = id => Object.keys(T).find(k => T[k] === id) || id;

    // ── Who has to write next ──
    const list = async (who, q) => (await who('GET', `/api/tickets?subject=v20&limit=100&${q}`)).body.tickets || [];
    const names = l => l.map(t => name(t.id)).sort().join();
    const [toUs, toThem, support] = [await list(f, 'waiting=staff'), await list(f, 'waiting=requester'), await list(s, 'waiting=staff')];
    check(P + 'filtre « Réponse » : le dernier mot du demandeur, ni reporté ni fermé ; l inverse', names(toUs) === 'secret,waits' && names(toThem) === 'ours', [names(toUs), names(toThem)].join('|'));
    check(P + 'filtre « Réponse » : jamais un ticket confidentiel pour qui ne le voit pas', names(support) === 'waits', names(support));
    const steps = Object.fromEntries([...await list(f, 'status=open'), ...await list(f, 'status=closed')].map(t => [name(t.id), t.next?.type || null]));
    check(P + 'chaque ticket dit ce qui est attendu', JSON.stringify([steps.waits, steps.fresh, steps.ours, steps.later, steps.closed]) === JSON.stringify(['reply', 'first', 'requester', 'snoozed', null]), JSON.stringify(steps));
    let r = await f('POST', '/api/tickets/counts', { views: { a: { subject: 'v20', status: 'open', waiting: 'staff' }, b: { subject: 'v20', status: 'open' } } });
    check(P + 'compteur de la vue « À répondre »', r.status === 200 && JSON.stringify(r.body).includes('"a":2') && JSON.stringify(r.body).includes('"b":5'), say(r));
    r = await f('POST', '/api/ticket-views', { name: 'Vue v20', filters: { status: 'open', waiting: 'staff' } });
    const view = r.body.id, mine = (await f('GET', '/api/ticket-views')).body.find(v => v.id === view);
    check(P + 'le filtre se garde dans une vue enregistrée', r.status < 300 && mine?.filters.waiting === 'staff', say(r));
    r = await f('PATCH', `/api/ticket-views/${view}`, { name: 'Vue v20 bis', filters: { status: 'open', waiting: 'requester' } });
    const changed = (await f('GET', '/api/ticket-views')).body.find(v => v.id === view);
    check(P + 'vue renommée et remplacée par son auteur, pas par un autre', r.status === 200 && changed.name === 'Vue v20 bis' && changed.filters.waiting === 'requester' && (await s('PATCH', `/api/ticket-views/${view}`, { name: 'Volée' })).status >= 400, say(r));

    // ── « Ma file » ──
    for (const k of ['waits', 'fresh', 'ours']) await db("INSERT INTO ticket_assignees (ticket_id, user_id, assigned_by_id) VALUES (?, ?, 'x')", [T[k], S]);
    policy = (await db("INSERT INTO sla_policies (name, ttr_minutes) VALUES ('V20 objectif', 60)")).insertId;
    await db('UPDATE tickets SET sla_policy_id = ?, ttr_due_at = NOW() - INTERVAL 1 HOUR WHERE id = ?', [policy, T.ours]);
    r = await s('GET', '/api/tickets/queue');
    const groups = Object.fromEntries((r.body.tickets || []).map(t => [name(t.id), t.group]));
    check(P + 'Ma file : le délai dépassé d abord, puis ceux qui attendent une réponse', groups.ours === 'late' && groups.waits === 'reply' && groups.fresh === 'reply' && name(r.body.tickets[0].id) === 'ours', JSON.stringify(groups));
    await db('DELETE FROM ticket_assignees WHERE ticket_id IN (?)', [made]);

    // ── Several tickets: what would happen ──
    const all = ['waits', 'fresh', 'closed', 'secret'].map(k => T[k]);
    const preview = (who, action, value, ids = all) => who('POST', '/api/tickets/bulk/preview', { ids, action, value });
    const state = async () => JSON.stringify([await db('SELECT id, status, stage, priority, team_id, snoozed_until FROM tickets WHERE id IN (?) ORDER BY id', [made]), await db('SELECT COUNT(*) AS n FROM ticket_notes WHERE ticket_id IN (?)', [made]), await db('SELECT COUNT(*) AS n FROM audit_log WHERE ticket_id IN (?)', [made])]);
    await db("UPDATE tickets SET priority = 'urgent' WHERE id = ?", [T.fresh]);
    const before = await state(), ready = b => b.ready.map(t => name(t.id)).join(), left = b => b.ignored.map(t => `${name(t.id)}:${t.reason}`).join('|');
    r = await preview(s, 'priority', 'urgent');
    check(P + 'aperçu : ceux qui changent, ceux laissés de côté avec la raison, le nombre des invisibles sans rien en dire', r.status === 200 && ready(r.body) === 'waits,closed' && left(r.body) === 'fresh:Déjà à cette priorité' && r.body.hidden === 1 && !JSON.stringify(r.body).includes(String(T.secret)), say(r));
    r = await preview(s, 'team', team);
    check(P + 'aperçu d une équipe : le ticket fermé est laissé de côté', ready(r.body) === 'waits,fresh' && left(r.body) === 'closed:Ticket fermé', say(r));
    r = await preview(f, 'team', team, [T.secret]);
    check(P + 'aperçu d une équipe : un ticket confidentiel n y va pas', r.body.ready.length === 0 && r.body.ignored.length === 1, say(r));
    await db('INSERT INTO ticket_tag_assignments (ticket_id, tag_id) VALUES (?, ?)', [T.waits, tag]);
    r = await preview(s, 'add_tag', tag, [T.waits, T.fresh]); const off = await preview(s, 'remove_tag', tag, [T.waits, T.fresh]);
    check(P + 'aperçu d un tag : à ajouter ici, à retirer là', ready(r.body) === 'fresh' && ready(off.body) === 'waits', [say(r), say(off)].join());
    const refused = [await preview(s, 'close'), await preview(x, 'priority', 'low'), await preview(x, 'team', team), await preview(x, 'snooze', 'x')].map(y => y.status);
    const invalid = [await preview(s, 'priority', 'folle'), await preview(s, 'team', 999999), await preview(s, 'send_template', 999999), await preview(s, 'autre'), await preview(s, 'priority', 'low', ['a'])].map(y => y.status);
    check(P + 'aperçu : mêmes droits que l action, demandes impossibles refusées', refused.every(c => c === 403) && invalid.every(c => c === 400), [refused, invalid].join('|'));
    check(P + 'aperçu : rien n est écrit', await state() === before);

    // ── A team, a wait date ──
    const bulk = (who, action, value, ids = all) => who('POST', '/api/tickets/bulk', { ids, action, value });
    const denied = [await bulk(x, 'team', team), await bulk(x, 'snooze', new Date(Date.now() + 86400e3).toISOString())].map(y => y.status);
    r = await bulk(s, 'team', team, [...all, T.waits]);
    const teams = Object.fromEntries((await db('SELECT id, team_id FROM tickets WHERE id IN (?)', [made])).map(t => [name(t.id), t.team_id]));
    check(P + 'équipe donnée aux tickets ouverts et visibles seulement', denied.every(c => c === 403) && r.body.affected === 2 && teams.waits === team && teams.fresh === team && !teams.closed && !teams.secret, say(r) + JSON.stringify(teams));
    r = await bulk(s, 'team', null, [T.fresh]);
    check(P + 'équipe retirée', r.body.affected === 1 && (await db('SELECT team_id FROM tickets WHERE id = ?', [T.fresh]))[0].team_id === null, say(r));
    r = await bulk(s, 'snooze', 'hier', [T.fresh]);
    const ok = await bulk(s, 'snooze', new Date(Date.now() + 2 * 86400e3).toISOString(), [T.fresh, T.closed]);
    check(P + 'mise en attente jusqu à une date : date fausse refusée, ticket fermé laissé', r.status === 400 && ok.body.affected === 1 && !!(await db('SELECT snoozed_until FROM tickets WHERE id = ?', [T.fresh]))[0].snoozed_until, [say(r), say(ok)].join());

    // ── A template on several tickets ──
    const field = async (label, view) => { const id = (await db("INSERT INTO ticket_fields (label, var_name, type, subject, view_access) VALUES (?, ?, 'text', NULL, ?)", [label, label, view])).insertId; fields.push(id); await db('INSERT INTO ticket_field_values (ticket_id, field_id, value) VALUES (?, ?, ?)', [T.waits, id, `valeur-${label}`]); };
    await field('commande20', 'all'); await field('prive20', 'founders');
    r = await s('POST', '/api/templates', { name: 'Macro v20', content: 'Bonjour {{username}}, commande [{{commande20}}] [{{prive20}}]', actions: { priority: 'low', tagId: tag, close: true } });
    const tpl = r.body.id ?? (await db("SELECT id FROM reply_templates WHERE name = 'Macro v20'"))[0]?.id; templates.push(tpl);
    r = await preview(s, 'send_template', tpl, [T.waits, T.closed]);
    const line = r.body.ready?.[0], acts = Object.fromEntries((line?.actions || []).map(a => [a.type, a.state]));
    check(P + 'modèle : le texte de chacun rempli, le champ réservé reste vide', line?.text === 'Bonjour nadia, commande [valeur-commande20] []' && left(r.body) === 'closed:Ticket fermé', say(r));
    check(P + 'modèle : chaque action dite à faire, déjà faite ou refusée', JSON.stringify(acts) === JSON.stringify({ priority: 'do', tag: 'same', close: 'refused' }), JSON.stringify(line?.actions));
    r = await bulk(s, 'send_template', tpl, [T.waits, T.closed]);
    const [sentNote] = await db("SELECT content FROM ticket_notes WHERE ticket_id = ? AND source = 'reply' ORDER BY id DESC LIMIT 1", [T.waits]);
    const [now] = await db('SELECT status, priority FROM tickets WHERE id = ?', [T.waits]);
    check(P + 'modèle envoyé : variables remplies, actions permises faites, fermeture refusée et dite', r.body.affected === 1 && sentNote?.content.includes('commande [valeur-commande20] []') && !sentNote.content.includes('{{') && now.priority === 'low' && now.status === 'open' && r.body.errors?.length === 1, say(r) + JSON.stringify([sentNote, now]));
    check(P + 'modèle : une utilisation comptée', (await db('SELECT use_count FROM reply_templates WHERE id = ?', [tpl]))[0].use_count === 1);

    // ── A template tried on a ticket ──
    const writes = await state();
    r = await s('POST', `/api/tickets/${T.waits}/template-preview`, { content: 'Ticket {{ticket_id}} [{{commande20}}] [{{prive20}}]', actions: { assignSelf: true, priority: 'low', close: true } });
    check(P + 'essai d un modèle pas encore enregistré : texte rempli, champ réservé vide, actions jugées', r.status === 200 && r.body.text === `Ticket ${T.waits} [valeur-commande20] []` && r.body.actions.map(y => y.state).join() === 'do,same,refused', say(r));
    const tries = [await x('POST', `/api/tickets/${T.waits}/template-preview`, { content: 'x' }), await s('POST', `/api/tickets/${T.secret}/template-preview`, { content: 'x' }), await s('POST', `/api/tickets/${T.waits}/template-preview`, { templateId: 999999 }), await s('POST', `/api/tickets/${T.waits}/template-preview`, { content: 'x', actions: { priority: 'folle' } })].map(y => y.status);
    check(P + 'essai : sans droit, ticket invisible, modèle ou action inconnus : refusés ; rien n est écrit', tries.join() === '403,403,404,400' && await state() === writes, tries.join());

    // ── A message that leaves later ──
    const at = new Date(Date.now() + 3600e3).toISOString();
    r = await s('POST', '/api/messages', { ticket_id: T.waits, content: 'Commande [{{commande20}}] [{{prive20}}] {{staff_name}}', send_at: at });
    const hush = { ticket_id: T.waits, content: 'Voici ton mot de passe : Zx9kLm2pQ7vT', send_at: at };
    const [asked, forced] = [await s('POST', '/api/messages', hush), await s('POST', '/api/messages', { ...hush, secrets: 'send' })];
    check(P + 'message programmé avec un secret : la même question qu avant une réponse', asked.status === 409 && !!asked.body.secret?.types?.length && forced.status === 200, [say(asked), say(forced)].join());
    await db('DELETE FROM scheduled_messages WHERE id = ?', [forced.body.id]);
    await db('UPDATE scheduled_messages SET send_at = NOW() - INTERVAL 1 MINUTE WHERE id = ?', [r.body.id]);
    await require('../../utils/scheduledMessages').processPending({ channels: { fetch: async () => null }, users: { fetch: async () => null } });
    const [gone] = await db("SELECT content FROM ticket_notes WHERE ticket_id = ? AND source = 'scheduled'", [T.waits]);
    check(P + 'message programmé : variables remplies au départ, selon les droits de son auteur', gone?.content === 'Commande [valeur-commande20] [] v20s', JSON.stringify(gone));

    // ── The page and the history of a ticket ──
    r = await s('GET', `/api/tickets/${T.waits}`);
    check(P + 'fiche : ce qui est attendu', r.body.next?.type === 'requester', JSON.stringify(r.body.next));
    await f('PUT', `/api/tickets/${T.waits}/fields`, { values: { [fields[0]]: 'neuf', [fields[1]]: 'caché' } });
    await require('../../utils/audit').recordEvent(db, { actor: { id: F, tag: 'v20f' }, action: 'ticket_link', ticketId: T.waits, details: { with: T.secret, relation: 'related' } });
    await require('../../utils/audit').recordEvent(db, { actor: { id: F, tag: 'v20f' }, action: 'secret_read', ticketId: T.waits, details: { label: 'coffre' } });
    const [seen, whole] = [await s('GET', `/api/tickets/${T.waits}/journal`), await f('GET', `/api/tickets/${T.waits}/journal`)], line20 = (y, action) => (y.body.entries || []).find(e => e.action === action);
    check(P + 'historique : la priorité avant et après, l équipe par son nom', line20(seen, 'ticket_priority')?.from?.text === 'Normal' && line20(seen, 'ticket_priority').to.text === 'Faible' && line20(seen, 'ticket_team')?.to?.text === 'Équipe v20', say(seen));
    check(P + 'historique : ni champ réservé, ni numéro d un ticket invisible, pour qui n y a pas droit', line20(seen, 'ticket_fields_update')?.to?.text === 'commande20' && line20(whole, 'ticket_fields_update')?.to?.text.includes('prive20') && !line20(seen, 'ticket_link').to && line20(whole, 'ticket_link').to?.text === `#${T.secret}`, say(whole));
    check(P + 'historique : aucun texte de message, aucune lecture de secret', !/Bonjour nadia|Commande \[|secret_|coffre/.test(JSON.stringify([seen.body, whole.body])));
    const people = await s('GET', `/api/tickets/${T.waits}/journal?kind=people`), first = seen.body.entries.at(-1), older = await s('GET', `/api/tickets/${T.waits}/journal?before=${seen.body.entries[0].id}`);
    check(P + 'historique : par nature, et plus ancien', people.body.entries.length > 0 && people.body.entries.every(e => e.kind === 'people') && older.body.entries.length === seen.body.entries.length - 1 && older.body.entries.at(-1).id === first.id, say(people));
    check(P + 'historique d un ticket invisible : refusé', (await s('GET', `/api/tickets/${T.secret}/journal`)).status === 403);
  } finally {
    await db('DELETE FROM tickets WHERE owner_id = ?', [M]);
    if (policy) await db('DELETE FROM sla_policies WHERE id = ?', [policy]);
    if (fields.length) await db('DELETE FROM ticket_fields WHERE id IN (?)', [fields]);
    if (templates.length) await db('DELETE FROM reply_templates WHERE id IN (?)', [templates]);
    await db('DELETE FROM ticket_views WHERE user_id = ?', [F]);
    await db('DELETE FROM teams WHERE id = ?', [team]); await db('DELETE FROM ticket_tags WHERE id = ?', [tag]);
    await db('DELETE FROM user_grades WHERE user_id IN (?)', [[S, X]]);
    await db('DELETE FROM grades WHERE id IN (?)', [[gid, low]]);
    await db('DELETE FROM dashboard_users WHERE user_id IN (?)', [[F, S, X]]);
  }
};

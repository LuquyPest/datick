// v22.4 (conception/v22-kanban-objets.md): the board cut into lines, moves with the value shown; custom objects:
// what waits, two people at once, the import seen before it writes, a history in words, from the ticket
module.exports.testKanbanObjects = async function testKanbanObjects({ check, req, db, G, sessions, mkSession }) {
  const P = 'v22.4: ', say = r => JSON.stringify(r?.body !== undefined ? [r.status, r.body] : r).slice(0, 1200);
  const F = '100000000000224001', A = '100000000000224002', B = '100000000000224003', N = '100000000000224004', OWNER = '200000000000224001';
  const people = [[F, 'k fondateur', 'fondateur'], [A, 'k anna', 'support'], [B, 'k bruno', 'support'], [N, 'k rien', 'support']];
  for (const [id, name, role] of people) await db('INSERT INTO dashboard_users (user_id, username, role) VALUES (?, ?, ?)', [id, name, role]);
  const as = {};
  for (const [id, name, role] of people) { await mkSession(`K${id}`, { user: { id, username: name, role }, currentGuildId: G }); as[id] = (method, path, body, query) => req(method, path, { sid: sessions[`K${id}`], body, query }); }
  const f = as[F], a = as[A], b = as[B], n = as[N], one = async (sql, p) => (await db(sql, p))[0];
  const grade = async (name, perms, ...who) => { const id = (await db('INSERT INTO grades (name) VALUES (?)', [name])).insertId; for (const p of perms) await db('INSERT INTO grade_permissions (grade_id, permission) VALUES (?, ?)', [id, p]); for (const u of who) await db("INSERT INTO user_grades (user_id, grade_id, assigned_by_id, assigned_by_tag) VALUES (?, ?, 'x', 'x')", [u, id]); return id; };
  const gA = await grade('Grade v224', ['view_tickets', 'reply_ticket', 'claim_ticket'], A, B), gN = await grade('Grade v224 rien', [], N);
  const team = (await db("INSERT INTO teams (name) VALUES ('Équipe v224')")).insertId, orgs = [];
  for (const name of ['Org v224 A', 'Org v224 B']) orgs.push((await db('INSERT INTO organizations (name) VALUES (?)', [name])).insertId);
  const tag = (await db("INSERT INTO ticket_tags (name, color) VALUES ('Tag v224', '#ff0000')")).insertId;
  let k = 0; const SUBJECT = 'Lignes v224';
  const ticket = async (o = {}) => (await db('INSERT INTO tickets (owner_id, owner_tag, channel_id, subject, status, stage, priority, team_id, organization_id, visibility_grade_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
    [OWNER, 'k demandeur', `v224-${++k}`, SUBJECT, o.status || 'open', o.stage || 'open', o.priority || 'normal', o.team || null, o.org || null, o.vis || null])).insertId;
  const give = async (t, ...who) => { for (const u of who) await db("INSERT INTO ticket_assignees (ticket_id, user_id, assigned_by_id) VALUES (?, ?, 'x')", [t, u]); };
  const board = (who, q = {}) => who('GET', '/api/tickets/board', undefined, { subject: SUBJECT, ...q });
  const cells = r => Object.fromEntries((r.body.cells || []).map(c => [`${c.row}|${c.column}`, c.total])), same = (x, y) => JSON.stringify(Object.entries(x).sort()) === JSON.stringify(Object.entries(y).sort());
  const typeIds = []; let r;
  try {
    // ── Lines ──
    const t1 = await ticket({ org: orgs[0], team, priority: 'urgent' }), t2 = await ticket({ stage: 'waiting', org: orgs[1] }), t4 = await ticket({ status: 'closed', org: orgs[0] }), secret = await ticket({ vis: -1, org: orgs[0] });
    await ticket({ stage: 'in_progress' }); await give(t1, A); await give(t2, A, B); await give(t4, A); await db('INSERT INTO ticket_tag_assignments (ticket_id, tag_id) VALUES (?, ?)', [t1, tag]);
    r = await board(a, { rows: 'assignee' });
    check(`${P}par personne et par statut : un ticket à deux est sur les deux lignes, les fermés et les confidentiels absents`, r.status === 200 && r.body.total === 3 && same(cells(r), { [`${A}|open`]: 1, [`${A}|waiting`]: 1, [`${B}|waiting`]: 1, 'none|in_progress': 1 }) && !r.body.columns.some(c => c.key === 'closed'), say(r));
    check(`${P}moi d'abord, « personne » à la fin, avec les noms et les totaux`, r.body.lines?.map(l => l.key).join() === [A, B, 'none'].join() && r.body.lines[0].me === true && r.body.lines[1].label === 'k bruno' && r.body.lines.map(l => l.total).join() === '2,1,1' && r.body.columns.find(c => c.key === 'waiting').total === 1, say(r));
    r = await Promise.all(['team', 'priority', 'organization'].map(rows => board(f, { rows })));
    check(`${P}par équipe, priorité et organisation, confidentiel compris pour un fondateur`, same(cells(r[0]), { [`${team}|open`]: 1, 'none|open': 1, 'none|waiting': 1, 'none|in_progress': 1 }) && r[1].body.lines.map(l => l.key).join() === 'urgent,normal' && same(cells(r[2]), { [`${orgs[0]}|open`]: 2, [`${orgs[1]}|waiting`]: 1, 'none|in_progress': 1 }) && r[2].body.lines[0].label === 'Org v224 A', r.map(say).join());
    r = await board(f, { rows: 'priority', group: 'team' });
    check(`${P}les lignes se croisent avec n'importe quelle colonne`, same(cells(r), { [`urgent|${team}`]: 1, 'normal|none': 3 }), say(r));
    r = await Promise.all([board(f, { rows: 'stage' }), board(f, { rows: 'team', group: 'team' }), board(n, { rows: 'team' }), board(f, { rows: 'x' })]);
    check(`${P}lignes inconnues ou pareilles aux colonnes refusées, comme sans droit`, r.map(x => x.status).join() === '400,400,403,400', r.map(x => x.status).join());
    r = await board(a, { rows: 'assignee', tags: 1 });
    const c1 = r.body.cells?.find(c => c.row === A && c.column === 'open').tickets[0], plain = (await board(a, { rows: 'assignee' })).body.cells[0].tickets[0];
    check(`${P}les tags seulement quand on les demande`, c1?.tags?.[0]?.name === 'Tag v224' && plain.tags === undefined, say(c1));
    await db("UPDATE tickets SET stage_changed_at = '2026-01-02 03:04:05', team_since = '2026-02-03 04:05:06' WHERE id = ?", [t1]); await db("UPDATE ticket_assignees SET assigned_at = '2026-03-04 05:06:07' WHERE ticket_id = ? AND user_id = ?", [t1, A]);
    const sinceIn = async (q, col) => { const x = await board(f, q), t = (x.body.cells || x.body.columns.map(c => ({ ...c, column: c.key }))).filter(c => c.column === String(col)).flatMap(c => c.tickets).find(y => y.id === t1); return t && (t.since === null ? null : new Date(t.since).getTime()); };
    const db1 = await one('SELECT stage_changed_at AS s, team_since AS t FROM tickets WHERE id = ?', [t1]), db2 = await one('SELECT assigned_at AS s FROM ticket_assignees WHERE ticket_id = ? AND user_id = ?', [t1, A]);
    const got = [await sinceIn({}, 'open'), await sinceIn({ rows: 'organization' }, 'open'), await sinceIn({ group: 'team' }, team), await sinceIn({ group: 'assignee' }, A), await sinceIn({ group: 'priority' }, 'urgent')];
    check(`${P}depuis quand dans la colonne : statut, équipe, personne ; rien pour une priorité, qui n'a pas de date`, got.join() === [new Date(db1.s).getTime(), new Date(db1.s).getTime(), new Date(db1.t).getTime(), new Date(db2.s).getTime(), null].join(), JSON.stringify(got));

    // ── Two people at once, on who has a ticket ──
    const url = `/api/tickets/${t1}/assignees`;
    r = await a('POST', url, { user_id: B, expected: [] });
    check(`${P}une personne ajoutée sur une liste périmée : refusé, avec la liste d'aujourd'hui`, r.status === 409 && r.body.conflict?.current.map(x => String(x.id)).join() === A && (await db('SELECT 1 FROM ticket_assignees WHERE ticket_id = ?', [t1])).length === 1, say(r));
    r = [await a('POST', url, { user_id: B, expected: [A] }), await a('DELETE', `${url}/${A}`, { expected: [A] }), await a('DELETE', `${url}/${A}`, { expected: [B, A] })];
    check(`${P}avec la bonne liste, dans n'importe quel ordre : fait`, r.map(x => x.status).join() === '200,409,200' && (await db('SELECT user_id FROM ticket_assignees WHERE ticket_id = ?', [t1])).map(x => x.user_id).join() === B, r.map(say).join());
    r = [await a('POST', url, { user_id: A }), await n('DELETE', `${url}/${B}`, {})];
    check(`${P}sans valeur attendue, comme avant ; sans droit, refusé`, r[0].status === 200 && r[1].status === 403, r.map(say).join());

    // ── A view keeps how the board shows it ──
    r = await a('POST', '/api/ticket-views', { name: 'Vue v224', filters: { priority: 'urgent', board: 'groupe=team&lignes=priority' } });
    const list = (await a('GET', '/api/tickets', undefined, { ...r.body.filters, subject: SUBJECT })).body, kept = (await a('GET', '/api/ticket-views')).body.find(v => v.id === r.body.id);
    check(`${P}vue enregistrée avec sa présentation ; la liste l'ignore`, kept?.filters.board === 'groupe=team&lignes=priority' && list.tickets?.length === 1 && list.tickets[0].id === t1, say([kept, list]));
    if (r.body.id) await a('DELETE', `/api/ticket-views/${r.body.id}`);

    // ── 2000 tickets, 40 organisations ──
    const many = []; for (let i = 0; i < 40; i++) many.push((await db('INSERT INTO organizations (name) VALUES (?)', [`Masse v224 ${String(i).padStart(2, '0')}`])).insertId);
    const rows = Array.from({ length: 2000 }, (_, i) => [OWNER, 'k demandeur', `v224-m${i}`, 'Masse v224', 'open', ['open', 'waiting', 'in_progress'][i % 3], many[i % 40]]);
    await db('INSERT INTO tickets (owner_id, owner_tag, channel_id, subject, status, stage, organization_id) VALUES ?', [rows]);
    const t0 = Date.now(); r = await f('GET', '/api/tickets/board', undefined, { subject: 'Masse v224', rows: 'organization' }); const took = Date.now() - t0;
    const more = await f('GET', '/api/tickets/board', undefined, { subject: 'Masse v224', rows: 'organization', upto: 60 }), sum = x => x.body.cells.reduce((s, c) => s + c.total, 0);
    const first = r.body.cells[0], rest = await f('GET', '/api/tickets/board', undefined, { subject: 'Masse v224', rows: 'organization', row: first.row, column: first.column, offset: 10 });
    check(`${P}2000 tickets : 30 lignes, 10 cartes par case, les vrais totaux, sans attendre (${took} ms)`, r.body.total === 2000 && r.body.lines.length === 30 && r.body.moreLines === 10 && r.body.cells.every(c => c.tickets.length <= 10) && sum(r) === 1500 && sum(more) === 2000 && took < 5000, `${took} ms ${say(r).slice(0, 300)}`);
    check(`${P}la suite d'une case ne répète rien`, rest.body.cell?.total === first.total && rest.body.cell.tickets.length === first.total - 10 && !rest.body.cell.tickets.some(t => first.tickets.some(x => x.id === t.id)), say(rest).slice(0, 400));
    await db("DELETE FROM tickets WHERE subject = 'Masse v224'"); await db("DELETE FROM organizations WHERE name LIKE 'Masse v224%'");

    // ── Objects: what waits ──
    const O = '/api/objects', type = async body => { const x = await f('POST', `${O}/types`, body); if (x.body.id) typeIds.push(x.body.id); return x; };
    const today = (await one("SELECT DATE_FORMAT(CURDATE(), '%Y-%m-%d') AS d")).d, day = d => new Date(Date.parse(`${today}T00:00:00Z`) + d * 864e5).toISOString().slice(0, 10);
    const badWatch = await type({ name: 'KO v224', fields: [{ label: 'Fin', type: 'date', watch: 400 }] });
    const T = (await type({ name: 'Véhicule v224', plural: 'Véhicules v224', gradeIds: [], fields: [{ label: 'Plaque', type: 'text' }, { label: 'Contrôle', type: 'date', watch: 30 }, { label: 'Acheté le', type: 'date' }, { label: 'Places', type: 'number' }, { label: 'Suit', type: 'object', target: 'self' }] })).body.id;
    const H = (await type({ name: 'Secret v224', gradeIds: [gN], fields: [{ label: 'Fin', type: 'date', watch: 30 }] })).body.id;
    const make = async (name, fields = {}, typeId = T) => (await f('POST', O, { typeId, name, fields })).body.id;
    const late = await make('VA', { controle: day(-3), plaque: 'AA' }), soon = await make('VB', { controle: day(30), achete_le: day(-900) }), far = await make('VC', { controle: day(31), plaque: 'CC' }); await make('caché', { fin: day(-1) }, H);
    const group = (x, key) => x.body.groups?.find(g => g.typeId === T && g.key === key);
    r = await a('GET', `${O}/attention`);
    check(`${P}dates surveillées proches ou passées seulement, la plus ancienne d'abord ; un type caché n'est pas compté`, badWatch.status === 400 && group(r, 'controle')?.items.map(x => x.id).join() === [late, soon].join() && group(r, 'controle').late === 1 && !group(r, 'achete_le') && !r.body.groups.some(g => g.typeId === H), say(r));
    const shownType = (await f('GET', `${O}/types`)).body.types.find(t => t.id === T), fields = shownType.fields.map(x => (x.key === 'plaque' ? { ...x, required: true } : x));
    const put = [await f('PUT', `${O}/types/${T}`, { ...shownType, fields, expected: shownType.version }), await f('PUT', `${O}/types/${T}`, { ...shownType, name: 'écrasé', expected: shownType.version }), await a('PUT', `${O}/types/${T}`, { ...shownType })];
    check(`${P}type : le second à l'enregistrer est refusé, sans droit aussi`, put.map(x => x.status).join() === '200,409,403' && (await f('GET', `${O}/types`)).body.types.find(t => t.id === T).name === 'Véhicule v224', put.map(say).join().slice(0, 600));
    r = await a('GET', `${O}/attention`, undefined, { type: T, field: 'plaque', kind: 'empty' });
    check(`${P}champ devenu obligatoire et resté vide : signalé`, r.body.groups?.length === 1 && r.body.groups[0].items.map(x => x.id).join() === String(soon) && r.body.total === 1, say(r));
    r = await a('PUT', `${O}/${soon}`, { fields: { plaque: 'BB' }, expected: { fields: { plaque: null } } });
    check(`${P}rempli sur place : plus rien ne l'attend`, r.status === 200 && !group(await a('GET', `${O}/attention`), 'plaque'), say(r));

    // ── Two people on the same record ──
    r = await b('PUT', `${O}/${soon}`, { fields: { plaque: 'ZZ' }, expected: { fields: { plaque: null } } });
    check(`${P}fiche changée entre-temps : refusé, avec la valeur et le nom de l'autre`, r.status === 409 && r.body.conflict?.current === 'BB' && r.body.conflict.by === 'k anna' && (await a('GET', `${O}/${soon}`)).body.fields.plaque === 'BB', say(r));
    r = await Promise.all([a('PUT', `${O}/${far}`, { fields: { plaque: 'C1' } }), b('PUT', `${O}/${far}`, { fields: { places: 5 } }), f('PUT', `${O}/${far}`, { name: 'VC bis' })]);
    const now = (await a('GET', `${O}/${far}`)).body;
    check(`${P}trois changements au même moment, sur des valeurs différentes : aucun n'efface l'autre`, r.every(x => x.status === 200) && now.fields.plaque === 'C1' && now.fields.places === 5 && now.name === 'VC bis', say(now));

    // ── History in words, and through what the reader may see ──
    const contact = async (value, name) => { const id = (await db('INSERT INTO contacts (display_name, email) VALUES (?, ?)', [name, `${value}@v224.test`])).insertId; await db("INSERT INTO contact_identities (value, contact_id, kind) VALUES (?, ?, 'discord')", [value, id]); return id; };
    const who = await contact(OWNER, 'Rosa v224');
    await a('PUT', `${O}/${late}`, { contactId: who, organizationId: orgs[0], fields: { suit: far } });
    await a('POST', `${O}/ticket/${t1}`, { objectId: late }); await f('POST', `${O}/ticket/${secret}`, { objectId: late }); await a('DELETE', `${O}/ticket/${t1}/${late}`);
    r = (await a('GET', `${O}/${late}`)).body.history; const whole = (await f('GET', `${O}/${late}`)).body.history, line = r.find(h => h.changes.contact_id)?.changes;
    check(`${P}historique : des noms, pas des numéros`, line?.contact_id.after === 'Rosa v224' && line.organization_id.after === 'Org v224 A' && line.Suit.after === 'VC bis', say(r));
    check(`${P}historique : tickets reliés et détachés, un confidentiel seulement pour qui le voit`, JSON.stringify(r.filter(h => h.changes.ticket).map(h => [h.changes.ticket.id, h.changes.ticket.linked])) === JSON.stringify([[t1, false], [t1, true]]) && whole.some(h => h.changes.ticket?.id === secret), say([r, whole]));

    // ── Import seen before it writes ──
    const csv = 'Voiture;Immat;Contrôle;Sièges;Suit;E-mail\nVA;AA;;;;\nVN;NN;31/12/2030;"1 234,5";;\nVM;MM;;;VN;\nVN;N2;;;;\nVK;KK;32/12/2030;;;\nVL;LL;;;;inconnu@v224.test', count = async () => Number((await one('SELECT COUNT(*) AS n FROM custom_objects WHERE type_id = ?', [T])).n);
    const n0 = await count(), mapping = { Voiture: 'name', Immat: 'field:plaque', 'Sièges': 'field:places' };
    const guess = await a('POST', `${O}/types/${T}/import/preview`, { csv }), target = h => guess.body.columns?.find(c => c.header === h)?.target;
    check(`${P}import : les colonnes sont reconnues par leur nom, les autres attendent un choix`, target('Contrôle') === 'field:controle' && target('E-mail') === 'contact' && target('Voiture') === '' && guess.body.columns[0].sample === 'VA', say(guess));
    const plan = await a('POST', `${O}/types/${T}/import/preview`, { csv, mapping });
    check(`${P}import : l'aperçu dit tout, ligne par ligne, et n'écrit rien`, plan.body.created === 2 && plan.body.updated === 1 && plan.body.unchanged === 1 && plan.body.errors.length === 2 && plan.body.rows.update[0].sameAs === 3 && await count() === n0, say(plan));
    r = await a('POST', `${O}/types/${T}/import`, { csv, mapping, options: { unknown: 'without' } });
    const vn = (await a('GET', O, undefined, { type: T, q: 'VN' })).body.objects.find(x => x.name === 'VN'), vm = (await a('GET', O, undefined, { type: T, q: 'MM' })).body.objects[0];
    check(`${P}import : puis il écrit la même chose, dates et nombres d'ici compris`, r.body.created === 3 && r.body.updated === 1 && r.body.errors.length === 1 && await count() === n0 + 3 && vn?.fields.controle === '2030-12-31' && vn.fields.places === 1234.5 && vn.fields.plaque === 'N2' && vm?.fields.suit === vn.id, say([r, vn, vm]));
    r = await Promise.all([n('POST', `${O}/types/${T}/import/preview`, { csv }), a('POST', `${O}/types/${H}/import/preview`, { csv }), a('POST', `${O}/types/${T}/import/preview`, { csv: '' })]);
    check(`${P}import : droit, type caché et fichier vide vérifiés aussi pour l'aperçu`, r.map(x => x.status).join() === '403,404,400', r.map(x => x.status).join());

    // ── From the ticket ──
    r = await a('POST', O, { typeId: T, name: 'Du ticket v224', fields: { plaque: 'TT', controle: day(-1) }, ticketId: t1 });
    const seen = (await a('GET', `${O}/ticket/${t1}`)).body.objects;
    check(`${P}créé depuis le ticket : lié, au nom du demandeur et de son organisation, avec ce qui l'attend`, r.status === 200 && r.body.contactId === who && r.body.organizationId === orgs[0] && seen.length === 1 && seen[0].id === r.body.id && seen[0].waits?.[0]?.late === true, say([r, seen]));
    const n1 = await count(); r = await a('POST', O, { typeId: T, name: 'Interdit', fields: { plaque: 'x' }, ticketId: secret });
    check(`${P}depuis un ticket qu'on ne voit pas : introuvable, et rien n'est créé`, r.status === 404 && await count() === n1, say(r));
  } finally {
    if (typeIds.length) { await db('DELETE FROM custom_objects WHERE type_id IN (?)', [typeIds]); await db('DELETE FROM object_types WHERE id IN (?)', [typeIds]); }
    await db('DELETE FROM tickets WHERE channel_id LIKE ?', ['v224-%']); await db("DELETE FROM contacts WHERE display_name = 'Rosa v224'"); await db('DELETE FROM contact_identities WHERE value = ?', [OWNER]);
    await db("DELETE FROM organizations WHERE name LIKE 'Org v224%' OR name LIKE 'Masse v224%'"); await db('DELETE FROM teams WHERE id = ?', [team]); await db('DELETE FROM ticket_tags WHERE id = ?', [tag]);
    await db('DELETE FROM grades WHERE id IN (?)', [[gA, gN]]); await db('DELETE FROM user_grades WHERE user_id IN (?)', [people.map(p => p[0])]); await db('DELETE FROM dashboard_users WHERE user_id IN (?)', [people.map(p => p[0])]);
  }
};

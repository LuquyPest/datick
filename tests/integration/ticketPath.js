// v16.4: the types of the ticket fields (what is accepted, filtered, asked in a private message, asked by
// a workflow, carried by the configuration), their order, and the next openings of a recurring ticket
module.exports.testTicketPath = async function testTicketPath({ check, req, db, G, sessions, mkSession }) {
  const P = 'v16.4: ';
  const F = '100000000000164001', S = '100000000000164002', say = r => JSON.stringify([r.status, r.body]).slice(0, 700);
  for (const [id, name, role] of [[F, 'v164f', 'fondateur'], [S, 'v164s', 'support']]) await db('INSERT INTO dashboard_users (user_id, username, role) VALUES (?, ?, ?)', [id, name, role]);
  for (const [k, id, name, role] of [['V164F', F, 'v164f', 'fondateur'], ['V164S', S, 'v164s', 'support']]) await mkSession(k, { user: { id, username: name, role }, currentGuildId: G });
  const f = (method, path, body) => req(method, path, { sid: sessions.V164F, body }), s = (method, path, body) => req(method, path, { sid: sessions.V164S, body });
  const TF = require('../../utils/ticketFields');
  const before = (await db('SELECT id FROM ticket_fields ORDER BY position, id')).map(x => x.id);
  try {
    // ── The types ──
    const make = async b => f('POST', '/api/fields', { subject: 'v164', position: 900, ...b });
    const bad = await Promise.all([make({ label: 'A164', type: 'select' }), make({ label: 'B164', type: 'select', choices: ['Un seul'] }), make({ label: 'C164', type: 'multi', choices: ['Un, deux', 'Trois'] }), make({ label: 'D164', type: 'couleur' })]);
    check(P + 'liste sans choix, choix avec virgule ou type inconnu : refusés', bad.every(r => r.status === 400), bad.map(say).join());
    const list = await make({ label: 'Site 164', type: 'select', choices: ['Paris', 'Paris Nord', ' Lyon ', 'Lyon'] });
    const multi = await make({ label: 'Outils 164', type: 'multi', choices: ['Portable', 'Écran', 'Casque'] });
    const date = await make({ label: 'Livraison 164', type: 'date' }), box = await make({ label: 'Vérifié 164', type: 'checkbox' }), text = await make({ label: 'Note 164', type: 'text' });
    check(P + 'liste, choix multiple, date et case créés, choix en double réunis', [list, multi, date, box].every(r => r.status === 200) && list.body.choices.join() === 'Paris,Paris Nord,Lyon' && date.body.choices.length === 0, [list, multi].map(say).join());
    const ticket = async (n, subject = 'v164') => (await db("INSERT INTO tickets (owner_id, owner_tag, channel_id, subject, status) VALUES (?, 'v164', ?, ?, 'open')", ['200000000000164001', `10000000000016400${n}`, subject])).insertId;
    const t1 = await ticket(1), t2 = await ticket(2);
    const put = (t, values, extra) => f('PUT', `/api/tickets/${t}/fields`, { values, ...extra });
    const val = async (t, id) => (await db('SELECT value FROM ticket_field_values WHERE ticket_id = ? AND field_id = ?', [t, id]))[0]?.value;
    let r = await put(t1, { [list.body.id]: 'paris', [multi.body.id]: ['Casque', 'Portable'], [date.body.id]: '31/01/2027', [box.body.id]: true });
    check(P + 'valeurs rangées : choix tels que réglés, date AAAA-MM-JJ, case oui', r.status === 200 && await val(t1, list.body.id) === 'Paris' && await val(t1, multi.body.id) === 'Portable, Casque' && await val(t1, date.body.id) === '2027-01-31' && await val(t1, box.body.id) === 'oui', say(r));
    const refusals = await Promise.all([[list, 'Marseille'], [multi, 'Portable, Chaise'], [date, '2027-02-30'], [box, 'peut-être']].map(([x, v]) => put(t1, { [x.body.id]: v })));
    check(P + 'valeur hors choix, date qui n existe pas, case ni oui ni non : refusées, rien d écrit', refusals.every(x => x.status === 400) && await val(t1, date.body.id) === '2027-01-31', refusals.map(say).join());
    await put(t2, { [list.body.id]: 'Paris Nord', [multi.body.id]: 'Écran', [box.body.id]: 'non', [text.body.id]: 'Paris Nord' });
    await put(t1, { [text.body.id]: 'à Paris' });
    const found = async (field, value) => ((await f('GET', `/api/tickets?status=open&limit=100&field=${field.body.id}&fieldValue=${encodeURIComponent(value)}`)).body.tickets || []).map(t => t.id).sort().join();
    const both = [t1, t2].sort().join();
    const got = [await found(list, 'Paris'), await found(multi, 'Casque'), await found(multi, 'Cas'), await found(box, 'non'), await found(text, 'Paris')];
    check(P + 'filtre : un choix entier pour les listes, une partie pour le texte', got.join('|') === [t1, t1, '', t2, both].join('|'), got.join('|'));

    // ── A choice renamed since ──
    r = await f('PATCH', `/api/fields/${list.body.id}`, { choices: ['Paris Centre', 'Lyon'] });
    const shown = (await f('GET', `/api/tickets/${t1}`)).body, kept = (shown.fields || shown.ticket?.fields || []).find(x => x.id === list.body.id);
    check(P + 'choix renommé : le ticket garde l ancienne valeur, la fiche reçoit les nouveaux choix', r.status === 200 && kept?.value === 'Paris' && kept.choices.join() === 'Paris Centre,Lyon', JSON.stringify(kept));
    r = await f('PATCH', `/api/fields/${text.body.id}`, { type: 'select' });
    check(P + 'texte changé en liste sans donner de choix : refusé', r.status === 400, say(r));
    r = await f('PATCH', `/api/fields/${list.body.id}`, { active: false });
    check(P + 'une modification sans rapport garde les choix', r.status === 200 && r.body.choices.length === 2, say(r));
    await f('PATCH', `/api/fields/${list.body.id}`, { active: true });

    // ── In a private message ──
    const ask = (x, v) => TF.parseFieldAnswer({ ...x.body, required: false }, v, ['passer']);
    const answers = [ask(list, '2').value, ask(list, 'lyon').value, ask(multi, '1, casque').value, ask(date, '5/3/2027').value, ask(box, 'Oui').value, ask(box, 'non').value, ask(list, 'passer').value, ask(list, '9').error, ask(box, 'bof').error];
    check(P + 'message privé : numéro ou nom d un choix, date écrite, oui ou non, passer', JSON.stringify(answers) === JSON.stringify(['Paris Nord', 'Lyon', 'Portable, Casque', '2027-03-05', 'oui', 'non', '', 'choice', 'checkbox']), JSON.stringify(answers));
    const asked = (await TF.applicableFields(db, 'v164')).find(x => x.id === multi.body.id), help = TF.questionHelp(asked, require('../../utils/i18n').t);
    check(P + 'la question montre les choix numérotés', help.includes('1. Portable') && help.includes('3. Casque'), help);

    // ── Rules and workflow ──
    const { FILTER_SQL } = TF;
    check(P + 'filtre lié par paramètres', !FILTER_SQL.includes('${') && (FILTER_SQL.match(/\?/g) || []).length === TF.filterParams('x').length);
    check(P + 'champ demandé par le workflow : une case doit être cochée', !TF.isFilled({ type: 'checkbox' }, 'non') && TF.isFilled({ type: 'checkbox' }, 'oui') && TF.isFilled({ type: 'text' }, 'non'));

    // ── The order ──
    const ids = (await f('GET', '/api/fields?counts=1')).body, mine = ids.map(x => x.id);
    check(P + 'nombre de tickets de chaque champ', ids.find(x => x.id === list.body.id)?.tickets === 2 && ids.find(x => x.id === date.body.id)?.tickets === 1, JSON.stringify(ids.map(x => [x.label, x.tickets])));
    const turned = [...mine].reverse();
    r = await f('PUT', '/api/fields/order', { ids: turned });
    const after = (await f('GET', '/api/fields')).body.map(x => x.id);
    const [short, forbidden] = [await f('PUT', '/api/fields/order', { ids: mine.slice(1) }), await s('PUT', '/api/fields/order', { ids: mine })];
    check(P + 'ordre changé d un coup ; liste incomplète et personne sans droit refusées', r.status === 200 && after.join() === turned.join() && short.status === 409 && forbidden.status === 403, [say(r), short.status, forbidden.status].join());

    // ── Configuration carried to another space ──
    const conf = await require('../../utils/configTransfer').exportConfig(db).catch(e => ({ error: e.message }));
    const line = (conf.fields || conf.data?.fields || []).find(x => x.label === 'Outils 164');
    check(P + 'export de la configuration : le type et les choix', line?.type === 'multi' && line.choices.join() === 'Portable,Écran,Casque', JSON.stringify(line || Object.keys(conf)));

    // ── Next openings ──
    r = await f('POST', '/api/recurring/preview', { frequency: 'weekly', weekday: 1, time: '09:00', timezone: 'Europe/Paris' });
    const days = (r.body.dates || []).map(d => new Date(d));
    check(P + 'cinq prochaines ouvertures, sans rien enregistrer', r.status === 200 && days.length === 5 && days.every((d, i) => d.getUTCDay() === 1 && (!i || d > days[i - 1])), say(r));
    r = await f('POST', '/api/recurring/preview', { frequency: 'weekly', weekday: 9, time: '09:00' });
    check(P + 'périodicité impossible : dite', r.status === 400, say(r));
  } finally {
    await db("DELETE FROM tickets WHERE owner_id = '200000000000164001'");
    await db("DELETE FROM ticket_fields WHERE subject = 'v164'");
    for (const [i, id] of before.entries()) await db('UPDATE ticket_fields SET position = ? WHERE id = ?', [i, id]);
    await db('DELETE FROM dashboard_users WHERE user_id IN (?)', [[F, S]]);
  }
};

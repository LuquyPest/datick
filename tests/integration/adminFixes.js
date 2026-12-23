// v16.1: a panel already on Discord survives its edition, the Kanban board counts every ticket, a grade
// can be edited by whoever manages the grades, a form is created off when asked
module.exports.testAdminFixes = async function testAdminFixes({ check, req, app, db, G, sessions, mkSession, fakeClient, channels, mkChannel }) {
  const P = 'v16.1: ';
  const F = '100000000000161001', S = '100000000000161002', M = '200000000000161003', CH = '900000000000161004';
  const say = r => JSON.stringify([r.status, r.body]).slice(0, 700);
  for (const [id, role] of [[F, 'fondateur'], [S, 'support']]) await db('INSERT INTO dashboard_users (user_id, username, role) VALUES (?, ?, ?)', [id, `v161${role[0]}`, role]);
  await mkSession('V161F', { user: { id: F, username: 'v161f', role: 'fondateur' }, currentGuildId: G });
  await mkSession('V161S', { user: { id: S, username: 'v161s', role: 'support' }, currentGuildId: G });
  const as = who => (method, path, body) => req(method, path, { sid: sessions[who], body });
  const f = as('V161F'), s = as('V161S');

  // ── Panels ──
  const edits = [], ch = mkChannel(CH, G);
  let there = true;
  ch.messages = { fetch: async id => (there && typeof id === 'string' ? { id, edit: async p => { edits.push(p); } } : null), delete: async () => {} };
  channels.set(CH, ch);
  let r = await f('POST', '/api/panels', { name: 'Panel v161', title: 'Aide', buttons: [{ label: 'Ouvrir' }, { label: 'Facture', subject: 'Facture' }, { label: 'Autre' }] });
  const panel = r.body, ids = panel.buttons.map(b => b.id);
  r = await f('POST', `/api/panels/${panel.id}/publish`, { channel_id: CH });
  const messageId = r.body.message_id;
  r = await f('PATCH', `/api/panels/${panel.id}`, { title: 'Aide en ligne', buttons: [panel.buttons[2], { ...panel.buttons[0], label: 'Ouvrir un ticket' }, { label: 'Nouveau' }] });
  const after = r.body.buttons || [];
  check(P + 'modifier un panel garde le numéro de ses boutons, même renommés ou déplacés', r.status === 200 && after[0]?.id === ids[2] && after[1]?.id === ids[0] && after[1].label === 'Ouvrir un ticket' && after.length === 3 && !ids.includes(after[2].id), say(r));
  const sentIds = (edits[0]?.components || []).flatMap(row => row.toJSON().components.map(c => c.custom_id));
  check(P + 'le message déjà publié suit, avec les mêmes boutons', r.body.discord?.ok === true && edits.length === 1 && edits[0].embeds[0].toJSON().title === 'Aide en ligne' && sentIds.join() === after.map(b => `panel_btn_${b.id}`).join(), JSON.stringify([r.body.discord, sentIds]));
  there = false;
  r = await f('PATCH', `/api/panels/${panel.id}`, { title: 'Sans message' });
  check(P + 'message disparu de Discord : le panel est enregistré et la réponse le dit', r.status === 200 && r.body.title === 'Sans message' && r.body.discord?.ok === false && r.body.discord.reason === 'gone', say(r));
  const plain = (await f('POST', '/api/panels', { name: 'Panel v161 bis', buttons: [{ label: 'A' }] })).body;
  r = await f('PATCH', `/api/panels/${plain.id}`, { buttons: [{ id: ids[0], label: 'Volé' }] });
  const [mine] = await db('SELECT label, panel_id FROM panel_buttons WHERE id = ?', [ids[0]]);
  check(P + 'un numéro venu d un autre panel ne lui prend pas son bouton', r.status === 200 && r.body.discord === undefined && mine?.label === 'Ouvrir un ticket' && mine.panel_id === panel.id, JSON.stringify([say(r), mine]));

  // A button published before v16.1: its number is gone, its label is still there
  const click = async (customId, label, message = messageId) => {
    const out = {};
    await app('./events/interactionCreate').execute(fakeClient, {
      customId, guildId: G, guild: { id: G }, channelId: CH, values: [], message: { id: message, embeds: [] }, component: { label }, user: { id: M, username: 'v161m' }, member: null, locale: 'fr',
      isButton: () => true, isStringSelectMenu: () => false, isAnySelectMenu: () => false, isUserSelectMenu: () => false, isModalSubmit: () => false, isChatInputCommand: () => false, isMessageContextMenuCommand: () => false, isAutocomplete: () => false,
      reply: async p => { out.reply = p.content; }, deferReply: async () => {}, editReply: async p => { out.reply = p.content; }, followUp: async p => { out.reply = p.content; }, showModal: async m => { out.modal = m.toJSON(); },
    });
    return out;
  };
  const revived = await click('panel_btn_99999999', 'Autre'), dead = await click('panel_btn_99999999', 'Inconnu'), other = await click('panel_btn_99999999', 'Autre', '1');
  check(P + 'un bouton publié avant garde sa fonction, retrouvé par son message et son texte', revived.modal?.custom_id === `panel_form_${ids[2]}`, JSON.stringify(revived));
  check(P + 'un bouton vraiment supprimé répond toujours qu il n est plus valable', !dead.modal && !!dead.reply && !other.modal && !!other.reply, JSON.stringify([dead, other]));

  // ── Forms ──
  r = await f('POST', '/api/forms', { name: 'Form v161', active: 0, fields: [{ label: 'Un' }, { label: 'Deux' }] });
  const form = r.body, on = (await f('POST', '/api/forms', { name: 'Form v161 bis', fields: [] })).body;
  check(P + 'formulaire créé inactif s il est décoché, actif sinon', r.status === 201 && !Number(form.active) && Number(on.active) === 1, say(r));
  r = await f('PATCH', `/api/forms/${form.id}`, { fields: [{ ...form.fields[1], label: 'Deux bis' }, form.fields[0]] });
  check(P + 'modifier un formulaire garde le numéro de ses questions', r.status === 200 && r.body.fields.map(x => x.id).join() === [form.fields[1].id, form.fields[0].id].join() && !Number(r.body.active), say(r));
  r = await f('PATCH', `/api/forms/${form.id}`, { name: 'Refusé', fields: [{ label: '' }] });
  const [kept] = await db('SELECT name FROM intake_forms WHERE id = ?', [form.id]);
  check(P + 'question invalide : rien n est changé', r.status === 400 && kept.name === 'Form v161', JSON.stringify([say(r), kept]));

  // The import of a configuration keeps them too
  const T = app('./utils/configTransfer'), data = JSON.parse(JSON.stringify(await T.exportConfig(db)));
  for (const [k, v] of Object.entries(data)) if (Array.isArray(v) && !['panels', 'forms'].includes(k)) data[k] = [];
  await T.importConfig(db, data, { includeDiscordIds: false, actor: { id: F, username: 'v161f' }, applyConfig: async () => ({}) });
  const again = (await db('SELECT id FROM panel_buttons WHERE panel_id = ? ORDER BY position', [panel.id])).map(b => b.id);
  check(P + 'réimporter la configuration garde les boutons publiés', again.join() === after.map(b => b.id).join(), JSON.stringify([again, after.map(b => b.id)]));

  // ── Kanban ──
  const mk = async (n, o) => { for (let i = 0; i < n; i++) await db('INSERT INTO tickets (owner_id, owner_tag, channel_id, status, stage, subject) VALUES (?, ?, ?, ?, ?, ?)', [M, 'v161m', `v161-${o.stage}-${o.status}-${i}`, o.status, o.stage, 'Kanban v161']); };
  await mk(63, { status: 'open', stage: 'waiting' }); await mk(2, { status: 'open', stage: 's_999999' }); await mk(23, { status: 'closed', stage: 'open' });
  r = await f('GET', '/api/tickets/board?subject=Kanban%20v161');
  const col = (x, k) => x.body.columns?.find(c => c.key === k) || { tickets: [] };
  check(P + 'kanban : chaque colonne compte tous ses tickets', r.status === 200 && col(r, 'waiting').total === 63 && col(r, 'waiting').tickets.length === 50 && col(r, 'closed').total === 23 && col(r, 'closed').tickets.length === 23, JSON.stringify(r.body.columns?.map(c => [c.key, c.total, c.tickets.length]) || r.body));
  check(P + 'kanban : un statut supprimé se retrouve dans « Ouvert »', col(r, 'open').total === 2 && col(r, 'open').tickets.length === 2, JSON.stringify(col(r, 'open').total));
  const first = new Set(col(r, 'waiting').tickets.map(t => t.id));
  r = await f('GET', '/api/tickets/board?subject=Kanban%20v161&column=waiting&offset=50');
  check(P + 'kanban : la suite d une colonne, sans doublon', r.body.columns?.length === 1 && col(r, 'waiting').tickets.length === 13 && col(r, 'waiting').tickets.every(t => !first.has(t.id)), say(r));
  const [hid] = await db("SELECT id FROM tickets WHERE subject = 'Kanban v161' AND status = 'closed' LIMIT 1");
  await db('UPDATE tickets SET visibility_grade_id = -1 WHERE id = ?', [hid.id]);
  const gid = (await db("INSERT INTO grades (name) VALUES ('Grade v161')")).insertId, mine2 = (await db("INSERT INTO grades (name) VALUES ('Chef v161')")).insertId;
  const no = await s('GET', '/api/tickets/board'), bad = await f('GET', '/api/tickets/board?column=nimporte');
  for (const p of ['view_tickets', 'manage_grades']) await db('INSERT INTO grade_permissions (grade_id, permission) VALUES (?, ?)', [mine2, p]);
  await db("INSERT INTO user_grades (user_id, grade_id, assigned_by_id, assigned_by_tag) VALUES (?, ?, 'x', 'x')", [S, mine2]);
  r = await s('GET', '/api/tickets/board?subject=Kanban%20v161');
  check(P + 'kanban : droits et visibilité comme la liste', no.status === 403 && bad.status === 400 && col(r, 'closed').total === 22 && !col(r, 'closed').tickets.some(t => t.id === hid.id), JSON.stringify([no.status, bad.status, col(r, 'closed').total]));

  // ── Grades ── the request the screen now sends, without the hierarchy
  const edit = await s('PATCH', `/api/grades/${gid}`, { name: 'Grade v161 bis', color: '#112233' }), move = await s('PATCH', `/api/grades/${gid}`, { parent_id: null });
  check(P + 'grade modifié sans être fondateur, sa place dans la hiérarchie toujours réservée', edit.status === 200 && move.status === 403, JSON.stringify([edit.status, move.status]));

  await db("DELETE FROM tickets WHERE owner_id = ?", [M]);
  await db('DELETE FROM ticket_panels WHERE id IN (?)', [[panel.id, plain.id]]);
  await db('DELETE FROM intake_forms WHERE id IN (?)', [[form.id, on.id]]);
  await db('DELETE FROM grades WHERE id IN (?)', [[gid, mine2]]);
  await db('DELETE FROM dashboard_users WHERE user_id IN (?)', [[F, S]]);
  channels.delete(CH);
};

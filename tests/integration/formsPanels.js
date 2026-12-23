// v16.2: the questions of the opening forms have types, on Discord (window), in private messages and in
// the member space; a panel shows buttons or a list, is copied, and says when it changed since published
module.exports.testFormsPanels = async function testFormsPanels({ check, req, app, db, G, sessions, mkSession, fakeClient, channels, mkChannel, memberDms, memberRoles, redis }) {
  const P = 'v16.2: ';
  const F = '100000000000162001', M = '200000000000000057', CH = '900000000000162003', W = '200000000000000058';
  const say = r => JSON.stringify([r.status, r.body]).slice(0, 700);
  await db('INSERT INTO dashboard_users (user_id, username, role) VALUES (?, ?, ?)', [F, 'v162f', 'fondateur']);
  await mkSession('V162F', { user: { id: F, username: 'v162f', role: 'fondateur' }, currentGuildId: G });
  await mkSession('V162W', { member: { id: W, username: 'v162w', avatar: null } });
  for (const id of [M, W]) memberRoles.set(id, new Map());
  await redis.del(`memberguilds:${W}`);
  const f = (method, path, body) => req(method, path, { sid: sessions.V162F, body });
  const [cfg] = await db('SELECT ticket_subjects, faq_enabled, intake_form_enabled, max_tickets_per_day, bot_language FROM guild_config WHERE id = 1');
  await db("UPDATE guild_config SET ticket_subjects = ?, faq_enabled = 0, intake_form_enabled = 1, max_tickets_per_day = 50, bot_language = 'fr' WHERE id = 1", [JSON.stringify(['Sujet v162'])]);
  app('./utils/i18n').clearGuildLanguageCache?.(G);
  await db('UPDATE intake_forms SET active = 0 WHERE subject IS NULL');

  // ── What a form may ask ──
  const FIELDS = [
    { label: 'Matériel', type: 'radio', choices: ['Portable', 'Écran', 'Portable'], help: 'Un seul.', required: true },
    { label: 'Accessoires', type: 'multi', choices: ['Sac', 'Souris, sans fil', 'Casque'], required: false },
    { label: 'Combien', type: 'number', placeholder: '2', required: true },
    { label: 'Pour quand', type: 'date', required: false },
    { label: 'Photo', type: 'file', required: false },
  ];
  let r = await f('POST', '/api/forms', { name: 'Form v162', subject: 'Sujet v162', fields: FIELDS });
  const form = r.body;
  check(P + 'les questions gardent leur type, leurs choix sans doublon et leur aide', r.status === 201 && form.fields?.map(x => x.type).join() === 'radio,multi,number,date,file' && form.fields[0].choices.join() === 'Portable,Écran' && form.fields[0].help === 'Un seul.' && form.fields[1].required === false, say(r));
  const refused = [];
  for (const [what, fields] of [['étape', [{ label: 'A', type: 'step' }]], ['matériel', [{ label: 'A', type: 'asset' }]], ['collègue', [{ label: 'A', type: 'person' }]], ['six', Array(6).fill({ label: 'A' })], ['libellé', [{ label: 'x'.repeat(46) }]],
    ['un choix', [{ label: 'A', type: 'select', choices: ['seul'] }]], ['aide', [{ label: 'A', help: 'x'.repeat(101) }]], ['condition', [{ label: 'A' }, { label: 'B', showIf: { key: 'q0', equals: 'x' } }]], ['longueurs', [{ label: 'A', type: 'text', min_length: 9, max_length: 3 }]]]) {
    const x = await f('PATCH', `/api/forms/${form.id}`, { name: 'Refusé', fields });
    refused.push([what, x.status, x.body.error]);
  }
  const [kept] = await db('SELECT name, (SELECT COUNT(*) FROM intake_form_fields WHERE form_id = f.id) AS n FROM intake_forms f WHERE id = ?', [form.id]);
  check(P + 'ce que Discord refuse est dit avant l enregistrement, rien n est changé', refused.every(x => x[1] === 400 && x[2]) && /Discord/.test(refused[0][2]) && kept.name === 'Form v162' && Number(kept.n) === 5, JSON.stringify([refused, kept]));
  const oldId = (await db("INSERT INTO intake_forms (name, subject, active) VALUES ('Avant v162', 'Autre v162', 1)")).insertId;
  await db("INSERT INTO intake_form_fields (form_id, label, style, position, required) VALUES (?, 'Raconte', 'paragraph', 0, 1), (?, 'Pseudo', 'short', 1, 0)", [oldId, oldId]);
  r = await f('GET', `/api/forms/${oldId}`);
  check(P + 'un formulaire d avant est lu tel quel', r.body.fields?.map(x => x.type).join() === 'textarea,text' && r.body.fields[1].required === false && (await f('GET', '/api/forms/99999999')).status === 404, say(r));
  r = await f('POST', '/api/forms/try', { fields: form.fields, answers: { [form.fields[0].key]: 'Écran', [form.fields[2].key]: 'deux' } });
  const good = await f('POST', '/api/forms/try', { fields: form.fields, answers: { [form.fields[0].key]: 'Écran', [form.fields[2].key]: '2' } });
  check(P + 'essai : ce que dirait le ticket, sans en ouvrir', r.body.ok === false && /Combien/.test(r.body.error) && good.body.ok === true && /\*\*Matériel\*\* : Écran\n\*\*Accessoires\*\* : —\n\*\*Combien\*\* : 2/.test(good.body.content) && !(await db("SELECT 1 FROM tickets WHERE owner_id = ?", [M])).length, JSON.stringify([r.body, good.body]));

  // ── Panel ──
  const posted = [], edits = [], ch = mkChannel(CH, G);
  let there = true;
  ch.send = async p => { posted.push(p); return { id: `m162${posted.length}` }; };
  ch.messages = { fetch: async id => (there ? { id, edit: async p => { edits.push(p); } } : null), delete: async () => {} };
  channels.set(CH, ch);
  r = await f('POST', '/api/panels', { name: 'Panel v162', title: 'Aide', display: 'select', buttons: [{ label: 'Matériel', emoji: '💻', subject: 'Sujet v162', form_id: form.id }, { label: 'Libre' }] });
  const panel = r.body, one = panel.buttons?.[0];
  const badDisplay = await f('POST', '/api/panels', { name: 'x', display: 'tableau' });
  r = await f('POST', `/api/panels/${panel.id}/publish`, { channel_id: CH });
  const menu = posted[0]?.components?.[0]?.toJSON().components[0];
  check(P + 'panel en liste déroulante publié', r.status === 200 && badDisplay.status === 400 && menu?.type === 3 && menu.custom_id === `panel_select_${panel.id}` && menu.placeholder === 'Choisis dans la liste…' && menu.options.map(o => o.value).join() === panel.buttons.map(b => String(b.id)).join(), JSON.stringify(menu));
  const state = async () => (await f('GET', '/api/panels')).body.find(p => p.id === panel.id)?.outdated;
  const fresh = await state();
  there = false; await f('PATCH', `/api/panels/${panel.id}`, { title: 'Aide 2' });
  const stale = await state();
  there = true; await f('PATCH', `/api/panels/${panel.id}`, { title: 'Aide 3' });
  const again = await state();
  await f('PATCH', `/api/panels/${panel.id}`, { title: 'Aide 3' });
  await db('UPDATE panel_buttons SET subject = NULL WHERE id = ?', [one.id]); const quiet = await state(); await db("UPDATE panel_buttons SET subject = 'Sujet v162' WHERE id = ?", [one.id]);
  check(P + 'panel « modifié depuis la publication » seulement si son message n a pas suivi', fresh === false && stale === true && again === false && quiet === false, JSON.stringify([fresh, stale, again, quiet]));
  r = await f('POST', `/api/panels/${panel.id}/copy`, { name: 'Panel v162 bis' });
  check(P + 'copie d un panel : mêmes boutons, non publiée', r.status === 201 && r.body.name === 'Panel v162 bis' && r.body.display === 'select' && !r.body.message_id && r.body.outdated === false && r.body.buttons.length === 2 && r.body.buttons[0].form_id === form.id && r.body.buttons[0].id !== one.id, say(r));
  const panelCopy = r.body.id;
  r = await f('GET', `/api/forms/${form.id}`);
  check(P + 'le formulaire dit quels panels s en servent', r.body.usedBy?.length === 2 && r.body.usedBy[0].panel === 'Panel v162' && r.body.usedBy[0].button === 'Matériel' && r.body.usedBy[0].published === true && r.body.usedBy[1].published === false, say(r));
  r = await f('POST', `/api/forms/${form.id}/copy`);
  const formCopy = r.body;
  check(P + 'copie d un formulaire : mêmes questions, inactive', r.status === 201 && formCopy.name === 'Form v162 (copie)' && !Number(formCopy.active) && formCopy.fields.map(x => x.type).join() === 'radio,multi,number,date,file' && formCopy.fields[0].id !== form.fields[0].id && formCopy.usedBy.length === 0, say(r));

  // ── The window on Discord ──
  const act = async (kind, customId, more = {}) => {
    const out = {};
    const is = k => () => k === kind;
    await app('./events/interactionCreate').execute(fakeClient, {
      customId, guildId: G, guild: { id: G }, channelId: CH, values: [], message: { id: 'm1621', embeds: [], components: ['garde'], edit: async p => { out.reset = p; } }, component: {}, user: { id: M, username: 'v162m' }, member: null, locale: 'fr',
      isButton: is('button'), isStringSelectMenu: is('select'), isAnySelectMenu: is('select'), isUserSelectMenu: () => false, isModalSubmit: is('modal'), isChatInputCommand: () => false, isMessageContextMenuCommand: () => false, isAutocomplete: () => false, isRepliable: () => true,
      reply: async p => { out.reply = p; }, deferReply: async () => {}, editReply: async p => { out.reply = p; }, followUp: async p => { out.reply = p; }, showModal: async m => { out.modal = m.toJSON(); }, ...more,
    });
    return out;
  };
  const id = i => `field_${form.fields[i].id}`;
  const opened = await act('select', `panel_select_${panel.id}`, { values: [String(one.id)] });
  const parts = opened.modal?.components || [];
  check(P + 'une ligne choisie ouvre la fenêtre, avec un composant par type', opened.modal?.custom_id === `panel_form_${one.id}` && parts.map(c => c.component?.type).join() === '21,22,4,4,19' && parts.map(c => c.component?.custom_id).join() === [0, 1, 2, 3, 4].map(id).join() && parts[0].description === 'Un seul.' && parts[0].component.options.length === 2, JSON.stringify(parts).slice(0, 900));
  check(P + 'la liste est remise en place, pour pouvoir choisir la même ligne', opened.reset?.components?.[0] === 'garde', JSON.stringify(opened.reset || null));
  const given = over => {
    const v = { radio: 'Portable', multi: ['Sac', 'Souris, sans fil'], number: '3', date: '05/01/2027', ...over };
    return { fields: { getRadioGroup: () => v.radio, getCheckboxGroup: () => v.multi, getTextInputValue: k => { if (k === id(2)) return v.number; if (k === id(3)) return v.date; throw new Error('absent'); },
      getUploadedFiles: () => new Map([['1', { url: 'https://cdn.discordapp.com/attachments/1/2/photo.png', name: 'photo.png' }]]) } };
  };
  const bad = await act('modal', `panel_form_${one.id}`, given({ number: 'trois' }));
  const fix = bad.reply?.components?.[0]?.toJSON().components[0];
  const none = (await db('SELECT id FROM tickets WHERE owner_id = ?', [M])).length;
  const back = await act('button', `panel_fix_${one.id}`);
  const kept2 = back.modal?.components || [];
  check(P + 'réponse refusée : dite, aucun ticket, et la fenêtre revient remplie', /Combien/.test(bad.reply?.content || '') && fix?.custom_id === `panel_fix_${one.id}` && none === 0 && kept2[0]?.component.options.find(o => o.value === 'Portable')?.default === true && kept2[2]?.component.value === 'trois', JSON.stringify([bad.reply?.content, none, kept2[2]?.component]));
  await act('modal', `panel_form_${one.id}`, given());
  const [t1] = await db("SELECT t.id, t.subject, n.content FROM tickets t JOIN ticket_notes n ON n.ticket_id = t.id AND n.source = 'user' WHERE t.owner_id = ? ORDER BY t.id DESC LIMIT 1", [M]);
  check(P + 'ticket ouvert avec les réponses et le fichier', t1?.subject === 'Sujet v162' && /\*\*Matériel\*\* : Portable/.test(t1.content) && /\*\*Accessoires\*\* : Sac, Souris, sans fil/.test(t1.content) && /\*\*Combien\*\* : 3/.test(t1.content) && /2027-01-05/.test(t1.content) && /photo\.png/.test(t1.content), JSON.stringify(t1 || null));

  // ── One question after the other, in private messages ──
  const user = await fakeClient.users.fetch(M);
  const dm = (content, attachments = []) => app('./events/messageCreate').execute(fakeClient, { t: 'MESSAGE_CREATE', d: { author: { id: M, bot: false }, content, attachments } });
  const last = () => { const p = memberDms.filter(m => m.id === M).at(-1)?.p; return typeof p === 'string' ? p : p?.content || p?.embeds?.[0]?.data?.description || ''; };
  await db("UPDATE tickets SET status = 'closed' WHERE owner_id = ?", [M]);
  await app('./events/messageCreate').openTicketInGuild(user, 'Bonjour en privé', [], G, fakeClient, 'Sujet v162', { fieldsDone: true });
  const q1 = last(); await dm('9'); const no1 = last(); await dm('2'); const q2 = last(); await dm('1, casque'); await dm('beaucoup'); const no3 = last(); await dm('4'); await dm('passer'); const q5 = last();
  await dm('', [{ url: 'https://cdn.discordapp.com/attachments/1/2/ecran.png', filename: 'ecran.png' }]);
  const [t2] = await db("SELECT t.id, n.content FROM tickets t JOIN ticket_notes n ON n.ticket_id = t.id AND n.source = 'user' WHERE t.owner_id = ? AND t.status = 'open' ORDER BY t.id DESC LIMIT 1", [M]);
  check(P + 'en message privé : les choix sont listés, une réponse fausse est redemandée', /1\. Portable\n2\. Écran/.test(q1) && /Matériel/.test(no1) && /Accessoires/.test(q2) && /Combien/.test(no3) && /Photo/.test(q5), JSON.stringify([q1, no1, q2, no3, q5]));
  check(P + 'en message privé : le ticket reçoit les réponses et le fichier', !!t2 && /\*\*Matériel\*\* : Écran/.test(t2.content) && /\*\*Accessoires\*\* : Sac, Casque/.test(t2.content) && /\*\*Combien\*\* : 4/.test(t2.content) && /\*\*Pour quand\*\* : —/.test(t2.content) && /ecran\.png/.test(t2.content), JSON.stringify(t2 || null));

  // ── Member space ──
  const w = (method, path, more) => req(method, path, { sid: sessions.V162W, headers: { 'X-Member-Lang': 'fr' }, ...more });
  r = await w('GET', `/api/member/guilds/${G}/form`, { query: { subject: 'Sujet v162' } });
  check(P + 'l espace membre reçoit les questions avec leur type', r.body.intake?.map(x => x.type).join() === 'radio,multi,number,date,file' && r.body.questions?.length === 5, say(r));
  const key = i => form.fields[i].key, open = answers => w('POST', `/api/member/guilds/${G}/tickets`, { body: { subject: 'Sujet v162', content: 'Depuis le site v162', answers } });
  const wrong = await open({ [key(0)]: 'Imprimante', [key(2)]: '1' }), miss = await open({ [key(0)]: 'Écran' });
  r = await open({ [key(0)]: 'Écran', [key(1)]: ['Casque'], [key(2)]: '1' });
  const [n3] = r.body.ticketId ? await db("SELECT content FROM ticket_notes WHERE ticket_id = ? AND source = 'user'", [r.body.ticketId]) : [];
  check(P + 'l espace membre vérifie les réponses et les range dans le ticket', wrong.status === 400 && /Matériel/.test(wrong.body.error) && miss.status === 400 && /Combien/.test(miss.body.error) && /\*\*Accessoires\*\* : Casque/.test(n3?.content || ''), JSON.stringify([wrong.body, miss.body, say(r), n3]));

  // ── Another space, by the file of the configuration ──
  const T = app('./utils/configTransfer'), data = JSON.parse(JSON.stringify(await T.exportConfig(db)));
  for (const [k, v] of Object.entries(data)) if (Array.isArray(v) && !['panels', 'forms'].includes(k)) data[k] = [];
  await db("UPDATE intake_form_fields SET type = NULL, help = NULL, choices = NULL WHERE form_id = ?", [form.id]);
  await db("UPDATE ticket_panels SET display = 'buttons' WHERE id = ?", [panel.id]);
  await T.importConfig(db, data, { includeDiscordIds: false, actor: { id: F, username: 'v162f' }, applyConfig: async () => ({}) });
  r = await f('GET', `/api/forms/${form.id}`);
  const [shown] = await db('SELECT display FROM ticket_panels WHERE id = ?', [panel.id]);
  check(P + 'export et import de la configuration gardent types, choix, aide et présentation', r.body.fields?.map(x => x.type).join() === 'radio,multi,number,date,file' && r.body.fields[0].choices.join() === 'Portable,Écran' && r.body.fields[0].help === 'Un seul.' && r.body.fields[0].id === form.fields[0].id && shown.display === 'select', say(r));

  await db('UPDATE guild_config SET ticket_subjects = ?, faq_enabled = ?, intake_form_enabled = ?, max_tickets_per_day = ?, bot_language = ? WHERE id = 1', [cfg.ticket_subjects == null || typeof cfg.ticket_subjects === 'string' ? cfg.ticket_subjects : JSON.stringify(cfg.ticket_subjects), cfg.faq_enabled, cfg.intake_form_enabled, cfg.max_tickets_per_day, cfg.bot_language]);
  app('./utils/i18n').clearGuildLanguageCache?.(G);
  await db('DELETE FROM tickets WHERE owner_id IN (?)', [[M, W]]);
  await db('DELETE FROM ticket_panels WHERE id IN (?)', [[panel.id, panelCopy]]);
  const count = async () => Number((await db('SELECT COUNT(*) AS n FROM ticket_panels'))[0].n), had = await count();
  const lost = await f('POST', '/api/panels', { name: 'Perdu', buttons: [{ label: 'A', form_id: 987654 }] });
  check(P + 'formulaire supprimé entre-temps : refusé avec la raison, sans panel à moitié écrit', lost.status === 400 && /n'existe plus/.test(lost.body.error) && await count() === had, JSON.stringify([lost.status, lost.body]));
  await db('DELETE FROM intake_forms WHERE id IN (?)', [[form.id, formCopy.id, oldId]]);
  await db('DELETE FROM dashboard_users WHERE user_id = ?', [F]);
  channels.delete(CH);
};

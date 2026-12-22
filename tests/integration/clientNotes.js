// What a requester, a colleague or a guest reads among the notes written by the system (utils/clientNotes.js)
module.exports.testClientNotes = async function testClientNotes({ check, req, app, db, G, sessions, mkSession }) {
  const P = 'notes lues hors de l équipe: ', M = '200000000000000094';
  const fs = require('fs'), path = require('path');
  const [cfg0] = await db('SELECT member_portal_enabled FROM guild_config WHERE id = 1');
  await db('UPDATE guild_config SET member_portal_enabled = 1 WHERE id = 1');
  const id = (await db("INSERT INTO tickets (channel_id, owner_id, owner_tag, subject, last_message_at) VALUES ('900000000000000094', ?, 'membre94', 'Notes', NOW())", [M])).insertId;
  const note = (content, source = 'system', tag = 'Système') => db("INSERT INTO ticket_notes (ticket_id, author_id, author_tag, content, source) VALUES (?, 'system', ?, ?, ?)", [id, tag, content, source]);
  const team = ['EQ1 consigne', '⬆️ Escaladé au niveau 2 EQ2', '🔗 GitHub #34 créée par Léa : EQ3', '🛂 Validation demandée à Paul : EQ4', '❌ Validation refusée par Paul : EQ5', '📭 E-mail non remis à EQ6', '🔁 Toujours en alerte : EQ7', '✂️ Découpé du ticket #2 EQ8', 'Un nouveau genre de note EQ9'];
  const client = ['🔒 Ticket fermé par le membre.', '🔄 Ticket rouvert par le membre.', '👍 Solution confirmée par le demandeur.', '↩️ Le demandeur n\'est pas d\'accord : le ticket reprend.\nEncore en panne', '🔒 Fermé automatiquement : résolu depuis 7 jour(s), sans réponse du demandeur.', '✍️ Livraison signée par Léa (empreinte abc…)'];
  for (const c of team) await note(c);
  await note('📩 Ticket ouvert par EQ10', 'system', 'Règle « Tri »');
  await note('EQ11 à la main', 'web');
  for (const c of client) await note(c);
  await note('Bonjour', 'user'); await note('On regarde', 'reply', 'Support');

  await mkSession('CNM', { member: { id: M, username: 'membre94', avatar: null } });
  const mine = await req('GET', `/api/member/tickets/${G}/${id}`, { sid: sessions.CNM });
  const read = (mine.body.messages || []).map(m => m.content);
  check(P + 'le client lit la conversation et ce qui le concerne, rien d autre', mine.status === 200 && !/EQ\d/.test(JSON.stringify(mine.body)) && client.every(c => read.includes(c)) && read.length === client.length + 2, JSON.stringify(read));
  const file = await req('GET', `/api/member/tickets/${G}/${id}/transcript`, { sid: sessions.CNM });
  check(P + 'son fichier de conversation non plus', file.status === 200 && !/EQ\d/.test(String(file.body)) && String(file.body).includes('On regarde'), file.status);

  const I = app('./utils/guestInvites'), url = 'https://cdn.example.com/EQ12.png';
  await note(`🔗 ${url}`);
  const invite = async notes => (await db("INSERT INTO guest_invites (token_hash, label, ticket_ids, include_notes, expires_at, created_by_id, created_by_tag) VALUES (?, 'x', ?, ?, NOW() + INTERVAL 1 HOUR, '1', 'x')", [require('crypto').randomBytes(32).toString('hex'), JSON.stringify([id]), notes])).insertId;
  const seen = async (key, notes) => {
    const inviteId = await invite(notes);
    await mkSession(key, { guest: { guildId: G, inviteId } });
    const r = await req('GET', `/api/guest/tickets/${id}`, { sid: sessions[key] });
    return { status: r.status, text: JSON.stringify(r.body), image: await I.guestCanSeeAttachment({ guildId: G, inviteId }, url) };
  };
  const without = await seen('CNG', 0), withNotes = await seen('CNH', 1);
  check(P + 'un invité sans les notes internes ne lit pas celles du système, ni leurs images', without.status === 200 && !/EQ\d/.test(without.text) && without.text.includes('On regarde') && !without.image, without.text.slice(0, 400));
  check(P + 'un invité à qui on les a ouvertes lit tout', withNotes.status === 200 && ['EQ1 ', 'EQ9', 'EQ11'].every(x => withNotes.text.includes(x)) && withNotes.image, withNotes.text.slice(0, 400));
  const staff = await req('GET', `/api/tickets/${id}/notes`, { sid: sessions.F });
  check(P + 'l équipe garde toutes les notes', team.every(c => JSON.stringify(staff.body).includes(c.match(/EQ\d/)[0])), staff.status);

  // The list names texts written elsewhere: one that changes there would vanish from the client's page
  const root = path.join(__dirname, '../..');
  const code = ['utils', 'events'].flatMap(d => fs.readdirSync(path.join(root, d)).filter(f => f.endsWith('.js') && f !== 'clientNotes.js').map(f => fs.readFileSync(path.join(root, d, f), 'utf8'))).join('\n').replace(/\\'/g, "'");
  const lost = app('./utils/clientNotes').EVENTS.filter(e => !code.includes(e));
  check(P + 'chaque texte de la liste est encore écrit quelque part', lost.length === 0, lost.join(' | '));

  await db("DELETE FROM guest_invites WHERE label = 'x'");
  await db('DELETE FROM ticket_notes WHERE ticket_id = ?', [id]); await db('DELETE FROM tickets WHERE id = ?', [id]);
  await db('UPDATE guild_config SET member_portal_enabled = ? WHERE id = 1', [cfg0.member_portal_enabled]);
};

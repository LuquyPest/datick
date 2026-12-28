// Calls, transcripts, sign-ins and messages to the team (v21.3), through the real routes. Discord is
// played here: nothing leaves the machine.
module.exports.testFollowUp = async function testFollowUp({ check, req, app, db, gq, G, sessions, mkSession, redis, fakeClient }) {
  const say = (...x) => JSON.stringify(x.map(r => (r?.status && 'body' in r ? [r.status, r.body] : r))).slice(0, 1500);
  const F = '100000000000213001', A = '100000000000213002', B = '100000000000213003', V = '100000000000213004', E = 'u_0123456789abcdef02130005', OUT = '100000000000213009';
  const people = [[F, 'fu fondateur', 'fondateur', 0], [A, 'fu a', 'support', 0], [B, 'fu b', 'support', 0], [V, 'fu vacances', 'support', 1], [E, 'fu email', 'support', 0]], all = people.map(p => p[0]);
  const others = await db("SELECT user_id, vacation_mode FROM dashboard_users WHERE role IN ('support', 'fondateur')");
  // The people of the other modules are away for the time of this one: only mine are written to
  await db("UPDATE dashboard_users SET vacation_mode = 1 WHERE role IN ('support', 'fondateur')");
  for (const [id, name, role, away] of people) await db('INSERT INTO dashboard_users (user_id, username, role, vacation_mode) VALUES (?, ?, ?, ?)', [id, name, role, away]);
  for (const [k, id, role] of [['FUF', F, 'fondateur'], ['FUA', A, 'support'], ['FUB', B, 'support']]) await mkSession(k, { user: { id, username: k, role }, currentGuildId: G });
  const as = who => (method, path, body, query) => req(method, path, { sid: sessions[who], body, query }), f = as('FUF'), a = as('FUA'), b = as('FUB');
  const g = (await db("INSERT INTO grades (name) VALUES ('FU suivi')")).insertId, hidden = (await db("INSERT INTO grades (name) VALUES ('FU caché')")).insertId;
  for (const p of ['view_tickets', 'view_transcripts']) await db('INSERT INTO grade_permissions VALUES (?, ?)', [g, p]);
  await db('INSERT INTO user_grades (user_id, grade_id, assigned_by_id, assigned_by_tag) VALUES (?, ?, ?, "fu")', [A, g, F]);
  const ticket = async (subject, grade = null) => (await db("INSERT INTO tickets (channel_id, owner_id, owner_tag, subject, visibility_grade_id) VALUES (?, '200000000000213001', 'fu demandeur', ?, ?)", [subject, subject, grade])).insertId;
  const open = await ticket('FU visible'), secret = await ticket('FU confidentiel', hidden);

  // ── Calls ──
  let P = 'appels v21.3: ';
  const T = app('./utils/telephony'), NUM = '+33644213001', refs = [], calls = [];
  const call = async (n, o) => { const ref = `fu${n}`.padEnd(64, '0'); refs.push(ref); calls.push((await db('INSERT INTO calls (provider_ref, direction, status, owner_id, phone, caller_name, agent_id, agent_tag, ticket_id, seconds, started_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW() - INTERVAL ? DAY)',
    [ref, o.direction || 'in', o.status || 'ended', T.ownerIdFor(o.phone || '+33644213009'), o.phone || null, o.name || null, o.agent || null, o.agent ? 'fu a' : null, o.ticket || null, o.seconds ?? null, o.days || 0])).insertId); };
  await call(1, { phone: NUM, name: 'FU Zoé', status: 'missed', days: 40 });
  await call(2, { phone: NUM, name: 'FU Zoé', seconds: 30, agent: A, ticket: secret, days: 3 });
  await call(3, { phone: NUM, name: 'FU Zoé', seconds: 200, agent: A, ticket: open });
  await call(4, { name: 'FU Masqué', status: 'missed' }); await call(5, { name: 'FU Masqué', direction: 'out', seconds: 5 });
  try {
    let r = await a('GET', '/api/calls', undefined, { q: 'FU ', sort: 'seconds:desc' });
    check(P + 'trié par durée ; un appel sans durée reste en dernier', r.body.total === 5 && r.body.calls.map(c => c.seconds).join() === '200,30,5,,', say(r));
    r = [await a('GET', '/api/calls', undefined, { q: 'FU ', direction: 'out' }), await a('GET', '/api/calls', undefined, { q: 'FU ', agent: A }), await a('GET', '/api/calls', undefined, { q: 'FU ', days: 7 }), await a('GET', '/api/calls', undefined, { q: 'FU ', limit: 2, offset: 4 }), await a('GET', '/api/calls', undefined, { q: 'FU ', sort: 'phone; DROP:x' })];
    check(P + 'filtres sens, équipier et période ; page demandée ; un ordre inconnu ne change rien', r.map(x => x.body.total).join() === '1,2,4,5,5' && r[3].body.calls.length === 1 && r[4].body.calls[0].id === calls[4], say(...r));
    r = [await a('GET', '/api/calls/agents'), await b('GET', '/api/calls/agents'), await b('GET', `/api/calls/${calls[2]}`)];
    check(P + 'la liste des équipiers et la fiche demandent « voir les tickets »', r[0].body.some(x => x.id === A) && r[1].status === 403 && r[2].status === 403, say(...r));
    r = (await a('GET', `/api/calls/${calls[2]}`)).body;
    check(P + 'fiche : ticket lié et appels du même numéro, sans nommer un ticket confidentiel', r.ticket?.id === open && r.others.total === 2 && r.others.calls.map(c => c.id).join() === [calls[1], calls[0]].join() && r.others.calls[0].ticketId === null, say(r));
    r = [(await a('GET', `/api/calls/${calls[1]}`)).body, (await f('GET', `/api/calls/${calls[1]}`)).body, (await a('GET', `/api/calls/${calls[3]}`)).body];
    check(P + 'ticket confidentiel tu à qui ne le voit pas ; deux numéros masqués ne sont pas la même personne', r[0].ticket === null && r[0].ticketId === null && r[1].ticket?.id === secret && r[2].others.total === 0, say(...r));
    r = [(await a('GET', '/api/calls', undefined, { limit: 500 })).body, (await f('GET', '/api/calls', undefined, { limit: 500 })).body];
    const n = Number((await db('SELECT COUNT(*) AS n FROM calls'))[0].n);
    check(P + 'lecture par grands lots (export) : seulement avec « gérer les paramètres »', r[0].calls.length === Math.min(50, n) && r[1].calls.length === Math.min(500, n), say(n, r[0].calls.length, r[1].calls.length));

    // ── Transcripts ──
    P = 'transcripts v21.3: ';
    const snap = (id, by, count, days) => db("INSERT INTO transcript_snapshots (ticket_id, channel_id, created_by_id, created_by_tag, message_count, html, txt, created_at) VALUES (?, 'x', 'x', ?, ?, '<p>x</p>', 'x', NOW() - INTERVAL ? DAY)", [id, by, count, days]);
    await snap(open, 'fu auteur 1', 9, 1); await snap(open, 'fu auteur 2', 40, 60); await snap(secret, 'fu auteur secret', 3, 1);
    r = await a('GET', '/api/transcripts', undefined, { q: 'fu demandeur', sort: 'messages:desc', limit: 50, offset: 0 });
    check(P + 'cherchés, triés, sans ceux d un ticket confidentiel', r.body.total === 2 && r.body.snapshots.map(s => s.message_count).join() === '40,9' && !('html' in r.body.snapshots[0]), say(r));
    r = [await a('GET', '/api/transcripts', undefined, { ticketId: open, days: 30 }), await a('GET', '/api/transcripts', undefined, { by: 'fu auteur 2' }), await a('GET', '/api/transcripts', undefined, { search: `#${open}` }), await a('GET', '/api/transcripts', undefined, { search: '%' }), await a('GET', '/api/transcripts/authors'), await b('GET', '/api/transcripts/authors')];
    check(P + 'période, auteur, numéro de ticket ; « % » se cherche tel quel ; auteurs de ce que je vois', r[0].body.total === 1 && r[1].body.total === 1 && r[2].body.total === 2 && r[3].body.total === 0 && r[4].body.includes('fu auteur 1') && !r[4].body.includes('fu auteur secret') && r[5].status === 403, say(...r));

    // ── Sign-ins ──
    P = 'connexions v21.3: ';
    const FIREFOX = 'Mozilla/5.0 (X11; Linux x86_64) Firefox/140.0', SAFARI = 'Mozilla/5.0 (Macintosh) Version/17 Safari/605.1', log = (id, status, ua, minutes) => gq('INSERT INTO login_logs (user_id, username, ip, user_agent, status, created_at) VALUES (?, ?, "192.0.2.5", ?, ?, NOW() - INTERVAL ? MINUTE)', [id, id === OUT ? 'fu dehors' : 'fu a', ua, status, minutes]);
    await log(A, 'success', FIREFOX, 5000); await log(A, 'success', FIREFOX, 4000); await log(A, 'success', SAFARI, 3000);
    await log(A, 'blocked', FIREFOX, 300); await log(A, '2fa_required', FIREFOX, 200); await log(A, 'blocked', FIREFOX, 100); await log(OUT, 'blocked', FIREFOX, 50);
    r = await a('GET', '/api/login-logs');
    const flags = r.body.map(x => (x.flags || ['?']).join('+'));
    check(P + 'nouvel appareil, connexion abandonnée et échecs répétés sont dits', flags.join() === 'blocked+repeated,unfinished,blocked,device,,', say(flags));
    r = [await a('GET', '/api/login-logs', undefined, { limit: 4 }), await f('GET', '/api/login-logs', undefined, { limit: 200 })];
    check(P + 'une liste coupée connaît encore l appareil d avant', r[0].body.length === 4 && r[0].body[3].flags?.join() === 'device', say(r[0]));
    check(P + 'chacun les siennes ; le fondateur, celles des membres de l espace seulement', r[0].body.every(x => x.user_id === A) && r[1].body.some(x => x.user_id === A) && !r[1].body.some(x => x.user_id === OUT), say(r[1].body.length));

    // ── Messages to the team ──
    P = 'message à l équipe v21.3: ';
    const N = app('./utils/newsletters'), out = [], last = `newsletter:last:${G}`;
    let ready = true, closed = new Set([B]), onSend = null;
    // The client the routes hold, for the time of these checks
    const client = fakeClient, real = { isReady: client.isReady, users: client.users };
    client.isReady = () => ready;
    client.users = { fetch: async id => ({ id, send: async text => { await onSend?.(id); if (closed.has(id)) throw Object.assign(new Error('fermé'), { code: 50007 }); out.push([id, text]); } }) };
    const to = () => out.map(x => x[0]).sort().join(), free = () => redis.del(last), states = async id => Object.fromEntries((await db('SELECT user_id, status FROM newsletter_recipients WHERE newsletter_id = ?', [id])).map(x => [x.user_id, x.status]));
    const until = async (fn, ms = 5000) => { for (const end = Date.now() + ms; Date.now() < end;) { const v = await fn(); if (v) return v; await new Promise(ok => setTimeout(ok, 40)); } return null; };
    try {
      await free();
      r = (await f('GET', '/api/newsletter/audience')).body;
      check(P + 'à qui : absents et comptes sans Discord sont nommés', r.total === 4 && r.reachable === 3 && r.noDiscord.join() === 'fu email' && r.away.includes('fu vacances'), say(r));
      r = [];
      for (const [m, p] of [['GET', ''], ['GET', '/audience'], ['POST', '/try'], ['POST', '/schedule'], ['POST', '/send'], ['POST', '/1/cancel'], ['POST', '/1/retry']]) r.push((await a(m, `/api/newsletter${p}`, m === 'POST' ? { message: 'Bonjour' } : undefined)).status);
      check(P + 'réservé au fondateur, partout', r.every(x => x === 403), say(r));
      r = await f('POST', '/api/newsletter/try', { subject: 'Essai', message: 'Bonjour toi' });
      check(P + 'l essai n arrive qu à soi, tel qu il partira', r.status === 200 && out.length === 1 && out[0][0] === F && out[0][1] === '📢 **Essai**\n\nBonjour toi', say(r, out));
      r = await f('POST', '/api/newsletter/send', { message: 'x'.repeat(1990) });
      check(P + 'trop long avec son titre : refusé avant de partir', r.status === 400 && out.length === 1, say(r));

      out.length = 0;
      r = await f('POST', '/api/newsletter/send', { subject: 'Réunion', message: 'À 14 h' });
      const id = r.body.id, first = await f('GET', `/api/newsletter/${id}`);
      check(P + 'envoyé : envoyés et échecs comptés, chaque échec avec sa raison', r.status === 200 && r.body.sent === 2 && r.body.failed === 2 && r.body.total === 4 && to() === [F, A].sort().join() && first.body.status === 'done' && first.body.people.find(x => x.id === B)?.error === 'closed' && first.body.people.find(x => x.id === E)?.error === 'no-discord' && first.body.retryable === 1, say(r, first));
      r = [await f('POST', '/api/newsletter/send', { message: 'Encore' }), await f('POST', `/api/newsletter/${id}/retry`)];
      check(P + 'un seul envoi par minute, reprise comprise', r.every(x => x.status === 429) && out.length === 2, say(...r));

      await free(); closed = new Set(); out.length = 0;
      r = [await Promise.all([f('POST', `/api/newsletter/${id}/retry`), f('POST', `/api/newsletter/${id}/retry`)])].flat();
      await until(async () => (await f('GET', `/api/newsletter/${id}`)).body.status === 'done');
      check(P + 'reprise : aux seuls échecs, une fois, même demandée deux fois', ['200,409', '200,429'].includes(r.map(x => x.status).sort().join()) && to() === B && (await states(id))[A] === 'sent', say(...r, out));

      out.length = 0;
      const at = new Date(Date.now() + 3600e3).toISOString();
      r = [await f('POST', '/api/newsletter/schedule', { message: 'Plus tard', sendAt: new Date(Date.now() - 60000).toISOString() }), await f('POST', '/api/newsletter/schedule', { message: 'Plus tard', sendAt: at }), await f('POST', '/api/newsletter/schedule', { message: 'Annulé', sendAt: at })];
      const [late, gone] = [r[1].body.id, r[2].body.id], cancelled = await f('POST', `/api/newsletter/${gone}/cancel`), moved = await f('PUT', `/api/newsletter/${late}`, { subject: 'Corrigé', message: 'Plus tard encore', sendAt: at });
      await N.run(client);
      check(P + 'programmé : une date passée est refusée, rien ne part avant l heure', r[0].status === 400 && r[1].status === 200 && out.length === 0 && moved.status === 200, say(...r, moved, out));
      await db('UPDATE newsletters SET send_at = NOW() - INTERVAL 1 MINUTE WHERE id IN (?)', [[late, gone]]);
      await Promise.all([N.run(client), N.run(client)]);
      check(P + 'à l heure : part une fois à chacun, même lancé deux fois ; l annulé ne part pas', cancelled.body.status === 'cancelled' && out.length === 3 && to() === [F, A, B].sort().join() && out.every(x => x[1].includes('**Corrigé**')), say(cancelled, out));
      // Two starts at the very same moment, the second between the list of the first and its departure
      const both = await N.create(db, { message: 'Deux départs', by: { id: F, tag: 'FUF' } }), gate = () => { let open; const wait = new Promise(ok => { open = ok; }); return { wait, open }; };
      const cleaned = gate(), left = gate();
      await db('INSERT INTO newsletter_recipients (newsletter_id, user_id, username) VALUES (?, ?, ?)', [both, 'parti', 'Parti depuis']);
      const dbOne = async (sql, v) => { if (sql.startsWith('UPDATE newsletters')) await cleaned.wait; const x = await db(sql, v); if (sql.startsWith('UPDATE newsletters')) left.open(); return x; };
      const dbTwo = async (sql, v) => { const x = await db(sql, v); if (sql.startsWith('DELETE')) { cleaned.open(); await left.wait; } return x; };
      const one = N.start(dbOne, both); await until(async () => (await db('SELECT COUNT(*) AS n FROM newsletter_recipients WHERE newsletter_id = ?', [both]))[0].n > 1);
      r = await Promise.all([one, N.start(dbTwo, both)]);
      const listed = (await db('SELECT user_id FROM newsletter_recipients WHERE newsletter_id = ?', [both])).map(x => x.user_id).sort().join();
      check(P + 'deux départs au même instant : un seul part, avec toute sa liste, sans qui a quitté l équipe', r.filter(Boolean).length === 1 && listed === (await db("SELECT user_id FROM dashboard_users WHERE role IN ('support', 'fondateur') AND vacation_mode = 0")).map(x => x.user_id).sort().join() && listed.includes(A), JSON.stringify([r, listed]));
      await db('DELETE FROM newsletter_recipients WHERE newsletter_id = ?', [both]); await db('DELETE FROM newsletters WHERE id = ?', [both]);
      r = [await f('PUT', `/api/newsletter/${late}`, { message: 'Trop tard', sendAt: at }), await f('POST', `/api/newsletter/${late}/cancel`), await f('POST', `/api/newsletter/${gone}/retry`)];
      check(P + 'parti ou annulé : ni modifié, ni annulé, ni repris', r.every(x => x.status === 409), say(...r));

      // Stopped in the middle: one written to, one being written to, the others waiting
      const cut = (await db("INSERT INTO newsletters (subject, message, status, started_at, created_by_id, created_by_tag) VALUES ('Coupé', 'Reprise', 'sending', NOW(), ?, 'fu')", [F])).insertId;
      for (const [u, s, m] of [[F, 'sent', 20], [A, 'sending', 20], [B, 'waiting', null]]) await db('INSERT INTO newsletter_recipients (newsletter_id, user_id, username, status, claimed_at) VALUES (?, ?, "fu", ?, NOW() - INTERVAL ? MINUTE)', [cut, u, s, m]);
      out.length = 0; ready = false; await N.run(client);
      const off = out.length; ready = true; await N.run(client); await N.run(client);
      r = await f('GET', `/api/newsletter/${cut}`);
      check(P + 'après un redémarrage : la suite part, personne deux fois, et l incertain est dit', off === 0 && to() === B && r.body.status === 'done' && r.body.unsure === 1 && (await states(cut))[A] === 'unsure', say(r, out));

      await free(); out.length = 0;
      let stopped = null;
      onSend = async () => { if (!stopped) { stopped = 'x'; stopped = await N.cancel(db, (await db('SELECT MAX(id) AS id FROM newsletters'))[0].id, { tag: 'fu' }); } };
      r = await f('POST', '/api/newsletter/send', { message: 'Arrêté en route', background: true });
      const end = await until(async () => { const x = (await f('GET', `/api/newsletter/${r.body.id}`)).body; return x.remaining === 0 && x; });
      onSend = null;
      check(P + 'arrêté en route : qui n a pas encore été écrit ne reçoit rien', stopped === true && out.length === 1 && end?.status === 'cancelled' && end.sent === 1 && end.people.filter(x => x.status === 'skipped').length === 3, say(r, end, out));

      r = [await f('GET', '/api/newsletter', undefined, { status: 'failed' }), await f('GET', '/api/newsletter', undefined, { q: 'corrigé' }), await f('GET', '/api/newsletter', undefined, { sort: 'subject:asc', limit: 2 })];
      check(P + 'historique : filtré, cherché, coupé', r[0].body.rows.some(x => x.id === id) && r[0].body.rows.every(x => x.failed > 0) && r[1].body.rows.map(x => x.id).join() === String(late) && r[2].body.rows.length === 2 && r[2].body.total >= 5, say(...r));
      const audit = await db("SELECT action, target_id FROM audit_log WHERE target_type = 'newsletter' AND target_id IN (?)", [[id, late, gone].map(String)]);
      const count = (action, x) => audit.filter(e => e.action === action && String(e.target_id) === String(x)).length;
      check(P + 'au journal : envoi, reprise, programmation, annulation', count('newsletter_send', id) === 2 && count('newsletter_retry', id) === 1 && count('newsletter_schedule', late) === 2 && count('newsletter_send', late) === 1 && count('newsletter_cancel', gone) === 1, say(audit));
    } finally { Object.assign(client, real); await free(); await db('DELETE FROM newsletters WHERE created_by_id = ?', [F]); }
  } finally {
    await db('DELETE FROM calls WHERE provider_ref IN (?)', [refs]);
    await db('DELETE FROM tickets WHERE id IN (?)', [[open, secret]]);
    await gq('DELETE FROM login_logs WHERE user_id IN (?)', [[A, OUT]]);
    await db('DELETE FROM grades WHERE id IN (?)', [[g, hidden]]);
    await db('DELETE FROM dashboard_users WHERE user_id IN (?)', [all]);
    for (const o of others) await db('UPDATE dashboard_users SET vacation_mode = ? WHERE user_id = ?', [o.vacation_mode, o.user_id]);
  }
};

// v16.0: rules (draft, on and off, failures), escalation of the next response, one period for the
// analytics, sessions followed across the choice of a space, identity confirmed before what is sensitive
module.exports.testRulesSlaSecurity = async function testRulesSlaSecurity({ check, req, app, db, G, sessions, redis, mkSession }) {
  const P = 'v16.0: ';
  const F = '100000000000000001', S = '100000000000000791', N = '100000000000160792';
  const { globalQuery } = app('./utils/globalDb');
  const say = r => JSON.stringify([r.status, r.body]).slice(0, 600);
  await db("INSERT INTO dashboard_users (user_id, username, role) VALUES (?, 'v16s', 'support')", [S]);
  for (const id of [F, N]) await db("INSERT INTO dashboard_users (user_id, username, role) VALUES (?, 'v16f', 'fondateur') ON DUPLICATE KEY UPDATE role = 'fondateur'", [id]);
  await mkSession('V16F', { user: { id: F, username: 'F', role: 'fondateur' }, currentGuildId: G });
  await mkSession('V16S', { user: { id: S, username: 'v16s', role: 'support' }, currentGuildId: G });
  const as = who => (method, path, body, more = {}) => req(method, path, { sid: sessions[who], body, ...more });
  const f = as('V16F'), s = as('V16S');
  const ticket = async (extra = {}) => {
    const o = { owner_id: '200000000000000791', owner_tag: 'v16', channel_id: `v16-${Math.random().toString(36).slice(2, 10)}`, status: 'open', subject: 'Test v16', priority: 'normal', ...extra };
    return (await db(`INSERT INTO tickets (${Object.keys(o).join(', ')}) VALUES (${Object.keys(o).map(() => '?').join(', ')})`, Object.values(o))).insertId;
  };

  // ── Rules ──
  const E = app('./utils/ruleEngine');
  const others = (await db('SELECT id FROM ticket_rules WHERE active = 1')).map(r => r.id);
  if (others.length) await db('UPDATE ticket_rules SET active = 0 WHERE id IN (?)', [others]);
  const base = { name: 'Règle v16', triggers: ['created'], match: 'all', conditions: [], actions: [{ type: 'note', value: 'version publiée' }], active: true };
  let r = await f('POST', '/api/rules', base);
  const id = r.body.id, of = x => x.body.rules?.find(y => y.id === id);
  const draft = { ...base, name: 'Règle v16 bis', actions: [{ type: 'note', value: 'version brouillon' }] };
  r = await f('PUT', `/api/rules/${id}/draft`, draft);
  check(P + 'brouillon gardé à côté de la règle active, inchangée', r.status === 200 && of(r)?.draft?.name === 'Règle v16 bis' && of(r).name === 'Règle v16' && of(r).active, say(r));
  const notes = async t => (await db('SELECT content FROM ticket_notes WHERE ticket_id = ?', [t])).map(n => n.content).join('|');
  let t = await ticket();
  await E.runRules({ db, client: null, guildId: G, ticketId: t, trigger: 'created' });
  check(P + 'le brouillon ne s applique à rien, la version publiée continue', (await notes(t)) === 'version publiée', await notes(t));
  r = await f('PUT', `/api/rules/${id}/draft`, { ...draft, actions: [] });
  const denied = [await s('PUT', `/api/rules/${id}/draft`, draft), await s('PATCH', `/api/rules/${id}`, { active: false }), await f('PATCH', '/api/rules/99999999', { active: false }), await f('PATCH', `/api/rules/${id}`, {})].map(x => x.status).join();
  check(P + 'brouillon invalide refusé, droits et règle inconnue', r.status === 400 && denied === '403,403,404,400', `${r.status} ${denied}`);
  await f('PATCH', `/api/rules/${id}`, { active: false });
  r = await f('PATCH', `/api/rules/${id}`, { active: true });
  check(P + 'désactiver puis activer garde le brouillon', r.status === 200 && of(r)?.active && of(r).draft?.name === 'Règle v16 bis', say(r));
  r = await f('PUT', `/api/rules/${id}`, { ...of(r).draft, active: true });
  t = await ticket();
  await E.runRules({ db, client: null, guildId: G, ticketId: t, trigger: 'created' });
  check(P + 'publier remplace la règle et vide le brouillon', of(r)?.draft === null && of(r).name === 'Règle v16 bis' && (await notes(t)) === 'version brouillon', say(r));
  await f('PUT', `/api/rules/${id}/draft`, base);
  r = await f('DELETE', `/api/rules/${id}/draft`);
  check(P + 'brouillon abandonné', r.status === 200 && of(r)?.draft === null && of(r).name === 'Règle v16 bis', say(r));

  // A failure: the action throws (its table is unknown to this database handle)
  const broken = (sql, params) => (/INSERT INTO ticket_notes/.test(sql) ? Promise.reject(new Error('panne')) : db(sql, params));
  t = await ticket();
  await E.runRules({ db: broken, client: null, guildId: G, ticketId: t, trigger: 'created' });
  r = await f('GET', '/api/rules');
  check(P + 'échec compté, avec l action et le ticket, sans le message technique', of(r)?.failures === 1 && of(r).lastFailure?.action === 'note' && of(r).lastFailure.ticketId === t && !JSON.stringify(of(r)).includes('panne'), say(r));
  r = await f('PUT', `/api/rules/${id}`, { ...draft, active: true });
  check(P + 'échecs remis à zéro quand la règle est enregistrée', of(r)?.failures === 0 && of(r).lastFailure === null, say(r));
  await f('DELETE', `/api/rules/${id}`);

  // ── Next response: escalation, then again at the next cycle ──
  const SLA = app('./utils/slaPolicies'), ESC = app('./utils/slaEscalation');
  const active = (await db('SELECT id FROM sla_policies WHERE active = 1')).map(p => p.id);
  if (active.length) await db('UPDATE sla_policies SET active = 0 WHERE id IN (?)', [active]);
  r = await f('POST', '/api/sla-policies', { name: 'SLA v16', ttoMinutes: 60, ttrMinutes: 6000, nrtMinutes: 100, businessHours: false, conditions: {}, escalations: [{ objective: 'nrt', percent: 50, raisePriority: true }, { objective: 'nrt', percent: 100, raisePriority: true }] });
  const pol = r.body.policies?.find(p => p.name === 'SLA v16');
  check(P + 'niveaux d escalade sur la prochaine réponse', r.status === 200 && pol?.escalations?.filter(l => l.objective === 'nrt').length === 2, say(r));
  t = await ticket({ priority: 'low', first_response_at: new Date() });
  await SLA.refreshSla(db, t);
  const priority = async () => (await db('SELECT priority FROM tickets WHERE id = ?', [t]))[0].priority;
  const run = min => ESC.runForGuild({ db, guildId: G, client: null }, Date.now() + min * 60000);
  await run(300);
  const idle = await priority();
  await SLA.onRequesterMessage(db, t);
  await run(40); const early = await priority();
  await run(55); const half = await priority();
  await run(56); const once = await priority();
  check(P + 'rien sans message en attente ni avant l heure, puis une fois à 50 %', [idle, early, half, once].join() === 'low,low,normal,normal', [idle, early, half, once].join());
  await run(101); const over = await priority();
  const [ev] = await db("SELECT details FROM audit_log WHERE ticket_id = ? AND action = 'ticket_sla_escalation' ORDER BY id DESC LIMIT 1", [t]);
  check(P + 'escalade au dépassement, au journal', over === 'urgent' && /nrt/.test(typeof ev?.details === 'string' ? ev.details : JSON.stringify(ev?.details)), `${over} ${JSON.stringify(ev)}`);
  await db('INSERT IGNORE INTO sla_escalation_fired (ticket_id, escalation_id) VALUES (?, -4)', [t]);
  await SLA.onStaffReply(db, t);
  const fired = Number((await db('SELECT COUNT(*) AS n FROM sla_escalation_fired WHERE ticket_id = ?', [t]))[0].n);
  await db("UPDATE tickets SET priority = 'low' WHERE id = ?", [t]);
  await run(300); const answered = await priority();
  await SLA.onRequesterMessage(db, t);
  await run(60); const again = await priority();
  check(P + 'la réponse du staff arrête tout, le message suivant recommence', fired === 0 && answered === 'low' && again === 'normal', [fired, answered, again].join());
  const RT = app('./utils/ruleTimers');
  const [row] = await db('SELECT * FROM tickets WHERE id = ?', [t]);
  check(P + 'délai d une règle autour de la prochaine réponse', E.DUE_BASES.includes('nrt_due') && !!RT.basisOf(row, 'nrt_due') && !RT.basisOf({ ...row, resolved_at: new Date() }, 'nrt_due'), String(row.nrt_due_at));
  await f('DELETE', `/api/sla-policies/${pol.id}`);
  if (active.length) await db('UPDATE sla_policies SET active = 1 WHERE id IN (?)', [active]);
  if (others.length) await db('UPDATE ticket_rules SET active = 1 WHERE id IN (?)', [others]);

  // ── Analytics: the same free period everywhere (a day two years ago, one ticket) ──
  const day = '2024-03-05', free = { query: { from: '2024-03-01', to: '2024-03-10' } };
  const old = await ticket({ subject: 'Vieux v16', created_at: `${day} 10:00:00`, first_response_at: `${day} 10:30:00`, closed_at: `${day} 12:00:00`, status: 'closed', claimed_by: S });
  await db("INSERT INTO ticket_notes (ticket_id, author_id, author_tag, content, source, created_at) VALUES (?, ?, 'v16s', 'x', 'reply', ?)", [old, S, `${day} 10:30:00`]);
  await db("INSERT INTO ticket_time (ticket_id, user_id, user_tag, started_at, seconds, source) VALUES (?, ?, 'v16s', ?, 600, 'manual')", [old, S, `${day} 10:00:00`]);
  await db("INSERT INTO audit_log (ticket_id, action, actor_id, actor_tag, created_at) VALUES (?, 'ticket_close', ?, 'v16s', ?)", [old, S, `${day} 12:00:00`]);
  const get = (p, more = free) => f('GET', `/api/analytics/${p}`, undefined, more);
  const [vol, hour, sub, trend, time, quality, staff, cmp, reo, csv] = await Promise.all(['volume', 'hourly', 'subjects', 'response-trend', 'time', 'quality', 'staff-compare', 'compare', 'reopens', 'export/time.csv'].map(p => get(p)));
  const got = [vol.body.opened?.length === 1 && vol.body.opened[0].date === day && vol.body.closed?.length === 1, hour.body[10]?.count === 1 && hour.body.reduce((a, h) => a + h.count, 0) === 1, sub.body.length === 1 && sub.body[0].subject === 'Vieux v16',
    trend.body.length === 1 && Number(trend.body[0].avgMinutes) === 30, time.body.total === 600, quality.body.firstResponse?.tickets === 1 && quality.body.firstResponse.medianMinutes === 30,
    staff.body.length === 1 && staff.body[0].userId === S && staff.body[0].closures === 1, cmp.body.current?.opened === 1 && cmp.body.previous?.opened === 0 && String(cmp.body.previous.from).startsWith('2024-02-20'), reo.body.overall?.closures === 1, (String(csv.body).match(/Vieux v16/g) || []).length === 1];
  check(P + 'une même période libre pour tous les onglets', got.every(Boolean), JSON.stringify([got, cmp.body.previous?.from, String(csv.body).slice(0, 200)]));
  const behind = await Promise.all([{ kind: 'subject', key: 'Vieux v16' }, { kind: 'hour', hour: 10 }, { kind: 'compare', event: 'opened' }, { kind: 'reopens', by: 'subject', key: 'Vieux v16', event: 'closures' }].map(q => get('tickets', { query: { ...q, ...free.query } })));
  check(P + 'les tickets derrière un chiffre suivent cette période', behind.every(x => x.body.total === 1 && x.body.tickets[0].id === old), JSON.stringify(behind.map(x => x.body)).slice(0, 500));
  const recent = await Promise.all(['volume', 'subjects', 'staff-compare', 'compare'].map(p => get(p, { query: { days: 365 } })));
  check(P + 'une période en jours laisse l ancien ticket dehors', recent.every(x => x.status === 200) && !JSON.stringify(recent[1].body).includes('Vieux v16'), say(recent[1]));

  // ── Sessions ──
  const list = async sid => (await req('GET', '/api/sessions', { sid })).body;
  await mkSession('V16A', { user: { id: N, username: 'v16f', role: null } });
  const cookie = await redis.get(`sess:${sessions.V16A}`);
  await globalQuery("INSERT INTO user_sessions (user_id, session_id, ip, user_agent, last_seen_at) VALUES (?, ?, 'x', 'Mozilla/5.0 (Windows NT 10.0) Chrome/120.0 Safari/537.36', NOW() - INTERVAL 3 DAY)", [N, sessions.V16A]);
  r = await req('POST', '/api/auth/select-guild', { sid: sessions.V16A, body: { guildId: G } });
  await new Promise(ok => setTimeout(ok, 300));
  const rows = await globalQuery('SELECT session_id FROM user_sessions WHERE user_id = ?', [N]);
  const live = rows[0]?.session_id;
  check(P + 'la liste suit la session après le choix de l espace', !!cookie && r.status === 200 && rows.length === 1 && live !== sessions.V16A && !!(await redis.get(`sess:${live}`)), JSON.stringify([r.status, r.body, rows.length]));
  await mkSession('V16B', { user: { id: N, username: 'v16f', role: 'fondateur' }, currentGuildId: G });
  await req('GET', '/api/tags', { sid: sessions.V16B });
  await new Promise(ok => setTimeout(ok, 300));
  await globalQuery("INSERT INTO user_sessions (user_id, session_id, ip, user_agent) VALUES (?, 'v16-morte', 'x', 'x')", [N]);
  let l = await list(sessions.V16B);
  check(P + 'session en cours reconnue, appareil lisible, session expirée absente', l.length === 2 && l.filter(x => x.isCurrent).length === 1 && l.every(x => / sur /.test(x.device)) && !l.some(x => x.sessionId === 'v16-morte'), JSON.stringify(l));
  await req('DELETE', '/api/sessions', { sid: sessions.V16B });
  l = await list(sessions.V16B);
  check(P + 'révoquer toutes les autres ferme bien l autre session', l.length === 1 && l[0].isCurrent && !(await redis.get(`sess:${live}`)), JSON.stringify(l));

  // ── Identity ──
  const PW = 'Une phrase de passe v16';
  await globalQuery("INSERT INTO accounts (id, display_name, email, email_verified) VALUES (?, 'v16f', 'v16@test.example', 1) ON DUPLICATE KEY UPDATE password_hash = NULL", [N]);
  await mkSession('V16C', { user: { id: N, username: 'v16f', role: 'fondateur' }, currentGuildId: G, identityAt: 0 });
  const c = as('V16C');
  r = await c('GET', '/api/api-keys');
  check(P + 'compte sans mot de passe ni 2FA : jamais bloqué', r.status === 200, say(r));
  await globalQuery('UPDATE accounts SET password_hash = ? WHERE id = ?', [await app('./utils/passwords').hashPassword(PW), N]);
  const asked = [await c('GET', '/api/api-keys'), await c('GET', '/API/api-keys/'), await c('PUT', '/api/space-backup/schedule', {}), await c('DELETE', '/api/profile/passkeys/x'), await c('PATCH', `/api/users/${S}/role`, { role: 'support' }), await c('PATCH', '/api/config', { idleTimeoutMinutes: 30 })];
  check(P + 'identité demandée avant les réglages sensibles', asked.every(x => x.status === 403 && x.body.code === 'identity_required' && x.body.methods.join() === 'password'), JSON.stringify(asked.map(x => [x.status, x.body])));
  const [now] = await db('SELECT idle_timeout_minutes FROM guild_config WHERE id = 1');
  const plain = [await c('GET', '/api/tags'), await c('PATCH', '/api/config', { idleTimeoutMinutes: Number(now.idle_timeout_minutes) || 0, monthlyGoalsEnabled: true })];
  check(P + 'le reste ne demande rien, un réglage d accès renvoyé sans changement non plus', plain.every(x => x.status === 200), JSON.stringify(plain.map(x => [x.status, x.body])).slice(0, 400));
  const bad = [await c('POST', '/api/identity', { password: 'faux' }), await c('POST', '/api/identity', {}), await c('POST', '/api/identity', { code: '123456' })].map(x => x.status);
  const still = await c('GET', '/api/api-keys');
  r = await c('POST', '/api/identity', { password: PW });
  const open = await c('GET', '/api/api-keys');
  check(P + 'mauvaise réponse refusée, la bonne ouvre', bad.every(x => x === 400) && still.status === 403 && r.status === 200 && open.status === 200, JSON.stringify([bad, still.status, r.body, open.status]));
  const [log] = await db("SELECT COUNT(*) AS n FROM audit_log WHERE actor_id = ? AND action IN ('identity_confirm', 'identity_refused')", [N]);
  check(P + 'confirmations au journal', Number(log.n) === 4, String(log.n));
  await mkSession('V16D', { user: { id: N, username: 'v16f', role: 'fondateur' }, currentGuildId: G, identityAt: Date.now() - 16 * 60000 });
  r = await as('V16D')('GET', '/api/api-keys');
  check(P + 'confirmation valable un quart d heure, pour cette session seulement', r.status === 403, say(r));
  // 2FA: a code works once, a recovery code too
  const totp = app('./utils/totp'), secret = totp.newTotpSecret(), rc = totp.generateRecoveryCodes();
  await globalQuery('UPDATE accounts SET password_hash = NULL WHERE id = ?', [N]);
  await globalQuery('INSERT INTO user_totp (user_id, totp_secret, totp_enabled, recovery_codes) VALUES (?, ?, 1, ?)', [N, app('./utils/secretBox').seal(secret), JSON.stringify(rc.hashes)]);
  const code = require('otplib').generateSync({ secret });
  const d = as('V16D');
  const steps = [await d('GET', '/api/identity'), await d('POST', '/api/identity', { password: PW }), await d('POST', '/api/identity', { code }), await d('POST', '/api/identity', { code }), await d('POST', '/api/identity', { code: rc.codes[0] }), await d('POST', '/api/identity', { code: rc.codes[0] })];
  check(P + 'code 2FA ou de secours, une seule fois chacun', steps[0].body.methods?.join() === 'totp' && steps.slice(1).map(x => x.status).join() === '400,200,400,200,400', JSON.stringify(steps.map(x => [x.status, x.body])));

  await globalQuery('DELETE FROM user_totp WHERE user_id = ?', [N]);
  await globalQuery('DELETE FROM user_sessions WHERE user_id IN (?)', [[N, S]]);
  await globalQuery('DELETE FROM accounts WHERE id = ?', [N]);
  await db('DELETE FROM ticket_time WHERE ticket_id = ?', [old]);
  await db('DELETE FROM audit_log WHERE ticket_id = ?', [old]);
  await db("DELETE FROM tickets WHERE owner_id = '200000000000000791'");
  await db('DELETE FROM dashboard_users WHERE user_id IN (?)', [[N, S]]);
};

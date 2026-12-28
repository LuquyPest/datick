// v22.0: two people on the settings of a space. A page sends what it changed with the values it showed;
// what somebody else changed meanwhile is never overwritten without a word. And what deserves a look.
module.exports.testSettingsSave = async function testSettingsSave({ check, req, app, db, G, sessions, redis, mkSession, fakeClient }) {
  const P = 'v22.0: ';
  const A = '100000000000220001', B = '100000000000220002', S = '100000000000220003';
  const say = r => JSON.stringify([r.status, r.body]).slice(0, 700);
  for (const [k, id, name, role] of [['V22A', A, 'v22a', 'fondateur'], ['V22B', B, 'v22b', 'fondateur'], ['V22S', S, 'v22s', 'support']]) {
    await db('INSERT INTO dashboard_users (user_id, username, role) VALUES (?, ?, ?)', [id, name, role]);
    await mkSession(k, { user: { id, username: name, role }, currentGuildId: G });
  }
  const as = k => (method, path, body) => req(method, path, { sid: sessions[k], body });
  const a = as('V22A'), b = as('V22B'), s = as('V22S');
  const row = async () => (await db('SELECT * FROM guild_config WHERE id = 1'))[0];
  const [kept] = await db('SELECT * FROM guild_config WHERE id = 1');
  const rulesKept = (await a('GET', '/api/notifications')).body.rules;
  const madeRules = [];
  const lockKey = `lock:config:${G}`;
  try {
    // Laid flat first: the other modules write here too
    await db('UPDATE guild_config SET ticket_prefix = \'aide\', max_tickets_per_day = 3, member_reopen_days = 7, welcome_message = NULL, webhook_secret = NULL, ticket_subjects = \'["Paiement","Compte"]\', subject_sla = NULL, subject_types = NULL, message_colors = NULL WHERE id = 1');
    await redis.del(lockKey);

    // ── Two pages opened at the same moment ──
    const pa = (await a('GET', '/api/config')).body, pb = (await b('GET', '/api/config')).body;
    let r = await a('PATCH', '/api/config', { ticketPrefix: 'support', expected: { ticketPrefix: pa.ticketPrefix } });
    check(P + 'une modification attendue est écrite, et la réponse porte les réglages à jour', r.status === 200 && r.body.config?.ticketPrefix === 'support' && r.body.config.webhookSecret === null, say(r));
    r = await b('PATCH', '/api/config', { maxTicketsPerDay: 9, expected: { maxTicketsPerDay: pb.maxTicketsPerDay } });
    let now = await row();
    check(P + 'une autre page, un autre réglage : les deux modifications restent', r.status === 200 && now.ticket_prefix === 'support' && now.max_tickets_per_day === 9, say(r));
    r = await b('PATCH', '/api/config', { ticketPrefix: 'sav', memberReopenDays: 12, expected: { ticketPrefix: pb.ticketPrefix, memberReopenDays: pb.memberReopenDays } });
    now = await row();
    const c = r.body.conflict?.items || [];
    check(P + 'le même réglage : 409, et rien n est écrit, pas même le réglage que personne d autre n a touché', r.status === 409 && now.ticket_prefix === 'support' && now.member_reopen_days === 7, say(r));
    check(P + 'le refus dit la valeur actuelle, qui l a mise et quand, pour ce seul réglage', c.length === 1 && c[0].field === 'ticketPrefix' && c[0].current === 'support' && c[0].by === 'v22a' && !!c[0].at, say(r));
    r = await b('PATCH', '/api/config', { ticketPrefix: 'sav', memberReopenDays: 12, expected: { ticketPrefix: 'support', memberReopenDays: 7 } });
    now = await row();
    check(P + 'une fois la valeur actuelle vue, le choix passe', r.status === 200 && now.ticket_prefix === 'sav' && now.member_reopen_days === 12, say(r));
    r = await a('PATCH', '/api/config', { ticketPrefix: 'sav', expected: { ticketPrefix: 'support' } });
    check(P + 'les deux ont mis la même valeur : rien à choisir', r.status === 200, say(r));
    r = await a('PATCH', '/api/config', { ticketPrefix: 'ancien' });
    check(P + 'sans valeur attendue : comme avant', r.status === 200 && (await row()).ticket_prefix === 'ancien', say(r));
    r = await a('PATCH', '/api/config', { ticketPrefix: 'x', expected: 'nimporte' });
    check(P + 'valeurs attendues illisibles : refusé, rien d écrit', r.status === 400 && (await row()).ticket_prefix === 'ancien', say(r));

    // ── The same value written differently is not a change ──
    r = await a('PATCH', '/api/config', { subjectSla: { Paiement: 4, Compte: 2 }, notifyMemberStage: 1, expected: { subjectSla: {}, notifyMemberStage: !!(await row()).notify_member_stage } });
    const second = await b('PATCH', '/api/config', { subjectSla: { Paiement: 8, Compte: 2 }, notifyMemberStage: 0, expected: { subjectSla: { Compte: 2, Paiement: 4 }, notifyMemberStage: true } });
    check(P + 'rien, vide, oui et 1, ordre des clés : jamais un faux conflit', r.status === 200 && second.status === 200, say(r) + say(second));

    // ── The secret: never sent, never overwritten without a word ──
    const w1 = 'v22-premiere-cle-de-signature', w2 = 'v22-seconde-cle-de-signature';
    const before = (await b('GET', '/api/config')).body;
    await a('PATCH', '/api/config', { webhookSecret: w1, expected: { webhookSecret: before.webhookSecretRev } });
    r = await b('PATCH', '/api/config', { webhookSecret: w2, expected: { webhookSecret: before.webhookSecretRev } });
    check(P + 'secret changé par un autre : 409, sans jamais dire le secret', r.status === 409 && r.body.conflict.items[0].secret === true && !JSON.stringify(r.body).includes(w1) && (await row()).webhook_secret === w1, say(r));
    const seen = (await b('GET', '/api/config')).body;
    r = await b('PATCH', '/api/config', { webhookSecret: w2, expected: { webhookSecret: seen.webhookSecretRev } });
    check(P + 'secret remplacé en connaissance de cause ; la page n en reçoit que le numéro', r.status === 200 && seen.webhookSecret === null && seen.webhookSecretSet === true && seen.webhookSecretRev > before.webhookSecretRev && (await row()).webhook_secret === w2 && !JSON.stringify(r.body).includes(w2), say(r));

    // ── At the very same moment ──
    await db("UPDATE guild_config SET ticket_prefix = 'depart' WHERE id = 1");
    const both = await Promise.all(['un', 'deux', 'trois', 'quatre'].map((v, i) => (i % 2 ? a : b)('PATCH', '/api/config', { ticketPrefix: v, expected: { ticketPrefix: 'depart' } })));
    const won = both.filter(x => x.status === 200);
    check(P + 'quatre enregistrements au même instant : un seul passe, les autres le savent', won.length === 1 && both.filter(x => x.status === 409).length === 3 && won[0].body.config.ticketPrefix === (await row()).ticket_prefix, both.map(x => x.status).join());
    check(P + 'aucun verrou ne reste', await redis.get(lockKey) === null);
    r = await a('PATCH', '/api/config', { ticketPrefix: '', expected: { ticketPrefix: (await row()).ticket_prefix } });
    check(P + 'ni après un refus', r.status === 400 && await redis.get(lockKey) === null, say(r));
    await redis.set(lockKey, 'arrete-au-milieu', 'PX', 700);
    r = await a('PATCH', '/api/config', { ticketPrefix: 'apres' });
    check(P + 'un verrou abandonné s efface de lui-même : l enregistrement attend puis passe', r.status === 200 && (await row()).ticket_prefix === 'apres' && await redis.get(lockKey) === null, say(r));

    // ── History, restore, rights ──
    r = await a('GET', '/api/config/history?fields=ticketPrefix');
    const entry = r.body.entries?.[0];
    check(P + 'chaque enregistrement reste dans l historique', entry?.changes.ticketPrefix.after === 'apres' && entry.actor_tag === 'v22a', say(r));
    r = await b('POST', `/api/config/history/${entry.id}/restore`, { fields: ['ticketPrefix'] });
    check(P + 'revenir en arrière marche comme avant', r.status === 200 && (await row()).ticket_prefix === entry.changes.ticketPrefix.before, say(r));
    r = await s('PATCH', '/api/config', { ticketPrefix: 'vol', expected: { ticketPrefix: 'faux' } });
    const look = await s('GET', '/api/config/attention');
    check(P + 'sans le droit : refusé avant toute comparaison, rien n est dit', r.status === 403 && !r.body.conflict && look.status === 403, say(r) + say(look));
    r = await a('PATCH', '/api/config', { messageColors: { user: 'teal', reply: 'sky' }, expected: { messageColors: null } });
    check(P + 'couleurs des messages imposées', r.status === 200 && r.body.config.messageColors?.reply === 'sky', say(r));

    // ── Notifications and retention ──
    const list = (await a('GET', '/api/notifications')).body.rules;
    const more = { event: 'closed', recipients: ['founders'], channels: ['dashboard'], emails: [], imposed: false, active: true };
    r = await a('PUT', '/api/notifications/rules', { rules: [...list, more], expected: list });
    const late = await b('PUT', '/api/notifications/rules', { rules: [], expected: list });
    const after = (await a('GET', '/api/notifications')).body.rules;
    check(P + 'notifications : la liste changée par un autre n est pas remplacée', r.status === 200 && late.status === 409 && late.body.conflict.current.length === list.length + 1 && after.length === list.length + 1, say(late));
    const old = await b('PUT', '/api/notifications/rules', { rules: list });
    check(P + 'notifications : sans valeur attendue, comme avant', old.status === 200 && old.body.rules.length === list.length, say(old));
    r = await a('GET', '/api/config/history?fields=notificationRules');
    const put = r.body.entries?.[0];
    const undone = await b('POST', `/api/config/history/${put?.id}/restore`, { fields: ['notificationRules'] }), back = (await a('GET', '/api/notifications')).body.rules;
    check(P + 'notifications : dans l historique, et remises comme avant', put?.actor_tag === 'v22b' && put.changes.notificationRules.after.length === list.length && undone.status === 200 && undone.body.restored.join() === 'notificationRules' && back.length === list.length + 1, say(r) + say(undone));
    await b('PUT', '/api/notifications/rules', { rules: [{ ...more, channels: ['slack'] }] });
    const lookNotif = (await a('GET', '/api/config/attention')).body.items || [];
    check(P + 'à regarder : une notification vers un outil qui n est pas branché', lookNotif.some(x => x.code === 'no-slack' && x.part === 'closed') || (await db("SELECT 1 FROM chat_integrations WHERE kind = 'slack' AND active = 1 AND webhook_url IS NOT NULL")).length === 1, JSON.stringify(lookNotif));
    await b('PUT', '/api/notifications/rules', { rules: [] });
    check(P + 'à regarder : plus personne n est prévenu', ((await a('GET', '/api/config/attention')).body.items || []).some(x => x.code === 'no-notification'), '');
    const keep = (await a('GET', '/api/ticket-retention')).body;
    r = await a('PUT', '/api/ticket-retention', { mode: 'off', months: 40, archiveMonths: 0, expected: keep });
    const lateKeep = await b('PUT', '/api/ticket-retention', { mode: 'off', months: 50, archiveMonths: 0, expected: { ...keep, months: 41 } });
    check(P + 'conservation : pareil', r.status === 200 && lateKeep.status === 409 && lateKeep.body.conflict.current.months === 40, say(r) + say(lateKeep));

    // ── What deserves a look ──
    const items = async () => (await a('GET', '/api/config/attention')).body.items || [];
    const has = (l, code, page, part) => l.find(x => x.code === code && x.page === page && x.part === part);
    await db("UPDATE guild_config SET ticket_mode = 'auto', ticket_category_id = NULL, close_log_channel_id = '999999999999999999', claim_log_channel_id = '999999999999999998', require_2fa = 'none', secret_mode = 'off', user_inactive_enabled = 1, user_inactive_warn_hours = 72, user_inactive_close_hours = 24, ticket_types_enabled = 1, resolution_enabled = 1, resolution_autoclose_days = 0, support_role_ids = '[\"999999999999999997\"]', chief_role_ids = '[]' WHERE id = 1");
    r = await a('POST', '/api/subject-rules', { matchType: 'subject', subject: 'Sujet retiré v22', priority: 'urgent' });
    if (r.body?.id) madeRules.push(r.body.id);
    let l = await items();
    const lost = has(l, 'channel-gone', 'salons', 'journaux');
    check(P + 'à regarder : les salons supprimés, avec les réglages concernés, en premier', lost?.fields.join() === 'closeLogChannelId,claimLogChannelId' && lost.tone === 'broken' && l[0].tone === 'broken', JSON.stringify(l));
    check(P + 'à regarder : chaque point mène à sa page et à sa partie', ['no-category/salons/categories', 'role-gone/acces/roles', 'no-2fa/acces/double', 'secrets-off/acces/secrets', 'warning-late/fonctions/relances', 'no-incident/sujets/types', 'never-closed/cloture/cloture'].every(x => has(l, ...x.split('/'))), JSON.stringify(l));
    check(P + 'à regarder : la règle d un sujet qui n existe plus', has(l, 'rule-subject', 'sujets', 'classement')?.names.includes('Sujet retiré v22'), JSON.stringify(l));
    // Discord does not answer: nothing is said to be gone
    const fetch = fakeClient.channels.fetch;
    try { fakeClient.channels.fetch = async () => { throw Object.assign(new Error('503'), { status: 503 }); }; l = await items(); } finally { fakeClient.channels.fetch = fetch; }
    check(P + 'à regarder : Discord ne répond pas, aucun salon n est dit supprimé', !l.some(x => x.code === 'channel-gone'), JSON.stringify(l));
    await db("UPDATE guild_config SET close_log_channel_id = NULL, claim_log_channel_id = NULL, require_2fa = 'staff', secret_mode = 'warn', user_inactive_warn_hours = 24, user_inactive_close_hours = 72, ticket_types_enabled = 0, resolution_autoclose_days = 7 WHERE id = 1");
    l = await items();
    check(P + 'à regarder : réglé, le point disparaît', !['no-2fa', 'secrets-off', 'warning-late', 'no-incident', 'never-closed'].some(code => l.some(x => x.code === code)) && !has(l, 'channel-gone', 'salons', 'journaux'), JSON.stringify(l));
  } finally {
    for (const id of madeRules) await db('DELETE FROM ticket_rules WHERE id = ?', [id]);
    const cols = Object.keys(kept).filter(k => k !== 'id');
    await db(`UPDATE guild_config SET ${cols.map(k => `\`${k}\` = ?`).join(', ')} WHERE id = 1`, cols.map(k => (kept[k] !== null && typeof kept[k] === 'object' && !(kept[k] instanceof Date) ? JSON.stringify(kept[k]) : kept[k])));
    await a('PUT', '/api/notifications/rules', { rules: rulesKept });
    await db('DELETE FROM dashboard_users WHERE user_id IN (?)', [[A, B, S]]);
    app('./utils/i18n').clearGuildLanguageCache(G);
  }
};

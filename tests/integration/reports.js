// v19.1: reports kept under a name (utils/savedReports.js), what leaves by itself and what became of it
// (utils/scheduledReports.js, reportSendings.js), the weekly and monthly reports read before they leave
module.exports.testReports = async function testReports({ check, req, app, db, G, sessions, mkSession, fakeClient, globalQuery }) {
  const P = 'rapports v19.1: ', J = JSON.stringify, F = '100000000000000001', V = '100000000000001911', S = '100000000000001912', MAIL = 'v19v@example.com';
  for (const [id, name] of [[V, 'v19v'], [S, 'v19s']]) await db("INSERT INTO dashboard_users (user_id, username, role) VALUES (?, ?, 'support') ON DUPLICATE KEY UPDATE role = 'support'", [id, name]);
  const grade = (await db("INSERT INTO grades (name, color) VALUES ('V19 journal', '#334455')")).insertId;
  await db("INSERT INTO grade_permissions (grade_id, permission) VALUES (?, 'view_audit')", [grade]);
  await db('INSERT INTO user_grades (user_id, grade_id, assigned_by_id, assigned_by_tag) VALUES (?, ?, ?, \'F\')', [V, grade, F]);
  await globalQuery('INSERT INTO accounts (id, display_name, email, email_verified) VALUES (?, ?, ?, 1) ON DUPLICATE KEY UPDATE email = VALUES(email), email_verified = 1', [V, 'v19v', MAIL]);
  await mkSession('V19RF', { user: { id: F, username: 'F', role: 'fondateur' }, currentGuildId: G });
  await mkSession('V19RV', { user: { id: V, username: 'v19v', role: 'support' }, currentGuildId: G });
  await mkSession('V19RS', { user: { id: S, username: 'v19s', role: 'support' }, currentGuildId: G });
  const as = sid => (m, p, body) => req(m, `/api/analytics${p}`, { sid: sessions[sid], body }), f = as('V19RF'), v = as('V19RV'), s = as('V19RS');
  const SR = app('./utils/scheduledReports'), RS = app('./utils/reportSendings'), IM = app('./utils/instanceMail');
  const real = IM.sendInstanceMail, sent = []; let refuse = () => null;
  IM.sendInstanceMail = async m => { const e = refuse(m.to); if (e) throw e; sent.push(m); return { ok: true }; };
  const tickets = [], reports = [], saved = [];
  const [cfg] = await db('SELECT weekly_report_channel_id AS w, monthly_report_channel_id AS m FROM guild_config WHERE id = 1');
  const base = { name: 'V19 lundi', content: 'breakdown', by: 'priority', days: 7, format: 'csv', frequency: 'weekly', weekday: 1, monthday: 1, time: '08:00', timezone: 'Europe/Paris', recipients: ['a@example.com', 'b@example.com'], active: true };
  const post = async (who, more = {}) => { const r = await who('POST', '/scheduled', { ...base, ...more }); if (r.body.id) reports.push(r.body.id); return r; };
  try {
    for (const [prio, vis] of [['urgent', null], ['low', null], ['low', -1]]) tickets.push((await db("INSERT INTO tickets (owner_id, owner_tag, channel_id, status, subject, priority, visibility_grade_id) VALUES ('200000000000001911', 'v19', ?, 'open', 'V19 rapports', ?, ?)", [`v19r-${Math.random().toString(36).slice(2, 10)}`, prio, vis])).insertId);

    // ── Reports kept under a name ──
    const table = { rows: 'priority', cols: null, measures: ['opened', 'closed'], compare: true, days: 90 };
    let r = await s('POST', '/saved', { name: '  V19   à moi ', options: table });
    const own = r.body.id; saved.push(own);
    const mine = r.body.reports?.find(x => x.id === own);
    check(P + 'tableau enregistré, avec ses choix et sans aucun chiffre', r.status === 200 && mine.name === 'V19 à moi' && mine.mine && !mine.shared && J(mine.options) === J({ rows: 'priority', cols: null, measures: ['opened', 'closed'], compare: true, days: 90 }), J(r.body));
    r = await s('POST', '/saved', { name: 'x', options: { rows: 'inconnu' } });
    const noName = await s('POST', '/saved', { name: ' ', options: table }), share = await s('POST', '/saved', { name: 'x', shared: true, options: table });
    check(P + 'refusé : regroupement inconnu, sans nom, partage sans le droit', r.status === 400 && noName.status === 400 && share.status === 403, J([r.status, noName.status, share.status]));
    const see = async who => (await who('GET', '/saved')).body.reports.map(x => x.id);
    r = await v('POST', '/saved', { name: 'V19 partagé', shared: true, options: table }); const common = r.body.id; saved.push(common);
    const forS = (await s('GET', '/saved')).body.reports.find(x => x.id === common);
    check(P + 'à soi : invisible des autres ; partagé : lu par tous, avec son auteur', !(await see(f)).includes(own) && forS?.mine === false && forS.ownerName === 'v19v', J(forS));
    const no = [await f('PUT', `/saved/${own}`, { name: 'x', options: table }), await f('DELETE', `/saved/${own}`), await s('PUT', `/saved/${common}`, { name: 'x', shared: true, options: table }), await s('DELETE', `/saved/${common}`)].map(x => x.status);
    r = await f('PUT', `/saved/${common}`, { name: 'V19 renommé', shared: true, options: { ...table, cols: 'team', measures: ['opened', 'closed'] } });
    check(P + 'modifié par son auteur ou un fondateur seulement ; un tableau croisé garde une mesure', no.join() === '404,404,403,403' && r.body.reports.find(x => x.id === common).options.measures.join() === 'opened', J([no, r.body]).slice(0, 400));

    // ── What would leave, before saving ──
    r = await f('POST', '/scheduled/preview', { ...base, name: '', recipients: [] });
    const pv = r.body, gap = new Date(pv.next?.[1]) - new Date(pv.next?.[0]);
    check(P + 'aperçu : tableau, pièce jointe et trois prochains lundis', r.status === 200 && pv.table.header[0] === 'Groupe' && pv.table.rows.some(x => x[0] === 'Urgente') && pv.file.name.endsWith('.csv') && pv.file.size > 20 && pv.next.length === 3 && pv.next.every(n => new Date(n).getUTCDay() === 1) && Math.abs(gap - 7 * 864e5) <= 36e5 && !sent.length, J(pv).slice(0, 500));
    const total = pv.total, restricted = (await v('POST', '/scheduled/preview', { ...base, recipients: [] })).body.total;
    check(P + 'aperçu : seulement les tickets que son auteur peut voir', total - restricted >= 1, J([total, restricted]));
    r = await f('POST', '/scheduled/preview', { ...base, content: 'builder', options: { rows: 'priority', measures: ['opened', 'ttrMetPct'], compare: true } });
    const month = await f('POST', '/scheduled/preview', { ...base, content: 'monthly', format: 'csv', frequency: 'weekly' });
    check(P + 'aperçu : tableau du constructeur ; rapport mensuel toujours en PDF, une fois par mois', r.body.table?.header.length === 5 && r.body.table.rows.at(-1)[0] === 'Total' && month.body.file?.format === 'pdf' && month.body.stats.daily.length >= 28 && new Date(month.body.next[1]) - new Date(month.body.next[0]) > 27 * 864e5, J([r.body.table, month.body.file]).slice(0, 400));
    const file = await f('POST', '/scheduled/preview/file', { ...base });
    const denied = [await s('POST', '/scheduled/preview', base), await s('POST', '/scheduled/preview/file', base), await s('POST', '/scheduled/test', base), await s('GET', '/sendings'), await s('GET', '/scheduled')].map(x => x.status);
    check(P + 'fichier de l aperçu ; tout est réservé (fondateurs, journal)', file.status === 200 && String(file.body).includes('Urgente') && denied.every(x => x === 403), J([file.status, denied]));

    // ── Try to oneself, and by hand ──
    r = await v('POST', '/scheduled/test', { ...base, recipients: ['a@example.com'] });
    check(P + 'essai : à sa propre adresse, jamais aux destinataires', r.status === 400 || (r.body.to === MAIL && sent.length === 1 && sent[0].to === MAIL), J([r.status, r.body, sent.map(m => m.to)]));
    r = await v('POST', '/scheduled/test', { ...base, recipients: [] });
    check(P + 'essai : envoyé, sans rapport enregistré', r.body.sent === 1 && sent.at(-1).to === MAIL && sent.at(-1).attachments[0].filename.endsWith('.csv'), J(r.body));
    await v('POST', '/scheduled/test', { ...base, recipients: [] }); await v('POST', '/scheduled/test', { ...base, recipients: [] });
    r = await v('POST', '/scheduled/test', { ...base, recipients: [] });
    check(P + 'essai : pas en boucle', r.status === 429, J([r.status, sent.length]));
    sent.length = 0;
    const id = (await post(f)).body.id, next = (await db('SELECT next_run_at FROM scheduled_reports WHERE id = ?', [id]))[0].next_run_at;
    refuse = to => (to === 'a@example.com' ? Object.assign(new Error('550 secret.interne refuse'), { code: 'EENVELOPE', responseCode: 550 }) : null);
    r = await f('POST', `/scheduled/${id}/send`);
    const row = (await f('GET', '/scheduled')).body.reports.find(x => x.id === id);
    check(P + 'à la main : une adresse refusée n empêche pas les autres, et c est dit', r.body.result === 'partial' && r.body.sent === 1 && sent[0]?.to === 'b@example.com' && row.last.result === 'partial' && row.last.reason === 'refused' && !!row.lastSentAt && !J([r.body, row]).includes('secret.interne'), J([r.body, row.last]));
    check(P + 'à la main : la prochaine date ne bouge pas, pas deux fois dans la minute', +new Date((await db('SELECT next_run_at FROM scheduled_reports WHERE id = ?', [id]))[0].next_run_at) === +new Date(next) && (await f('POST', `/scheduled/${id}/send`)).status === 429 && (await v('POST', `/scheduled/${id}/send`)).status === 404);

    // ── On its date ──
    refuse = () => Object.assign(new Error('non réglé'), { status: 409 });
    await db('UPDATE scheduled_reports SET next_run_at = NOW() - INTERVAL 1 MINUTE WHERE id = ?', [id]);
    const n = await SR.runForGuild({ db, guildId: G });
    const hist = async (q = '', who = f) => (await who('GET', `/sendings${q}`)).body;
    let h = await hist(`?report=${id}`);
    check(P + 'à sa date : un échec est gardé avec sa raison, et le suivant reste prévu', n === 0 && h.total === 2 && h.rows[0].mode === 'auto' && h.rows[0].result === 'failed' && h.rows[0].reason === 'no_mail' && h.rows[0].known === true && new Date((await db('SELECT next_run_at FROM scheduled_reports WHERE id = ?', [id]))[0].next_run_at) > new Date(), J(h));
    refuse = () => null;
    const vid = (await post(v, { name: 'V19 perso', content: 'monthly', recipients: [MAIL] })).body.id;
    check(P + 'journal : seulement à sa propre adresse', !!vid && (await post(v)).status === 400);
    const before = sent.length;
    await v('POST', `/scheduled/${vid}/send`);
    const pdf = sent[before];
    await db('DELETE FROM user_grades WHERE user_id = ? AND grade_id = ?', [V, grade]);
    await db('UPDATE scheduled_reports SET next_run_at = NOW() - INTERVAL 1 MINUTE WHERE id = ?', [vid]); await SR.runForGuild({ db, guildId: G });
    const lost = (await hist(`?report=${vid}`)).rows[0];
    await db('INSERT INTO user_grades (user_id, grade_id, assigned_by_id, assigned_by_tag) VALUES (?, ?, ?, \'F\')', [V, grade, F]);
    check(P + 'rapport mensuel : en PDF ; plus rien si son auteur perd le droit', pdf?.attachments[0].contentType === 'application/pdf' && pdf.template === 'scheduledMonthly' && sent.length === before + 1 && lost.result === 'failed' && lost.reason === 'rights', J([pdf?.template, lost]));

    // ── Discord and organisations, in the same history ──
    const channel = '100000000000001913', posts = [];
    await db('UPDATE guild_config SET weekly_report_channel_id = ? WHERE id = 1', [channel]);
    const W = app('./utils/weeklyReport'), guard = app('./utils/discordGuard');
    await W.sendWeeklyReportForGuild({ ...fakeClient, channels: { fetch: async () => null, cache: new Map() } }, G).catch(() => null);
    const wk = (await hist('?kind=weekly')).rows[0], over = (await f('GET', '/scheduled')).body;
    check(P + 'hebdomadaire : un salon introuvable se voit', wk?.result === 'failed' && wk.reason === 'channel' && over.others.find(o => o.kind === 'weekly').last.reason === 'channel' && new Date(over.others[0].nextRunAt).getUTCDay() === 1 && typeof guard.fetchGuildChannel === 'function' && !posts.length, J([wk, over.others]));
    r = await req('GET', '/api/reports/weekly', { sid: sessions.V19RV });
    check(P + 'hebdomadaire : lu avant de partir, avec le même droit', r.status === 200 && r.body.opened >= 3 && Array.isArray(r.body.staff) && (await req('GET', '/api/reports/weekly', { sid: sessions.V19RS })).status === 403, J(r.body).slice(0, 200));
    const vis = await hist('', v);
    check(P + 'historique : chacun les siens, les fondateurs tout', vis.rows.length > 0 && vis.rows.every(x => x.kind === 'scheduled' && (x.refId === vid || x.mode === 'test')) && (await v('GET', '/scheduled')).body.others.length === 0 && (await hist('?result=partial&q=b%40example.com')).total === 1 && (await hist('?mode=test')).total === 3 && (await hist('?q=%25')).total === 0, J(vis.rows.map(x => [x.kind, x.refId, x.mode])));
    await db('UPDATE report_sendings SET at = NOW() - INTERVAL 400 DAY WHERE ref_id = ? AND mode = ?', [id, 'manual']); await RS.purge(db);
    check(P + 'historique : gardé un an, puis effacé', (await hist(`?report=${id}`)).total === 1);
    await f('DELETE', `/scheduled/${id}`); h = await hist(`?report=${id}`);
    check(P + 'historique : reste après le rapport, sans lien vers lui', h.total === 1 && h.rows[0].known === false && h.rows[0].name === 'V19 lundi', J(h));
    r = await req('GET', '/api/automations', { sid: sessions.V19RF });
    check(P + 'les automatisations mènent à sa page', r.body.automations?.find(x => x.id === `report:${vid}`)?.href === `/analytics/programmes/${vid}`, J(r.body.automations?.filter(x => x.kind === 'report')));

    // Every ready-made start is accepted by the server
    const { STARTS, SENDINGS } = await import('../../dashboard/src/components/reports/catalog.js'), bad = [];
    for (const x of STARTS) { const o = app('./utils/savedReports').optionsOf({ ...x.options, days: x.days }); if (!o || o.rows !== x.options.rows || (o.cols || null) !== (x.options.cols || null) || o.measures.join() !== x.options.measures.join() || o.days !== x.days) bad.push(x.id); }
    for (const x of SENDINGS) { r = await f('POST', '/scheduled/preview', x.make(y => y)); if (r.status !== 200 || !r.body.file?.size) bad.push([x.id, r.body]); }
    for (const e of ['xlsx', 'pdf']) { r = await f('GET', `/export/builder.${e}?rows=priority&measures=opened&days=30`); if (r.status !== 200 || !String(r.body).startsWith(e === 'pdf' ? '%PDF' : 'PK')) bad.push([e, r.status]); }
    check(P + 'départs prêts acceptés ; tableau du constructeur en XLSX et en PDF', !bad.length && STARTS.length >= 6 && SENDINGS.length >= 4, J(bad).slice(0, 400));
  } finally {
    IM.sendInstanceMail = real;
    await db('UPDATE guild_config SET weekly_report_channel_id = ?, monthly_report_channel_id = ? WHERE id = 1', [cfg.w, cfg.m]);
    if (reports.length) await db('DELETE FROM scheduled_reports WHERE id IN (?)', [reports]);
    if (saved.length) await db('DELETE FROM saved_reports WHERE id IN (?)', [saved.filter(Boolean)]);
    await db('DELETE FROM report_sendings');
    if (tickets.length) await db('DELETE FROM tickets WHERE id IN (?)', [tickets]);
    await db('DELETE FROM user_grades WHERE user_id = ?', [V]); await db('DELETE FROM grade_permissions WHERE grade_id = ?', [grade]); await db('DELETE FROM grades WHERE id = ?', [grade]);
    await db('DELETE FROM dashboard_users WHERE user_id IN (?)', [[V, S]]); await globalQuery('DELETE FROM accounts WHERE id = ?', [V]);
  }
};

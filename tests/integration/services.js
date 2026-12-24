// v19.5: incidents, problems, changes, board and releases together — what waits for an action, the next step of
// each record, the links from one to another, the common history, the templates, the preview of a message
module.exports.testServices = async function testServices({ check, req, app, db, G, sessions, mkSession, memberDms }) {
  const P = 'services v19.5: ';
  const F = '100000000000000001', S = '100000000000000795', V = '100000000000000796', N = '100000000000000797';
  const mkGrade = async (name, perms) => { const g = (await db('INSERT INTO grades (name) VALUES (?)', [name])).insertId; for (const p of perms) await db('INSERT INTO grade_permissions VALUES (?, ?)', [g, p]); return g; };
  const grades = [await mkGrade('Srv écrit', ['view_tickets', 'reply_ticket']), await mkGrade('Srv lit', ['view_tickets']), await mkGrade('Srv rien', ['reply_ticket'])], hiddenGrade = await mkGrade('Srv caché', ['view_tickets']);
  for (const [u, name, g] of [[S, 'srvS', grades[0]], [V, 'srvV', grades[1]], [N, 'srvN', grades[2]]]) {
    await db("INSERT INTO dashboard_users (user_id, username, role) VALUES (?, ?, 'support')", [u, name]);
    await db('INSERT INTO user_grades (user_id, grade_id, assigned_by_id, assigned_by_tag) VALUES (?, ?, "x", "x")', [u, g]);
  }
  await mkSession('ZF', { user: { id: F, username: 'F', role: 'fondateur' }, currentGuildId: G });
  for (const [k, id, name] of [['ZS', S, 'srvS'], ['ZV', V, 'srvV'], ['ZN', N, 'srvN']]) await mkSession(k, { user: { id, username: name, role: 'support' }, currentGuildId: G });
  const as = who => (method, path, body, query) => req(method, path, { sid: sessions[who], body, query });
  const f = as('ZF'), s = as('ZS'), v = as('ZV'), n = as('ZN');
  const [cfg] = await db('SELECT problems_enabled, changes_enabled, status_page_enabled FROM guild_config WHERE id = 1');
  await db('UPDATE guild_config SET problems_enabled = 1, changes_enabled = 1, status_page_enabled = 1 WHERE id = 1');
  const made = { incidents: [], problems: [], changes: [], releases: [], meetings: [], tickets: [] };
  const at = h => new Date(Date.now() + h * 36e5).toISOString();
  const look = async who => (await who('GET', '/api/services/overview')).body;
  const codes = (o, type, id) => o.attention.filter(x => x.type === type && x.id === id).map(x => x.code).sort().join();
  const line = (o, code, id) => o.attention.find(x => x.code === code && x.id === id);
  const J = JSON.stringify;
  let r;

  // ── An incident: silence, person who leads, preview, resolved ──
  for (const [owner, tag, g] of [['200000000000000061', 'srv-a', null], ['200000000000000061', 'srv-a', null], ['200000000000000062', 'srv-b', hiddenGrade]]) made.tickets.push((await db("INSERT INTO tickets (owner_id, owner_tag, channel_id, status, subject, visibility_grade_id) VALUES (?, ?, ?, 'open', 'Secret srv', ?)", [owner, tag, `srv${made.tickets.length}`, g])).insertId);
  const [t1, t2, t3] = made.tickets;
  await db("INSERT INTO status_subscribers (email, token_hash, unsub_token, lang, confirmed_at) VALUES ('srv@ext.test', 'srv', 'srvsrvsrvsrvsrvsrvsrvsrv', 'fr', NOW())");
  const count = async () => Number((await db('SELECT (SELECT COUNT(*) FROM incidents) + (SELECT COUNT(*) FROM incident_updates) + (SELECT COUNT(*) FROM ticket_notes) AS n'))[0].n);
  const [before, dms] = [await count(), memberDms.length];
  r = await f('POST', '/api/incidents/preview', { title: 'Panne srv', message: 'Tout est arrêté', public: true });
  check(P + 'aperçu avant l ouverture : le message exact, l e-mail des abonnés, rien d écrit ni envoyé', r.status === 200 && r.body.notice.description === '**Panne srv**\nTout est arrêté' && /Panne srv/.test(r.body.page?.mail?.subject) && r.body.page.mail.text.includes('Tout est arrêté') && r.body.page.subscribers >= 1 && r.body.matching === null && await count() === before && memberDms.length === dms, J([r.status, r.body]));
  const inc = (await f('POST', '/api/incidents', { title: 'Panne srv', message: 'Tout est arrêté', public: true, leadId: S })).body.id; made.incidents.push(inc);
  for (const t of made.tickets) await f('POST', `/api/incidents/${inc}/tickets`, { ticketId: t });
  r = await f('GET', `/api/incidents/${inc}`);
  check(P + 'pilote nommé dès l ouverture ; prochaine action : chercher la cause', r.body.roles.lead?.userId === S && r.body.next?.code === 'incident_identify', J([r.body.roles, r.body.next]));
  check(P + 'incident récent avec un pilote : rien à signaler, mais en cours', codes(await look(f), 'incident', inc) === '' && (await look(f)).now.some(x => x.type === 'incident' && x.id === inc && x.tickets === 3));
  await db('UPDATE incidents SET created_at = NOW() - INTERVAL 3 HOUR WHERE id = ?', [inc]);
  let o = await look(s);
  r = await f('GET', `/api/incidents/${inc}`);
  check(P + 'sans nouvelle depuis 3 h : signalé, à la personne qui le pilote, et sur sa fiche', line(o, 'incident_silent', inc)?.mine === true && line(o, 'incident_silent', inc).urgent && line(await look(v), 'incident_silent', inc)?.mine === false && r.body.next?.code === 'incident_silent', J([o.attention, r.body.next]));
  const saved = await f('PUT', '/api/services/settings', { silence: 240 }), wrong = [await f('PUT', '/api/services/settings', { silence: 1 }), await f('PUT', '/api/services/settings', { causeDays: 'x' }), await s('PUT', '/api/services/settings', { silence: 30 })].map(x => x.status);
  check(P + 'délai de silence réglable, borné, réservé à « Paramètres »', saved.body.silence === 240 && saved.body.causeDays === 7 && codes(await look(s), 'incident', inc) === '' && wrong.join() === '400,400,403', J([saved.body, wrong]));

  const body = { kind: 'update', message: 'Cause trouvée', state: 'identified', toTickets: true, toStatusPage: true };
  const [b2, d2] = [await count(), memberDms.length];
  r = await f('POST', `/api/incidents/${inc}/preview`, body);
  const quiet = await count() === b2 && memberDms.length === d2, seen = r.body;
  const [IM, old] = [app('./utils/instanceMail'), app('./utils/instanceMail').sendInstanceMail], mails = [];
  IM.sendInstanceMail = async m => { mails.push(m); return { ok: true }; };
  const sent = await f('POST', `/api/incidents/${inc}/updates`, body);
  IM.sendInstanceMail = old;
  const got = memberDms.slice(d2).filter(x => /^20000000000000006[12]$/.test(x.id)), embed = got[0]?.p.embeds?.[0]?.data, mail = mails.find(m => m.to === 'srv@ext.test');
  check(P + 'aperçu d une mise à jour : autant de tickets et de personnes que l envoi, rien avant', quiet && seen.tickets === 3 && seen.people === 2 && sent.body.tickets === 3 && sent.body.members === 2 && seen.page.subscribers === sent.body.subscribers, J([quiet, seen, sent.body]));
  check(P + 'aperçu : le texte est celui reçu, sur Discord comme par e-mail', embed?.title === seen.notice.title && embed.description === seen.notice.description && !!mail && IM.renderMail(mail.template, 'fr', mail.vars).subject === seen.page.mail.subject, J([embed, seen.notice, mail]));
  const no = [await s('POST', `/api/incidents/${inc}/preview`, body), await v('POST', '/api/incidents/preview', { title: 'x', message: 'y' }), await f('POST', `/api/incidents/${inc}/preview`, { kind: 'update', message: ' ' }), await f('POST', '/api/incidents/99999999/preview', body), await f('POST', `/api/incidents/${inc}/preview`, { ...body, state: 'fini' })].map(x => x.status);
  check(P + 'aperçu : permission, message vide, incident ou état inconnus refusés', no.join() === '403,403,400,404,400', no.join());

  // ── A problem from the incident, a change from the problem, a release from the change ──
  const pb = (await f('POST', '/api/problems', { title: 'Cause srv', incidentId: inc, tasks: ['Pourquoi ?', 'Vérifier'] })).body; made.problems.push(pb.id);
  check(P + 'problème créé depuis l incident : ses tickets, ses tâches, cherche la cause', pb.linked.length === 3 && pb.tasks.map(k => k.title).join() === 'Pourquoi ?,Vérifier' && pb.next.code === 'problem_cause', J(pb));
  const bare = (await s('POST', '/api/problems', { title: 'Sans droit srv', incidentId: inc })).body; made.problems.push(bare.id);
  check(P + 'sans « Paramètres », le problème est créé mais l incident n est pas touché', bare.linked.length === 0 && !(await db('SELECT 1 FROM incident_links WHERE target_id = ? AND kind = ?', [bare.id, 'problem'])).length, J(bare));
  o = await look(f);
  await db('UPDATE problems SET created_at = NOW() - INTERVAL 8 DAY WHERE id = ?', [pb.id]);
  check(P + 'problème sans cause : signalé après le délai seulement', !line(o, 'problem_cause', pb.id) && !!line(await look(f), 'problem_cause', pb.id));
  const next = async (path) => (await f('GET', path)).body.next;
  const steps = [];
  await f('PATCH', `/api/problems/${pb.id}`, { cause: 'Disque plein' }); steps.push((await next(`/api/problems/${pb.id}`)).code);
  await f('PATCH', `/api/problems/${pb.id}`, { status: 'known_error' }); steps.push((await next(`/api/problems/${pb.id}`)).code);
  await f('PATCH', `/api/problems/${pb.id}`, { workaround: 'Redémarrer' }); steps.push((await next(`/api/problems/${pb.id}`)).code);
  const ch = (await f('POST', '/api/changes', { title: 'Agrandir srv', problemId: pb.id, tasks: ['Prévenir'], startsAt: at(30), endsAt: at(31) })).body; made.changes.push(ch.id);
  steps.push((await next(`/api/problems/${pb.id}`)).code);
  check(P + 'parcours d un problème : cause, erreur connue, contournement, correction, changement en cours', steps.join() === 'problem_known,problem_workaround,problem_fix,problem_change', steps.join());
  check(P + 'changement créé depuis le problème : relié, tâches, ce qui manque', ch.problems[0]?.id === pb.id && ch.tasks.length === 1 && ch.next.code === 'change_prepare' && ch.next.missing.join() === 'deployPlan,rollbackPlan,risk,approver', J(ch.next));
  await f('PATCH', `/api/changes/${ch.id}`, { deployPlan: 'a', rollbackPlan: 'b', risks: 'c' });
  await f('POST', `/api/changes/${ch.id}/approvers`, { userId: S });
  const ask = await next(`/api/changes/${ch.id}`);
  await f('POST', `/api/changes/${ch.id}/status`, { status: 'pending' });
  const [mine, notMine] = [(await s('GET', `/api/changes/${ch.id}`)).body.next, (await v('GET', `/api/changes/${ch.id}`)).body.next];
  o = await look(s);
  check(P + 'changement prêt puis à valider : la bonne personne, sur la fiche et dans la vue d ensemble', ask.code === 'change_ask' && mine.code === 'change_approve' && mine.mine === true && notMine.mine === false && notMine.people.join() === 'srvS' && line(o, 'change_approve', ch.id)?.mine === true && line(await look(v), 'change_approve', ch.id)?.mine === false && o.next.some(x => x.type === 'change' && x.id === ch.id), J([ask, mine, notMine]));

  const twin = (await f('POST', '/api/changes', { title: 'En même temps srv', startsAt: at(30.5), endsAt: at(32) })).body.id; made.changes.push(twin);
  o = await look(f);
  const crossing = o.attention.filter(x => x.code === 'change_cross' && [x.id, x.other.id].sort().join() === [ch.id, twin].sort().join());
  check(P + 'créneaux qui se croisent : une seule ligne pour les deux', crossing.length === 1, J(crossing));

  const rel = (await f('POST', '/api/releases', { title: 'MEP srv', changeId: ch.id, startsAt: at(5), endsAt: at(6), steps: [{ stage: 'preparation', title: 'Sauvegarde' }, { stage: 'test', title: 'Recette' }, { stage: 'lune', title: 'refusé' }] })).body; made.releases.push(rel.id);
  check(P + 'mise en production créée depuis le changement : ses points, ce qui la bloque', rel.changes[0]?.id === ch.id && rel.steps.length === 2 && rel.next.code === 'release_points' && rel.next.to === 'test', J(rel));
  o = await look(f);
  check(P + 'mise en production proche et pas prête : bloquée, et pourquoi', line(o, 'release_blocked', rel.id)?.why.code === 'points' && line(o, 'release_blocked', rel.id).urgent === true, J(line(o, 'release_blocked', rel.id)));
  await f('PATCH', `/api/releases/${rel.id}/steps/${rel.steps[0].id}`, { done: true });
  await f('POST', `/api/releases/${rel.id}/status`, { status: 'test' });
  await f('PATCH', `/api/releases/${rel.id}/steps/${rel.steps[1].id}`, { done: true });
  const stuck = await next(`/api/releases/${rel.id}`), refused = await f('POST', `/api/releases/${rel.id}/status`, { status: 'deployment' });
  check(P + 'changement non validé : la fiche dit ce que le serveur refuse', stuck.code === 'release_unapproved' && stuck.blockers[0].changes[0].id === ch.id && refused.status === 409 && refused.body.error === `Changements pas encore approuvés : #${ch.id}`, J([stuck, refused.body]));
  await s('POST', `/api/changes/${ch.id}/decide`, { decision: 'approved' });
  const [ready, byRelease] = [await next(`/api/releases/${rel.id}`), await next(`/api/changes/${ch.id}`)];
  check(P + 'validé : la mise en production peut avancer, et c est elle qui démarre le changement', ready.code === 'release_move' && ready.to === 'deployment' && byRelease.code === 'change_release' && byRelease.release.id === rel.id && !line(await look(f), 'release_blocked', rel.id), J([ready, byRelease]));

  // ── Links ──
  const links = (who, type, id) => who('GET', `/api/services/links/${type}/${id}`);
  r = (await links(f, 'incident', inc)).body;
  check(P + 'depuis l incident : problème, puis changement, puis mise en production, et par où', r.problems[0]?.id === pb.id && r.problems[0].via === null && r.changes[0]?.id === ch.id && r.changes[0].via.id === pb.id && r.releases[0]?.id === rel.id && r.releases[0].via.type === 'change' && r.tickets.total === 3, J(r));
  r = (await links(f, 'release', rel.id)).body;
  check(P + 'depuis la mise en production : la même chaîne, dans l autre sens', r.changes.map(x => x.id).join() === String(ch.id) && r.problems[0]?.id === pb.id && r.incidents[0]?.id === inc, J(r));
  const few = (await links(v, 'incident', inc)).body, none = [await links(n, 'incident', inc), await links(f, 'incident', 99999999), await links(f, 'chose', 1)].map(x => x.status);
  check(P + 'liens : un ticket restreint n est que compté, un incident demande de voir les tickets', few.tickets.total === 3 && few.tickets.list.map(t => t.id).sort().join() === [t1, t2].sort().join() && !few.tickets.list.some(t => t.id === t3) && none.join() === '404,404,404' && (await links(n, 'problem', pb.id)).body.incidents.length === 0, J([few.tickets, none]));
  const link = [await s('POST', `/api/incidents/${inc}/links`, { relation: 'cause', targetId: twin }), await f('POST', `/api/incidents/${inc}/links`, { relation: 'ami', targetId: twin }), await f('POST', `/api/incidents/${inc}/links`, { relation: 'cause', targetId: 99999999 })].map(x => x.status);
  r = await f('POST', `/api/incidents/${inc}/links`, { relation: 'cause', targetId: twin });
  const back = (await links(f, 'change', twin)).body.incidents[0];
  check(P + 'changement qui a causé l incident : relié par « Paramètres », lu des deux côtés', link.join() === '403,400,404' && r.body.changes.some(c => c.id === twin && c.relation === 'cause') && back?.id === inc && back.relation === 'cause', J([link, r.body.changes, back]));
  const off = await f('DELETE', `/api/incidents/${inc}/links/cause/${twin}`), twice = await f('DELETE', `/api/incidents/${inc}/links/cause/${twin}`);
  check(P + 'lien retiré', off.status === 200 && !off.body.changes.some(c => c.id === twin) && twice.status === 404, J([off.status, twice.status]));

  // ── History ──
  const hist = (who, q) => who('GET', '/api/services/history', undefined, q);
  r = (await hist(v, { of: 'change', id: ch.id, limit: 200 })).body.events;
  const alone = r.every(e => e.type === 'change' && e.objectId === ch.id), status = r.find(e => e.action === 'change_status');
  const all = (await hist(v, { of: 'change', id: ch.id, linked: 1, limit: 200 })).body.events;
  check(P + 'historique d une fiche seule, puis avec les fiches reliées', alone && status.detail.from === 'pending' && status.detail.to === 'approved' && ['incident', 'problem', 'change', 'release'].every(t => all.some(e => e.type === t)) && all.some(e => e.action === 'incident_record_linked' && e.detail.text === 'Cause srv' && e.detail.linked.id === pb.id), J([r, all]).slice(0, 1500));
  check(P + 'historique : du plus récent au plus ancien, sans ticket ni sujet', all.every((e, i) => !i || new Date(all[i - 1].at) >= new Date(e.at)) && !J(all).includes('Secret srv') && !all.some(e => ['incident_linked', 'incident_unlinked', 'problem_link'].includes(e.action)), J(all).slice(0, 800));
  const spaceWide = (await hist(v, { limit: 300 })).body.events, noInc = (await hist(n, { limit: 300 })).body.events, only = (await hist(f, { type: 'problem' })).body.events;
  check(P + 'historique de l espace : filtré par type, sans les incidents pour qui ne voit pas les tickets', spaceWide.some(e => e.type === 'incident' && e.objectId === inc) && noInc.length > 0 && !noInc.some(e => e.type === 'incident') && !J(noInc).includes('Panne srv') && only.length > 0 && only.every(e => e.type === 'problem') && (await hist(f, { of: 'chose' })).status === 400, J([spaceWide.length, noInc.length]));

  // ── Resolved: the review, its problem hidden while it is a draft ──
  r = await f('POST', `/api/incidents/${inc}/preview`, { kind: 'resolve', message: 'Réparé' });
  check(P + 'aperçu de la résolution : les membres touchés, une fois chacun', r.body.people === 2 && r.body.state === 'resolved' && r.body.notice.description.endsWith('Réparé') && r.body.page.mail.text.includes('Réparé'), J(r.body));
  IM.sendInstanceMail = async () => ({ ok: true });
  await f('POST', `/api/incidents/${inc}/resolve`, { message: 'Réparé' });
  await new Promise(ok => setTimeout(ok, 100));
  IM.sendInstanceMail = old;
  await f('PUT', `/api/incidents/${inc}/review`, { summary: 'Disque', problemId: bare.id });
  const draft = [(await links(v, 'incident', inc)).body, (await links(f, 'incident', inc)).body].map(x => x.problems.some(p => p.id === bare.id && p.relation === 'review'));
  check(P + 'revue en brouillon : son problème n est vu que de ceux qui l écrivent, à qui elle est rappelée', draft.join() === 'false,true' && !!line(await look(f), 'incident_review', inc) && !line(await look(v), 'incident_review', inc) && (await next(`/api/incidents/${inc}`)).code === 'incident_review', J(draft));
  await f('PUT', `/api/incidents/${inc}/review`, { summary: 'Disque', cause: 'Plein', published: true });
  await f('POST', `/api/incidents/${inc}/actions`, { title: 'Alerte disque', ownerId: S, dueOn: '2026-01-02' });
  check(P + 'revue publiée, action en retard : rappelée à la personne chargée', line(await look(s), 'incident_action', inc)?.mine === true && line(await look(s), 'incident_action', inc).since === '2026-01-02' && (await next(`/api/incidents/${inc}`)).code === 'incident_actions', J(line(await look(s), 'incident_action', inc)));

  // ── Board ──
  const cabBefore = await db('SELECT user_id FROM cab_members');
  await f('PUT', '/api/cab/members', { members: [S] });
  const m = (await f('POST', '/api/cab/meetings', { title: 'Comité srv', startsAt: at(-3) })).body; made.meetings.push(m.id);
  const empty = m.next.code;
  await f('POST', `/api/cab/meetings/${m.id}/agenda`, { changeId: twin });
  o = await look(s);
  check(P + 'comité : avis à donner, décision à prendre une fois la réunion passée', empty === 'meeting_agenda' && codes(o, 'meeting', m.id) === 'meeting_decide,meeting_vote' && codes(await look(v), 'meeting', m.id) === 'meeting_decide' && (await next(`/api/cab/meetings/${m.id}`)).code === 'meeting_decide', J([empty, codes(o, 'meeting', m.id)]));

  // ── Templates ──
  const tpl = await f('POST', '/api/services/templates', { kind: 'change', name: 'Agrandir un disque', id: ch.id });
  const list = async who => (await who('GET', '/api/services/templates')).body.templates;
  const mineTpl = (await list(s)).find(x => x.id === tpl.body.id);
  check(P + 'modèle fait d un changement : textes et tâches, sans personne, date ni ticket', mineTpl?.data.deployPlan === 'a' && mineTpl.data.tasks.join() === 'Prévenir' && !['startsAt', 'assigneeId', 'approvals', 'tickets', 'status'].some(k => k in mineTpl.data), J(mineTpl));
  const badTpl = [await s('POST', '/api/services/templates', { kind: 'change', name: 'x', id: ch.id }), await f('POST', '/api/services/templates', { kind: 'change', name: ' ', id: ch.id }), await f('POST', '/api/services/templates', { kind: 'constructor', name: 'x', id: 1 }), await f('POST', '/api/services/templates', { kind: 'change', name: 'x', id: 99999999 }), await s('DELETE', `/api/services/templates/${tpl.body.id}`)].map(x => x.status);
  const incTpl = await f('POST', '/api/services/templates', { kind: 'incident', name: 'Panne', id: inc });
  check(P + 'modèles : gardés et retirés par « Paramètres », celui d un incident vu de ceux qui en ouvrent', badTpl.join() === '403,400,400,404,403' && (await list(f)).some(x => x.id === incTpl.body.id) && !(await list(s)).some(x => x.id === incTpl.body.id) && !(await list(v)).length, J(badTpl));
  for (const id of [tpl.body.id, incTpl.body.id]) await f('DELETE', `/api/services/templates/${id}`);
  check(P + 'modèle retiré', !(await list(f)).some(x => [tpl.body.id, incTpl.body.id].includes(x.id)));

  // ── A module turned off is not told ──
  await db('UPDATE guild_config SET changes_enabled = 0 WHERE id = 1');
  o = await look(f);
  const quietLinks = (await links(f, 'problem', pb.id)).body, offHist = (await hist(f, { limit: 300 })).body.events;
  check(P + 'changements coupés : ni dans la vue, ni dans les liens, ni dans l historique', o.on.changes === false && ![...o.now, ...o.attention, ...o.next].some(x => ['change', 'release', 'meeting', 'blackout'].includes(x.type)) && quietLinks.changes.length === 0 && !offHist.some(e => ['change', 'release', 'meeting'].includes(e.type)) && (await links(f, 'change', ch.id)).status === 404, J(o.on));

  await db('DELETE FROM cab_meetings WHERE id IN (?)', [made.meetings]);
  await db('DELETE FROM cab_members');
  for (const x of cabBefore) await db('INSERT INTO cab_members (user_id) VALUES (?)', [x.user_id]);
  for (const k of ['releases', 'changes', 'problems', 'incidents', 'tickets']) await db(`DELETE FROM ${k} WHERE id IN (?)`, [made[k]]);
  await db("DELETE FROM status_subscribers WHERE email = 'srv@ext.test'");
  await db('UPDATE guild_config SET problems_enabled = ?, changes_enabled = ?, status_page_enabled = ?, incident_silence_minutes = 60, problem_cause_days = 7 WHERE id = 1', [cfg.problems_enabled, cfg.changes_enabled, cfg.status_page_enabled]);
  await db('DELETE FROM user_grades WHERE user_id IN (?)', [[S, V, N]]);
  await db('DELETE FROM dashboard_users WHERE user_id IN (?)', [[S, V, N]]);
  await db('DELETE FROM grade_permissions WHERE grade_id IN (?)', [[...grades, hiddenGrade]]);
  await db('DELETE FROM grades WHERE id IN (?)', [[...grades, hiddenGrade]]);
};

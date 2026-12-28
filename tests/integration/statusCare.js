// The status page (v23.3, conception/v23-statut.md): planned maintenances that begin and end by themselves,
// once; the state a published incident gives to its components; order, groups and descriptions; the
// services a subscriber follows; the queue of the e-mails; previews, history and what never gets out
// (utils/statusPage.js, statusMaintenance.js, statusNotices.js, web/routes/statusPage.js, statusPublic.js).
const crypto = require('crypto');
module.exports.testStatusCare = async function testStatusCare({ check, req, app, db, G, sessions }) {
  const P = 'page de statut v23.3: ', J = (...x) => JSON.stringify(x.map(r => (r?.status && 'body' in r ? [r.status, typeof r.body === 'string' ? r.body.slice(0, 300) : r.body] : r))).slice(0, 1500);
  const run = crypto.randomBytes(4).toString('hex'), S = app('./utils/statusPage'), M = app('./utils/statusMaintenance'), N = app('./utils/statusNotices'), IM = app('./utils/instanceMail');
  const [cfg0] = await db('SELECT status_page_enabled, status_page_title, changes_enabled FROM guild_config WHERE id = 1');
  const had = (await db('SELECT id FROM status_components')).map(c => c.id), subs0 = await db('SELECT id, confirmed_at FROM status_subscribers');
  const realSend = IM.sendInstanceMail, mails = [];
  let trouble = null; // what the mail server answers
  IM.sendInstanceMail = async m => { if (trouble) throw Object.assign(new Error('refus du serveur'), trouble); mails.push(m); return { ok: true }; };
  const F = (method, path, body, query) => req(method, path, { sid: sessions.F, body, query });
  const page = (method, path, body) => F(method, `/api/status-page${path}`, body);
  const at = minutes => new Date(Math.floor(Date.now() / 1000) * 1000 + minutes * 60000).toISOString();
  const pub = async () => (await req('GET', `/api/public/status/${G}`)).body, html = async (lang = 'fr') => String((await req('GET', `/statut/${G}`, { query: { lang } })).body);
  const stateOf = async id => (await db('SELECT status FROM status_components WHERE id = ?', [id]))[0]?.status;
  const eventsOf = async id => (await db('SELECT status, source FROM status_component_events WHERE component_id = ? ORDER BY id', [id])).map(e => `${e.status}:${e.source || ''}`).join();
  const plan = id => db('SELECT * FROM status_maintenances WHERE id = ?', [id]).then(r => r[0]);
  const back = (id, minutes, col = 'starts_at') => db(`UPDATE status_maintenances SET ${col} = ? WHERE id = ?`, [new Date(Date.now() - minutes * 60000), id]);
  const to = who => mails.filter(m => m.to === `${who}-${run}@example.com`), incidents = [], mine = [], changes = [];
  const until = async f => { for (let i = 0; i < 60; i++) { const v = await f(); if (v) return v; await new Promise(r => setTimeout(r, 50)); } return null; };
  const sub = async (who, ids = null) => { const token = crypto.randomBytes(24).toString('base64url'); await db("INSERT INTO status_subscribers (email, token_hash, unsub_token, lang, component_ids, confirmed_at) VALUES (?, ?, ?, 'fr', ?, NOW())", [`${who}-${run}@example.com`, crypto.randomBytes(32).toString('hex'), token, ids && JSON.stringify(ids)]); return token; };
  let r;
  try {
    // Only the subscribers of this test are told
    await db('UPDATE status_subscribers SET confirmed_at = NULL');
    await db('UPDATE guild_config SET status_page_enabled = 1, status_page_title = ?, changes_enabled = 1 WHERE id = 1', [`ST ${run}`]);

    // ── Components: group, description, order, two people ──
    for (const [name, group] of [['Web', 'Site'], ['Mail', ''], ['Pay', 'Site']]) { r = await page('POST', '/components', { name: `${name} ${run}`, group, description: `ST d ${name}` }); mine.push(r.body.id); }
    const [web, mail, pay] = mine;
    check(P + 'un composant naît avec son groupe et sa description', r.status === 200 && r.body.components.find(c => c.id === web)?.group === 'Site' && r.body.components.find(c => c.id === pay)?.description === 'ST d Pay', J(r));
    r = await page('PUT', `/components/${web}`, { name: `Web2 ${run}` });
    const kept = r.body.components?.find(c => c.id === web);
    const late = await page('PUT', `/components/${web}`, { name: 'x', expected: { name: `Web ${run}` } });
    check(P + 'une ancienne page n efface ni groupe ni description ; un nom changé entre-temps est refusé', kept?.name === `Web2 ${run}` && kept.group === 'Site' && kept.description === 'ST d Web' && late.status === 409, J(kept, late));
    const order = [pay, web, mail, ...had];
    r = await page('PUT', '/components/order', { ids: order });
    const wrong = [await page('PUT', '/components/order', { ids: order.slice(1) }), await page('PUT', '/components/order', { ids: [...order.slice(1), 99999999] }), await page('PUT', '/components/order', {})];
    check(P + 'ordre enregistré ; une liste incomplète ou inconnue est refusée', r.body.components?.map(c => c.id).join() === order.join() && wrong.every(x => x.status === 409) && (await pub()).components.map(c => c.id).join() === order.join(), J(r.body.components?.map(c => c.id), wrong.map(x => x.status)));
    const h = await html();
    check(P + 'la page montre les groupes et les descriptions', h.includes('<h3 class="grp">Site</h3>') && h.includes('ST d Mail') && h.indexOf(`Mail ${run}`) < h.indexOf('class="grp">Site'), h.length);

    // ── What a subscriber follows ──
    const keyAll = await sub('tout'), keyMail = await sub('mail', [mail]);
    r = await req('GET', `/statut/${G}/abonnement`, { query: { t: keyMail } });
    check(P + 'le lien d un e-mail montre ce que la personne suit', r.status === 200 && r.body.includes(`value="${mail}" checked`) && !r.body.includes(`value="${web}" checked`), J(r));
    r = await req('POST', `/statut/${G}/choix`, { body: { t: keyMail, c: [mail, 99999999] } });
    const badKey = await req('POST', `/statut/${G}/choix`, { body: { t: crypto.randomBytes(24).toString('base64url'), c: [web] } });
    const chosen = async who => (await db('SELECT component_ids AS c FROM status_subscribers WHERE email = ?', [`${who}-${run}@example.com`]))[0]?.c;
    check(P + 'choix enregistré, composant inconnu ignoré, mauvaise clé sans effet', r.status === 200 && await chosen('mail') === `[${mail}]` && /invalide/.test(String(badKey.body)) && await chosen('tout') === null, J(r.status, await chosen('mail'), badKey.status));
    const ip = n => ({ 'X-Forwarded-For': `10.233.${parseInt(run.slice(0, 2), 16)}.${n}` });
    r = await req('POST', `/statut/${G}/abonnement`, { headers: ip(1), body: { email: `neuf-${run}@example.com`, c: String(pay) } });
    const again = await req('POST', `/statut/${G}/abonnement`, { headers: ip(2), body: { email: `tout-${run}@example.com`, c: String(pay) } });
    check(P + 'abonnement avec un choix ; une adresse déjà abonnée garde le sien et reçoit seule son lien', await chosen('neuf') === `[${pay}]` && to('neuf')[0]?.template === 'statusConfirm' && await chosen('tout') === null && to('tout')[0]?.template === 'statusManage' && to('tout')[0].vars.link.includes(keyAll)
      && !String(again.body).includes(keyAll) && String(again.body).length === String(r.body).length, J(await chosen('neuf'), mails.map(m => m.template)));
    await db('DELETE FROM status_subscribers WHERE email = ?', [`neuf-${run}@example.com`]);
    mails.length = 0;

    // ── By hand, with or without a word to the subscribers ──
    r = await page('PATCH', `/components/${pay}/status`, { status: 'degraded' });
    check(P + 'un état changé à la main ne prévient personne sans le demander', r.status === 200 && !mails.length && await stateOf(pay) === 'degraded', J(r.status, mails.length));
    r = await page('PATCH', `/components/${pay}/status`, { status: 'major_outage', expected: 'operational' });
    check(P + 'un état changé par quelqu un d autre entre-temps est refusé', r.status === 409 && await stateOf(pay) === 'degraded', J(r));
    const seen = await page('POST', `/components/${mail}/preview`, { status: 'partial_outage', message: 'ST envoi lent' });
    check(P + 'aperçu : combien d abonnés et quel e-mail, rien d envoyé ni changé', seen.status === 200 && seen.body.subscribers === 2 && seen.body.mail.text.includes('ST envoi lent') && !mails.length && await stateOf(mail) === 'operational', J(seen));
    const only = await page('POST', `/components/${web}/preview`, { status: 'degraded' });
    r = await page('PATCH', `/components/${mail}/status`, { status: 'partial_outage', expected: 'operational', tell: true, message: 'ST envoi lent' });
    check(P + 'prévenus : ceux qui suivent ce composant, une fois, avec le texte de l aperçu', only.body.subscribers === 1 && r.body.told === 2 && mails.length === 2 && to('mail').length === 1 && IM.renderMail(mails[0].template, 'fr', mails[0].vars).subject === seen.body.mail.subject && mails[0].vars.choose.includes('/abonnement?t='), J(r.body.told, mails));
    await page('PATCH', `/components/${mail}/status`, { status: 'operational' }); await page('PATCH', `/components/${pay}/status`, { status: 'operational' });
    mails.length = 0;

    // ── An incident gives a state to what it touches ──
    const inc = async body => { const x = await F('POST', '/api/incidents', { message: 'ST message', ...body }); if (x.body?.id) incidents.push(x.body.id); return x; };
    r = await F('POST', '/api/incidents/preview', { title: `ST A ${run}`, message: 'm', public: true, componentIds: [web], componentStates: { [web]: 'major_outage' } });
    check(P + 'aperçu d un incident : l état de chaque composant et les seuls abonnés concernés', r.body.page?.components?.[0]?.to === 'major_outage' && r.body.page.components[0].from === 'operational' && r.body.page.subscribers === 1 && await stateOf(web) === 'operational', J(r));
    const refused = [await inc({ title: 'x', public: true, componentIds: [web], componentStates: { [mail]: 'degraded' } }), await inc({ title: 'x', public: true, componentIds: [web], componentStates: { [web]: 'maintenance' } })];
    const hidden = (await inc({ title: `ST caché ${run}`, message: 'NE-PAS-SORTIR', componentIds: [web], componentStates: { [web]: 'partial_outage' } })).body.id;
    const quiet = JSON.stringify(await pub()) + await html();
    check(P + 'un incident non publié ne change rien sur la page ; états étrangers à l incident refusés', refused.every(x => x.status === 400) && await stateOf(web) === 'operational' && !quiet.includes('NE-PAS-SORTIR') && !quiet.includes('ST caché') && !mails.length, J(...refused, await stateOf(web)));
    const A = (await inc({ title: `ST A ${run}`, public: true, componentIds: [web, mail], componentStates: { [web]: 'major_outage', [mail]: 'degraded' } })).body.id;
    await until(() => mails.length >= 2);
    const B = (await inc({ title: `ST B ${run}`, public: true, componentIds: [web], componentStates: { [web]: 'partial_outage' } })).body.id;
    await until(() => mails.length >= 3);
    check(P + 'incident publié : l état suit ; celui qui ne suit que la messagerie n est pas prévenu du second', await stateOf(web) === 'major_outage' && await stateOf(mail) === 'degraded' && to('mail').length === 1 && to('tout').length === 2 && to('mail')[0].vars.touched.includes(`Mail ${run}`), J(await stateOf(web), mails.map(m => [m.to, m.template])));
    r = await F('GET', `/api/incidents/${A}`);
    const st = r.body.componentStates?.find(c => c.id === web);
    check(P + 'la fiche dit l état qu il tient et l autre incident ouvert', st?.hold === 'major_outage' && st.others.length === 1 && st.others[0].id === B, J(st));
    r = await page('PATCH', `/components/${web}/status`, { status: 'operational' });
    check(P + 'à la main, un état tenu par un incident ouvert reste', r.status === 200 && r.body.components.find(c => c.id === web).status === 'major_outage' && r.body.components.find(c => c.id === web).held.length === 2, J(r.body.components?.find(c => c.id === web)));
    r = await F('POST', `/api/incidents/${A}/preview`, { kind: 'resolve', message: 'ok', componentStates: { [web]: 'operational', [mail]: 'operational' } });
    const f1 = r.body.page?.components?.find(c => c.id === web);
    const ends = await Promise.all([F('POST', `/api/incidents/${A}/resolve`, { message: 'ST fini', componentStates: { [web]: 'operational', [mail]: 'operational' } }), F('POST', `/api/incidents/${A}/resolve`, { message: 'ST fini', componentStates: { [web]: 'operational', [mail]: 'operational' } })]);
    await until(() => mails.filter(m => m.template === 'statusResolved').length >= 2);
    check(P + 'résolu : retour à la normale, sauf ce que tient l autre incident — comme l aperçu le disait', f1?.to === 'partial_outage' && f1.by === `ST B ${run}` && await stateOf(web) === 'partial_outage' && await stateOf(mail) === 'operational', J(f1, await stateOf(web), await stateOf(mail)));
    check(P + 'deux personnes résolvent en même temps : une seule résolution, un seul e-mail chacun', ends.map(x => x.status).sort().join() === '200,400' && to('tout').filter(m => m.template === 'statusResolved').length === 1, J(...ends));
    await F('PATCH', `/api/incidents/${B}`, { public: false });
    const off = await stateOf(web);
    await Promise.all([F('PATCH', `/api/incidents/${B}`, { public: true }), F('PATCH', `/api/incidents/${B}`, { public: true })]);
    await until(() => to('tout').filter(m => m.template === 'statusIncident' && m.vars.title === `ST B ${run}`).length >= 2);
    check(P + 'retiré de la page, son état s en va ; republié, il revient, annoncé une fois', off === 'operational' && await stateOf(web) === 'partial_outage' && to('tout').filter(m => m.template === 'statusIncident' && m.vars.title === `ST B ${run}`).length === 2, J(off, await stateOf(web), mails.map(m => [m.template, m.vars.title])));
    r = await F('POST', `/api/incidents/${B}/updates`, { message: 'ST avance', toStatusPage: true, componentStates: { [web]: 'degraded' } });
    check(P + 'une mise à jour change aussi l état', r.status === 200 && r.body.subscribers === 1 && await stateOf(web) === 'degraded', J(r, await stateOf(web)));
    await F('PATCH', `/api/incidents/${B}`, { componentIds: [mail] });
    check(P + 'un composant retiré de l incident revient à lui-même', await stateOf(web) === 'operational', await stateOf(web));
    await F('POST', `/api/incidents/${B}/resolve`, { componentStates: { [mail]: 'degraded' } });
    check(P + 'à la fin, on peut laisser un autre état', await stateOf(mail) === 'degraded', await stateOf(mail));
    await page('PATCH', `/components/${mail}/status`, { status: 'operational' });
    await F('POST', `/api/incidents/${hidden}/resolve`, {});
    mails.length = 0;

    // ── Planned maintenances ──
    const mt = (body = {}) => ({ title: `ST M ${run}`, message: 'ST texte', startsAt: at(60 * 26), endsAt: at(60 * 28), componentIds: [web], ...body });
    const bad = [await page('POST', '/maintenances', mt({ title: ' ' })), await page('POST', '/maintenances', mt({ endsAt: at(1) })), await page('POST', '/maintenances', mt({ startsAt: 'demain' })), await page('POST', '/maintenances', mt({ componentIds: [99999999] })), await page('POST', '/maintenances', mt({ remindMinutes: 7 })), await page('POST', '/maintenances', mt({ startsAt: at(-120), endsAt: at(-60), publish: true }))];
    check(P + 'maintenance : titre, dates, composants et rappel vérifiés, rien d enregistré', bad.every(x => x.status === 400) && (await db('SELECT COUNT(*) AS n FROM status_maintenances WHERE title LIKE ?', [`%${run}`]))[0].n === 0, J(bad.map(x => x.status)));
    r = await page('POST', '/maintenances', mt({ message: 'BROUILLON-SECRET' })); const id = r.body.id;
    const out = JSON.stringify(await pub()) + await html();
    check(P + 'un brouillon ne sort jamais', r.status === 200 && r.body.maintenances.find(m => m.id === id)?.status === 'draft' && !out.includes('BROUILLON-SECRET') && !out.includes(`ST M ${run}`) && !mails.length, J(r.body.maintenances));
    const pv = await page('POST', '/maintenances/preview', { id, message: 'ST texte', lang: 'de' }), pp = await page('POST', '/preview', { title: 'ST autre titre', maintenance: { id, message: 'ST vu' }, lang: 'en' });
    check(P + 'aperçu : e-mail, abonnés concernés, page entière ; rien n est gardé', pv.body.kind === 'planned' && pv.body.subscribers === 1 && /geplante Wartung/.test(pv.body.mail.subject) && pp.body.html.includes('ST autre titre') && pp.body.html.includes('ST vu') && pp.body.html.includes('Planned') && (await plan(id)).message === 'BROUILLON-SECRET' && !mails.length, J(pv, pp.status));
    r = await page('PUT', `/maintenances/${id}`, { version: 1, message: 'ST texte', remindMinutes: 1440, publish: true });
    const stale = await page('PUT', `/maintenances/${id}`, { version: 1, title: 'x' });
    check(P + 'publiée : annoncée à ceux qui suivent le composant, sur la page et en JSON ; une page dépassée est refusée', r.body.told === 1 && to('tout').length === 1 && !to('mail').length && mails[0].template === 'statusMaintenance' && (await pub()).maintenances.some(m => m.id === id && m.status === 'planned' && m.components[0] === `Web2 ${run}`) && (await html()).includes('Prévues') && stale.status === 409, J(r.body.told, stale, mails.map(m => m.template)));
    check(P + 'annoncée, elle ne se supprime pas', (await page('DELETE', `/maintenances/${id}?version=2`)).status === 409);
    // The reminder, once, even with two runs together
    await db('UPDATE status_maintenances SET starts_at = ?, ends_at = ? WHERE id = ?', [new Date(Date.now() + 23 * 3600e3), new Date(Date.now() + 25 * 3600e3), id]);
    mails.length = 0;
    const tick = () => M.run();
    await Promise.all([tick(), tick()]); await tick();
    check(P + 'rappel envoyé une seule fois, même par deux passages en même temps', to('tout').length === 1 && mails[0].vars.what === 'rappel de maintenance', J(mails.map(m => m.vars.what)));
    // It begins
    mails.length = 0; await back(id, 1);
    await Promise.all([M.advance(db), M.advance(db), M.advance(db)]); await Promise.all([tick(), tick()]);
    const evs = async () => (await db('SELECT kind FROM status_maintenance_events WHERE maintenance_id = ? ORDER BY id', [id])).map(e => e.kind).join();
    check(P + 'elle commence seule, une fois : état du composant, page, e-mail, historique', (await plan(id)).status === 'running' && await stateOf(web) === 'maintenance' && to('tout').length === 1 && mails[0].vars.what === 'maintenance commencée' && (await evs()).endsWith('planned,reminded,started') && (await pub()).components.find(c => c.id === web).status === 'maintenance' && (await pub()).maintenances.find(m => m.id === id).status === 'running' && (await pub()).status !== 'operational', J(await plan(id), await evs(), mails.map(m => m.vars.what)));
    r = await page('PUT', `/maintenances/${id}`, { version: (await plan(id)).version, componentIds: [mail] });
    mails.length = 0;
    const longer = await page('PUT', `/maintenances/${id}`, { version: (await plan(id)).version, endsAt: at(60 * 30) });
    check(P + 'en cours : prolongée et dite, mais ses composants ne changent plus', r.status === 409 && longer.status === 200 && to('tout').length === 1 && mails[0].vars.what === 'maintenance modifiée' && (await plan(id)).status === 'running', J(r, longer.status, mails.map(m => m.vars.what)));
    mails.length = 0;
    r = await page('PUT', `/maintenances/${id}`, { version: (await plan(id)).version, endsAt: at(60 * 40), quiet: true }); await tick();
    check(P + 'sans prévenir : le changement est gardé, personne ne reçoit rien', r.status === 200 && !r.body.told && !mails.length && Math.abs(new Date((await plan(id)).ends_at) - new Date(at(60 * 40))) < 5000, J(r.status, r.body.told, mails.length, (await plan(id)).ends_at));
    // An incident meanwhile: worse than the maintenance, then the maintenance again
    const C = (await inc({ title: `ST C ${run}`, public: true, componentIds: [web], componentStates: { [web]: 'major_outage' } })).body.id, during = await stateOf(web);
    await F('POST', `/api/incidents/${C}/resolve`, { componentStates: { [web]: 'operational' } });
    check(P + 'un incident pendant la maintenance, puis la maintenance de nouveau', during === 'major_outage' && await stateOf(web) === 'maintenance', J(during, await stateOf(web)));
    await until(() => mails.some(m => m.template === 'statusResolved'));
    mails.length = 0; await back(id, 0.1, 'ends_at');
    await Promise.all([M.advance(db), M.advance(db)]); await tick(); await tick();
    check(P + 'elle finit seule, une fois, et rend le composant', (await plan(id)).status === 'done' && await stateOf(web) === 'operational' && to('tout').length === 1 && mails[0].vars.what === 'maintenance terminée' && (await html()).includes('Passées'), J((await plan(id)).status, await stateOf(web), mails.map(m => m.vars.what)));
    // Stopped during the whole of it
    mails.length = 0;
    r = await page('POST', '/maintenances', mt({ title: `ST N ${run}`, publish: true })); const nid = r.body.id;
    await db('UPDATE status_maintenances SET starts_at = ?, ends_at = ? WHERE id = ?', [new Date(Date.now() - 2 * 3600e3), new Date(Date.now() - 3600e3), nid]);
    mails.length = 0; await tick(); await tick();
    check(P + 'Datick arrêté pendant toute la maintenance : elle est close au retour, un seul e-mail', (await plan(nid)).status === 'done' && await stateOf(web) === 'operational' && to('tout').map(m => m.vars.what).join() === 'maintenance terminée', J(mails.map(m => m.vars.what)));
    // A stop between the state and the e-mail: the e-mail still leaves
    mails.length = 0;
    r = await page('POST', '/maintenances', mt({ title: `ST O ${run}`, publish: true })); const oid = r.body.id;
    mails.length = 0; await back(oid, 1); await M.advance(db);
    const waiting = !mails.length; await tick();
    check(P + 'arrêté entre l état et l e-mail : il part au passage suivant', waiting && to('tout').length === 1, J(waiting, mails.length));
    mails.length = 0;
    const v = (await plan(oid)).version, both = await Promise.all([page('POST', `/maintenances/${oid}/finish`, { version: v, message: 'ST plus tôt' }), page('POST', `/maintenances/${oid}/cancel`, { version: v })]);
    check(P + 'terminer et annuler en même temps : un seul gagne, un seul e-mail', both.map(x => x.status).sort().join() === '200,409' && to('tout').length === 1 && await stateOf(web) === 'operational', J(...both.map(x => x.status), mails.map(m => m.vars.what)));
    r = await page('POST', '/maintenances', mt({ title: `ST Q ${run}`, publish: true, tell: false })); const qid = r.body.id; mails.length = 0;
    r = await page('POST', `/maintenances/${qid}/cancel`, { version: 2, message: 'ST reportée' });
    check(P + 'sans prévenir : rien ne part ; annulée, la page le dit', r.status === 200 && !mails.length && (await html()).includes('ST reportée') && (await page('POST', `/maintenances/${qid}/cancel`, { version: 3 })).status === 409, J(r.status, mails.length));

    // ── With a change ──
    const ch = (await db("INSERT INTO changes (title, status, starts_at, ends_at) VALUES (?, 'approved', ?, ?)", [`ST changement ${run}`, new Date(at(600)), new Date(at(660))])).insertId; changes.push(ch);
    r = await page('POST', '/maintenances', mt({ title: `ST R ${run}`, startsAt: at(600), endsAt: at(660), changeId: ch, publish: true })); const rid = r.body.id;
    const linked = r.body.maintenances.find(m => m.id === rid)?.change;
    await db('UPDATE changes SET starts_at = ? WHERE id = ?', [new Date(at(620)), ch]);
    r = await page('GET', '');
    check(P + 'reliée à un changement, dont un nouveau créneau est signalé ; jamais en public', linked?.moved === false && r.body.attention.some(a => a.code === 'change_moved' && a.id === rid) && !JSON.stringify(await pub()).includes('ST changement') && !(await html()).includes('ST changement'), J(linked, r.body.attention));
    await db('UPDATE guild_config SET changes_enabled = 0 WHERE id = 1');
    r = await page('GET', ''); const none = await page('PUT', `/maintenances/${rid}`, { version: 2, changeId: ch });
    check(P + 'sans l accès aux changements, le lien ne se voit ni ne se pose', r.body.maintenances.find(m => m.id === rid)?.change === null && !JSON.stringify(r.body).includes('ST changement') && none.status === 404, J(none));
    await db('UPDATE guild_config SET changes_enabled = 1 WHERE id = 1');

    // ── The queue ──
    trouble = { responseCode: 451 }; mails.length = 0;
    r = await page('PATCH', `/components/${web}/status`, { status: 'degraded', tell: true });
    const q = async () => (await db('SELECT d.* FROM status_deliveries d JOIN status_notices n ON n.id = d.notice_id WHERE n.kind = "component" ORDER BY d.id DESC LIMIT 1'))[0], first = await q();
    trouble = null; await tick(); const early = mails.length;
    await db('UPDATE status_deliveries SET next_at = NOW() - INTERVAL 1 SECOND WHERE id = ?', [first.id]);
    await Promise.all([N.flush(db, G), N.flush(db, G), tick()]);
    check(P + 'serveur e-mail occupé : gardé, renvoyé plus tard, une seule fois', first.state === 'queued' && early === 0 && mails.length === 1 && (await q()).state === 'sent', J(first, early, mails.length));
    const failedNow = async () => (await page('GET', '')).body.attention.find(a => a.code === 'mail_failed')?.count || 0, failed0 = await failedNow();
    trouble = { responseCode: 550 }; await page('PATCH', `/components/${web}/status`, { status: 'operational', tell: true });
    const failed = await failedNow();
    trouble = null; mails.length = 0; const retry = await page('POST', '/sent/retry');
    check(P + 'refus définitif : signalé, puis renvoyé à la demande', failed === failed0 + 1 && retry.status === 200 && mails.length === 1 && !retry.body.attention.some(a => a.code === 'mail_failed'), J(failed, mails.length));
    // Taken down before the e-mail left
    trouble = { responseCode: 451 }; const D = (await inc({ title: `ST D ${run}`, public: true, componentIds: [web] })).body.id;
    await until(async () => (await db('SELECT 1 FROM status_deliveries d JOIN status_notices n ON n.id = d.notice_id WHERE n.source_id = ? AND n.kind = "opened" AND d.tries = 1 AND d.state = "queued"', [D])).length);
    trouble = null; mails.length = 0; await F('PATCH', `/api/incidents/${D}`, { public: false });
    await db("UPDATE status_deliveries SET next_at = NOW() - INTERVAL 1 SECOND WHERE state = 'queued'"); await tick();
    check(P + 'un incident retiré de la page avant l envoi : rien ne part', !mails.length, J(mails.map(m => m.vars.title)));
    await F('POST', `/api/incidents/${D}/resolve`, {});

    // ── History, rights, a component deleted ──
    // One a minute, whatever the speed of the machine: the first page would hold what the last second did
    let held = 0; for (const [table, at] of [['status_component_events', 'at'], ['status_maintenance_events', 'at'], ['status_notices', 'created_at']]) { const ids = await db(`SELECT id FROM ${table} ORDER BY id DESC`); held += ids.length; for (const [n, { id }] of ids.entries()) await db(`UPDATE ${table} SET ${at} = NOW() - INTERVAL ? MINUTE WHERE id = ?`, [n + 1, id]); }
    r = await page('GET', '/history'); const top40 = r.body.items, every = [...top40]; let more = r.body.more;
    for (let n = 0; more && n < 20; n++) { const y = (await page('GET', `/history?before=${encodeURIComponent(every.at(-1).at)}`)).body; every.push(...y.items.filter(i => !every.some(x => x.key === i.key))); more = y.more; }
    check(P + 'historique : états, maintenances et envois, le dernier d abord, avec la suite', top40.length === 40 && r.body.more && ['state', 'maintenance', 'sent'].every(w => top40.some(i => i.what === w)) && every.every((x, i, l) => !i || new Date(l[i - 1].at) >= new Date(x.at)) && every.length === held && !more, J(top40.length, every.length, held, more));
    const S1 = (method, path, body) => req(method, `/api/status-page${path}`, { sid: sessions.S1, body });
    const no = [await S1('PUT', '/components/order', { ids: order }), await S1('POST', '/maintenances', mt()), await S1('PUT', `/maintenances/${rid}`, { version: 2, title: 'x' }), await S1('POST', `/maintenances/${rid}/cancel`, { version: 2 }), await S1('POST', `/maintenances/${rid}/finish`, { version: 2 }), await S1('DELETE', `/maintenances/${rid}`), await S1('POST', '/maintenances/preview', mt()), await S1('POST', '/preview', {}), await S1('POST', '/sent/retry')];
    check(P + 'tout ce qui change ou envoie : « Paramètres » seulement', no.every(x => x.status === 403), J(no.map(x => x.status)));
    const events = await eventsOf(web), count = (await db('SELECT COUNT(*) AS n FROM status_component_events WHERE component_id = ?', [web]))[0].n;
    await S.setComponentStatus(db, web, 'operational', { username: 'x' }); await M.advance(db);
    check(P + 'un événement seulement quand l état change, avec sa source', (await db('SELECT COUNT(*) AS n FROM status_component_events WHERE component_id = ?', [web]))[0].n === count && events.includes('maintenance:maintenance') && events.includes('major_outage:incident') && events.includes('degraded:hand'), events);
    const av = await S.availability(db, web);
    check(P + 'la maintenance ne compte pas comme une panne sur 90 jours', av.pct > 99.9, av.pct);
    await page('DELETE', `/components/${mail}`);
    check(P + 'un composant supprimé quitte les choix : qui ne suivait que lui suit tout de nouveau', await chosen('mail') === null, await chosen('mail'));
    await db('UPDATE guild_config SET status_page_enabled = 0 WHERE id = 1'); mails.length = 0;
    r = await page('PATCH', `/components/${web}/status`, { status: 'degraded', tell: true });
    const shut = [await req('GET', `/api/public/status/${G}`), await req('GET', `/statut/${G}/abonnement`, { query: { t: keyAll } })], still = await page('POST', '/preview', {});
    check(P + 'page coupée : rien ne sort ni ne part, l équipe garde son aperçu', r.status === 200 && !mails.length && shut.every(x => x.status === 404) && still.body.html?.includes(`Web2 ${run}`), J(mails.length, shut.map(x => x.status), still.status));
  } finally {
    IM.sendInstanceMail = realSend;
    await db('DELETE FROM status_notices WHERE vars LIKE ?', [`%${run}%`]);
    await db('DELETE FROM status_maintenances WHERE title LIKE ?', [`%${run}`]);
    if (incidents.length) { await db('DELETE FROM incident_updates WHERE incident_id IN (?)', [incidents]); await db('DELETE FROM incidents WHERE id IN (?)', [incidents]); }
    if (changes.length) await db('DELETE FROM changes WHERE id IN (?)', [changes]);
    if (mine.length) await db('DELETE FROM status_components WHERE id IN (?)', [mine]);
    await db('DELETE FROM status_subscribers WHERE email LIKE ?', [`%-${run}@example.com`]);
    for (const s of subs0) await db('UPDATE status_subscribers SET confirmed_at = ? WHERE id = ?', [s.confirmed_at, s.id]);
    await db('UPDATE guild_config SET status_page_enabled = ?, status_page_title = ?, changes_enabled = ? WHERE id = 1', [cfg0.status_page_enabled, cfg0.status_page_title, cfg0.changes_enabled]);
  }
};

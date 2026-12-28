// Shared plannings (v22.3, conception/v22-planning.md): « À régler », one occurrence of a repeated slot,
// two people at the same moment, typical weeks, history, and who is told. The dates are all counted from
// the Monday of next week in Paris: nothing depends on the hour the tests run at.
module.exports.testPlanningCare = async function testPlanningCare({ check, req, app, db, G, sessions, mkSession, fakeClient }) {
  const P = 'planning v22.3: ', say = r => JSON.stringify(r?.body !== undefined ? [r.status, r.body] : r).slice(0, 1200);
  const Care = app('./utils/planningCare'), C = app('./utils/calendars'), N = app('./utils/notifications'), sse = app('./utils/sse'), push = app('./web/routes/push');
  const F = '100000000000223001', A = '100000000000223002', B = '100000000000223003', O = '100000000000223004', TZ = 'Europe/Paris';
  const people = [[F, 'pl fondateur', 'fondateur'], [A, 'pl anna', 'support'], [B, 'pl bruno', 'support'], [O, 'pl dehors', 'support']], all = people.map(p => p[0]);
  for (const [id, name, role] of people) await db('INSERT INTO dashboard_users (user_id, username, role, first_login, last_login) VALUES (?, ?, ?, NOW(), NOW())', [id, name, role]);
  for (const [k, id, role] of [['PLF', F, 'fondateur'], ['PLA', A, 'support'], ['PLB', B, 'support'], ['PLO', O, 'support']]) await mkSession(k, { user: { id, username: people.find(p => p[0] === id)[1], role }, currentGuildId: G });
  const as = who => (method, path, body, query) => req(method, `/api/planning${path}`, { sid: sessions[who], body, query });
  const f = as('PLF'), a = as('PLA'), b = as('PLB'), o = as('PLO');
  const mon = C.parts(Care.monday(Date.now(), TZ, 1), TZ), at = (d, h, mi = 0) => new Date(C.zoned(mon.y, mon.m, mon.d + d, h, mi, TZ)).toISOString();
  const dayOf = d => { const p = C.parts(new Date(at(d, 12)).getTime(), TZ); return `${p.y}-${String(p.m).padStart(2, '0')}-${String(p.d).padStart(2, '0')}`; };

  // ── What leaves is only written down here ──
  const real = { client: N.client(), sse: sse.sendToUser, push: push.sendPushToUser }, out = [];
  N.setClient({ ...fakeClient, users: { fetch: async id => ({ id, send: async m => { out.push(['discord', id, m.content]); return {}; } }) } });
  sse.sendToUser = (g, id, event, data) => { if (all.includes(String(id))) out.push(['dashboard', String(id), data]); return real.sse(g, id, event, data); };
  push.sendPushToUser = async (g, id, m) => { out.push(['push', String(id), m.title]); };
  const wait = ms => new Promise(ok => { setTimeout(ok, ms); });
  // The answer comes before the messages: read them once nothing moves any more
  const sent = async () => { for (let n = -1, calm = 0; calm < 3;) { calm = n === out.length ? calm + 1 : 0; n = out.length; await wait(60); } return out.splice(0); };
  const ids = [];
  const make = async o2 => { const r = await f('POST', '/shared', { name: 'PL essai', userIds: [A, B], maxHours: 0, ...o2 }); ids.push(r.body.id); return r.body.id; };
  const issues = async (who, planning, q = {}) => { const r = await who('GET', '/attention', undefined, { days: 30, tz: TZ, ...(planning ? { planning } : {}), ...q }); return { ...r, items: r.body.items || [], kinds: (r.body.items || []).map(i => i.kind).sort().join() }; };
  let skill = null, cal = null, r;
  try {
    // ── Rights and settings ──
    const p1 = await make({}), url = `/shared/${p1}`;
    const seen = await Promise.all([o('GET', url), o('GET', `${url}/history`), o('GET', `${url}/people`, undefined, { startsAt: at(0, 9), endsAt: at(0, 10) }), o('POST', `${url}/weeks`, { name: 'x', slots: [] }), o('GET', '/attention', undefined, { planning: p1 }), a('PUT', url, { name: 'pris' }), a('DELETE', url)]);
    check(`${P}la fiche, l'historique, les personnes et les semaines types réservés aux membres ; les réglages aux fondateurs`, seen.every(x => x.status === 403), seen.map(x => x.status).join());
    r = await a('GET', url);
    check(`${P}un membre lit la fiche, sans pouvoir la régler`, r.status === 200 && r.body.canManage === false && r.body.people.map(p => p.id).sort().join() === [A, B].join() && r.body.calendars.length === 0, say(r));
    const v1 = (await f('GET', url)).body.planning.version;
    const ok1 = await f('PUT', url, { name: 'PL essai', userIds: [A, B], maxHours: 8, version: v1 }), late = await f('PUT', url, { name: 'écrasé', userIds: [], version: v1 });
    r = (await f('GET', url)).body.planning;
    check(`${P}deux fondateurs en même temps : le second est refusé, rien n'est écrasé`, ok1.status === 200 && late.status === 409 && late.body.conflict?.by === 'pl fondateur' && r.name === 'PL essai' && r.maxHours === 8 && r.userIds.length === 2, say([late.status, late.body, r]));
    r = await f('PUT', url, { name: 'PL essai', userIds: [A, B] });
    check(`${P}un réglage non envoyé garde sa valeur`, r.status === 200 && (await f('GET', url)).body.planning.maxHours === 8, say(r));
    const badHours = await f('PUT', url, { name: 'PL essai', userIds: [A, B], maxHours: 300 }), badCover = await f('PUT', url, { name: 'PL essai', userIds: [A, B], cover: 'calendar', calendarId: 999999 });
    check(`${P}heures et calendrier contrôlés`, badHours.status === 400 && badCover.status === 400, `${badHours.status} ${badCover.status}`);

    // ── « À régler », kind by kind ──
    await f('PUT', url, { name: 'PL essai', userIds: [A, B], maxHours: 0 });
    skill = (await app('./utils/skills').createSkill(db, 'PL réseau')).id;
    await app('./utils/skills').saveStaff(db, B, { skills: [skill] });
    const post = async (who, u, x) => (await who('POST', `${u}/slots`, { tz: TZ, title: 'Garde', ...x })).body.id;
    check(`${P}rien à régler au départ`, (await issues(a, p1)).body.total === 0, say(await issues(a, p1)));
    const sOpen = await post(f, url, { startsAt: at(0, 9), endsAt: at(0, 11) });
    let i = await issues(a, p1);
    check(`${P}créneau à pourvoir, avec les personnes disponibles`, i.kinds === 'open' && i.items[0].slot.id === sOpen && i.items[0].people.length === 2 && i.items[0].people.every(x => !x.why), say(i));
    const abs = (await db("INSERT INTO staff_absences (user_id, starts_at, ends_at, reason, created_by_id, created_by_tag) VALUES (?, ?, ?, 'MOTIF-CONFIDENTIEL', ?, 'F')", [A, new Date(at(0, 8)), new Date(at(0, 20)), F])).insertId;
    i = await issues(b, p1);
    check(`${P}une personne absente est proposée à part, avec la raison`, i.items[0].people.find(x => x.id === A)?.why === 'absent' && i.items[0].people[0].id === B, say(i));
    await f('PATCH', `${url}/slots/${sOpen}`, { userId: A });
    i = await issues(b, p1);
    const others = await Promise.all([b('GET', url), b('GET', `${url}/history`), b('GET', `${url}/people`, undefined, { startsAt: at(0, 9), endsAt: at(0, 10) })]);
    check(`${P}créneau donné à une personne absente : dit, sans le motif, nulle part`, i.kinds === 'absent' && !!i.items[0].away && ![i, ...others].some(x => JSON.stringify(x.body).includes('MOTIF')), say(i));
    const sSkill = await post(f, url, { startsAt: at(1, 9), endsAt: at(1, 11), userId: A, skillId: skill });
    i = await issues(b, p1);
    check(`${P}compétence demandée que la personne n'a pas, celle qui l'a est proposée`, i.kinds === 'absent,skill' && i.items.find(x => x.kind === 'skill').people.find(x => !x.why)?.id === B, say(i));
    const p2 = await make({ name: 'PL autre', userIds: [B] }), u2 = `/shared/${p2}`;
    await post(f, u2, { startsAt: at(1, 10), endsAt: at(1, 12), userId: B, title: 'Ailleurs' });
    await f('PATCH', `${url}/slots/${sSkill}`, { userId: B });
    i = await issues(b, p1);
    const forA = await issues(a, p1);
    check(`${P}deux créneaux au même moment : dits à qui voit les deux plannings, sans rien révéler aux autres`, i.kinds === 'absent,overlap' && i.items.find(x => x.kind === 'overlap').slot.userId === B && forA.kinds === 'absent' && !JSON.stringify(forA.body).includes('Ailleurs'), say([i.kinds, forA.kinds, i.items[1]]));
    await f('DELETE', `${url}/slots/${sSkill}`); await db('DELETE FROM staff_absences WHERE id = ?', [abs]);
    await f('PATCH', `${url}/slots/${sOpen}`, { userId: A });
    await f('PUT', url, { name: 'PL essai', userIds: [A, B], maxHours: 8 });
    const sLong = await post(f, url, { startsAt: at(2, 8), endsAt: at(2, 15), userId: A });
    i = await issues(a, p1);
    check(`${P}trop d'heures dans la semaine : 9 pour 8, la semaine d'après n'est pas comptée`, i.kinds === 'overload' && i.items[0].hours === 9 && i.items[0].max === 8 && i.items[0].slot.id === sLong, say(i));
    await f('PUT', url, { name: 'PL essai', userIds: [B], maxHours: 0 });
    i = await issues(b, p1);
    check(`${P}personne qui n'est plus membre : ses créneaux sont à régler`, i.kinds === 'gone,gone', say(i));
    await f('PUT', url, { name: 'PL essai', userIds: [A, B] });
    // Hours to cover: 8 h to 12 h on the Monday only, one slot leaves a hole from 11 h to 12 h
    cal = (await db("INSERT INTO calendars (name, timezone, hours) VALUES ('PL lundi', ?, ?)", [TZ, JSON.stringify({ mon: [['08:00', '12:00']], tue: [], wed: [], thu: [], fri: [], sat: [], sun: [] })])).insertId;
    const setCal = await f('PUT', url, { name: 'PL essai', userIds: [A, B], cover: 'calendar', calendarId: cal });
    i = await issues(a, p1);
    const holes = i.items.filter(x => x.kind === 'uncovered').map(x => [new Date(x.slot.startsAt).toISOString(), new Date(x.slot.endsAt).toISOString()]);
    check(`${P}heures à couvrir sans personne : les trous exacts`, setCal.status === 200 && holes.some(h => h[0] === at(0, 8) && h[1] === at(0, 9)) && holes.some(h => h[0] === at(0, 11) && h[1] === at(0, 12)) && !holes.some(h => h[0] === at(0, 9)), say([setCal.body, holes]));
    const fill = { title: 'Garde', userId: B, startsAt: at(0, 11), endsAt: at(0, 12), empty: true, tz: TZ };
    const two = await Promise.all([a('POST', `${url}/slots`, fill), b('POST', `${url}/slots`, fill)]);
    const n = (await db('SELECT COUNT(*) AS n FROM planning_slots WHERE planning_id = ? AND starts_at = ?', [p1, new Date(at(0, 11))]))[0].n;
    check(`${P}deux personnes couvrent les mêmes heures au même moment : un seul créneau`, two.map(x => x.status).sort().join() === '200,409' && Number(n) === 1, say([two.map(x => [x.status, x.body]), n]));
    r = await a('GET', '/attention', undefined, { days: 30, tz: TZ });
    check(`${P}la liste des plannings compte ce qui attend dans chacun`, r.body.byPlanning[p1] > 0 && !(p2 in r.body.byPlanning) && r.body.plannings >= 1, say(r.body.byPlanning));
    check(`${P}aucun planning visible : une réponse vide, pas un refus`, (r => r.status === 200 && r.body.total === 0 && r.body.plannings === 0)(await o('GET', '/attention')), '');

    // ── One occurrence of a repeated slot ──
    const p3 = await make({ name: 'PL répété' }), u3 = `/shared/${p3}`;
    const rep = await post(f, u3, { title: 'Astreinte', userId: A, startsAt: at(0, 18), endsAt: at(0, 22), weekly: true });
    const list = async (days = 35) => ((await a('GET', '', undefined, { shared: p3, from: at(0, 0), to: at(days, 0) })).body.slots || []).map(s => [s.occurrence, new Date(s.startsAt).toISOString(), s.userId, s.title, s.version]);
    const same = (x, k, d, h, u) => x.find(s => s[0] === k && s[1] === at(d, h) && s[2] === u);
    await sent();
    r = await a('PATCH', `${u3}/slots/${rep}`, { occurrence: 1, scope: 'one', userId: B, startsAt: at(8, 19), endsAt: at(8, 22), version: 1, tz: TZ });
    let l = await list();
    check(`${P}une seule fois changée : elle seule bouge, même un autre jour`, r.status === 200 && l.length === 5 && !!same(l, 0, 0, 18, A) && !!same(l, 1, 8, 19, B) && !!same(l, 2, 14, 18, A), say([r.body, l]));
    let got = await sent();
    check(`${P}celle qui la reçoit est prévenue, pas celle qui l'a donnée`, got.length === 3 && got.every(x => x[1] === B) && got.some(x => x[0] === 'dashboard' && x[2].change === 'given' && x[2].planning === 'PL répété'), say(got));
    const clash = await b('PATCH', `${u3}/slots/${rep}`, { occurrence: 0, scope: 'one', userId: B, version: 1 }), clashDel = await b('DELETE', `${u3}/slots/${rep}`, undefined, { occurrence: 0, scope: 'all', version: 1 });
    check(`${P}créneau changé entre-temps : refus, avec ce qu'il est devenu et par qui`, clash.status === 409 && clashDel.status === 409 && clash.body.conflict.field === 'slot' && clash.body.conflict.current.userId === A && clash.body.conflict.by === 'pl anna' && (await list()).length === 5, say(clash));
    r = await f('DELETE', `${u3}/slots/${rep}`, undefined, { occurrence: 2, scope: 'one' });
    l = await list(); got = await sent();
    check(`${P}une seule fois sautée, la répétition continue ; la personne est prévenue`, r.status === 200 && l.length === 4 && !l.some(s => s[0] === 2) && !!same(l, 3, 21, 18, A) && got.length === 3 && got.every(x => x[1] === A) && got.some(x => x[2].change === 'removed'), say([l, got]));
    r = await a('DELETE', `${u3}/slots/${rep}/occurrences/2`);
    check(`${P}la fois sautée se rétablit`, r.status === 200 && !!same(await list(), 2, 14, 18, A) && (await a('DELETE', `${u3}/slots/${rep}/occurrences/2`)).status === 404, say(r));
    r = await f('PATCH', `${u3}/slots/${rep}`, { occurrence: 3, scope: 'next', userId: B, tz: TZ });
    l = await list();
    check(`${P}à partir d'une fois : avant inchangé, après changé, sans trou ni double`, r.status === 200 && r.body.id !== rep && l.map(s => s[2]).join() === [A, B, A, B, B].join() && l.map(s => s[1]).join() === [at(0, 18), at(8, 19), at(14, 18), at(21, 18), at(28, 18)].join(), say(l));
    r = await f('PATCH', `${u3}/slots/${r.body.id}`, { occurrence: 1, scope: 'all', startsAt: at(28, 17), endsAt: at(28, 21), tz: TZ });
    l = await list();
    check(`${P}toute la répétition, changée depuis une fois plus tardive : le début ne glisse pas`, r.status === 200 && l.map(s => s[1]).join() === [at(0, 18), at(8, 19), at(14, 18), at(21, 17), at(28, 17)].join(), say(l));
    r = await o('PATCH', `${u3}/slots/${rep}`, { userId: null });
    const other = await f('PATCH', `${u2}/slots/${rep}`, { userId: null });
    check(`${P}un créneau ne se change ni sans être membre, ni par un autre planning`, r.status === 403 && other.status === 404, `${r.status} ${other.status}`);
    // The same time on the clock when summer time comes: Paris, 29 March 2027
    const dst = await post(f, u3, { title: 'Heure d’été', userId: A, startsAt: '2027-03-22T08:00:00.000Z', endsAt: '2027-03-22T09:00:00.000Z', weekly: true, until: '2027-03-29' });
    const dstSlots = (await app('./utils/sharedPlanning').slots(db, { planningId: p3, from: new Date('2027-03-20T00:00:00Z'), to: new Date('2027-04-10T00:00:00Z') })).filter(s => s.id === dst).map(s => s.startsAt.toISOString());
    check(`${P}changement d'heure : toujours 9 h à l'horloge, jusqu'au dernier jour compris`, dstSlots.join() === '2027-03-22T08:00:00.000Z,2027-03-29T07:00:00.000Z', dstSlots.join());
    await sent();

    // ── Notifications: each person's own settings ──
    await N.savePrefs(db, B, { slot: { discord: false } });
    const one = await post(f, u3, { title: 'Réglages', userId: B, startsAt: at(3, 9), endsAt: at(3, 10) });
    got = await sent();
    check(`${P}Discord coupé par la personne : le dashboard seul`, got.length === 2 && got.every(x => x[0] !== 'discord'), say(got));
    await N.savePrefs(db, B, { slot: { discord: true, dashboard: false } });
    await f('PATCH', `${u3}/slots/${one}`, { startsAt: at(3, 10), endsAt: at(3, 11) });
    got = await sent();
    check(`${P}déplacé : dit une fois, sur la voie gardée`, got.length === 1 && got[0][0] === 'discord' && got[0][2].includes('PL répété : Réglages'), say(got));
    await f('PATCH', `${u3}/slots/${one}`, { title: 'Réglages 2' }); await b('PATCH', `${u3}/slots/${one}`, { startsAt: at(3, 12), endsAt: at(3, 13) });
    check(`${P}un titre changé, ou son propre créneau déplacé : aucun message`, (await sent()).length === 0, '');
    await db('DELETE FROM user_notification_prefs WHERE user_id = ?', [B]);

    // ── Typical weeks ──
    const p4 = await make({ name: 'PL semaines' }), u4 = `/shared/${p4}`;
    const week = { name: 'Normale', slots: [{ day: 0, start: '09:00', end: '12:00', title: 'Matin', userId: A }, { day: 0, start: '11:00', end: '13:00', title: 'Double', userId: A }, { day: 1, start: '22:00', end: '06:00', title: 'Nuit', userId: null }] };
    const bad = await Promise.all([a('POST', `${u4}/weeks`, { name: '', slots: week.slots }), a('POST', `${u4}/weeks`, { name: 'x', slots: [] }), a('POST', `${u4}/weeks`, { name: 'x', slots: [{ ...week.slots[0], userId: O }] }), a('POST', `${u4}/weeks`, { name: 'x', slots: [{ ...week.slots[0], start: '25:00' }] })]);
    const w = (await a('POST', `${u4}/weeks`, week)).body.id, wu = `${u4}/weeks/${w}`, period = { from: dayOf(0), to: dayOf(13), tz: TZ };
    check(`${P}semaine type écrite par un membre, contrôlée`, bad.every(x => x.status === 400) && w > 0, say(bad.map(x => x.status)));
    // « Matin » of the first Monday crosses the « Garde » anna has in the first planning, « Double » crosses « Matin »
    r = await a('POST', `${wu}/preview`, period);
    const before = Number((await db('SELECT COUNT(*) AS n FROM planning_slots WHERE planning_id = ?', [p4]))[0].n);
    check(`${P}aperçu : rien d'écrit, ce qui se chevauche est signalé, la nuit finit le lendemain`, r.status === 200 && before === 0 && r.body.count === 6 && r.body.items.filter(x => x.why === 'busy').map(x => `${x.title} ${x.startsAt}`).join() === [`Matin ${at(0, 9)}`, `Double ${at(0, 11)}`, `Double ${at(7, 11)}`].join() && r.body.items.some(x => x.title === 'Nuit' && x.startsAt === at(1, 22) && x.endsAt === at(2, 6)), say(r));
    const sign = r.body.signature;
    await post(f, u4, { title: 'Matin', userId: B, startsAt: at(0, 9), endsAt: at(0, 12) }); await sent();
    r = await f('POST', `${wu}/apply`, { ...period, signature: sign });
    check(`${P}le planning a changé depuis l'aperçu : rien d'écrit, un nouvel aperçu`, r.status === 409 && r.body.conflict.preview.already === 1 && r.body.conflict.preview.count === 5 && Number((await db('SELECT COUNT(*) AS n FROM planning_slots WHERE planning_id = ?', [p4]))[0].n) === 1, say(r));
    r = await f('POST', `${wu}/apply`, { ...period, signature: r.body.conflict.preview.signature });
    got = await sent();
    check(`${P}appliquée : le créneau déjà là n'est pas doublé, un seul message par personne`, r.status === 200 && r.body.count === 5 && got.filter(x => x[0] === 'dashboard').length === 1 && got.find(x => x[0] === 'dashboard')[1] === A && got.find(x => x[0] === 'dashboard')[2].n === 3, say([r.body, got]));
    r = await a('GET', `${u4}/history`);
    const line = r.body.items.find(x => x.kind === 'week_apply');
    const kept = (await db("SELECT id FROM planning_slots WHERE planning_id = ? AND title = 'Double' ORDER BY starts_at LIMIT 1", [p4]))[0].id;
    await f('PATCH', `${u4}/slots/${kept}`, { title: 'Double gardé' });
    const back = await a('POST', `${u4}/batches/${line?.detail.batch}/undo`), left = await db('SELECT title FROM planning_slots WHERE planning_id = ? ORDER BY title', [p4]);
    check(`${P}retirée d'un coup, sauf ce qui a été changé depuis`, line?.left === 5 && line.by === 'pl fondateur' && back.status === 200 && back.body.count === 4 && left.map(x => x.title).join() === 'Double gardé,Matin' && (await a('POST', `${u4}/batches/${line.detail.batch}/undo`)).status === 404, say([line, back.body, left]));
    const foreign = await f('POST', `${u3}/batches/${line.detail.batch}/undo`), foreignWeek = await f('POST', `${u3}/weeks/${w}/preview`, period);
    check(`${P}une semaine type ne sert que dans son planning`, foreign.status === 404 && foreignWeek.status === 404, `${foreign.status} ${foreignWeek.status}`);
    const wv = (await a('GET', u4)).body.weeks[0].version;
    const e1 = await a('PUT', wu, { ...week, name: 'Normale 2', version: wv }), e2 = await b('PUT', wu, { ...week, name: 'écrasée', version: wv });
    check(`${P}semaine type changée par deux personnes : la seconde est refusée`, e1.status === 200 && e2.status === 409 && (await a('GET', u4)).body.weeks[0].name === 'Normale 2', `${e1.status} ${e2.status}`);
    r = await a('GET', `${u3}/history`);
    check(`${P}historique : qui, quoi, avant et après`, ['slot_add', 'slot_edit', 'slot_skip', 'slot_restore'].every(k => r.body.items.some(x => x.kind === k)) && r.body.items.some(x => x.kind === 'slot_edit' && x.detail.was?.who === 'pl anna' && x.detail.who === 'pl bruno' && x.by), say(r.body.items.slice(0, 3)));

    // The whole planning goes: those who had slots to come are told, the journal keeps it
    await sent();
    r = await f('DELETE', u3); got = await sent();
    const names = new Set(got.filter(x => x[0] === 'dashboard').map(x => x[1]));
    check(`${P}planning supprimé : les personnes prévenues, rien ne reste`, r.status === 200 && !('changes' in r.body) && names.has(A) && names.has(B) && (await db('SELECT 1 FROM planning_events WHERE planning_id = ?', [p3])).length === 0 && (await db("SELECT 1 FROM audit_log WHERE action = 'shared_planning_delete' AND target_id = ?", [String(p3)])).length === 1, say([r.body, got.length]));
  } finally {
    N.setClient(real.client); sse.sendToUser = real.sse; push.sendPushToUser = real.push;
    if (ids.length) await db('DELETE FROM shared_plannings WHERE id IN (?)', [ids]);
    if (cal) await db('DELETE FROM calendars WHERE id = ?', [cal]);
    if (skill) await db('DELETE FROM skills WHERE id = ?', [skill]);
    await db('DELETE FROM user_notification_prefs WHERE user_id IN (?)', [all]);
    await db('DELETE FROM staff_absences WHERE user_id IN (?)', [all]);
    await db('DELETE FROM dashboard_users WHERE user_id IN (?)', [all]);
  }
};

// The instance (v21.5): the spaces with what waits in each and nothing of their tickets, the same error once
// with its « dealt with » that undoes itself, what an error may say, the providers tried without signing
// anybody in, a manifest read before it is offered. Reserved to the owner of the instance.
async function testInstanceV215({ check, req, db, G, sessions, globalQuery, app }) {
  const P = 'instance v21.5: ', OWN = { sid: sessions.OWN }, NOT = { sid: sessions.NOWN };
  const sleep = ms => new Promise(ok => setTimeout(ok, ms)), get = (p, query, s = OWN) => req('GET', p, { ...s, query });
  let r;

  // ── Who may open it ──
  const closed = [];
  for (const [m, p] of [['GET', '/spaces'], ['GET', `/spaces/${G}`], ['GET', '/error-groups'], ['GET', `/error-groups/${'a'.repeat(40)}`], ['POST', `/error-groups/${'a'.repeat(40)}/handled`], ['GET', '/login-state'], ['POST', '/login-providers/google/test'], ['GET', '/extensions/usage'], ['POST', '/extensions/preview']]) {
    const x = await req(m, `/api/instance${p}`, { ...NOT, ...(m === 'POST' ? { body: { handled: true } } : {}) });
    if (x.status !== 403) closed.push([m, p, x.status]);
  }
  check(P + 'tout est réservé au propriétaire', !closed.length, JSON.stringify(closed));

  // ── Spaces ──
  const SECRET = 'Sujet confidentiel V215';
  const ticket = (await db("INSERT INTO tickets (owner_id, owner_tag, channel_id, status, subject) VALUES ('200000000000000215', 'demandeur-v215', 'v215-1', 'open', ?)", [SECRET])).insertId;
  try {
    const [[{ n: open }], [{ n: total }], [{ n: founders }]] = [await db("SELECT COUNT(*) AS n FROM tickets WHERE status = 'open'"), await db('SELECT COUNT(*) AS n FROM tickets'), await db("SELECT COUNT(*) AS n FROM dashboard_users WHERE role = 'fondateur'")];
    r = await get('/api/instance/spaces');
    const s = r.body.find?.(x => x.id === G);
    check(P + 'la liste dit l\'usage de chaque espace', r.status === 200 && s?.usage.open === Number(open) && s.usage.tickets === Number(total) && s.usage.founders === Number(founders) && s.schema.version === s.schema.latest && !!s.lastActivityAt, JSON.stringify(s));
    r = await get(`/api/instance/spaces/${G}`);
    check(P + 'la fiche d\'un espace : trente jours, sauvegarde, serveur Discord', r.status === 200 && r.body.daily.length === 30 && r.body.daily[29].opened >= 1 && r.body.backup && typeof r.body.discord.linked === 'boolean', JSON.stringify(r.body).slice(0, 600));
    const said = JSON.stringify([r.body, (await get('/api/instance/spaces')).body]);
    check(P + 'ni sujet ni nom de demandeur', !said.includes(SECRET) && !said.includes('demandeur-v215'), said.slice(0, 300));
    r = await get('/api/instance/spaces/999999999999999999');
    check(P + 'espace inconnu', r.status === 404, r.status);
    await req('PATCH', `/api/instance/guilds/${G}/maintenance`, { ...OWN, body: { enabled: true } });
    r = await get(`/api/instance/spaces/${G}`);
    check(P + 'une maintenance attend le propriétaire', r.body.maintenance && r.body.waiting.some(w => w.id === 'maintenance'), JSON.stringify(r.body.waiting));
    await req('PATCH', `/api/instance/guilds/${G}/maintenance`, { ...OWN, body: { enabled: false } });
    check(P + 'elle n\'attend plus une fois levée', !(await get(`/api/instance/spaces/${G}`)).body.waiting.some(w => w.id === 'maintenance'));
    const { waitingFor } = app('./utils/instanceSpaces');
    const base = { readable: true, status: 'active', usage: { founders: 1 }, discord: { linked: false, present: null }, schema: { version: 1, latest: 1 }, storage: { bytes: 0, limitMb: 100 }, errors: 0, createdAt: new Date(), lastActivityAt: new Date() };
    const ids = o => waitingFor({ ...base, ...o }).map(w => w.id).join();
    check(P + 'ce qui attend : fondateur, bot, base, place, activité, le plus grave d\'abord', ids({}) === '' && ids({ usage: { founders: 0 }, discord: { linked: true, present: false } }) === 'no-founder,bot-absent' && ids({ schema: { version: 1, latest: 2 } }) === 'schema'
      && ids({ storage: { bytes: 95 * 1048576, limitMb: 100 } }) === 'storage' && ids({ storage: { bytes: 95 * 1048576, limitMb: 0 } }) === '' && ids({ lastActivityAt: new Date(Date.now() - 100 * 864e5) }) === 'idle' && ids({ status: 'suspended', reason: 'admin' }) === '' && ids({ status: 'suspended', reason: 'bot_removed' }) === 'bot-removed'
      && ids({ discord: { linked: true, present: null } }) === '', ids({ usage: { founders: 0 }, discord: { linked: true, present: false } }));
  } finally { await db('DELETE FROM tickets WHERE id = ?', [ticket]); }

  // ── The same error once ──
  const { logError } = app('./utils/errorLog'), CTX = 'v215-ctx';
  const waitFor = async (n, ctx = CTX) => { for (let i = 0; i < 40; i++) { const [x] = await globalQuery('SELECT COUNT(*) AS n FROM error_logs WHERE context = ?', [ctx]); if (Number(x.n) >= n) return; await sleep(25); } };
  logError(G, CTX, new Error('Ticket 4512 introuvable après 30 s'));
  logError(null, CTX, new Error('Ticket 88 introuvable après 31 s'));
  logError(G, CTX, new Error('Réponse HTTP 502 du relais'));
  logError(G, CTX, new Error('Réponse HTTP 500 du relais'));
  await waitFor(4);
  // One written before v21.5: no fingerprint, its text as it came
  await globalQuery("INSERT INTO error_logs (guild_id, context, message, created_at) VALUES (?, ?, 'Ticket 7 introuvable après 2 s', DATE_SUB(NOW(), INTERVAL 5 DAY))", [G, CTX]);
  const groups = async (q = {}) => (await get('/api/instance/error-groups', { context: CTX, ...q })).body;
  r = await groups();
  const g = r.groups?.find(x => x.n === 3);
  check(P + 'la même erreur une seule fois, avec ses espaces et ses dates', r.total === 3 && r.entries === 5 && g?.spaces.length === 2 && g.spaces[0].id === G && g.spaces[0].n === 2 && new Date(g.lastAt) - new Date(g.firstAt) > 4 * 864e5 && g.state === 'open', JSON.stringify(r).slice(0, 900));
  check(P + 'une réponse 502 n\'est pas une réponse 500', r.groups?.filter(x => /relais/.test(x.message)).length === 2);
  r = await get(`/api/instance/error-groups/${g.id}`);
  check(P + 'une erreur : ses occurrences, avec leur trace', r.body.entries?.length === 3 && r.body.entries.filter(e => e.stack?.includes('introuvable')).length === 2 && r.body.days.some(d => d.ago === 0) && r.body.days.some(d => d.ago >= 4), JSON.stringify(r.body).slice(0, 600));
  const spaceWaits = async () => (await get(`/api/instance/spaces/${G}`)).body.errors, before = await spaceWaits();
  r = await req('POST', `/api/instance/error-groups/${g.id}/handled`, { ...OWN, body: { handled: true, lastId: g.lastId, note: 'corrigé en 21.5' } });
  check(P + 'traitée : par qui, et avec quelle note', r.status === 200 && r.body.state === 'handled' && !!r.body.handledBy && r.body.note === 'corrigé en 21.5', JSON.stringify(r.body).slice(0, 400));
  r = await groups();
  const done = await groups({ state: 'handled' });
  check(P + 'elle quitte ce qui attend, sans rien perdre', r.total === 2 && r.counts.handled === 1 && done.total === 1 && done.groups[0].total === 3, JSON.stringify([r.counts, done.total]));
  check(P + 'l\'espace ne l\'attend plus', (await spaceWaits()) === before - 1, before);
  const [log] = await globalQuery("SELECT action FROM instance_audit_log WHERE action = 'error_handled' ORDER BY id DESC LIMIT 1");
  check(P + 'journalisé', !!log);
  logError(G, CTX, new Error('Ticket 9001 introuvable après 12 s'));
  await waitFor(6);
  r = await groups();
  check(P + 'elle se rouvre si l\'erreur revient', r.groups?.[0]?.id === g.id && r.groups[0].state === 'back' && r.counts.back === 1, JSON.stringify(r.groups?.[0]));
  // Seen up to an entry; another arrived meanwhile: it stays open
  r = await req('POST', `/api/instance/error-groups/${g.id}/handled`, { ...OWN, body: { handled: true, lastId: g.lastId } });
  check(P + 'une occurrence arrivée pendant ce temps garde l\'erreur ouverte', r.body.state === 'back', r.body.state);
  await req('POST', `/api/instance/error-groups/${g.id}/handled`, { ...OWN, body: { handled: true } });
  r = await req('DELETE', '/api/instance/error-logs', { ...OWN, query: { context: CTX, state: 'handled' } });
  const [left] = await globalQuery('SELECT COUNT(*) AS n FROM error_logs WHERE context = ?', [CTX]);
  check(P + 'vider les erreurs traitées garde les autres', r.body.deleted === 4 && Number(left.n) === 2, JSON.stringify([r.body, left]));
  r = await req('POST', `/api/instance/error-groups/${g.id}/handled`, { ...OWN, body: { handled: true } });
  check(P + 'une erreur sans occurrence n\'est plus au journal', r.status === 404, r.status);
  check(P + 'demande incomplète refusée', (await req('POST', `/api/instance/error-groups/${g.id}/handled`, { ...OWN, body: {} })).status === 400);

  // ── What an error may say ──
  const S2 = 'v215-secrets', word = 'motdepasse-inventé', typed = 'texte écrit par quelqu\'un';
  logError(G, S2, new Error(`Connexion refusée password=${word} pour jeanne.v215@example.com`), { page: '/tickets', content: typed });
  await waitFor(1, S2);
  // …and one written before v21.5, as it came
  await globalQuery('INSERT INTO error_logs (guild_id, context, message, stack) VALUES (?, ?, ?, ?)', [G, S2, `Ancien refus "password":"${word}"`, `{"content":"${typed}"}`]);
  const stored = JSON.stringify(await globalQuery('SELECT message, stack FROM error_logs WHERE context = ? ORDER BY id LIMIT 1', [S2]));
  check(P + 'ni clé, ni adresse, ni texte écrit dans le journal', !stored.includes(word) && !stored.includes('jeanne.v215') && !stored.includes(typed) && stored.includes('/tickets') && stored.includes('Connexion refus'), stored.slice(0, 500));
  const list = (await get('/api/instance/error-groups', { context: S2 })).body;
  const shown = JSON.stringify([list, (await get('/api/instance/error-logs', { context: S2 })).body, await Promise.all((list.groups || []).map(async x => (await get(`/api/instance/error-groups/${x.id}`)).body))]);
  check(P + 'les anciennes lignes sont nettoyées à la lecture', list.total === 2 && !shown.includes(word) && !shown.includes(typed), shown.slice(0, 500));
  await globalQuery('DELETE FROM error_logs WHERE context IN (?)', [[CTX, S2]]);
  await globalQuery('DELETE FROM error_handled WHERE fingerprint = ?', [g.id]);

  // ── A provider tried, nobody signed in ──
  const axios = require('axios'), real = { get: axios.get, post: axios.post }, ISS = 'https://idp.v215.test', sent = [];
  const settings = await globalQuery("SELECT v FROM instance_settings WHERE k = 'login_providers'");
  let answer = { status: 400, data: { error: 'invalid_grant' } }, issuer = ISS;
  const counts = async () => JSON.stringify([await globalQuery('SELECT COUNT(*) AS n FROM accounts'), await globalQuery('SELECT COUNT(*) AS n FROM account_identities'), await globalQuery('SELECT COUNT(*) AS n FROM user_sessions')]);
  const people = await counts();
  axios.get = async url => { if (String(url) === `${ISS}/.well-known/openid-configuration`) return { data: { issuer, authorization_endpoint: `${ISS}/auth`, token_endpoint: `${ISS}/token` } }; throw Object.assign(new Error('non joignable'), { code: 'ENOTFOUND' }); };
  axios.post = async (url, body) => { sent.push([String(url), String(body)]); return answer; };
  try {
    const typedIn = { name: 'V215', issuer: ISS, clientId: 'app-v215', clientSecret: 'valeur-essai' }, run = body => req('POST', '/api/instance/login-providers/oidc/test', { ...OWN, body });
    const of = (b, id) => b.checks?.find(c => c.id === id)?.ok;
    r = await run(typedIn);
    check(P + 'un code inventé refusé : l\'application est bonne', r.status === 200 && r.body.ok && of(r.body, 'app') === true && r.body.saved === false && sent[0][0] === `${ISS}/token` && sent[0][1].includes('client_id=app-v215'), JSON.stringify(r.body));
    answer = { status: 401, data: { error: 'invalid_client' } };
    r = await run(typedIn);
    check(P + 'l\'application refusée se voit', !r.body.ok && of(r.body, 'app') === false && !JSON.stringify(r.body).includes('valeur-essai'), JSON.stringify(r.body));
    answer = { status: 400, data: { error: 'autre_chose' } };
    r = await run(typedIn);
    check(P + 'une réponse qui ne dit rien n\'est pas donnée pour bonne', r.body.ok && !r.body.sure && of(r.body, 'app') === null, JSON.stringify(r.body));
    issuer = 'https://autre.v215.test';
    r = await run(typedIn);
    check(P + 'un fournisseur qui porte un autre nom', of(r.body, 'issuer') === false && !r.body.ok, JSON.stringify(r.body));
    issuer = ISS;
    r = await run({ ...typedIn, issuer: 'https://absent.v215.test' });
    check(P + 'un fournisseur injoignable', of(r.body, 'reach') === false && of(r.body, 'app') === undefined, JSON.stringify(r.body));
    r = await run({ ...typedIn, issuer: 'http://idp.v215.test' });
    check(P + 'une adresse sans https est refusée', r.status === 400, r.status);
    check(P + 'rien n\'est enregistré par un essai', !JSON.stringify(await globalQuery("SELECT v FROM instance_settings WHERE k = 'login_providers'")).includes('app-v215'));
    // Saved, then tried: the state says it until the settings change
    await req('PUT', '/api/instance/login-providers', { ...OWN, body: { oidc: { ...typedIn, enabled: true } } });
    answer = { status: 401, data: { error: 'invalid_client' } };
    r = await run({});
    let st = (await get('/api/instance/login-state')).body;
    check(P + 'l\'état dit que la clé enregistrée est refusée', r.body.saved === true && st.oidc?.state === 'refused' && st.oidc.lastTest?.ok === false && st.password.people >= 0, JSON.stringify(st.oidc));
    await req('PUT', '/api/instance/login-providers', { ...OWN, body: { oidc: { clientSecret: 'autre-valeur' } } });
    st = (await get('/api/instance/login-state')).body;
    check(P + 'une clé changée efface l\'ancien résultat, et ne touche pas aux autres moyens', st.oidc?.state === 'on' && st.oidc.lastTest === null && (await get('/api/instance/login-providers')).body.oidc.clientId === 'app-v215', JSON.stringify(st.oidc));
    check(P + 'aucun compte, aucune identité, aucune session', (await counts()) === people);
    check(P + 'moyen inconnu', (await req('POST', '/api/instance/login-providers/autre/test', { ...OWN, body: {} })).status === 404);
  } finally {
    Object.assign(axios, real);
    if (settings[0]) await globalQuery("UPDATE instance_settings SET v = ? WHERE k = 'login_providers'", [typeof settings[0].v === 'string' ? settings[0].v : JSON.stringify(settings[0].v)]); else await globalQuery("DELETE FROM instance_settings WHERE k = 'login_providers'");
    await globalQuery("DELETE FROM instance_settings WHERE k = 'login_checks'");
  }

  // ── A manifest read before it is offered ──
  const manifest = { name: 'V215 matériel', version: '1.0.0', description: 'Essai', permissions: ['read_tickets'], panel: { url: 'https://extension.v215.test/panel', title: 'Matériel' } };
  const catalog = async () => (await get('/api/instance/extensions')).body.items, had = (await catalog()).length;
  r = await req('POST', '/api/instance/extensions/preview', { ...OWN, body: { manifest } });
  check(P + 'un manifeste lu dit ce qu\'il demande, sans être ajouté', r.status === 200 && r.body.item.hosts[0] === 'extension.v215.test' && r.body.item.permissions[0] === 'read_tickets' && r.body.replaces === null && (await catalog()).length === had, JSON.stringify(r.body));
  check(P + 'un manifeste illisible est refusé', (await req('POST', '/api/instance/extensions/preview', { ...OWN, body: { manifest: '{' } })).status === 400);
  await req('POST', '/api/instance/extensions', { ...OWN, body: { manifest } });
  try {
    r = await req('POST', '/api/instance/extensions/preview', { ...OWN, body: { manifest: { ...manifest, version: '1.1.0' } } });
    check(P + 'une version qui en remplace une autre le dit', r.body.replaces?.version === '1.0.0', JSON.stringify(r.body.replaces));
    const ins = await db('INSERT INTO extensions (name, manifest, active) VALUES (?, ?, 1)', [manifest.name, JSON.stringify(manifest)]);
    r = await get('/api/instance/extensions/usage');
    check(P + 'les espaces qui s\'en servent', r.body[manifest.name]?.length === 1 && r.body[manifest.name][0].id === G && r.body[manifest.name][0].version === '1.0.0', JSON.stringify(r.body));
    await db('DELETE FROM extensions WHERE id = ?', [ins.insertId]);
  } finally { const mine = (await catalog()).find(i => i.name === manifest.name); if (mine) await req('DELETE', `/api/instance/extensions/${mine.id}`, OWN); }
}
module.exports = { testInstanceV215 };

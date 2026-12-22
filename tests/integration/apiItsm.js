// API v14.6: problems, changes, loans and contracts, the new webhook events, the addresses of a key, the
// extension catalogue and the two generated clients
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

module.exports.testApiItsm = async function testApiItsm({ check, req, app, db, G, sessions, mkSession }) {
  const P = 'API v14.6: ';
  const F = '100000000000000001';
  const { config } = app('./utils/config');
  await mkSession('A146', { user: { id: F, username: 'F', role: 'fondateur' }, currentGuildId: G });
  const f = (m, p, body) => req(m, p, { sid: sessions.A146, body });
  const [before] = await db('SELECT api_keys_enabled, problems_enabled, changes_enabled, assets_enabled, webhooks_enabled, webhook_url, webhook_events FROM guild_config WHERE id = 1');
  const keyOf = async (permissions, more = {}) => { const r = await f('POST', '/api/api-keys', { name: `v146 ${permissions.length}`, permissions, ...more }); return { id: r.body.id, raw: r.body.key, h: { Authorization: `Bearer ${r.body.key}` }, r }; };
  const v3 = (k, m, p, body, query) => req(m, `/api/v3${p}`, { headers: k.h, body, query });
  let r;
  try {
    await db('UPDATE guild_config SET api_keys_enabled = 1, problems_enabled = 0, changes_enabled = 0, assets_enabled = 1 WHERE id = 1');
    const rw = await keyOf(['read_itsm', 'write_itsm', 'read_tickets', 'manage_hooks']), ro = await keyOf(['read_itsm']), none = await keyOf(['read_tickets', 'manage_hooks']);
    const off = [await v3(rw, 'GET', '/problems'), await v3(rw, 'GET', '/changes')];
    check(P + 'une partie éteinte répond 404', off.every(x => x.status === 404), off.map(x => x.status).join());
    await db('UPDATE guild_config SET problems_enabled = 1, changes_enabled = 1 WHERE id = 1');
    const no = [await v3(none, 'GET', '/problems'), await v3(none, 'GET', '/loans'), await v3(none, 'GET', '/contracts', undefined, { organization_id: 1 }), await v3(ro, 'POST', '/problems', { title: 'x' }), await v3(ro, 'POST', '/changes', { title: 'x' }), await v3(ro, 'POST', '/loans', {}), await v3(ro, 'POST', '/contracts', {})];
    check(P + 'lire et écrire demandent chacun leur permission', no.every(x => x.status === 403), no.map(x => x.status).join());

    // Problems
    const tid = (await db("INSERT INTO tickets (owner_id, owner_tag, channel_id, status, subject) VALUES ('300000000000000146', 'v146', 'db-v146', 'open', 'VPN')")).insertId;
    const hidden = (await db("INSERT INTO tickets (owner_id, owner_tag, channel_id, status, subject, visibility_grade_id) VALUES ('300000000000000147', 'v146b', 'db-v146b', 'open', 'Secret v146', -1)")).insertId;
    const p = await v3(rw, 'POST', '/problems', { title: 'Coupures du VPN', symptoms: 'Toutes les 10 min' });
    check(P + 'problème créé, relu', p.status === 200 && p.body.title === 'Coupures du VPN' && p.body.status === 'open' && (await v3(ro, 'GET', `/problems/${p.body.id}`)).body.symptoms === 'Toutes les 10 min', JSON.stringify(p.body));
    const bad = [await v3(rw, 'POST', '/problems', { title: 'x', couleur: 'bleu' }), await v3(rw, 'PATCH', `/problems/${p.body.id}`, { status: 'resolved' }), await v3(rw, 'PATCH', '/problems/99999999', { title: 'x' }), await v3(rw, 'POST', `/problems/${p.body.id}/tickets`, { ticket_id: hidden })];
    check(P + 'champ inconnu, statut résolu à la main, problème inconnu, ticket confidentiel : refusés', bad.map(x => x.status).join() === '400,400,404,404' && /couleur/.test(bad[0].body.error), JSON.stringify(bad.map(x => [x.status, x.body.error])));
    r = await v3(rw, 'POST', `/problems/${p.body.id}/tickets`, { ticket_id: tid });
    await db('INSERT INTO problem_tickets (problem_id, ticket_id) VALUES (?, ?)', [p.body.id, hidden]);
    const seen = await v3(ro, 'GET', `/problems/${p.body.id}`);
    check(P + 'ticket rattaché ; un ticket confidentiel du problème n est pas donné', r.status === 200 && seen.body.ticket_ids.join() === String(tid), JSON.stringify(seen.body));
    const up = await v3(rw, 'PATCH', `/problems/${p.body.id}`, { status: 'known_error', workaround: 'Partage 4G' });
    const list = await v3(ro, 'GET', '/problems', undefined, { status: 'known_error' });
    check(P + 'modifié sans toucher au reste, filtré par statut', up.body.symptoms === 'Toutes les 10 min' && up.body.workaround === 'Partage 4G' && list.body.problems.some(x => x.id === p.body.id) && list.body.problems.every(x => x.status === 'known_error'), JSON.stringify(list.body).slice(0, 300));
    const deny = await v3(rw, 'POST', `/problems/${p.body.id}/resolve`, { solution: 'Mis à jour', resolve_tickets: true });
    const res = await v3(rw, 'POST', `/problems/${p.body.id}/resolve`, { solution: 'Mis à jour' });
    check(P + 'résoudre ; ses tickets aussi seulement avec update_tickets', deny.status === 403 && res.status === 200 && res.body.status === 'resolved' && res.body.solution === 'Mis à jour', JSON.stringify([deny.status, res.body]));

    // Changes: a key prepares and runs, people approve
    const c = await v3(rw, 'POST', '/changes', { title: 'Pare-feu', risk: 'high', starts_at: '2031-01-10T20:00:00Z', ends_at: '2031-01-10T21:00:00Z' });
    check(P + 'changement créé en brouillon, avec son créneau', c.status === 200 && c.body.status === 'draft' && c.body.risk === 'high' && new Date(c.body.starts_at).toISOString() === '2031-01-10T20:00:00.000Z', JSON.stringify(c.body));
    const path1 = [await v3(rw, 'POST', `/changes/${c.body.id}/status`, { status: 'approved' }), await v3(rw, 'POST', `/changes/${c.body.id}/status`, { status: 'in_progress' }), await v3(rw, 'POST', `/changes/${c.body.id}/status`, { status: 'pending' })];
    check(P + 'une clé ne valide pas un changement, ni ne saute la validation', path1.every(x => x.status === 409), path1.map(x => x.status).join());
    await f('POST', `/api/changes/${c.body.id}/approvers`, { userId: F });
    await db('INSERT IGNORE INTO change_approvals (change_id, approver_id, decision) VALUES (?, ?, ?)', [c.body.id, F, 'pending']);
    const pend = await v3(rw, 'POST', `/changes/${c.body.id}/status`, { status: 'pending' });
    await f('POST', `/api/changes/${c.body.id}/decide`, { decision: 'approved' });
    const run = await v3(rw, 'POST', `/changes/${c.body.id}/status`, { status: 'in_progress' });
    const frozen = await v3(rw, 'PATCH', `/changes/${c.body.id}`, { risks: 'autre' });
    check(P + 'validé par une personne, puis mené par la clé ; ses plans sont figés', pend.body.status === 'pending' && run.body.status === 'in_progress' && run.body.approvals[0].decision === 'approved' && [400, 409].includes(frozen.status), JSON.stringify([pend.body, run.body, frozen.body]).slice(0, 500));

    // Loans
    const type = (await db("INSERT INTO asset_types (name) VALUES ('Prêt v146')")).insertId;
    const asset = (await db("INSERT INTO assets (type_id, name, status, loanable) VALUES (?, 'PC v146', 'in_stock', 1)", [type])).insertId;
    const contact = (await db("INSERT INTO contacts (display_name, email, seed) VALUES ('Camille v146', 'camille@v146.test', 'seed-v146')")).insertId;
    const l = await v3(rw, 'POST', '/loans', { asset_id: asset, contact_id: contact, due_on: '2031-02-01', starts_on: new Date().toLocaleDateString('sv'), hand_over: true });
    check(P + 'un prêt de plus de deux ans est refusé', l.status === 400, JSON.stringify(l.body));
    const day = n => new Date(Date.now() + n * 864e5).toLocaleDateString('sv');
    const loan = await v3(rw, 'POST', '/loans', { asset_id: asset, contact_id: contact, due_on: day(5), hand_over: true });
    const twice = await v3(rw, 'POST', '/loans', { asset_id: asset, contact_id: contact, due_on: day(2) });
    check(P + 'prêté et remis ; le même élément deux fois → 409', loan.status === 200 && loan.body.state === 'out' && loan.body.borrower === 'Camille v146' && twice.status === 409, JSON.stringify([loan.body, twice.body]));
    const longer = await v3(rw, 'POST', `/loans/${loan.body.id}/status`, { action: 'extend', due_on: day(8) });
    const act = await v3(rw, 'POST', `/loans/${loan.body.id}/status`, { action: 'constructor' });
    const back = await v3(rw, 'POST', `/loans/${loan.body.id}/status`, { action: 'return', maintenance: true, note: 'Chargeur manquant' });
    check(P + 'prolongé, rendu en maintenance ; action inconnue refusée', longer.body.due_on === day(8) && act.status === 400 && back.body.state === 'returned' && back.body.return_note === 'Chargeur manquant' && (await db('SELECT status FROM assets WHERE id = ?', [asset]))[0].status === 'maintenance', JSON.stringify([longer.body, act.body, back.body]));
    check(P + 'prêts passés de cet élément', (await v3(ro, 'GET', '/loans', undefined, { view: 'past', asset_id: asset })).body.loans.length === 1);

    // Contracts
    const org = (await db("INSERT INTO organizations (name) VALUES ('Org v146')")).insertId;
    const k = await v3(rw, 'POST', '/contracts', { organization_id: org, name: 'Maintenance', kind: 'hours', quota: 600, starts_on: '2026-01-01', ends_on: '2031-12-31', auto_renew: true, notes: 'à garder' });
    const k2 = await v3(rw, 'PATCH', `/contracts/${k.body.id}`, { quota: 900 });
    check(P + 'contrat créé, modifié sans toucher au reste', k.status === 200 && k2.body.quota === 900 && k2.body.notes === 'à garder' && k2.body.auto_renew === true && k2.body.ends_on === '2031-12-31', JSON.stringify([k.body, k2.body]));
    const kbad = [await v3(rw, 'PATCH', `/contracts/${k.body.id}`, { organization_id: 1 }), await v3(rw, 'PATCH', '/contracts/99999999', { quota: 1 }), await v3(ro, 'GET', '/contracts'), await v3(ro, 'GET', '/contracts', undefined, { organization_id: 99999999 })];
    check(P + 'contrat : organisation figée, contrat ou organisation inconnus ; sans organisation, tous les contrats', kbad.map(x => x.status).join() === '400,404,200,404' && kbad[2].body.contracts.some(c => c.id === k.body.id && c.organization_id === org) && kbad[2].body.total >= kbad[2].body.contracts.length, JSON.stringify(kbad.map(x => [x.status, x.body?.total])));
    check(P + 'chaque écriture est au journal, au nom de la clé', (await db("SELECT DISTINCT action FROM audit_log WHERE source = 'api' AND actor_id = ? AND action IN ('problem_create','problem_resolve','change_create','change_status','asset_loan','contract_save')", [`api:${rw.id}`])).length === 6);

    // Events
    const hookNo = await v3(none, 'POST', '/hooks', { event: 'problem_open', url: 'https://hooks.example.com/a' });
    const hookOk = await v3(rw, 'POST', '/hooks', { event: 'problem_open', url: 'https://hooks.example.com/a' }), hookT = await v3(none, 'POST', '/hooks', { event: 'ticket_stage', url: 'https://hooks.example.com/b' });
    check(P + 's abonner à un problème demande read_itsm', hookNo.status === 403 && hookOk.status === 200 && hookT.status === 200, JSON.stringify([hookNo.body, hookOk.body, hookT.body]));
    const events = async () => (await db('SELECT target, event, body FROM webhook_deliveries ORDER BY id')).map(x => ({ ...x, body: JSON.parse(x.body) }));
    await db('DELETE FROM webhook_deliveries');
    await db("UPDATE guild_config SET webhooks_enabled = 1, webhook_url = 'https://hooks.example.com/space', webhook_events = '[]' WHERE id = 1");
    const until = async test => { for (let i = 0; i < 40; i++) { if (await test()) return true; await new Promise(x => setTimeout(x, 100)); } return false; };
    const audit = app('./utils/audit');
    await v3(rw, 'POST', '/problems', { title: 'Événement v146' });
    await audit.recordEvent(db, { actor: { id: F, tag: 'F' }, action: 'ticket_stage', ticketId: tid, details: { from: 'open', to: 'pending' } });
    const got = await until(async () => (await events()).length >= 2);
    const first = await events();
    const pe = first.find(e => e.event === 'problem_open'), st = first.find(e => e.event === 'ticket_stage');
    check(P + 'les abonnés reçoivent le problème et l étape', got && pe?.target === `hook:${hookOk.body.id}` && pe.body.title === 'Événement v146' && st?.target === `hook:${hookT.body.id}` && st.body.to === 'pending' && st.body.ticketId === tid, JSON.stringify(first));
    check(P + 'un webhook d espace sans choix ne reçoit pas les nouveaux événements', !first.some(e => e.target === 'space'), JSON.stringify(first.map(e => [e.target, e.event])));
    await db("UPDATE guild_config SET webhook_events = ? WHERE id = 1", [JSON.stringify(['ticket_reopen'])]);
    await audit.recordEvent(db, { actor: { id: F, tag: 'F' }, action: 'ticket_reopen', ticketId: hidden, details: { reason: 'secret v146' } });
    await until(async () => (await events()).some(e => e.event === 'ticket_reopen'));
    const re = (await events()).find(e => e.event === 'ticket_reopen');
    check(P + 'choisi, il arrive ; d un ticket confidentiel, son numéro seulement', re?.target === 'space' && re.body.confidential === true && re.body.ticketId === hidden && re.body.by === undefined && !JSON.stringify(re.body).includes('secret'), JSON.stringify(re));
    check(P + 'chaque événement annoncé existe dans l écran', (() => { const src = fs.readFileSync(path.join(__dirname, '../../dashboard/src/utils/webhookEvents.js'), 'utf8'); return app('./utils/webhookEvents').EVENTS.filter(e => e !== 'rule_applied').every(e => src.includes(`'${e}'`)); })());
    await db('DELETE FROM api_hooks WHERE api_key_id IN (?)', [[rw.id, none.id]]);

    // Addresses of a key
    const here = await keyOf(['read_itsm'], { allowedIps: '127.0.0.0/8, ::1' }), away = await keyOf(['read_itsm'], { allowedIps: ['203.0.113.7'] });
    const ipBad = [await keyOf(['read_itsm'], { allowedIps: '10.0.0.0/33' }), await keyOf(['read_itsm'], { allowedIps: 'exemple.com' })];
    const ipr = [await v3(here, 'GET', '/problems'), await v3(away, 'GET', '/problems')];
    check(P + 'clé limitée à des adresses : ici acceptée, ailleurs refusée', ipr.map(x => x.status).join() === '200,403' && ipBad.every(x => x.r.status === 400), JSON.stringify([ipr.map(x => x.body?.error), ipBad.map(x => x.r.body)]));
    const set = await f('PUT', `/api/api-keys/${away.id}/ips`, { allowedIps: '' });
    check(P + 'la liste se change après coup, et se lit', set.status === 200 && (await v3(away, 'GET', '/problems')).status === 200 && (await f('GET', '/api/api-keys')).body.keys.find(x => x.id === here.id).allowed_ips.join() === '127.0.0.0/8,::1', JSON.stringify(set.body));

    // Catalogue of the instance
    const cat = app('./utils/extensionCatalog');
    const manifest = { name: 'Météo v146', version: '1.0.0', permissions: ['read_itsm'], webhook: { url: 'https://ext.example.com/h', events: ['problem_open'] } };
    await db("INSERT INTO dashboard_users (user_id, username, role) VALUES ('100000000000014601', 'V146', 'fondateur') ON DUPLICATE KEY UPDATE role = 'fondateur'"); // founder of the space, not owner of the instance
    await mkSession('B146', { user: { id: '100000000000014601', username: 'V146', role: 'fondateur' }, currentGuildId: G });
    const closed = await req('POST', '/api/instance/extensions', { sid: sessions.B146, body: { manifest } });
    const added = await cat.add({ manifest: JSON.stringify(manifest) }), again = await cat.add({ manifest: { ...manifest, version: '1.1.0' } });
    check(P + 'catalogue : réservé au propriétaire de l instance, une version remplace l autre', [401, 403].includes(closed.status) && !added.replaced && again.replaced && (await cat.list()).filter(x => x.name === 'Météo v146').length === 1 && !!(await cat.add({ manifest: { name: 'x' } })).error, JSON.stringify([closed.status, added, again]));
    const seenCat = (await f('GET', '/api/extensions')).body.catalog.find(x => x.name === 'Météo v146');
    const ins = await f('POST', '/api/extensions', { catalogId: seenCat.id }), dup = await f('POST', '/api/extensions', { catalogId: seenCat.id }), gone = await f('POST', '/api/extensions', { catalogId: 'x' });
    check(P + 'installée en un clic avec sa clé, une seule fois', seenCat.version === '1.1.0' && ins.status === 200 && /^tb_/.test(ins.body.apiKey) && dup.status === 409 && gone.status === 404, JSON.stringify([seenCat, ins.status, dup.body, gone.body]));
    await f('DELETE', `/api/extensions/${ins.body.extension.id}`);
    await cat.remove(seenCat.id);

    // The two clients
    const kits = require('../../scripts/api-kits');
    const stale = Object.entries(kits.files()).filter(([name, text]) => fs.readFileSync(path.join(kits.DIR, name), 'utf8') !== text).map(([name]) => name);
    check(P + 'kits à jour avec les routes (node scripts/api-kits.js)', !stale.length, stale.join());
    const all = await keyOf(app('./utils/apiKeys').VALID_PERMS);
    await db('INSERT INTO tickets (owner_id, owner_tag, channel_id, status, subject) VALUES ?', [Array.from({ length: 105 }, (_, i) => ['300000000000000148', 'kit', `db-kit-${i}`, 'open', `Kit ${i}`])]);
    const [{ n }] = await db("SELECT COUNT(*) AS n FROM tickets WHERE status = 'open' AND deleted_at IS NULL AND (visibility_grade_id IS NULL OR visibility_grade_id <> -1)");
    const url = `http://127.0.0.1:${config.webServerPort}/`;
    const go = (cmd, args) => new Promise(done => { const ps = spawn(cmd, args, { env: { ...process.env, DATICK_URL: url, DATICK_KEY: all.raw } }); let out = '', err = ''; ps.stdout.on('data', x => { out += x; }); ps.stderr.on('data', x => { err += x; }); const timer = setTimeout(() => ps.kill('SIGKILL'), 60000); ps.on('error', e => { clearTimeout(timer); done({ out, err: e.message }); }); ps.on('close', () => { clearTimeout(timer); done({ out: out.trim(), err }); }); });
    const sig = require('crypto'), ts = Math.floor(Date.now() / 1000), body = '{"event":"ping"}', header = `t=${ts},v1=${sig.createHmac('sha256', 'cle').update(`${ts}.${body}`).digest('hex')}`;
    const js = `import { Datick, verifyWebhook } from ${JSON.stringify(path.join(kits.DIR, 'datick-client.mjs'))};
      const d = new Datick(process.env.DATICK_URL, process.env.DATICK_KEY); const ids = new Set(); let seen = 0;
      for await (const t of d.all('listTickets', { status: 'open' })) { ids.add(t.id); seen++; }
      const a = await d.openTicket({ requester: { email: 'kit@v146.test' }, subject: 'Kit é', message: 'Bonjour' }, { idempotencyKey: 'kit-js' });
      const b = await d.openTicket({ requester: { email: 'kit@v146.test' }, subject: 'Kit é', message: 'Bonjour' }, { idempotencyKey: 'kit-js' });
      const p = await d.createProblem({ title: 'Par le kit é' }); const q = await d.updateProblem(p.id, { workaround: 'x' });
      let error = null; try { await d.getProblem(99999999); } catch (e) { error = [e.name, e.status, e.message]; }
      console.log(JSON.stringify({ seen, unique: ids.size, same: a.id === b.id, subject: a.subject, title: q.title, work: q.workaround, error, ok: verifyWebhook('cle', ${JSON.stringify(header)}, ${JSON.stringify(body)}), no: verifyWebhook('autre', ${JSON.stringify(header)}, ${JSON.stringify(body)}) }));`;
    const py = `import json, os, sys
sys.path.insert(0, ${JSON.stringify(kits.DIR)})
from datick_client import Datick, DatickError, verify_webhook
d = Datick(os.environ["DATICK_URL"], os.environ["DATICK_KEY"])
ids = [t["id"] for t in d.all("list_tickets", status="open")]
args = dict(requester={"email": "kit@v146.test"}, subject="Kit é", message="Bonjour", idempotency_key="kit-py")
a, b = d.open_ticket(**args), d.open_ticket(**args)
p = d.create_problem(title="Par le kit é")
q = d.update_problem(p["id"], workaround="x")
error = None
try:
    d.get_problem(99999999)
except DatickError as e:
    error = [type(e).__name__, e.status, str(e)]
print(json.dumps(dict(seen=len(ids), unique=len(set(ids)), same=a["id"] == b["id"], subject=a["subject"], title=q["title"], work=q["workaround"], error=error, ok=verify_webhook("cle", ${JSON.stringify(header)}, ${JSON.stringify(body)}.encode()), no=verify_webhook("autre", ${JSON.stringify(header)}, ${JSON.stringify(body)}.encode()))))`;
    let expected = Number(n);
    for (const [name, cmd, args] of [['JavaScript', process.execPath, ['--input-type=module', '-e', js]], ['Python', 'python3', ['-B', '-c', py]]]) {
      const o = await go(cmd, args);
      let v = {};
      try { v = JSON.parse(o.out); } catch { /* shown below */ }
      check(P + `kit ${name}: toutes les pages, une ouverture rejouée une seule fois, un problème, l erreur du serveur, la signature`, v.seen === expected && v.unique === expected && v.same && v.subject === 'Kit é' && v.title === 'Par le kit é' && v.work === 'x' && v.error?.[1] === 404 && /introuvable/.test(v.error[2]) && v.ok === true && v.no === false, JSON.stringify([expected, o]).slice(0, 900));
      expected += 1; // the ticket this client opened
    }
  } finally {
    await db('UPDATE guild_config SET api_keys_enabled = ?, problems_enabled = ?, changes_enabled = ?, assets_enabled = ?, webhooks_enabled = ?, webhook_url = ?, webhook_events = ? WHERE id = 1',
      [before.api_keys_enabled, before.problems_enabled, before.changes_enabled, before.assets_enabled, before.webhooks_enabled, before.webhook_url, typeof before.webhook_events === 'string' ? before.webhook_events : JSON.stringify(before.webhook_events)]);
    await db('DELETE FROM webhook_deliveries');
    await db("DELETE FROM tickets WHERE owner_id IN ('300000000000000146', '300000000000000147', '300000000000000148') OR owner_tag = 'kit@v146.test'");
    await db("DELETE FROM dashboard_users WHERE user_id = '100000000000014601'");
    await db("DELETE FROM organizations WHERE name = 'Org v146'");
    await db("DELETE FROM assets WHERE name = 'PC v146'");
    await db("DELETE FROM asset_types WHERE name = 'Prêt v146'");
  }
};

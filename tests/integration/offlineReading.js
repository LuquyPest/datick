// Offline reading (v15.0): the space allows it, off by default; the dashboard learns it with the account.
// What is kept on the device, and erased, is checked in a real browser (dashboard/tests/smoke.mjs)
module.exports.testOfflineReading = async function testOfflineReading({ check, req, db, G, sessions, mkSession }) {
  const P = 'lecture hors ligne v15.0: ';
  await mkSession('OFF', { user: { id: '100000000000000001', username: 'F', role: 'fondateur' }, currentGuildId: G });
  await mkSession('OFD', { user: { id: '100000000000000001', username: 'F', role: 'fondateur', demo: true }, currentGuildId: G });
  const me = async who => (await req('GET', '/api/auth/me', { sid: sessions[who] })).body.offlineReading;
  check(P + 'interdite par défaut', await me('OFF') === false && await me('S1') === false);
  let r = await req('PATCH', '/api/config', { sid: sessions.S1, body: { offlineReadingEnabled: true } });
  check(P + 'un support ne peut pas la permettre', r.status === 403 && await me('S1') === false, r.status);
  r = await req('PATCH', '/api/config', { sid: sessions.OFF, body: { offlineReadingEnabled: 'oui' } });
  check(P + 'valeur refusée', r.status === 400, r.status);
  r = await req('PATCH', '/api/config', { sid: sessions.OFF, body: { offlineReadingEnabled: true } });
  check(P + 'permise par un fondateur, connue aussitôt de toute l équipe', r.status === 200 && await me('OFF') === true && await me('S1') === true, r.status);
  check(P + 'jamais pour un compte de démonstration', await me('OFD') === false);
  r = await req('PATCH', '/api/config', { sid: sessions.OFF, body: { offlineReadingEnabled: false } });
  check(P + 'retirée, connue aussitôt', r.status === 200 && await me('S1') === false, r.status);
  await db('UPDATE guild_config SET offline_reading_enabled = 0 WHERE id = 1');
};

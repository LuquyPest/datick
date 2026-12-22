// Signature of the e-mails sent (v12.4, utils/emailSigning.js), through the real routes and the real
// nodemailer: the messages are built and signed for good, only their delivery is replaced. The DNS is a
// table of the test. The signatures are checked here with Node's crypto, not with the code under test.
const crypto = require('crypto');
const forge = require('node-forge');

// A certificate for `email`, by an authority made for the test → .p12 in base64
function p12For(email, { days = 300, usage = 'emailProtection', bits = 2048, password = 'essai' } = {}) {
  const pair = n => { const k = crypto.generateKeyPairSync('rsa', { modulusLength: n, publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs1', format: 'pem' } }); return { priv: forge.pki.privateKeyFromPem(k.privateKey), pub: forge.pki.publicKeyFromPem(k.publicKey) }; };
  const ca = pair(2048), own = pair(bits);
  const make = (pub, subject, issuer, by, ext, end) => {
    const c = forge.pki.createCertificate();
    c.publicKey = pub; c.serialNumber = `00${crypto.randomBytes(8).toString('hex')}`;
    c.validity.notBefore = new Date(Date.now() - 400 * 864e5); c.validity.notAfter = new Date(Date.now() + end * 864e5);
    c.setSubject([{ name: 'commonName', value: subject }]); c.setIssuer([{ name: 'commonName', value: issuer }]);
    c.setExtensions(ext); c.sign(by, forge.md.sha256.create());
    return c;
  };
  const root = make(ca.pub, 'AC essai', 'AC essai', ca.priv, [{ name: 'basicConstraints', cA: true }], 3650);
  const cert = make(own.pub, 'Support essai', 'AC essai', ca.priv, [{ name: 'subjectAltName', altNames: [{ type: 1, value: email }] }, { name: 'extKeyUsage', [usage]: true }], days);
  const der = forge.asn1.toDer(forge.pkcs12.toPkcs12Asn1(own.priv, [cert, root], password, { algorithm: 'aes256' })).getBytes();
  return Buffer.from(der, 'binary').toString('base64');
}

// → { text, valid } of a multipart/signed message
function checkSmime(raw) {
  const msg = raw.toString('latin1');
  const b = /boundary="([^"]+)"/.exec(msg)[1];
  const [, part, sig] = msg.split(`\r\n--${b}\r\n`);
  const p7 = forge.asn1.fromDer(Buffer.from(sig.split('\r\n\r\n')[1].split(`\r\n--${b}`)[0], 'base64').toString('binary'));
  const signed = p7.value[1].value[0].value;
  const certDer = Buffer.from(forge.asn1.toDer(signed[3].value[0]).getBytes(), 'binary');
  const signer = signed.at(-1).value[0].value;
  const attributes = Buffer.from(forge.asn1.toDer(signer[3]).getBytes(), 'binary');
  attributes[0] = 0x31;
  const digest = crypto.createHash('sha256').update(Buffer.from(part, 'latin1')).digest();
  const x = new crypto.X509Certificate(certDer);
  return { part, certs: signed[3].value.length, subject: x.subject, valid: attributes.includes(digest) && crypto.verify('sha256', attributes, x.publicKey, Buffer.from(signer[5].value, 'binary')) };
}
// DKIM, relaxed/relaxed (RFC 6376)
function checkDkim(raw, dnsValue) {
  const msg = raw.toString('latin1'), cut = msg.indexOf('\r\n\r\n');
  const headers = msg.slice(0, cut).split(/\r\n(?![ \t])/);
  const relaxed = h => { const i = h.indexOf(':'); return `${h.slice(0, i).toLowerCase().trim()}:${h.slice(i + 1).replace(/\r\n/g, '').replace(/[ \t]+/g, ' ').trim()}`; };
  const own = headers.find(h => /^dkim-signature:/i.test(h));
  if (!own) return { valid: false };
  const tags = Object.fromEntries(own.slice(own.indexOf(':') + 1).replace(/\s+/g, '').split(';').filter(Boolean).map(t => [t.slice(0, t.indexOf('=')), t.slice(t.indexOf('=') + 1)]));
  const body = msg.slice(cut + 4).replace(/[ \t]+(?=\r\n)/g, '').replace(/[ \t]+/g, ' ').replace(/(\r\n)*$/, '\r\n');
  const bh = crypto.createHash('sha256').update(Buffer.from(body, 'latin1')).digest('base64');
  const used = [...headers];
  const list = tags.h.split(':').map(n => { const i = used.findLastIndex(h => h.toLowerCase().startsWith(`${n.toLowerCase()}:`)); return i < 0 ? null : relaxed(used.splice(i, 1)[0]); }).filter(Boolean);
  const data = [...list, relaxed(own.replace(/([;\s]b=)[^;]+/, '$1'))].join('\r\n');
  const key = crypto.createPublicKey({ key: Buffer.from(/p=([^;]+)/.exec(dnsValue)[1], 'base64'), format: 'der', type: 'spki' });
  return { tags, valid: tags.bh === bh && crypto.verify('sha256', Buffer.from(data, 'latin1'), key, Buffer.from(tags.b, 'base64')) };
}

module.exports.testSigning = async function testSigning({ check, req, app, db, sessions }) {
  const P = 'signature e-mail v12.4: ';
  const S = app('./utils/emailSigning'), outbox = app('./utils/emailOutbox');
  const real = require('nodemailer').createTransport({ streamTransport: true, buffer: true, newline: 'windows', disableFileAccess: true, disableUrlAccess: true });
  const [before] = await db('SELECT address FROM email_settings WHERE id = 1');
  const lastOut = Number((await db('SELECT COALESCE(MAX(id), 0) AS n FROM email_outbox'))[0].n);
  const FROM = 'support@signe.test', dns = new Map(), txt = S.resolver.txt;
  S.resolver.txt = async name => { const v = dns.get(name); if (v instanceof Error) throw v; if (!v) throw Object.assign(new Error('x'), { code: 'ENOTFOUND' }); return [v.match(/.{1,200}/g)]; };
  const send = async (from = FROM) => {
    let info = null;
    const msg = { from: { name: 'Support é', address: from }, to: 'lina@client.test', bcc: 'chef@client.test', subject: '[#1-x] Été', text: 'Bonjour é  \n.point\nFin', html: '<p>Bonjour é</p>', messageId: `<sig.${Math.random()}@signe.test>`, attachments: [{ filename: 'a.bin', content: crypto.randomBytes(5000) }], headers: { 'X-Loop': from } };
    const r = await outbox.send(db, msg, { transportOf: async () => ({ sendMail: async m => { info = await real.sendMail(m); return info; } }) });
    return { r, msg, info, raw: info?.message };
  };
  const post = (path, body, sid = sessions.F) => req('POST', `/api/email/signing${path}`, { sid, body });
  let r;
  try {
    await db('INSERT INTO email_settings (id, address) VALUES (1, ?) ON DUPLICATE KEY UPDATE address = VALUES(address)', [FROM]);
    await db("INSERT INTO email_addresses (address, reply_from) VALUES ('factures@signe.test', 1), ('alias@autre.test', 0)");
    r = await req('GET', '/api/email/signing', { sid: sessions.F });
    const rS = await req('GET', '/api/email/signing', { sid: sessions.S1 });
    check(P + 'les adresses d envoi et leur domaine, aux fondateurs seulement', r.status === 200 && r.body.domains.map(d => d.domain).join() === 'signe.test' && r.body.addresses.map(a => a.address).join() === `${FROM},factures@signe.test` && rS.status === 403, JSON.stringify([r.body, rS.status]));
    let m = await send();
    check(P + 'rien de réglé : le message part comme avant', m.r.sent && !/dkim-signature|multipart\/signed/i.test(m.raw.toString('latin1')), m.raw?.toString('latin1').slice(0, 200));

    // ── DKIM ──
    const other = await post('/dkim', { domain: 'autre.test' });
    r = await post('/dkim', { domain: 'signe.test' });
    const twice = await post('/dkim', { domain: 'signe.test' });
    const k1 = r.body.domains[0].keys[0];
    const [row] = await db("SELECT private_key FROM email_signing WHERE kind = 'dkim'");
    check(P + 'DKIM : clé créée pour un domaine d envoi, une à la fois, privée chiffrée et jamais renvoyée', other.status === 400 && r.status === 200 && twice.status === 409 && k1.active === false && /^v=DKIM1; k=rsa; p=\S+$/.test(k1.record.value) && /^enc:/.test(row.private_key) && !JSON.stringify(r.body).includes('PRIVATE'), JSON.stringify([other.status, twice.status, r.body]));
    m = await send();
    const early = await post(`/dkim/${k1.id}/activate`);
    dns.set(k1.record.name, Object.assign(new Error('x'), { code: 'ESERVFAIL' }));
    const mute = await post(`/dkim/${k1.id}/activate`);
    check(P + 'DKIM : pas de signature avant que la clé soit dans le DNS', !/dkim-signature/i.test(m.raw.toString('latin1')) && early.status === 409 && mute.status === 502, [early.status, mute.status].join());
    dns.set(k1.record.name, k1.record.value);
    r = await post(`/dkim/${k1.id}/activate`);
    m = await send();
    let d = checkDkim(m.raw, k1.record.value);
    check(P + 'DKIM : signature valable, au nom du domaine', r.status === 200 && d.valid && d.tags.d === 'signe.test' && `${d.tags.s}._domainkey.signe.test` === k1.record.name, JSON.stringify(d.tags));
    check(P + 'DKIM : un message modifié n est plus valable', !checkDkim(Buffer.from(m.raw.toString('latin1').replace(/\r\n\r\n/, '\r\n\r\nx'), 'latin1'), k1.record.value).valid, '');
    m = await send('quelqu.un@ailleurs.test');
    check(P + 'DKIM : un autre domaine n est pas signé', !/dkim-signature/i.test(m.raw.toString('latin1')), '');
    r = await post('/dkim', { domain: 'signe.test' });
    const k2 = r.body.domains[0].keys.find(k => k.id !== k1.id);
    m = await send();
    const during = checkDkim(m.raw, k1.record.value).valid;
    dns.set(k2.record.name, k2.record.value);
    r = await post(`/dkim/${k2.id}/activate`);
    m = await send();
    check(P + 'DKIM : changer de clé sans trou, l ancienne signe jusqu à la nouvelle', during && checkDkim(m.raw, k2.record.value).valid && r.body.domains[0].keys.length === 1, during);

    // ── S/MIME ──
    const good = p12For(FROM);
    const bad = [{ address: FROM, file: good, password: 'faux' }, { address: FROM, file: 'pas un fichier', password: '' }, { address: 'inconnu@signe.test', file: good, password: 'essai' }, { address: 'factures@signe.test', file: good, password: 'essai' },
      { address: FROM, file: p12For(FROM, { days: -5 }), password: 'essai' }, { address: FROM, file: p12For(FROM, { usage: 'serverAuth' }), password: 'essai' }, { address: FROM, file: p12For(FROM, { bits: 1024 }), password: 'essai' }];
    const refused = [];
    for (const b of bad) refused.push(await post('/smime', b));
    check(P + 'S/MIME : mot de passe faux, autre adresse, expiré, autre usage, clé courte → refusés, avec la raison', refused.every(x => x.status === 400) && new Set(refused.map(x => x.body.error)).size >= 6, JSON.stringify(refused.map(x => x.body)));
    r = await post('/smime', { address: FROM.toUpperCase(), file: good, password: 'essai' });
    const [sm] = await db("SELECT private_key, certificate FROM email_signing WHERE kind = 'smime'");
    check(P + 'S/MIME : certificat gardé sans sa racine, clé chiffrée', r.status === 200 && r.body.addresses[0].certificate?.name === 'Support essai' && r.body.addresses[0].certificate.issuer === 'AC essai' && /^enc:/.test(sm.private_key) && sm.certificate.split('BEGIN').length === 2, JSON.stringify(r.body.addresses));
    m = await send();
    const s = checkSmime(m.raw), head = m.raw.toString('latin1').split('\r\n\r\n')[0];
    check(P + 'S/MIME : signature valable, avec le DKIM par-dessus', s.valid && s.certs === 1 && /Support essai/.test(s.subject) && checkDkim(m.raw, k2.record.value).valid, JSON.stringify([s.valid, s.certs]));
    check(P + 'S/MIME : mêmes destinataires, même Message-ID, copie cachée non écrite', m.info.envelope.to.join() === 'lina@client.test,chef@client.test' && m.info.envelope.from === FROM && head.includes(m.msg.messageId) && /X-Loop/i.test(head) && !/chef@/.test(m.raw.toString('latin1')) && head.match(/^MIME-Version/gim).length === 1, head);
    const parsed = await require('mailparser').simpleParser(m.raw);
    check(P + 'S/MIME : le message se lit comme avant (texte, HTML, pièce jointe)', parsed.subject === '[#1-x] Été' && parsed.text.startsWith('Bonjour é') && /Bonjour é/.test(parsed.html) && parsed.attachments.some(a => a.filename === 'a.bin' && a.content.equals(m.msg.attachments[0].content)), JSON.stringify([parsed.subject, parsed.text, parsed.attachments.map(a => a.filename)]));
    check(P + 'S/MIME : une autre adresse d envoi n est pas signée', !/multipart\/signed/.test((await send('factures@signe.test')).raw.toString('latin1')), '');

    // A refused server: kept unsigned, signed when it leaves
    const q = await outbox.send(db, { ...m.msg, messageId: '<sig.attente@signe.test>' }, { transportOf: async () => { throw new Error('ECONNREFUSED'); } });
    const [kept] = await db('SELECT id, attempts, payload FROM email_outbox WHERE id = ?', [q.id]);
    check(P + 'message en attente : gardé sans clé ni signature', q.queued && !/PRIVATE KEY|privateKey|pkcs7/.test(kept.payload), String(kept.payload).slice(0, 200));

    // ── The daily check and the diagnostic ──
    const soon = (days, w = null) => db("UPDATE email_signing SET expires_at = NOW() + INTERVAL ? DAY, warned = ? WHERE kind = 'smime'", [days, w]);
    await soon(20);
    const told = [await S.check(db, 'g'), await S.check(db, 'g')];
    await soon(5, 30);
    told.push(await S.check(db, 'g'));
    dns.delete(k2.record.name);
    told.push(await S.check(db, 'g'), await S.check(db, 'g'));
    check(P + 'chaque jour : certificat bientôt expiré et clé retirée du DNS, dits une fois chacun', told.join() === '1,0,1,1,0', told.join());
    await soon(-1);
    m = await send();
    const diag = (await req('GET', '/api/email/diagnostics', { sid: sessions.F })).body.checks.map(c => c.label).join('|');
    check(P + 'certificat expiré : le message part sans signature, le diagnostic le dit', m.r.sent && !/multipart\/signed/.test(m.raw.toString('latin1')) && /S\/MIME expiré/.test(diag) && /DKIM absente/.test(diag), diag);
    await db("UPDATE email_signing SET private_key = 'enc:illisible', expires_at = NOW() + INTERVAL 90 DAY WHERE kind = 'smime'");
    m = await send();
    check(P + 'clé illisible : la réponse part quand même', m.r.sent && !/multipart\/signed/.test(m.raw.toString('latin1')), JSON.stringify(m.r));

    const ids = (await db('SELECT id FROM email_signing')).map(x => x.id);
    for (const id of ids) r = await req('DELETE', `/api/email/signing/${id}`, { sid: sessions.F });
    const gone = await req('DELETE', `/api/email/signing/${ids[0]}`, { sid: sessions.F });
    const journal = JSON.stringify(await db("SELECT details FROM audit_log WHERE action = 'email_signing'"));
    check(P + 'retirées ; chaque changement au journal, sans clé', r.status === 200 && gone.status === 404 && /dkim_key/.test(journal) && /dkim_on/.test(journal) && /smime_certificate/.test(journal) && /smime_removed/.test(journal) && !/PRIVATE|enc:/.test(journal), journal.slice(0, 300));
  } finally {
    S.resolver.txt = txt;
    await db('DELETE FROM email_signing');
    await db("DELETE FROM email_addresses WHERE address IN ('factures@signe.test', 'alias@autre.test')");
    await db('DELETE FROM email_outbox WHERE id > ?', [lastOut]);
    await db('UPDATE email_settings SET address = ? WHERE id = 1', [before?.address || null]);
  }
};

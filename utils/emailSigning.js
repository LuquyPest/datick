// Signature of the e-mails a space sends to its requesters (v12.4), set by its founders in Réglages →
// Tickets par e-mail. Two independent ones, both off until something is set:
//   DKIM   — one key per sending domain, made here: the public half goes in the DNS of the domain, and
//            the signature starts once it is found there. For a mail server that does not sign by itself.
//   S/MIME — the certificate (.p12) of a sending address, bought or issued by the organisation: the
//            recipient's software shows who signed, and that nothing was changed on the way.
// The private keys are sealed (utils/secretBox.js) and never sent back. A signature that cannot be made
// (certificate over, unreadable key) never holds a reply: it leaves without it, and the settings say so.
const crypto = require('crypto');
const path = require('path');
const { Worker } = require('worker_threads');
const { seal, open } = require('./secretBox');

const DAY = 864e5;
const THRESHOLDS = [30, 7, 0]; // days before the end of a certificate: the founders are told once each
const MAX_P12 = 60 * 1024;
const fail = (error, status = 400) => ({ error, status });
const domainOf = address => String(address || '').toLowerCase().split('@')[1] || '';
const addressOf = from => String(from?.address || from || '').toLowerCase();
const resolver = { txt: name => require('dns').promises.resolveTxt(name) };

// The addresses the space sends from: the main one, and those with « Répondre depuis cette adresse »
async function senders(db) {
  const E = require('./emailTickets');
  const main = (await E.emailSettings(db)).address;
  return [...new Set([main, ...(await E.listAddresses(db)).filter(a => a.reply_from).map(a => a.address)].filter(Boolean).map(a => a.toLowerCase()))];
}
const rowsOf = db => db('SELECT id, kind, scope, selector, public_key, certificate, active, expires_at, checked_at, dns_ok FROM email_signing ORDER BY kind, scope, id');
const record = r => ({ name: `${r.selector}._domainkey.${r.scope}`, value: `v=DKIM1; k=rsa; p=${r.public_key}` });
const nameOf = (x509, part) => { const s = String(x509[part] || ''); return (/^CN=(.+)$/m.exec(s) || /^O=(.+)$/m.exec(s))?.[1] || s.split('\n')[0] || ''; };

async function view(db) {
  const rows = await rowsOf(db), addresses = await senders(db);
  const dkim = r => ({ id: r.id, active: !!r.active, checkedAt: r.checked_at, dnsOk: r.dns_ok == null ? null : !!r.dns_ok, record: record(r) });
  const smime = r => {
    const c = new crypto.X509Certificate(r.certificate.split(/(?=-----BEGIN)/)[0]);
    return { id: r.id, name: nameOf(c, 'subject'), issuer: nameOf(c, 'issuer'), expiresAt: r.expires_at, expired: new Date(r.expires_at) <= new Date() };
  };
  const domains = [...new Set([...addresses.map(domainOf), ...rows.filter(r => r.kind === 'dkim').map(r => r.scope)])];
  const people = [...new Set([...addresses, ...rows.filter(r => r.kind === 'smime').map(r => r.scope)])];
  return {
    domains: domains.map(d => ({ domain: d, used: addresses.some(a => domainOf(a) === d), keys: rows.filter(r => r.kind === 'dkim' && r.scope === d).map(dkim) })),
    addresses: people.map(a => ({ address: a, used: addresses.includes(a), certificate: rows.filter(r => r.kind === 'smime' && r.scope === a).map(smime)[0] || null })),
  };
}

// ── DKIM ──
// A new key next to the one in use, if any: that one goes on signing until the new one is in the DNS
async function createKey(db, domain) {
  if (!(await senders(db)).some(a => domainOf(a) === domain)) return fail('Ce domaine n\'est pas celui d\'une adresse d\'envoi');
  if ((await db("SELECT 1 FROM email_signing WHERE kind = 'dkim' AND scope = ? AND active = 0", [domain])).length) return fail('Une clé attend déjà d\'être publiée pour ce domaine', 409);
  const { publicKey, privateKey } = await require('util').promisify(crypto.generateKeyPair)('rsa', { modulusLength: 2048 });
  const selector = `datick${new Date().toISOString().slice(2, 7).replace('-', '')}${crypto.randomBytes(2).toString('hex')}`;
  await db("INSERT INTO email_signing (kind, scope, selector, private_key, public_key) VALUES ('dkim', ?, ?, ?, ?)",
    [domain, selector, seal(privateKey.export({ type: 'pkcs8', format: 'pem' })), publicKey.export({ type: 'spki', format: 'der' }).toString('base64')]);
  return { ok: true, selector };
}
// Is the public key in the DNS of the domain? → true, false, or null when the DNS did not answer
async function published(row) {
  try {
    const found = (await resolver.txt(record(row).name)).map(parts => parts.join('').replace(/\s+/g, ''));
    return found.some(t => t.split(';').includes(`p=${row.public_key}`));
  } catch (err) { return ['ENOTFOUND', 'ENODATA'].includes(err.code) ? false : null; }
}
async function activate(db, id) {
  const row = (await rowsOf(db)).find(r => r.id === id && r.kind === 'dkim');
  if (!row) return fail('Clé introuvable', 404);
  const ok = await published(row);
  if (ok === null) return fail('Le DNS n\'a pas répondu : réessaie plus tard', 502);
  if (!ok) return fail('L\'enregistrement n\'est pas encore visible dans le DNS. Il faut parfois quelques heures.', 409);
  await db('UPDATE email_signing SET active = 1, dns_ok = 1, checked_at = NOW() WHERE id = ?', [id]);
  await db("DELETE FROM email_signing WHERE kind = 'dkim' AND scope = ? AND id <> ?", [row.scope, id]);
  return { ok: true, domain: row.scope };
}

// ── S/MIME ──
const openP12 = (file, password) => new Promise(resolve => {
  const w = new Worker(path.join(__dirname, 'pkcs12Worker.js'), { workerData: { file, password }, resourceLimits: { maxOldGenerationSizeMb: 128 } });
  const done = r => { clearTimeout(timer); resolve(r); w.terminate(); };
  const timer = setTimeout(() => done({ error: 'timeout' }), 10000);
  w.once('message', done); w.once('error', () => done({ error: 'worker' }));
});
const emailsOf = c => [...String(c.subjectAltName || '').matchAll(/(?:^|, )email:([^,\s"]+)/g), ...String(c.subject || '').matchAll(/^emailAddress=(.+)$/gm)].map(m => m[1].toLowerCase());

async function importCertificate(db, { address, file, password } = {}) {
  address = String(address || '').toLowerCase();
  if (!(await senders(db)).includes(address)) return fail('Cette adresse n\'est pas une adresse d\'envoi');
  const data = Buffer.from(typeof file === 'string' ? file : '', 'base64');
  if (!data.length || data.length > MAX_P12) return fail('Fichier .p12 ou .pfx attendu, 60 Ko au plus');
  const r = await openP12(data, typeof password === 'string' ? password.slice(0, 200) : '');
  if (r.error) return fail('Fichier illisible, ou mot de passe faux');
  let key = null, certs = [];
  try {
    certs = r.certs.map(d => new crypto.X509Certificate(Buffer.from(d)));
    const keys = r.keys.map(d => crypto.createPrivateKey({ key: Buffer.from(d), format: 'der', type: 'pkcs8' }));
    for (const k of keys) { const own = certs.find(c => c.checkPrivateKey(k)); if (own) { key = k; certs = [own, ...certs.filter(c => c !== own)]; break; } }
  } catch { return fail('Clé ou certificat non pris en charge'); }
  if (!key) return fail('Le fichier ne contient pas de certificat avec sa clé privée');
  if (key.asymmetricKeyType !== 'rsa' && !(key.asymmetricKeyType === 'ec' && ['prime256v1', 'secp384r1', 'secp521r1'].includes(key.asymmetricKeyDetails.namedCurve))) return fail('Clé ou certificat non pris en charge');
  if (key.asymmetricKeyType === 'rsa' && key.asymmetricKeyDetails.modulusLength < 2048) return fail('Clé trop courte : 2048 bits au moins');
  const [own] = certs;
  if (!emailsOf(own).includes(address)) return fail(`Ce certificat n'est pas fait pour ${address}`);
  if (own.keyUsage?.length && !own.keyUsage.includes('1.3.6.1.5.5.7.3.4') && !own.keyUsage.includes('2.5.29.37.0')) return fail('Ce certificat ne sert pas à signer des e-mails');
  const now = Date.now(), ends = new Date(own.validTo);
  if (ends.getTime() <= now || new Date(own.validFrom).getTime() > now + DAY) return fail('Ce certificat n\'est pas valable aujourd\'hui');
  // The chain, without the root: the recipient has it, or does not trust it
  const chain = [own, ...certs.slice(1).filter(c => c.subject !== c.issuer).slice(0, 5)].map(c => c.toString()).join('');
  await db("DELETE FROM email_signing WHERE kind = 'smime' AND scope = ?", [address]);
  await db("INSERT INTO email_signing (kind, scope, selector, private_key, certificate, active, expires_at) VALUES ('smime', ?, '', ?, ?, 1, ?)",
    [address, seal(key.export({ type: 'pkcs8', format: 'pem' })), chain, ends]);
  return { ok: true, address, expiresAt: ends };
}

async function remove(db, id) {
  const [row] = await db('SELECT kind, scope FROM email_signing WHERE id = ?', [id]);
  if (!row) return fail('Clé introuvable', 404);
  await db('DELETE FROM email_signing WHERE id = ?', [id]);
  return { ok: true, kind: row.kind, scope: row.scope };
}

// ── Sending (utils/emailOutbox.js): the message given to nodemailer, with its signatures ──
async function sign(db, msg) {
  const address = addressOf(msg.from);
  const rows = await db("SELECT kind, scope, selector, private_key, certificate FROM email_signing WHERE active = 1 AND ((kind = 'dkim' AND scope = ?) OR (kind = 'smime' AND scope = ? AND expires_at > NOW()))", [domainOf(address), address]).catch(() => []);
  let out = msg;
  const smime = rows.find(r => r.kind === 'smime'), dkim = rows.find(r => r.kind === 'dkim');
  if (smime) {
    try {
      const MailComposer = require('nodemailer/lib/mail-composer');
      // Quoted-printable: nothing on the way has a reason to touch the text that is signed
      const node = new MailComposer({ ...msg, textEncoding: 'quoted-printable', disableFileAccess: true, disableUrlAccess: true }).compile();
      const certs = smime.certificate.split(/(?=-----BEGIN)/).filter(Boolean).map(pem => new crypto.X509Certificate(pem).raw);
      out = { envelope: node.getEnvelope(), messageId: msg.messageId, raw: require('./smimeSign').signMessage(await node.build(), crypto.createPrivateKey(open(smime.private_key)), certs) };
    } catch (err) { console.error('S/MIME:', address, err.message); out = msg; }
  }
  if (dkim) {
    try { out = { ...out, dkim: { domainName: dkim.scope, keySelector: dkim.selector, privateKey: open(dkim.private_key) } }; } catch (err) { console.error('DKIM:', dkim.scope, err.message); }
  }
  return out;
}

// ── What needs attention (diagnostic of the e-mails), and the daily check ──
async function problems(db) {
  const rows = await rowsOf(db).catch(() => []);
  const out = [];
  for (const r of rows.filter(x => x.active)) {
    if (r.kind === 'dkim' && r.dns_ok != null && !r.dns_ok) out.push({ key: `dkim-${r.id}`, level: 'bad', label: 'Clé DKIM absente du DNS : les messages risquent d\'être pris pour du courrier indésirable', detail: record(r).name });
    if (r.kind === 'smime') {
      const days = Math.floor((new Date(r.expires_at) - Date.now()) / DAY);
      if (days < 0) out.push({ key: `smime-${r.id}`, level: 'bad', label: 'Certificat S/MIME expiré : les messages partent sans signature', detail: r.scope });
      else if (days <= THRESHOLDS[0]) out.push({ key: `smime-${r.id}`, level: 'warn', label: 'Certificat S/MIME bientôt expiré', detail: r.scope, at: r.expires_at });
    }
  }
  return out;
}
async function check(db, guildId) {
  let told = 0;
  const tell = async (title, body) => {
    const founders = await db("SELECT user_id FROM dashboard_users WHERE role = 'fondateur'").catch(() => []);
    for (const f of founders) require('./sse').sendToUser(guildId, String(f.user_id), 'followed', { ticketId: null, kind: 'email', title, body });
    told++;
  };
  for (const r of (await db('SELECT * FROM email_signing WHERE active = 1').catch(() => []))) {
    if (r.kind === 'dkim') {
      const ok = await published(r);
      if (ok === null) continue; // no answer is not an absence
      await db('UPDATE email_signing SET dns_ok = ?, checked_at = NOW() WHERE id = ?', [ok ? 1 : 0, r.id]);
      if (!ok && Number(r.dns_ok) === 1) await tell(`DKIM : ${r.scope}`, 'La clé n\'est plus dans le DNS');
    } else {
      const days = Math.floor((new Date(r.expires_at) - Date.now()) / DAY);
      const step = THRESHOLDS.filter(t => days <= t).sort((a, b) => a - b)[0];
      if (step === undefined || (r.warned != null && Number(r.warned) <= step)) continue;
      await db('UPDATE email_signing SET warned = ? WHERE id = ?', [step, r.id]);
      await tell(`S/MIME : ${r.scope}`, days < 0 ? 'Certificat expiré : les messages partent sans signature' : `Le certificat expire dans ${days} jour(s)`);
    }
  }
  return told;
}
async function runCheck() {
  for (const { guild_id: guildId } of await require('./guildScan').getActiveGuilds()) {
    await check(require('./tenantDb').getTenantDb(guildId), guildId).catch(err => console.error('email-signing', guildId, err.message));
  }
}

module.exports = { view, createKey, activate, importCertificate, remove, sign, problems, check, runCheck, resolver };

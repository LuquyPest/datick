// SFTP destination of the scheduled backups (v9, conception/v9.md §3.3), with ssh2. The server's
// host key must match the fingerprint the founder gave (« SHA256:… », as ssh-keygen -l prints it):
// without it, nothing is sent.
const crypto = require('crypto');
const path = require('path').posix;

const fingerprintOf = key => `SHA256:${crypto.createHash('sha256').update(key).digest('base64').replace(/=+$/, '')}`;
const normalise = f => String(f || '').trim().replace(/=+$/, '');

// t: { host, ip, port, user, password, privateKey, fingerprint }
function connect(t) {
  const { Client } = require('ssh2');
  return new Promise((resolve, reject) => {
    const conn = new Client();
    let seen = null;
    const done = err => { conn.end(); reject(err); };
    conn.on('ready', () => conn.sftp((err, sftp) => (err ? done(err) : resolve({ conn, sftp }))));
    conn.on('error', err => reject(seen && seen !== normalise(t.fingerprint)
      ? new Error(`SFTP : empreinte du serveur inattendue (${seen}) — rien n'a été envoyé`) : new Error(`SFTP : ${err.message}`)));
    conn.connect({
      host: t.ip || t.host, port: t.port || 22, username: t.user,
      ...(t.privateKey ? { privateKey: t.privateKey } : { password: t.password || '' }),
      readyTimeout: 20000, keepaliveInterval: 10000,
      hostVerifier: key => { seen = fingerprintOf(key); return seen === normalise(t.fingerprint); },
    });
  });
}

const call = (fn, ...args) => new Promise((res, rej) => fn(...args, (err, v) => (err ? rej(err) : res(v))));

async function withSftp(t, fn) {
  const { conn, sftp } = await connect(t);
  try { return await fn(sftp); } finally { conn.end(); }
}

async function putFile(t, name, file) {
  return withSftp(t, async sftp => {
    const target = path.join(t.dir || '.', name);
    await call(sftp.fastPut.bind(sftp), file, target);
    return (await call(sftp.stat.bind(sftp), target)).size;
  });
}

async function putSmall(t, name, body) {
  return withSftp(t, sftp => new Promise((resolve, reject) => {
    const w = sftp.createWriteStream(path.join(t.dir || '.', name));
    w.on('close', resolve).on('error', reject);
    w.end(Buffer.from(body));
  }));
}

async function list(t) {
  return withSftp(t, async sftp => (await call(sftp.readdir.bind(sftp), t.dir || '.')).map(e => e.filename));
}

// Downloads an archive to a file (v11: restoring from the destination), maxBytes at most
async function getFile(t, name, file, maxBytes) {
  return withSftp(t, async sftp => {
    const source = path.join(t.dir || '.', name);
    const { size } = await call(sftp.stat.bind(sftp), source);
    if (size > maxBytes) throw new Error('SFTP : archive trop grosse');
    await call(sftp.fastGet.bind(sftp), source, file);
    return size;
  });
}

async function remove(t, name) {
  return withSftp(t, sftp => call(sftp.unlink.bind(sftp), path.join(t.dir || '.', name)));
}

module.exports = { fingerprintOf, putFile, putSmall, list, remove, getFile };

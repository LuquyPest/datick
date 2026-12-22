// S/MIME signature of an outgoing e-mail (v12.4, utils/emailSigning.js): RFC 8551 « multipart/signed »,
// a detached CMS SignedData (RFC 5652) with SHA-256. Hashing and signing by Node's crypto (RSA, or a
// NIST elliptic curve); only the DER around them is written here.
const crypto = require('crypto');

// ── DER ──
const len = n => (n < 128 ? Buffer.from([n]) : (b => Buffer.concat([Buffer.from([0x80 | b.length]), b]))(Buffer.from(n.toString(16).padStart(n.toString(16).length + (n.toString(16).length % 2), '0'), 'hex')));
const tlv = (tag, ...parts) => { const body = Buffer.concat(parts); return Buffer.concat([Buffer.from([tag]), len(body.length), body]); };
const seq = (...p) => tlv(0x30, ...p);
const set = (...p) => tlv(0x31, ...[...p].sort(Buffer.compare));
const oid = text => {
  const [a, b, ...rest] = text.split('.').map(Number);
  const base128 = n => { const out = [n & 127]; for (n = Math.floor(n / 128); n; n = Math.floor(n / 128)) out.unshift((n & 127) | 128); return out; };
  return tlv(6, Buffer.from([a * 40 + b, ...rest.flatMap(base128)]));
};
const INT1 = Buffer.from([2, 1, 1]), NULL = Buffer.from([5, 0]);
// One element at `at` → { tag, start (of the content), end }
function read(buf, at) {
  let n = buf[at + 1], start = at + 2;
  if (n & 0x80) { const size = n & 0x7f; n = buf.readUIntBE(start, size); start += size; }
  return { tag: buf[at], at, start, end: start + n };
}
// issuer and serial number, as they are written in the certificate
function issuerAndSerial(certDer) {
  const tbs = read(certDer, read(certDer, 0).start);
  let el = read(certDer, tbs.start);
  if (el.tag === 0xa0) el = read(certDer, el.end); // version
  const serial = certDer.subarray(el.at, el.end);
  const issuer = read(certDer, read(certDer, el.end).end); // after the algorithm
  return seq(certDer.subarray(issuer.at, issuer.end), serial);
}
const utcTime = d => { const s = d.toISOString().replace(/[-:T]/g, ''); return d.getUTCFullYear() < 2050 ? tlv(0x17, Buffer.from(`${s.slice(2, 14)}Z`)) : tlv(0x18, Buffer.from(`${s.slice(0, 14)}Z`)); };

// content: Buffer; key: KeyObject; certs: DER, the signer's first → DER of the detached signature
function signCms(content, key, certs, now = new Date()) {
  const SHA256 = seq(oid('2.16.840.1.101.3.4.2.1'));
  const DATA = oid('1.2.840.113549.1.7.1');
  const attributes = [
    seq(oid('1.2.840.113549.1.9.3'), set(DATA)),
    seq(oid('1.2.840.113549.1.9.5'), set(utcTime(now))),
    seq(oid('1.2.840.113549.1.9.4'), set(tlv(4, crypto.createHash('sha256').update(content).digest()))),
  ];
  const signed = set(...attributes);
  const signature = crypto.sign('sha256', signed, key); // ECDSA: DER form, as CMS wants it
  const algorithm = key.asymmetricKeyType === 'ec' ? seq(oid('1.2.840.10045.4.3.2')) : seq(oid('1.2.840.113549.1.1.1'), NULL);
  const implicit = Buffer.from(signed); implicit[0] = 0xa0; // the same bytes, tagged [0] in the message
  const signer = seq(INT1, issuerAndSerial(certs[0]), SHA256, implicit, algorithm, tlv(4, signature));
  return seq(oid('1.2.840.113549.1.7.2'), tlv(0xa0, seq(INT1, set(SHA256), seq(DATA), tlv(0xa0, ...certs), set(signer))));
}

// raw: a complete message → the same one, signed
function signMessage(raw, key, certs) {
  const text = raw.toString('latin1').replace(/\r?\n/g, '\r\n');
  const cut = text.indexOf('\r\n\r\n');
  const inner = [], outer = [];
  for (const h of text.slice(0, cut).split(/\r\n(?![ \t])/)) (/^content-/i.test(h) ? inner : outer).push(h);
  const part = `${inner.join('\r\n')}\r\n\r\n${text.slice(cut + 4)}`;
  const boundary = `----datick-${crypto.randomBytes(16).toString('hex')}`;
  const p7s = signCms(Buffer.from(part, 'latin1'), key, certs).toString('base64').replace(/(.{76})(?=.)/g, '$1\r\n');
  return Buffer.from([
    ...outer, `Content-Type: multipart/signed; protocol="application/pkcs7-signature";\r\n micalg=sha-256; boundary="${boundary}"`, '',
    'This is an S/MIME signed message', '', `--${boundary}`, part, `--${boundary}`,
    'Content-Type: application/pkcs7-signature; name="smime.p7s"', 'Content-Transfer-Encoding: base64',
    'Content-Disposition: attachment; filename="smime.p7s"', '', p7s, '', `--${boundary}--`, '',
  ].join('\r\n'), 'latin1');
}

module.exports = { signCms, signMessage };

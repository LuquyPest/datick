// Opens a PKCS#12 file (.p12, .pfx) in a thread of its own (utils/emailSigning.js, v12.4): its format
// lets the file choose how long the password takes to check, and that must not hold the bot.
// node-forge reads the container only; the key and the certificates go on as DER, to Node's own crypto.
const { parentPort, workerData } = require('worker_threads');
const forge = require('node-forge');

const der = asn1 => Buffer.from(forge.asn1.toDer(asn1).getBytes(), 'binary');
try {
  const p12 = forge.pkcs12.pkcs12FromAsn1(forge.asn1.fromDer(Buffer.from(workerData.file).toString('binary')), false, workerData.password);
  const bags = type => p12.getBags({ bagType: forge.pki.oids[type] })[forge.pki.oids[type]] || [];
  const keys = [...bags('pkcs8ShroudedKeyBag'), ...bags('keyBag')].map(b => der(b.key ? forge.pki.wrapRsaPrivateKey(forge.pki.privateKeyToAsn1(b.key)) : b.asn1));
  const certs = bags('certBag').map(b => der(b.cert ? forge.pki.certificateToAsn1(b.cert) : b.asn1));
  parentPort.postMessage({ keys, certs });
} catch (err) { parentPort.postMessage({ error: String(err.message) }); }

// QR codes of the inventory (v12.4): each element gets a random code, printed on its label. Scanned,
// it opens /q/<space>/<code> (web/routes/assetQr.js): the element for the staff, « report a problem »
// for everyone else. The code is drawn once and kept, so a label already printed goes on working.
const crypto = require('crypto');
const QRCode = require('qrcode');
const { escapeHtml: e } = require('./emailFormat');

const CODE_RE = /^[A-Za-z0-9]{16}$/;
const MAX_LABELS = 200;
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
const newCode = () => Array.from({ length: 16 }, () => ALPHABET[crypto.randomInt(ALPHABET.length)]).join('');

async function codeOf(db, id) {
  const read = async () => (await db('SELECT qr_code FROM assets WHERE id = ?', [id]))[0];
  const row = await read();
  if (!row) return null;
  if (row.qr_code) return row.qr_code;
  // Two labels asked at once: the first code written stays
  await db('UPDATE assets SET qr_code = ? WHERE id = ? AND qr_code IS NULL', [newCode(), id]);
  return (await read())?.qr_code || null;
}
async function byCode(db, code) {
  if (typeof code !== 'string' || !CODE_RE.test(code)) return null;
  const [a] = await db('SELECT a.id, a.name, t.name AS type_name, t.icon AS type_icon FROM assets a JOIN asset_types t ON t.id = a.type_id WHERE BINARY a.qr_code = ?', [code]);
  return a ? { id: a.id, name: a.name, typeName: a.type_name, typeIcon: a.type_icon || '' } : null;
}
// Public address of a label (from the address of the dashboard); null when none is set
function urlOf(guildId, code) {
  const base = require('./memberPortal').portalUrl();
  return base ? new URL(`/q/${guildId}/${code}`, base).toString() : null;
}
const svgOf = url => QRCode.toString(url, { type: 'svg', margin: 1, errorCorrectionLevel: 'M' });

// A sheet of labels to print, without JavaScript: the page that opens it starts the printing
async function sheet(db, guildId, assets, { spaceName, texts, lang }) {
  const labels = [];
  for (const a of assets.slice(0, MAX_LABELS)) {
    const url = urlOf(guildId, await codeOf(db, a.id));
    if (!url) return null;
    labels.push(`<li><div class="qr">${await svgOf(url)}</div><div class="t"><strong>${e(a.name)}</strong><span>${e(a.typeName || '')}</span>${a.serial ? `<span>${e(a.serial)}</span>` : ''}<span class="s">${e(texts.scan)}</span><span class="s">${e(spaceName)} · #${a.id}</span></div></li>`);
  }
  return `<!DOCTYPE html><html lang="${lang}"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${e(texts.labels)}</title><style>
@page{margin:10mm}*{box-sizing:border-box}body{margin:0;padding:10px;background:#fff;color:#000;font:11px/1.35 system-ui,-apple-system,Segoe UI,Roboto,sans-serif}
ul{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(auto-fill,minmax(62mm,1fr));gap:3mm}
li{display:flex;gap:2mm;align-items:center;border:1px dashed #999;border-radius:2mm;padding:2mm;break-inside:avoid}
.qr{width:26mm;flex:none}.qr svg{display:block;width:100%;height:auto}.t{min-width:0;overflow-wrap:anywhere}.t strong{font-size:13px}.t span{display:block}.s{color:#444;font-size:9px}
</style></head><body><ul>${labels.join('')}</ul></body></html>`;
}

module.exports = { CODE_RE, MAX_LABELS, codeOf, byCode, urlOf, sheet };

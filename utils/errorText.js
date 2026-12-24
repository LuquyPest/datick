// What an error may say (v21.5). An error message can carry what was being handled when it happened: a
// key, an address, the text somebody wrote. It is cleaned when it is written (utils/errorLog.js) and
// again when it is read, for the rows written before. Also: what makes two errors the same one.
const crypto = require('crypto');
const HIDDEN = '•••';
const SECRET = '(?:pass(?:word|wd|phrase)?|pwd|secret|token|authorization|api[_-]?key|private[_-]?key|cookie|session(?:id)?|signature|credentials?|otp|totp)';
const WRITTEN = '(?:content|body|text|subject|reply|note|notes|html|description|comment|question|answer|transcript|title|name|username|display_?name|phone|address)';

const RULES = [
  [/-----BEGIN [A-Z ]+-----[\s\S]*?(?:-----END [A-Z ]+-----|$)/g, HIDDEN],
  // What a JSON reader or a database quotes back is the data itself
  [/(Unexpected (?:token|end|non-whitespace)[^,\n]*,\s*)(?:\.\.\.)?"[\s\S]*?"(?:\.\.\.)?(\s+is not valid JSON)/g, `$1"${HIDDEN}"$2`],
  [/(Duplicate entry )'[\s\S]*?'( for key)/g, `$1'${HIDDEN}'$2`],
  [/((?:near|value:?|entry|string|date) )'[\s\S]*?'(?= at line| for (?:column|key|function)|$|\n)/gi, `$1'${HIDDEN}'`],
  // "content":"…", content: '…'
  [new RegExp(`((["']?)\\b[\\w-]*${SECRET}[\\w-]*\\2\\s*[:=]\\s*)("(?:[^"\\\\]|\\\\.)*"?|'(?:[^'\\\\]|\\\\.)*'?)`, 'gi'), `$1"${HIDDEN}"`],
  [new RegExp(`((["'])${WRITTEN}\\2\\s*:\\s*)("(?:[^"\\\\]|\\\\.)*"?|'(?:[^'\\\\]|\\\\.)*'?)`, 'gi'), `$1"${HIDDEN}"`],
  [new RegExp(`\\b${WRITTEN}(\\s*[:=]\\s*)("(?:[^"\\\\]|\\\\.)*"|'(?:[^'\\\\]|\\\\.)*')`, 'gi'), m => `${m.split(/[:=]/)[0]}: "${HIDDEN}"`],
  [/\b(Bearer|Basic|Bot)\s+[\w.~+/=-]{8,}/gi, `$1 ${HIDDEN}`],
  [new RegExp(`(\\b[\\w-]*${SECRET}[\\w-]*\\s*[:=]\\s*)(?!["'])[^\\s"',;&}\\])]+`, 'gi'), `$1${HIDDEN}`],
  // Addresses: who signs in, what comes after « ? », the tail of a webhook
  [/(\b[a-z][a-z0-9+.-]*:\/\/)[^\s/@]+@/gi, `$1${HIDDEN}@`],
  [/(\/webhooks\/\d+\/)[\w-]+/gi, `$1${HIDDEN}`],
  [/(\bhttps?:\/\/[^\s?"'<>)]+)\?[^\s"'<>)]*/gi, `$1?${HIDDEN}`],
  [/[\w.+-]+@([\w-]+(?:\.[\w-]+)+)/g, `${HIDDEN}@$1`],
  [/\beyJ[\w-]+\.[\w-]+(?:\.[\w-]*)?/g, HIDDEN],
  // A long run of letters and digits: a key, whatever its name
  [/(?<![\w/.-])(?=[\w-]*\d)(?=[\w-]*[A-Za-z])[A-Za-z0-9_-]{32,}(?![\w/-])/g, HIDDEN],
];
const clean = (v, max = 5000) => {
  let s = String(v ?? '').slice(0, max * 2);
  for (const [re, to] of RULES) s = s.replace(re, to);
  return s.slice(0, max);
};

// The same error, whatever the ticket, the person or the time in it: 40 hexadecimal characters
const shape = s => clean(s, 2000).split('\n')[0]
  .replace(/\b[0-9a-f]{8}-[0-9a-f-]{27}\b/gi, '#').replace(/\b0x[0-9a-f]+\b/gi, '#').replace(/\b(?=[a-f]*\d)[0-9a-f]{8,}\b/gi, '#')
  .replace(/(→ |status(?: code)? |HTTP )?\d+(?:[.,]\d+)*/gi, (m, kind) => (kind ? m : '#')) // an answer 502 is not an answer 500
  .replace(/\s+/g, ' ').trim().toLowerCase();
const fingerprint = (context, message) => crypto.createHash('sha1').update(`${shape(context)}\n${shape(message)}`).digest('hex');

module.exports = { clean, fingerprint, HIDDEN };

// Secrets written in a message (v12, ROADMAP 4.10): passwords, keys, card numbers. Pure functions, no
// database. Two ways to recognise one: a shape nothing else has (key of a known service, private key,
// card number with its check digit), or a word that announces it (« mot de passe : Azerty12! »), and
// then only when the value looks like a password: a common word after « password: » is left alone.
// Every pattern is bounded, so a hostile message cannot make it slow.

// Same in every language, and never taken for a secret itself
const MASK = '[🔒 ••••••]';
const TYPES = ['password', 'pin', 'key', 'private_key', 'card'];
const MAX_FOUND = 20;

// [type, pattern, group holding the secret (0: the whole match)]
const SHAPES = [
  ['private_key', /-----BEGIN (?:[A-Z0-9]{1,12} ){0,3}PRIVATE KEY(?: BLOCK)?-----[\s\S]{1,12000}?(?:-----END (?:[A-Z0-9]{1,12} ){0,3}PRIVATE KEY(?: BLOCK)?-----|$)/g, 0],
  ['key', /\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/g, 0], // AWS
  ['key', /\b(?:gh[pousr]_[A-Za-z0-9]{36,80}|github_pat_[A-Za-z0-9_]{40,100})/g, 0], // GitHub
  ['key', /\bglpat-[A-Za-z0-9_-]{20,60}/g, 0], // GitLab
  ['key', /\bxox[abeoprs]-[A-Za-z0-9-]{10,200}/g, 0], // Slack
  ['key', /https:\/\/hooks\.slack\.com\/services\/[A-Za-z0-9/]{20,120}/g, 0],
  ['key', /\b(?:sk|rk)_live_[A-Za-z0-9]{16,120}/g, 0], // Stripe
  ['key', /\bwhsec_[A-Za-z0-9+/=]{24,100}/g, 0],
  ['key', /\bsk-(?:ant-|proj-|svcacct-)?[A-Za-z0-9_-]{32,200}/g, 0], // AI services
  ['key', /\bAIza[A-Za-z0-9_-]{35}/g, 0], // Google
  ['key', /\bnpm_[A-Za-z0-9]{36}\b/g, 0],
  ['key', /\bSG\.[A-Za-z0-9_-]{16,32}\.[A-Za-z0-9_-]{32,64}/g, 0], // SendGrid
  ['key', /\b[MNO][A-Za-z0-9_-]{23,28}\.[A-Za-z0-9_-]{6}\.[A-Za-z0-9_-]{27,45}/g, 0], // Discord bot
  ['key', /https:\/\/(?:\w{1,10}\.)?discord(?:app)?\.com\/api\/(?:v\d{1,2}\/)?webhooks\/\d{17,20}\/[A-Za-z0-9_-]{60,100}/g, 0],
  ['key', /\beyJ[A-Za-z0-9_-]{10,2000}\.eyJ[A-Za-z0-9_-]{10,4000}\.[A-Za-z0-9_-]{10,1000}/g, 0], // JSON web token
  ['password', /\b[a-z][a-z0-9+.-]{1,20}:\/\/[^\s/:@]{1,100}:([^\s/@]{3,200})@/gi, 1], // scheme://user:password@host
];

// Words announcing a secret, in the six languages of Datick
const PASSWORD_WORDS = 'mots? de passes?|mdp|pass ?words?|passwd|passphrase|pwd|contraseñas?|contrasenas?|clave de acceso|passwor[dt]e?s?|passwörter|kennwort|kennwörter|parola d[’\']ordine|palavras?[ -]passe|senhas?';
const KEY_WORDS = 'cl[ée]s? (?:api|secr[èe]te)s?|api[ _-]?keys?|secret[ _-]?keys?|client[ _-]?secret|access[ _-]?token|auth[ _-]?token|jetons? d[’\']acc[èe]s|clave (?:api|secreta)|api[ _-]?schlüssel|chiave (?:api|segreta)|chave (?:api|secreta)';
const PIN_WORDS = 'codes? pin|pin codes?|pin|codice pin|código pin|pin[ -]nummer';
// « mot de passe du compte est : », « password is », « = »
const LINK = '(?:[^\\S\\n]{1,3}[\\p{L}]{1,12}){0,3}[^\\S\\n]{0,3}(?:(?:\\*\\*|__)?[^\\S\\n]{0,2}[:=：](?:\\*\\*(?=\\s)|__)?|\\b(?:est|is|ist|es)\\b[^\\S\\n]{0,3}:?|è|é)\\s{0,4}';
const announced = (words, value) => new RegExp(`(?<![\\p{L}\\p{N}_])(?:${words})(?![\\p{L}\\p{N}])${LINK}(${value})`, 'giu');
const ANNOUNCED = [
  ['password', announced(PASSWORD_WORDS, '[^\\s]{4,200}')],
  ['key', announced(KEY_WORDS, '[^\\s]{12,400}')],
  ['pin', announced(PIN_WORDS, '\\d{4,8}(?![\\d.,/-])')],
];

// Marks around the value: `x`, « x », "x", **x**, (x)
const OPEN = /^(?:[`"'«“‘([]|\*\*|\|\|)+\s*/;
const CLOSE = /(?:[`"'»”’)\],;]|\*\*|\|\||[.!?:](?=$))+$/;
const looksSecret = v => v.length >= 6
  && !/^(?:https?:\/\/|\[🔒|\{\{|<)/i.test(v)
  && !/^[*•.x_-]+$/i.test(v) // already hidden by the person
  && (/\p{N}/u.test(v) || /[@#$%^&*_+=~\\|<>{}!?]/.test(v) || /\p{Ll}\p{Lu}/u.test(v));

const luhn = d => {
  let sum = 0;
  for (let i = 0; i < d.length; i++) { let n = Number(d[d.length - 1 - i]); if (i % 2) { n *= 2; if (n > 9) n -= 9; } sum += n; }
  return sum % 10 === 0;
};
// Numbers of the card networks only (an order or tracking number often has 13 to 16 digits)
const CARD = /^(?:4\d{15}|5[1-5]\d{14}|2(?:22[1-9]|2[3-9]\d|[3-6]\d\d|7[01]\d|720)\d{12}|3[47]\d{13}|6(?:011|5\d\d)\d{12}|35(?:2[89]|[3-8]\d)\d{12}|3(?:0[0-5]|[68]\d)\d{11})$/;
const CARD_LIKE = /(?<![\d.,_/=-])\d(?:[ -]?\d){13,15}(?![\d_/-]|[.,]\d)/g;

// → [{ type, start, end }], in order, never overlapping
function detect(text) {
  const s = String(text ?? '');
  if (s.length < 6) return [];
  const found = [];
  const add = (type, start, end) => { if (end > start) found.push({ type, start, end }); };
  for (const [type, re, group] of SHAPES) {
    for (const m of s.matchAll(re)) {
      const at = group ? m.index + m[0].length - 1 - m[group].length : m.index;
      add(type, at, at + m[group].length);
    }
  }
  for (const [type, re] of ANNOUNCED) {
    for (const m of s.matchAll(re)) {
      let start = m.index + m[0].length - m[1].length, value = m[1];
      if (type !== 'pin') {
        const open = OPEN.exec(value)?.[0] || '';
        value = value.slice(open.length); start += open.length;
        // A closing mark belongs to the sentence, except one the value may end with (« Azerty12! »)
        const close = open ? CLOSE : /(?:[`"'»”’),;]|\.(?=$))+$/;
        value = value.replace(close, '');
        if (!looksSecret(value)) continue;
      }
      add(type, start, start + value.length);
    }
  }
  for (const m of s.matchAll(CARD_LIKE)) {
    const digits = m[0].replace(/\D/g, '');
    if (CARD.test(digits) && luhn(digits)) add('card', m.index, m.index + m[0].length);
  }
  found.sort((a, b) => a.start - b.start || b.end - a.end);
  const out = [];
  for (const f of found) {
    const last = out.at(-1);
    // The same value found twice (« password = ghp_… »): one secret, the longer reach
    if (last && f.start < last.end) last.end = Math.max(last.end, f.end);
    else out.push({ ...f });
  }
  return out.slice(0, MAX_FOUND);
}

// Replaces each secret; replace(value, type, index) → the text put instead
function replaceSecrets(text, replace) {
  const s = String(text ?? '');
  let out = '', at = 0;
  detect(s).forEach((f, i) => { out += s.slice(at, f.start) + replace(s.slice(f.start, f.end), f.type, i); at = f.end; });
  return out + s.slice(at);
}

// → { text, secrets: [{ type, value }] }
function mask(text) {
  const secrets = [];
  const masked = replaceSecrets(text, (value, type) => { secrets.push({ type, value }); return MASK; });
  return { text: secrets.length ? masked : text, secrets };
}
const redact = text => (typeof text === 'string' ? mask(text).text : text);
const typesOf = text => [...new Set(detect(text).map(f => f.type))];

module.exports = { MASK, TYPES, detect, replaceSecrets, mask, redact, typesOf };

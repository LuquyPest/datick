// The channel a requester writes through, told by the form of their identity (tickets.owner_id): a
// Discord ID, or « <prefix>:<24 hex of a hash> ». One list for the contacts, the reports, the rules,
// the SLA objectives and the API (v12.4: WhatsApp, Telegram, SMS; v13: phone; v14.9: Messenger, Instagram). No other module here:
// contactsSync.js, loaded by the migrations, uses it.
const PREFIX_KIND = { mail: 'email', web: 'web', wa: 'whatsapp', fb: 'messenger', ig: 'instagram', tg: 'telegram', sms: 'sms', tel: 'phone' };
const KINDS = ['discord', ...Object.values(PREFIX_KIND)];
const LABELS = { discord: 'Discord', email: 'E-mail', web: 'Web (espace membre, widget)', whatsapp: 'WhatsApp', messenger: 'Messenger', instagram: 'Instagram', telegram: 'Telegram', sms: 'SMS', phone: 'Téléphone' };
const EXTERNAL_RE = new RegExp(`^(${Object.keys(PREFIX_KIND).join('|')}):[0-9a-f]{24}$`);
const VALUE_RE = new RegExp(`^(\\d{17,20}|(${Object.keys(PREFIX_KIND).join('|')}):[0-9a-f]{24})$`);

const kindOf = id => PREFIX_KIND[/^([a-z]+):/.exec(String(id || ''))?.[1]] || 'discord';
const isExternal = id => EXTERNAL_RE.test(String(id || ''));
// The same, in SQL, for a column named by our own code
const kindSql = column => `CASE ${Object.entries(PREFIX_KIND).map(([p, k]) => `WHEN ${column} LIKE '${p}:%' THEN '${k}'`).join(' ')} ELSE 'discord' END`;

module.exports = { PREFIX_KIND, KINDS, LABELS, VALUE_RE, kindOf, isExternal, kindSql };

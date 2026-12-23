// Custom ticket fields (order number, in-game name…): defined per guild, asked to the member in DM
// after the subject (only those for every subject or for that subject), stored one value per
// field so the ticket list can filter on them.

const { parseJsonField } = require('./jsonField');

// v16.4: besides text and number, a date (2027-01-31), one choice, several (« A, B », in the order of the
// field) and a checkbox (« oui » / « non »). Each value stays one text, so filters, rules, templates and
// exports read it as before; a value whose choice was renamed or removed since stays on its ticket.
const TYPES = ['text', 'number', 'date', 'select', 'multi', 'checkbox'];
const WITH_CHOICES = ['select', 'multi'];
const VALUE_MAX = 200;
const choicesOf = f => (WITH_CHOICES.includes(f.type) ? parseJsonField(f.choices, []) || [] : []);

// The choices of a field as sent by the editor → { value } or { error }
function cleanChoices(type, raw) {
  if (!WITH_CHOICES.includes(type)) return { value: null };
  const list = [...new Set((Array.isArray(raw) ? raw : []).map(c => String(c ?? '').replace(/\s+/g, ' ').trim()).filter(Boolean))];
  if (list.length < 2 || list.length > 50) return { error: 'De 2 à 50 choix' };
  if (list.some(c => c.length > 80)) return { error: 'Un choix fait 80 caractères au plus' };
  if (type === 'multi' && list.some(c => c.includes(','))) return { error: 'Dans une liste à choix multiple, un choix ne contient pas de virgule' };
  return { value: list };
}

const YES = ['oui', 'true', '1', 'yes'], NO = ['non', 'false', '0', 'no'];
function realDate(v) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
  return !!m && Number(m[1]) >= 1900 && new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])).toISOString().slice(0, 10) === v;
}
// A value given by the staff, the API or the member space: { value } ('' = emptied) or { error }
function checkValue(field, raw) {
  if (raw === '' || raw === null || raw === undefined) return { value: '' };
  if (field.type === 'checkbox') {
    const v = String(raw).trim().toLowerCase();
    return YES.includes(v) ? { value: 'oui' } : NO.includes(v) ? { value: 'non' } : { error: 'checkbox' };
  }
  if (field.type === 'multi') {
    const given = (Array.isArray(raw) ? raw : String(raw).split(',')).map(x => String(x).trim()).filter(Boolean);
    const list = choicesOf(field), same = x => list.find(c => c.toLowerCase() === x.toLowerCase());
    if (given.some(x => !same(x))) return { error: 'choice' };
    const picked = new Set(given.map(same)), value = list.filter(c => picked.has(c)).join(', ');
    return value.length > VALUE_MAX ? { error: 'long' } : { value };
  }
  if (typeof raw !== 'string') return { error: 'text' };
  if (raw.length > VALUE_MAX) return { error: 'long' };
  const v = raw.trim();
  if (field.type === 'number' && v && !Number.isFinite(Number(v.replace(',', '.')))) return { error: 'number' };
  if (field.type === 'date' && v) { const d = require('./intakeForms').dateOf(field, v); return realDate(d) ? { value: d } : { error: 'date' }; }
  if (field.type === 'select' && v) { const c = choicesOf(field).find(x => x.toLowerCase() === v.toLowerCase()); return c ? { value: c } : { error: 'choice' }; }
  return { value: raw };
}
const REFUSED = { number: 'Ce champ attend un nombre', date: 'Ce champ attend une date', choice: 'Ce champ attend une des valeurs proposées', checkbox: 'Ce champ attend oui ou non', long: `Valeur invalide (${VALUE_MAX} caractères max)`, text: `Valeur invalide (${VALUE_MAX} caractères max)` };

// Filled, for a workflow that asks for it: a checkbox has to be ticked
const isFilled = (field, value) => (field.type === 'checkbox' ? value === 'oui' : !!String(value ?? '').trim());
// SQL: the values of « fv » (of the field « f ») that a filter keeps — a choice is matched whole, a text by a part of it
const FILTER_SQL = "CASE WHEN f.type IN ('select', 'checkbox') THEN fv.value = ? WHEN f.type = 'multi' THEN CONCAT(', ', fv.value, ', ') LIKE ? ELSE fv.value LIKE ? END";
const filterParams = v => { const like = v.replace(/[%_\\]/g, '\\$&'); return [v, `%, ${like}, %`, `%${like}%`]; };

// Template variable of a field: {{commande}} for « N° de commande ». Set by hand (var_name) or
// derived from the label without accents and filler words.
const FILLER = new Set(['n', 'no', 'num', 'numero', 'de', 'du', 'des', 'la', 'le', 'les', 'l', 'd', 'ton', 'ta', 'tes', 'votre', 'vos', 'the', 'of', 'your']);
const VAR_RE = /^[a-z][a-z0-9_]{0,39}$/;
const RESERVED_VARS = new Set(['username', 'ticket_id', 'date', 'staff_name', 'subject']);
function slugVar(label, id) {
  const words = String(label || '').toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/n°/g, ' ')
    .split(/[^a-z0-9]+/).filter(w => w && !FILLER.has(w));
  const v = words.join('_').slice(0, 30).replace(/^[^a-z]+/, '');
  return v && !RESERVED_VARS.has(v) ? v : `champ_${id}`;
}
const fieldVar = f => f.var_name || slugVar(f.label, f.id);

// {{variable}} → value of that field on the ticket ('' when not filled). v12: `hiddenVars`, the
// variables of the fields the sender may not see, become '' too (never their value)
function resolveFieldVars(text, fields = [], hiddenVars = []) {
  const byVar = new Map([...hiddenVars.map(v => [v, '']), ...fields.map(f => [fieldVar(f), f.value ?? ''])]);
  return String(text).replace(/\{\{([a-z][a-z0-9_]*)\}\}/gi, (m, v) => (byVar.has(v.toLowerCase()) ? byVar.get(v.toLowerCase()) : m));
}

// The general fields, those of the subject and those of its category (sub-categories inherit)
async function applicableFields(db, subject) {
  const line = require('./subjectTree').lineage(subject).map(s => s.toLowerCase());
  return db(
    `SELECT id, label, type, choices, required FROM ticket_fields
     WHERE active = 1 AND (subject IS NULL OR LOWER(subject) IN (?)) ORDER BY position ASC, id ASC`,
    [line.length ? line : ['']]
  ).then(rows => rows.map(f => ({ ...f, choices: choicesOf(f) }))).catch(() => []);
}

// Value typed by the member: { value } or { error } ('' = skipped optional field)
function parseFieldAnswer(field, raw, skipWords) {
  const text = String(raw || '').trim();
  if (!field.required && skipWords.includes(text.toLowerCase())) return { value: '' };
  if (!text) return { error: 'empty' };
  if (field.type === 'number') {
    const n = Number(text.replace(',', '.').replace(/\s/g, ''));
    if (!Number.isFinite(n)) return { error: 'number' };
    return { value: String(n) };
  }
  // v16.4: a choice by its number or its name, a date as people write it, yes or no
  if (['date', 'checkbox', ...WITH_CHOICES].includes(field.type)) {
    const { t } = require('./i18n');
    const { YES_WORDS, NO_WORDS, readMessage, plain } = require('./intakeForms');
    if (field.type === 'checkbox') { const w = plain(text); return YES_WORDS(t).includes(w) ? { value: 'oui' } : NO_WORDS(t).includes(w) ? { value: 'non' } : { error: 'checkbox' }; }
    return checkValue(field, readMessage(field, text, [], t));
  }
  return { value: text.slice(0, 200) };
}
// What is written under the question asked in a private message
const questionHelp = (field, t) => require('./intakeForms').questionText({ ...field, choices: choicesOf(field), help: '' }, t);

async function saveFieldValues(db, ticketId, values) {
  for (const [fieldId, value] of Object.entries(values || {})) {
    if (value === '' || value == null) continue;
    await db(
      'INSERT INTO ticket_field_values (ticket_id, field_id, value) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE value = VALUES(value)',
      [ticketId, parseInt(fieldId), String(value).slice(0, 200)]
    );
  }
}

// Active fields with this ticket's values (null when not filled). v12: with a viewer
// (utils/fieldAccess.js), only the fields they may see, each with « editable »
async function fieldsForTicket(db, ticketId, viewer = null) {
  const rows = await db(
    `SELECT f.id, f.label, f.type, f.choices, f.var_name, f.view_access, f.view_grade_ids, f.edit_access, f.edit_grade_ids, v.value FROM ticket_fields f
     LEFT JOIN ticket_field_values v ON v.field_id = f.id AND v.ticket_id = ?
     WHERE f.active = 1 OR v.value IS NOT NULL ORDER BY f.position ASC, f.id ASC`,
    [ticketId]
  ).catch(() => db(
    // Before migration 122
    `SELECT f.id, f.label, f.type, f.var_name, v.value FROM ticket_fields f
     LEFT JOIN ticket_field_values v ON v.field_id = f.id AND v.ticket_id = ?
     WHERE f.active = 1 OR v.value IS NOT NULL ORDER BY f.position ASC, f.id ASC`,
    [ticketId]
  )).catch(() => []);
  const FA = require('./fieldAccess');
  return rows
    .filter(r => !viewer || FA.canSeeField(r, viewer))
    .map(({ view_access, view_grade_ids, edit_access, edit_grade_ids, ...r }) => ({
      ...r, choices: choicesOf(r), variable: fieldVar(r),
      ...(viewer ? { editable: FA.canEditField({ view_access, view_grade_ids, edit_access, edit_grade_ids }, viewer) } : { restricted: (view_access || 'all') !== 'all' }),
    }));
}

module.exports = { TYPES, WITH_CHOICES, choicesOf, cleanChoices, checkValue, REFUSED, isFilled, FILTER_SQL, filterParams, questionHelp, applicableFields, parseFieldAnswer, saveFieldValues, fieldsForTicket, fieldVar, resolveFieldVars, VAR_RE, RESERVED_VARS };

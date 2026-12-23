// The opening forms (Réglages → Formulaires): what is asked before a ticket opens from a panel button,
// from a private message to the bot, or from the member space without a service. v16.2: the questions
// have the types of the catalogue (utils/catalog.js, which checks the answers), within what a Discord
// window can hold.
const { parseJsonField } = require('./jsonField');
const { saveRows } = require('./panels');
const catalog = require('./catalog');

const MAX_FIELDS = 5; // components of a Discord window
const TYPES = ['text', 'textarea', 'number', 'email', 'phone', 'date', 'select', 'radio', 'multi', 'checkbox', 'file', 'info'];
// Why the other types of the catalogue are not offered here
const REFUSED = {
  step: 'une fenêtre Discord n\'a qu\'une étape',
  asset: 'Discord ne connaît pas le matériel du demandeur',
  person: 'Discord ne connaît pas les collègues du demandeur',
};
const NAMES = { step: 'Nouvelle étape', asset: 'Un de ses matériels', person: 'Un de ses collègues' };
const CHOICES = ['select', 'radio', 'multi'], TYPED = ['text', 'textarea', 'number', 'email', 'phone', 'date'];

// A question written before v16.2 has no type of its own: a line or a paragraph
const typeOf = r => (TYPES.includes(r.type) ? r.type : r.field_type === 'number' ? 'number' : r.field_type === 'choice' && (parseJsonField(r.choices, []) || []).length > 1 ? 'select' : r.style === 'paragraph' ? 'textarea' : 'text');
const shape = r => ({
  ...r, key: `q${r.id}`, type: typeOf(r), choices: parseJsonField(r.choices, []) || [], help: r.help || '', placeholder: r.placeholder || '',
  required: !!Number(r.required), default: '', showIf: null,
});
const fieldsOf = async (db, formId) => (await db('SELECT * FROM intake_form_fields WHERE form_id = ? ORDER BY position ASC, id ASC', [formId])).map(shape);

// The form asked for a subject: the sub-category's, else its category's, else the general one
async function formFor(db, subject) {
  const line = require('./subjectTree').lineage(subject);
  const [form] = await db('SELECT * FROM intake_forms WHERE active = 1 AND (subject IN (?) OR subject IS NULL) ORDER BY subject IS NULL ASC, subject = ? DESC, id ASC LIMIT 1', [line.length ? line : [''], subject || '']);
  return form ? { ...form, fields: await fieldsOf(db, form.id) } : null;
}

const text = (v, max) => (typeof v === 'string' ? v.replace(/\r\n?/g, '\n').trim().slice(0, max) : '');
// → { value } or { error }, before anything is written
function clean(input) {
  if (!Array.isArray(input)) return { error: 'Questions invalides' };
  if (input.length > MAX_FIELDS) return { error: `Maximum ${MAX_FIELDS} champs (limite Discord)` };
  const out = [];
  for (const [i, f] of input.entries()) {
    const label = text(f?.label, 200).replace(/\s+/g, ' ');
    if (!label) return { error: `Champ ${i + 1} : libellé requis` };
    if (label.length > 45) return { error: `« ${label} » : 45 caractères au plus (limite Discord)` };
    if (REFUSED[f.type]) return { error: `« ${label} » : « ${NAMES[f.type]} » n'est pas possible ici, ${REFUSED[f.type]}` };
    if (f.type !== undefined && !TYPES.includes(f.type)) return { error: `« ${label} » : type inconnu` };
    if (f.type === undefined && f.style && !['short', 'paragraph'].includes(f.style)) return { error: 'style invalide' };
    if (f.showIf) return { error: `« ${label} » : pas de condition dans une fenêtre Discord, tout y est affiché d'un coup` };
    const type = f.type || (f.style === 'paragraph' ? 'textarea' : 'text');
    const choices = CHOICES.includes(type) ? [...new Set((Array.isArray(f.choices) ? f.choices : []).map(c => text(String(c ?? ''), 100)).filter(Boolean))] : [];
    if (CHOICES.includes(type) && (choices.length < 2 || choices.length > 25)) return { error: `« ${label} » : de 2 à 25 choix` };
    const helpMax = type === 'info' ? 1000 : 100, help = text(f.help, 2000);
    if (help.length > helpMax) return { error: `« ${label} » : aide de ${helpMax} caractères au plus` };
    const bounds = ['text', 'textarea'].includes(type) ? [f.min_length ?? null, f.max_length ?? null] : [null, null];
    if (bounds.some(n => n !== null && (!Number.isInteger(n) || n < 0 || n > 4000)) || bounds[1] === 0) return { error: `« ${label} » : longueur entre 1 et 4000 caractères` };
    if (bounds[0] !== null && bounds[1] !== null && bounds[0] > bounds[1]) return { error: `« ${label} » : la longueur minimale dépasse la maximale` };
    out.push({ id: f.id, label, type, choices, help, placeholder: TYPED.includes(type) ? text(f.placeholder, 100) : '', required: type !== 'info' && f.required !== false && f.required !== 0, min_length: bounds[0], max_length: bounds[1] });
  }
  return { value: out };
}

const saveFields = (db, formId, fields) => saveRows(db, 'intake_form_fields', 'form_id', formId, fields, f => ({
  label: f.label, type: f.type, style: f.type === 'textarea' ? 'paragraph' : 'short', choices: f.choices?.length ? JSON.stringify(f.choices) : null, help: f.help || null,
  placeholder: f.placeholder || null, required: f.required ? 1 : 0, min_length: f.min_length ?? null, max_length: f.max_length ?? null,
}));

// The answers checked: { value: [{ key, label, text }] } or { error: { label, reason, params } }
function check(fields, answers, { files = true } = {}) {
  const r = catalog.checkAnswers({ fields: fields.filter(f => f.type !== 'info') }, answers, { files, long: true });
  if (r.error) return r;
  for (const f of fields) {
    const given = ['text', 'textarea'].includes(f.type) ? String(answers?.[f.key] ?? '').trim() : '';
    if (given && f.min_length && given.length < f.min_length) return { error: { label: f.label, reason: 'short', params: { n: f.min_length } } };
    if (given && f.max_length && given.length > f.max_length) return { error: { label: f.label, reason: 'long', params: { n: f.max_length } } };
  }
  return r;
}
const REASONS = { ...catalog.REASONS, short: 'form.tooShort', long: 'form.tooLong' };
// Every question is in the ticket, answered or not: « — » says it was left empty
const linesOf = (fields, rows) => fields.filter(f => f.type !== 'info').map(f => `**${f.label}** : ${rows.find(r => r.key === f.key)?.text || '—'}`).join('\n');

// ── The Discord window ──
// values: what was already answered, given back when an answer is refused
function modal(id, title, fields, { subject = false, values = {} } = {}) {
  const { ModalBuilder, LabelBuilder, TextInputBuilder, TextInputStyle, StringSelectMenuBuilder, RadioGroupBuilder, CheckboxGroupBuilder, CheckboxBuilder, FileUploadBuilder, TextDisplayBuilder } = require('discord.js');
  const { t } = require('./i18n');
  const m = new ModalBuilder().setCustomId(id).setTitle(title.slice(0, 45));
  const label = (name, help) => { const l = new LabelBuilder().setLabel(name.slice(0, 45)); if (help) l.setDescription(help.slice(0, 100)); return l; };
  if (subject) {
    const input = new TextInputBuilder().setCustomId('ticket_subject').setPlaceholder(t('panel.subjectPlaceholder')).setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(100);
    if (values.ticket_subject) input.setValue(values.ticket_subject.slice(0, 100));
    m.addLabelComponents(label(t('panel.subject')).setTextInputComponent(input));
  }
  for (const f of fields) {
    const key = `field_${f.id}`, was = values[f.key], l = label(f.label, f.type === 'info' ? '' : f.help || { date: t('form.dateHint') }[f.type]);
    if (f.type === 'info') { m.addTextDisplayComponents(new TextDisplayBuilder().setContent(`**${f.label}**${f.help ? `\n${f.help}` : ''}`)); continue; }
    const options = f.choices.map(c => ({ label: c, value: c, default: (Array.isArray(was) ? was : [was]).includes(c) }));
    if (f.type === 'file') l.setFileUploadComponent(new FileUploadBuilder().setCustomId(key).setRequired(f.required).setMinValues(f.required ? 1 : 0).setMaxValues(5));
    else if (f.type === 'checkbox' && !f.required) l.setCheckboxComponent(new CheckboxBuilder().setCustomId(key).setDefault(was === true));
    // A lone checkbox cannot be required: a group of one can
    else if (f.type === 'checkbox') l.setCheckboxGroupComponent(new CheckboxGroupBuilder().setCustomId(key).setRequired(true).setMinValues(1).setMaxValues(1).addOptions({ label: t('form.yes'), value: 'oui', default: was === true }));
    else if (f.type === 'radio' && options.length <= 10) l.setRadioGroupComponent(new RadioGroupBuilder().setCustomId(key).setRequired(f.required).addOptions(options));
    else if (f.type === 'multi' && options.length <= 10) l.setCheckboxGroupComponent(new CheckboxGroupBuilder().setCustomId(key).setRequired(f.required).setMinValues(f.required ? 1 : 0).setMaxValues(options.length).addOptions(options));
    else if (CHOICES.includes(f.type)) l.setStringSelectMenuComponent(new StringSelectMenuBuilder().setCustomId(key).setRequired(f.required).setMinValues(f.required ? 1 : 0).setMaxValues(f.type === 'multi' ? options.length : 1).addOptions(options));
    else {
      const input = new TextInputBuilder().setCustomId(key).setStyle(f.type === 'textarea' ? TextInputStyle.Paragraph : TextInputStyle.Short).setRequired(f.required);
      const hint = f.placeholder || (f.type === 'date' ? '2027-01-31' : '');
      if (hint) input.setPlaceholder(hint.slice(0, 100));
      if (f.min_length) input.setMinLength(f.min_length);
      if (f.max_length) input.setMaxLength(f.max_length);
      if (typeof was === 'string' && was) input.setValue(was.slice(0, f.max_length || 4000));
      l.setTextInputComponent(input);
    }
    m.addLabelComponents(l);
  }
  return m;
}

// What was answered in the window → { answers, files }
function readModal(fields, given) {
  const read = fn => { try { return fn(); } catch { return null; } };
  const answers = {}, files = [];
  for (const f of fields) {
    const id = `field_${f.id}`;
    if (f.type === 'info') continue;
    if (f.type === 'file') {
      const list = [...(read(() => given.getUploadedFiles(id))?.values() || [])];
      files.push(...list); answers[f.key] = list.map(a => a.name || 'fichier');
    } else if (f.type === 'checkbox') answers[f.key] = f.required ? !!read(() => given.getCheckboxGroup(id))?.length : !!read(() => given.getCheckbox(id));
    else if (f.type === 'multi') answers[f.key] = [...((f.choices.length <= 10 ? read(() => given.getCheckboxGroup(id)) : read(() => given.getStringSelectValues(id))) || [])];
    else if (f.type === 'select' || (f.type === 'radio' && f.choices.length > 10)) answers[f.key] = read(() => given.getStringSelectValues(id))?.[0] || '';
    else if (f.type === 'radio') answers[f.key] = read(() => given.getRadioGroup(id)) || '';
    else answers[f.key] = dateOf(f, read(() => given.getTextInputValue(id)) || '');
  }
  return { answers, files };
}

// 31/01/2027, 31.01.2027 and 31-1-2027 are understood as 2027-01-31
function dateOf(f, value) {
  const v = String(value ?? '').trim();
  const m = f.type === 'date' && /^(\d{1,2})[/.\- ](\d{1,2})[/.\- ](\d{4})$/.exec(v);
  return m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : v;
}

// ── One question after the other, in private messages ──
// What is written under a question: its help, its choices, how to pass it
function questionText(f, t) {
  const lines = [f.help];
  if (CHOICES.includes(f.type)) lines.push(f.choices.map((c, i) => `${i + 1}. ${c}`).join('\n'), t(f.type === 'multi' ? 'form.pickMany' : 'form.pickOne'));
  if (f.type === 'checkbox') lines.push(t('form.yesNo'));
  if (f.type === 'number') lines.push(t('fields.number'));
  if (f.type === 'date') lines.push(t('form.dateHint'));
  if (f.type === 'file') lines.push(t('form.sendFile'));
  if (!f.required && f.type !== 'checkbox') lines.push(t('fields.optional'));
  return lines.filter(Boolean).join('\n');
}
const plain = s => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();
const YES_WORDS = t => ['oui', 'yes', 'si', 'ja', 'sim', 'o', 'y', '1', plain(t('form.yes'))];
const NO_WORDS = () => ['non', 'no', 'nein', 'nao', 'n', '0'];
// The message as an answer of its type: « 2 » or « portable » is a choice
function readMessage(f, content, attachments, t) {
  const v = String(content || '').trim();
  if (f.type === 'file') return attachments.map(a => a.name || 'fichier');
  if (!f.required && ['-', '—', 'skip', 'passer', t('fields.skip')].includes(v.toLowerCase())) return f.type === 'multi' ? [] : '';
  const pick = x => f.choices.find(c => plain(c) === plain(x)) || (/^\d+$/.test(x.trim()) ? f.choices[Number(x) - 1] : null) || x.trim();
  if (f.type === 'multi') { const whole = pick(v); return f.choices.includes(whole) ? [whole] : v.split(/[,;\n]/).filter(x => x.trim()).map(pick); }
  if (['select', 'radio'].includes(f.type)) return pick(v);
  if (f.type === 'checkbox') return YES_WORDS(t).includes(plain(v));
  return dateOf(f, v);
}

module.exports = { MAX_FIELDS, TYPES, REFUSED, shape, fieldsOf, formFor, clean, saveFields, check, REASONS, linesOf, modal, readModal, questionText, readMessage, dateOf, plain, YES_WORDS, NO_WORDS };

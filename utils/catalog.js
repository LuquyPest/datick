// Service catalogue (v5.3, conception/v5.md §3.12): what the requester can ask for, by category,
// each service with its icon and description (« Demander un accès », « Signaler une panne »…).
// A service opens its form — fields (text, long text, number, list, checkbox, date) with display
// conditions (« if Hardware = Laptop, ask for the model »), required fields and defaults — and
// sets what the ticket becomes (template): ticket category, type, team, priority.
// The opening forms of before (intake_forms) were copied as services by migration 65.
const { parseJsonField } = require('./jsonField');

// v14: « step » starts a new screen and « info » shows a text (neither is answered); radio and multi
// offer choices; asset and person are picked among the requester's own elements and colleagues
const TYPES = ['text', 'textarea', 'number', 'select', 'checkbox', 'date', 'radio', 'multi', 'email', 'phone', 'file', 'asset', 'person', 'step', 'info'];
const CHOICES = ['select', 'radio', 'multi'], SILENT = ['step', 'info'];
const MAX_SERVICES = 100, MAX_FIELDS = 60, MAX_RULES = 5, MAX_FILE_FIELDS = 3, MAX_FILES = 5;
const NUMBER_RE = /^-?\d+([.,]\d+)?$/;
const opsOf = type => (type === 'checkbox' ? ['is'] : ['select', 'radio'].includes(type) ? ['is', 'not', 'filled', 'empty'] : type === 'multi' ? ['is', 'not', 'filled', 'empty']
  : type === 'number' ? ['is', 'not', 'gt', 'lt', 'filled', 'empty'] : ['file', 'asset', 'person', 'date'].includes(type) ? ['filled', 'empty'] : ['is', 'not', 'contains', 'filled', 'empty']);
const KEY_RE = /^[a-z][a-z0-9_]{0,29}$/;

const shape = r => ({
  id: r.id, name: r.name, description: r.description || '', icon: r.icon || '', category: r.category || '', position: r.position, active: !!Number(r.active),
  fields: parseJsonField(r.fields, []) || [],
  template: { subject: r.subject || null, type: r.ticket_type || null, teamId: r.team_id || null, priority: r.priority || null },
  organizationIds: (parseJsonField(r.organization_ids, []) || []).map(Number).filter(Boolean), // v8: [] = everyone
  askMessage: r.ask_message === undefined || r.ask_message === null || !!Number(r.ask_message), // v14: « describe your request » after the form
  orgApproval: !!Number(r.org_approval), // v11: the organisation's manager agrees before the support
});
async function listServices(db, { activeOnly = false } = {}) {
  return (await db(`SELECT * FROM catalog_services ${activeOnly ? 'WHERE active = 1' : ''} ORDER BY category, position, name`).catch(() => [])).map(shape);
}
const serviceOf = async (db, id, opts) => (await listServices(db, opts)).find(s => s.id === Number(id)) || null;

// A display condition: one rule « the answer is … » keeps the shape of v5.3 ({ key, equals }); v14 adds
// several rules, all or any of them: { match: 'all' | 'any', rules: [{ key, op, value }] }
const rulesOf = c => (!c ? [] : Array.isArray(c.rules) ? c.rules : c.key ? [{ key: c.key, op: 'is', value: c.equals ?? '' }] : []);
function cleanCondition(c, before, label) {
  const rules = [];
  const given = rulesOf(c);
  if (given.length > MAX_RULES) return { error: `« ${label} » : ${MAX_RULES} conditions au plus` };
  for (const r of given) {
    const target = before.find(x => x.key === r?.key);
    if (!target || SILENT.includes(target.type)) return { error: `« ${label} » : la condition doit porter sur un champ placé avant` };
    const op = r.op || 'is';
    if (!opsOf(target.type).includes(op)) return { error: `« ${label} » : cette condition ne va pas avec « ${target.label} »` };
    const value = ['filled', 'empty'].includes(op) ? '' : String(r.value ?? '').trim().slice(0, 100);
    if (CHOICES.includes(target.type) && ['is', 'not'].includes(op) && !target.choices.includes(value)) return { error: `« ${label} » : « ${value} » n'est pas un choix de « ${target.label} »` };
    if (['gt', 'lt'].includes(op) && !NUMBER_RE.test(value)) return { error: `« ${label} » : un nombre est attendu dans la condition` };
    rules.push({ key: target.key, op, value });
  }
  if (!rules.length) return { value: null };
  return { value: rules.length === 1 && rules[0].op === 'is' ? { key: rules[0].key, equals: rules[0].value } : { match: c.match === 'any' ? 'any' : 'all', rules } };
}

function cleanFields(input) {
  if (!Array.isArray(input) || input.length > MAX_FIELDS) return { error: `${MAX_FIELDS} champs au plus` };
  const out = [];
  for (const [i, f] of input.entries()) {
    const label = typeof f?.label === 'string' ? f.label.replace(/\s+/g, ' ').trim().slice(0, 100) : '';
    if (!label) return { error: `Champ ${i + 1} : libellé requis` };
    const type = TYPES.includes(f.type) ? f.type : 'text';
    const key = KEY_RE.test(f.key || '') ? f.key : `f${i + 1}`;
    if (out.some(x => x.key === key)) return { error: `Deux champs ont la clé « ${key} »` };
    const choices = CHOICES.includes(type) ? [...new Set((Array.isArray(f.choices) ? f.choices : String(f.choices || '').split('\n')).map(c => String(c).trim().slice(0, 100)).filter(Boolean))].slice(0, 25) : [];
    if (CHOICES.includes(type) && choices.length < 2) return { error: `« ${label} » : au moins deux choix` };
    if (type === 'file' && out.filter(x => x.type === 'file').length >= MAX_FILE_FIELDS) return { error: `${MAX_FILE_FIELDS} champs « fichier » au plus` };
    const condition = cleanCondition(f.showIf, out, label);
    if (condition.error) return condition;
    let def = f.default === undefined || f.default === null || SILENT.includes(type) || ['file', 'asset', 'person', 'multi'].includes(type) ? '' : String(f.default).slice(0, 200);
    if (['select', 'radio'].includes(type) && !choices.includes(def)) def = '';
    const help = typeof f.help === 'string' ? f.help.replace(/\r\n?/g, '\n').trim().slice(0, type === 'info' || type === 'step' ? 1000 : 300) : '';
    out.push({ key, label, type, choices, required: !SILENT.includes(type) && !!f.required, default: def, showIf: condition.value, ...(help ? { help } : {}) });
  }
  return { value: out };
}

async function clean(db, input = {}) {
  const name = typeof input.name === 'string' ? input.name.replace(/\s+/g, ' ').trim().slice(0, 80) : '';
  if (!name) return { error: 'Nom du service requis (80 caractères au plus)' };
  const fields = cleanFields(input.fields || []);
  if (fields.error) return fields;
  const t = input.template || {};
  let subject = null;
  if (t.subject) {
    const [cfg] = await db('SELECT ticket_subjects FROM guild_config WHERE id = 1');
    const known = parseJsonField(cfg?.ticket_subjects, []).map(x => (typeof x === 'string' ? x : x?.label || x?.name)).filter(Boolean);
    if (!known.includes(t.subject)) return { error: 'Sujet inconnu (Paramètres → Tickets → Sujets)' };
    subject = t.subject;
  }
  const teamId = t.teamId ? Number(t.teamId) : null;
  if (teamId && !(await db('SELECT 1 FROM teams WHERE id = ?', [teamId])).length) return { error: 'Équipe introuvable' };
  const organizationIds = [...new Set((Array.isArray(input.organizationIds) ? input.organizationIds : []).map(Number).filter(n => n > 0))].slice(0, 200);
  if (organizationIds.length && Number((await db('SELECT COUNT(*) AS n FROM organizations WHERE id IN (?)', [organizationIds]))[0].n) < organizationIds.length) return { error: 'Organisation introuvable' };
  return { value: {
    name, description: typeof input.description === 'string' ? input.description.trim().slice(0, 300) : '',
    icon: typeof input.icon === 'string' ? [...input.icon.trim()].slice(0, 4).join('') : '', category: typeof input.category === 'string' ? input.category.replace(/\s+/g, ' ').trim().slice(0, 60) : '',
    active: input.active !== false, fields: fields.value, organizationIds, orgApproval: !!input.orgApproval, askMessage: input.askMessage !== false,
    subject, type: ['incident', 'request'].includes(t.type) ? t.type : null, teamId, priority: ['low', 'normal', 'urgent'].includes(t.priority) ? t.priority : null,
  } };
}
async function saveService(db, id, input) {
  const r = await clean(db, input);
  if (r.error) return r;
  const v = r.value;
  if (!v.askMessage && !v.fields.some(f => f.required)) return { error: 'Sans message libre, le formulaire doit avoir au moins un champ obligatoire' };
  const vals = [v.name, v.description || null, v.icon || null, v.category || null, v.active ? 1 : 0, JSON.stringify(v.fields), v.subject, v.type, v.teamId, v.priority, v.organizationIds.length ? JSON.stringify(v.organizationIds) : null, v.orgApproval ? 1 : 0, v.askMessage ? 1 : 0];
  if (id) {
    const res = await db('UPDATE catalog_services SET name = ?, description = ?, icon = ?, category = ?, active = ?, fields = ?, subject = ?, ticket_type = ?, team_id = ?, priority = ?, organization_ids = ?, org_approval = ?, ask_message = ? WHERE id = ?', [...vals, id]);
    if (!res.affectedRows) return { error: 'Service introuvable', status: 404 };
    return { ok: true, id };
  }
  const [n] = await db('SELECT COUNT(*) AS n, COALESCE(MAX(position), 0) AS pos FROM catalog_services');
  if (Number(n.n) >= MAX_SERVICES) return { error: `${MAX_SERVICES} services au plus` };
  const ins = await db('INSERT INTO catalog_services (name, description, icon, category, active, fields, subject, ticket_type, team_id, priority, organization_ids, org_approval, ask_message, position) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)', [...vals, Number(n.pos) + 1]);
  return { ok: true, id: ins.insertId };
}
async function deleteService(db, id) {
  const r = await db('DELETE FROM catalog_services WHERE id = ?', [id]);
  return r.affectedRows ? { ok: true } : { error: 'Service introuvable', status: 404 };
}

// Is a field shown, given the answers? A field hidden by its condition is never required nor kept,
// and neither is what depends on it, nor what follows a hidden step. The page of the form follows
// the same rules (dashboard/src/utils/serviceForm.js): keep both alike.
const low = v => String(v ?? '').trim().toLowerCase();
const num = v => Number(String(v).replace(',', '.'));
function holds(rule, target, value) {
  if (target.type === 'checkbox') return (value === true || value === 'true' ? 'oui' : 'non') === rule.value;
  const list = (Array.isArray(value) ? value : [value]).map(x => String(x ?? '').trim()).filter(Boolean);
  switch (rule.op) {
    case 'filled': return list.length > 0;
    case 'empty': return !list.length;
    case 'not': return !list.some(x => low(x) === low(rule.value));
    case 'contains': return list.some(x => low(x).includes(low(rule.value)));
    case 'gt': return list.length > 0 && num(list[0]) > num(rule.value);
    case 'lt': return list.length > 0 && num(list[0]) < num(rule.value);
    default: return list.some(x => low(x) === low(rule.value));
  }
}
function shown(field, answers, fields) {
  if (field.type !== 'step') {
    const step = fields.slice(0, Math.max(0, fields.indexOf(field))).findLast(f => f.type === 'step');
    if (step && !shown(step, answers, fields)) return false;
  }
  const rules = rulesOf(field.showIf);
  if (!rules.length) return true;
  const ok = r => {
    const target = fields.find(f => f.key === r.key);
    return !!target && target !== field && shown(target, answers, fields) && holds(r, target, answers[r.key]);
  };
  return field.showIf.match === 'any' ? rules.some(ok) : rules.every(ok);
}
// The answers checked against the form: { value: [{ key, label, text }] } or { error: { label, reason } }.
// own: { assets: [{ id, name }], people: [{ id, name }], files: false when the space takes no file }
function checkAnswers(service, raw = {}, own = {}) {
  const answers = raw && typeof raw === 'object' ? raw : {};
  const out = [];
  for (const f of service.fields) {
    if (!shown(f, answers, service.fields)) continue;
    if (f.type === 'info') continue;
    if (f.type === 'step') { out.push({ key: f.key, label: f.label, step: true }); continue; }
    if (f.type === 'file' && own.files === false) continue;
    let v = answers[f.key];
    const refuse = reason => ({ error: { label: f.label, reason } });
    if (f.type === 'checkbox') {
      const on = v === true || v === 'true';
      if (f.required && !on) return refuse('required');
      out.push({ key: f.key, label: f.label, text: on ? 'oui' : 'non' });
      continue;
    }
    if (f.type === 'multi' || f.type === 'file') {
      const list = [...new Set((Array.isArray(v) ? v : v ? [v] : []).filter(x => typeof x === 'string').map(x => x.replace(/\s+/g, ' ').trim().slice(0, 200)).filter(Boolean))];
      if (!list.length) { if (f.required) return refuse('required'); continue; }
      if (f.type === 'multi' && list.some(x => !f.choices.includes(x))) return refuse('choice');
      out.push({ key: f.key, label: f.label, text: (f.type === 'file' ? list.slice(0, MAX_FILES) : f.choices.filter(c => list.includes(c))).join(', ') });
      continue;
    }
    v = (typeof v === 'object' ? '' : String(v ?? '')).trim().slice(0, f.type === 'textarea' ? 2000 : 300);
    if (!v) { if (f.required) return refuse('required'); continue; }
    if (f.type === 'number' && !NUMBER_RE.test(v)) return refuse('number');
    if (f.type === 'date' && !/^\d{4}-\d{2}-\d{2}$/.test(v)) return refuse('date');
    if (['select', 'radio'].includes(f.type) && !f.choices.includes(v)) return refuse('choice');
    if (f.type === 'email' && !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]{2,}$/.test(v)) return refuse('email');
    if (f.type === 'phone' && !/^\+?[\d\s().-]{4,30}$/.test(v)) return refuse('phone');
    if (f.type === 'asset' || f.type === 'person') {
      const found = (own[f.type === 'asset' ? 'assets' : 'people'] || []).find(x => String(x.id) === v);
      if (!found) return refuse('choice');
      out.push({ key: f.key, label: f.label, text: found.name, ...(f.type === 'asset' ? { assetId: found.id } : {}) });
      continue;
    }
    out.push({ key: f.key, label: f.label, text: v });
  }
  return { value: out.filter((r, i) => !r.step || (out[i + 1] && !out[i + 1].step)) }; // a step without any answer says nothing
}
const summaryOf = (service, rows) => [`🧾 **${service.name}**`, ...rows.map(r => (r.step ? `\n__${r.label}__` : `**${r.label}** : ${r.text}`))].join('\n');

// The colleagues a requester may name in a form: the contacts of their own organisation, by name only
async function colleagues(db, ids) {
  if (!ids.length) return [];
  return (await db(`SELECT DISTINCT c.id, c.display_name AS name FROM contact_identities ci JOIN contacts me ON me.id = ci.contact_id JOIN contacts c ON c.organization_id = me.organization_id
    WHERE ci.value IN (?) AND me.organization_id IS NOT NULL AND c.display_name <> '' ORDER BY c.display_name LIMIT 500`, [ids]).catch(() => [])).map(r => ({ id: r.id, name: r.name }));
}

// After the opening: the template of the service (type, team, priority) — the subject was given at the opening
async function applyTemplate({ db, client, guildId, ticketId, service }) {
  const tm = require('./ticketManager').createManager(db, client, guildId);
  const actor = { id: 'system', tag: `Catalogue · ${service.name}`, username: `Catalogue · ${service.name}`, source: 'system' };
  const t = service.template;
  if (t.type) {
    await db('UPDATE tickets SET ticket_type = ? WHERE id = ?', [t.type, ticketId]);
    await require('./slaPolicies').refreshQuietly(db, ticketId);
  }
  if (t.priority) await tm.setPriority(ticketId, t.priority, actor);
  if (t.teamId) {
    const [row] = await db('SELECT * FROM tickets WHERE id = ?', [ticketId]);
    if (row) await require('./teams').routeTicket({ db, tm, ticket: row, teamId: t.teamId, actor });
  }
  await db('UPDATE tickets SET catalog_service_id = ? WHERE id = ?', [service.id, ticketId]);
  if (service.orgApproval) await require('./orgApproval').request({ db, client, guildId, ticketId, service, tm });
}

// v8: the services a requester sees — those for everyone, and those of their organisations
// (a parent organisation's services count for its sub-organisations)
async function memberOrgs(db, ids) {
  const rows = await db('SELECT c.organization_id, o.parent_id FROM contact_identities ci JOIN contacts c ON c.id = ci.contact_id LEFT JOIN organizations o ON o.id = c.organization_id WHERE ci.value IN (?) AND c.organization_id IS NOT NULL', [ids.length ? ids : ['-']]).catch(() => []);
  return [...new Set(rows.flatMap(r => [r.organization_id, r.parent_id]).filter(Boolean).map(Number))];
}
const visibleTo = (service, orgs) => !service.organizationIds.length || service.organizationIds.some(id => orgs.includes(id));

module.exports = { memberOrgs, visibleTo, TYPES, listServices, serviceOf, cleanFields, saveService, deleteService, opsOf, shown, checkAnswers, colleagues, summaryOf, applyTemplate };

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
const COPIED = ['text', 'textarea', 'number', 'select', 'checkbox', 'date', 'radio', 'multi', 'email', 'phone'];
const MAX_SERVICES = 100, MAX_DELAY = 90, MAX_FIELDS = 60, MAX_RULES = 5, MAX_FILE_FIELDS = 3, MAX_FILES = 5;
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
  extraTickets: parseJsonField(r.extra_tickets, []) || [], // v14: tickets opened besides this one, children of it
  address: r.address || '', addressOpen: !!Number(r.address_open), // v14: /formulaire/<space>/<address>, with or without signing in
  followLink: !!Number(r.follow_link), // v14.9: the e-mails carry a link to the ticket alone (utils/followLinks.js)
  orgApproval: !!Number(r.org_approval), // v11: the organisation's manager agrees before the support
  // v19.2: or someone of the staff; the tasks added to the ticket, its SLA objective, and the delay told
  // to the requester (working days)
  approverId: r.approver_id || null, taskTemplateId: r.task_template_id || null, slaPolicyId: r.sla_policy_id || null, delayDays: r.delay_days || null,
  // v19.2: a draft waits beside what is offered (utils/catalogAdmin.js); null: never offered yet
  draft: parseJsonField(r.draft, null), draftAt: r.draft_at || null, draftBy: r.draft_by || null, publishedAt: r.published_at || null,
});
// What is written about a service, as the page sends it: a draft and a version hold this
const contentOf = ({ name, description, icon, category, fields, organizationIds, orgApproval, askMessage, extraTickets, address, addressOpen, followLink, approverId, taskTemplateId, slaPolicyId, delayDays, template }) =>
  ({ name, description, icon, category, fields, organizationIds, orgApproval, askMessage, extraTickets, address, addressOpen, followLink, approverId, taskTemplateId, slaPolicyId, delayDays, template });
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
    // v19.2: the answer also fills a custom field of the ticket
    const fieldId = COPIED.includes(type) && Number.isInteger(Number(f.fieldId)) && Number(f.fieldId) > 0 ? Number(f.fieldId) : null;
    if (fieldId && out.some(x => x.fieldId === fieldId)) return { error: `« ${label} » : une autre question remplit déjà ce champ personnalisé` };
    out.push({ key, label, type, choices, required: !SILENT.includes(type) && !!f.required, default: def, showIf: condition.value, ...(help ? { help } : {}), ...(fieldId ? { fieldId } : {}) });
  }
  return { value: out };
}

// The tickets a request opens besides its own (v14): « Arrivée d'un salarié » → one for the hardware, one
// for the accounts. Each has its subject, type, priority and team, an optional condition on the answers
// ({ match, rules }, as for a field) and what its team has to do (an internal note).
const MAX_EXTRA = 5;
const PRIORITIES = ['low', 'normal', 'urgent'];
async function cleanExtras(db, input, fields) {
  if (input === undefined || input === null) return { value: [] };
  if (!Array.isArray(input) || input.length > MAX_EXTRA) return { error: `${MAX_EXTRA} tickets supplémentaires au plus` };
  const out = [];
  for (const [i, x] of input.entries()) {
    const title = typeof x?.title === 'string' ? x.title.replace(/\s+/g, ' ').trim().slice(0, 100) : '';
    if (!title) return { error: `Ticket supplémentaire ${i + 1} : sujet requis` };
    const condition = cleanCondition(x.showIf, fields, title);
    if (condition.error) return condition;
    const teamId = x.teamId ? Number(x.teamId) : null;
    if (teamId && !(await db('SELECT 1 FROM teams WHERE id = ?', [teamId])).length) return { error: 'Équipe introuvable' };
    const taskTemplateId = x.taskTemplateId ? Number(x.taskTemplateId) : null;
    if (taskTemplateId && !(await db('SELECT 1 FROM task_templates WHERE id = ?', [taskTemplateId])).length) return { error: 'Modèle de tâches introuvable' };
    out.push({ title, ...(taskTemplateId ? { taskTemplateId } : {}), type: ['incident', 'request'].includes(x.type) ? x.type : null, priority: PRIORITIES.includes(x.priority) ? x.priority : null, teamId,
      note: typeof x.note === 'string' ? x.note.replace(/\r\n?/g, '\n').trim().slice(0, 1000) : '', showIf: condition.value });
  }
  return { value: out };
}
const ADDRESS_RE = /^[a-z0-9](?:[a-z0-9-]{0,48}[a-z0-9])?$/;
const cleanAddress = v => (typeof v === 'string' ? v : '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase().replace(/[\s_]+/g, '-');
// Why a form cannot be filled without signing in: it relies on knowing who asks
function openProblem(v) {
  if (v.organizationIds.length) return 'Un formulaire réservé à des organisations demande une connexion';
  if (v.orgApproval) return 'L\'accord du responsable de l\'organisation demande une connexion';
  return null;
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
  const extras = await cleanExtras(db, input.extraTickets, fields.value);
  if (extras.error) return extras;
  const approverId = input.approverId ? String(input.approverId) : null;
  if (approverId && input.orgApproval) return { error: 'Un seul accord par demande : le responsable de l\'organisation, ou une personne de l\'équipe' };
  if (approverId && !(await db("SELECT 1 FROM dashboard_users WHERE user_id = ? AND role IN ('support', 'fondateur')", [approverId])).length) return { error: 'Seul le staff de l\'espace peut donner cet accord' };
  const taskTemplateId = input.taskTemplateId ? Number(input.taskTemplateId) : null;
  if (taskTemplateId && !(await db('SELECT 1 FROM task_templates WHERE id = ?', [taskTemplateId])).length) return { error: 'Modèle de tâches introuvable' };
  const slaPolicyId = input.slaPolicyId ? Number(input.slaPolicyId) : null;
  if (slaPolicyId && !(await db('SELECT 1 FROM sla_policies WHERE id = ?', [slaPolicyId])).length) return { error: 'Objectif SLA introuvable' };
  const delayDays = input.delayDays === undefined || input.delayDays === null || input.delayDays === '' ? null : Number(input.delayDays);
  if (delayDays !== null && !(Number.isInteger(delayDays) && delayDays >= 1 && delayDays <= MAX_DELAY)) return { error: `Délai annoncé : de 1 à ${MAX_DELAY} jours ouvrés` };
  const copied = fields.value.map(f => f.fieldId).filter(Boolean);
  if (copied.length && Number((await db('SELECT COUNT(*) AS n FROM ticket_fields WHERE id IN (?)', [copied]))[0].n) < copied.length) return { error: 'Champ personnalisé introuvable' };
  if (extras.value.length && approverId) return { error: 'Avec un accord à donner, une demande n\'ouvre qu\'un seul ticket' };
  if (extras.value.length && input.orgApproval) return { error: 'Avec l\'accord du responsable de l\'organisation, une demande n\'ouvre qu\'un seul ticket' };
  const address = cleanAddress(input.address);
  if (address && !ADDRESS_RE.test(address)) return { error: 'Adresse du formulaire : des lettres sans accent, des chiffres et des tirets (50 caractères au plus)' };
  const addressOpen = !!address && !!input.addressOpen;
  const problem = addressOpen && openProblem({ organizationIds, orgApproval: !!input.orgApproval, fields: fields.value });
  if (problem) return { error: problem };
  return { value: {
    name, description: typeof input.description === 'string' ? input.description.trim().slice(0, 300) : '',
    icon: typeof input.icon === 'string' ? [...input.icon.trim()].slice(0, 4).join('') : '', category: typeof input.category === 'string' ? input.category.replace(/\s+/g, ' ').trim().slice(0, 60) : '',
    active: input.active !== false, fields: fields.value, organizationIds, orgApproval: !!input.orgApproval, askMessage: input.askMessage !== false,
    extraTickets: extras.value, address, addressOpen, followLink: addressOpen && !!input.followLink,
    approverId, taskTemplateId, slaPolicyId, delayDays,
    subject, type: ['incident', 'request'].includes(t.type) ? t.type : null, teamId, priority: ['low', 'normal', 'urgent'].includes(t.priority) ? t.priority : null,
  } };
}
// Checked as it would be saved: { value } or { error }
async function checkService(db, id, input) {
  const r = await clean(db, input);
  if (r.error) return r;
  const v = r.value;
  if (!v.askMessage && !v.fields.some(f => f.required)) return { error: 'Sans message libre, le formulaire doit avoir au moins un champ obligatoire' };
  if (v.address && (await db('SELECT 1 FROM catalog_services WHERE address = ? AND id <> ?', [v.address, id || 0])).length) return { error: `L'adresse « ${v.address} » est déjà celle d'un autre formulaire`, taken: true };
  const { subject, type, teamId, priority, ...rest } = v;
  return { value: v, content: contentOf({ ...rest, template: { subject, type, teamId, priority } }) };
}
async function saveService(db, id, input) {
  const r = await checkService(db, id, input);
  if (r.error) return r;
  const v = r.value;
  const vals = [v.name, v.description || null, v.icon || null, v.category || null, v.active ? 1 : 0, JSON.stringify(v.fields), v.subject, v.type, v.teamId, v.priority, v.organizationIds.length ? JSON.stringify(v.organizationIds) : null, v.orgApproval ? 1 : 0, v.askMessage ? 1 : 0, v.extraTickets.length ? JSON.stringify(v.extraTickets) : null, v.address || null, v.addressOpen ? 1 : 0, v.followLink ? 1 : 0, v.approverId, v.taskTemplateId, v.slaPolicyId, v.delayDays];
  if (id) {
    const res = await db('UPDATE catalog_services SET name = ?, description = ?, icon = ?, category = ?, active = ?, fields = ?, subject = ?, ticket_type = ?, team_id = ?, priority = ?, organization_ids = ?, org_approval = ?, ask_message = ?, extra_tickets = ?, address = ?, address_open = ?, follow_link = ?, approver_id = ?, task_template_id = ?, sla_policy_id = ?, delay_days = ?, published_at = IF(active = 1, COALESCE(published_at, NOW()), published_at) WHERE id = ?', [...vals, id]);
    if (!res.affectedRows) return { error: 'Service introuvable', status: 404 };
    return { ok: true, id };
  }
  const [n] = await db('SELECT COUNT(*) AS n, COALESCE(MAX(position), 0) AS pos FROM catalog_services');
  if (Number(n.n) >= MAX_SERVICES) return { error: `${MAX_SERVICES} services au plus` };
  const ins = await db('INSERT INTO catalog_services (name, description, icon, category, active, fields, subject, ticket_type, team_id, priority, organization_ids, org_approval, ask_message, extra_tickets, address, address_open, follow_link, approver_id, task_template_id, sla_policy_id, delay_days, published_at, position) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)', [...vals, v.active ? new Date() : null, Number(n.pos) + 1]);
  return { ok: true, id: ins.insertId };
}
async function deleteService(db, id) {
  const r = await db('DELETE FROM catalog_services WHERE id = ?', [id]);
  await db('DELETE FROM catalog_service_versions WHERE service_id = ?', [id]);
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
// own: { assets: [{ id, name }], people: [{ id, name }], files: false when the space takes no file, typed:
// true without signing in: the equipment and the colleague are written, never picked nor looked up,
// long: true for the opening forms, whose questions set their own length }
const REASONS = { required: 'portal.fieldRequired', number: 'portal.fieldNumber', date: 'portal.fieldDate', choice: 'portal.fieldChoice', email: 'portal.fieldEmail', phone: 'portal.fieldPhone' }; // the text of each refusal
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
    v = (typeof v === 'object' ? '' : String(v ?? '')).trim().slice(0, own.long ? 4000 : f.type === 'textarea' ? 2000 : 300);
    if (!v) { if (f.required) return refuse('required'); continue; }
    if (f.type === 'number' && !NUMBER_RE.test(v)) return refuse('number');
    if (f.type === 'date' && !/^\d{4}-\d{2}-\d{2}$/.test(v)) return refuse('date');
    if (['select', 'radio'].includes(f.type) && !f.choices.includes(v)) return refuse('choice');
    if (f.type === 'email' && !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]{2,}$/.test(v)) return refuse('email');
    if (f.type === 'phone' && !/^\+?[\d\s().-]{4,30}$/.test(v)) return refuse('phone');
    if (!own.typed && (f.type === 'asset' || f.type === 'person')) {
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
  if (service.slaPolicyId) await require('./slaPolicies').forcePolicy(db, ticketId, service.slaPolicyId).catch(err => console.error('catalogue: SLA', guildId, ticketId, err.message));
  // v19.2: the work starts once the agreement is given (utils/approvals.js adds the tasks then)
  const asked = service.orgApproval || service.approverId ? await require('./orgApproval').request({ db, client, guildId, ticketId, service, tm }) : null;
  if (service.taskTemplateId && !asked?.ok) {
    const added = await require('./tasks').applyTemplate(db, ticketId, service.taskTemplateId, actor, { guildId });
    if (added.error) console.error('catalogue: tâches', guildId, ticketId, added.error);
  }
}

// v19.2: the answers that also fill a custom field of the ticket. An answer the field cannot take (its
// choices have changed since…) stays in the first message only.
const fieldValue = (field, text) => require('./ticketFields').checkValue(field, field.type === 'text' ? String(text).replace(/\s+/g, ' ').slice(0, 200) : text);
async function saveAnswers(db, ticketId, service, rows) {
  const wanted = service.fields.filter(f => f.fieldId && rows.some(r => r.key === f.key));
  if (!wanted.length) return 0;
  const F = require('./ticketFields');
  const known = new Map((await db('SELECT * FROM ticket_fields WHERE active = 1 AND id IN (?)', [wanted.map(f => f.fieldId)])).map(f => [f.id, f]));
  const values = {};
  for (const f of wanted) {
    const field = known.get(f.fieldId), text = rows.find(r => r.key === f.key).text;
    const r = field ? fieldValue(field, text) : { error: 'gone' };
    if (!r.error && r.value) values[f.fieldId] = r.value;
  }
  await F.saveFieldValues(db, ticketId, values);
  return Object.keys(values).length;
}

// The other tickets of the request (v14), for the same requester: opened after the main one, children of
// it, without a second confirmation. One that cannot be opened is said on the main ticket, for the team
// to open it by hand. → [{ id, subject }]
async function openExtras({ db, client, guildId, user, service, answers, message, ticketId, confidential = false }) {
  const raw = answers && typeof answers === 'object' ? answers : {};
  const holdsFor = x => { const probe = { key: '', type: 'text', showIf: x.showIf }; return shown(probe, raw, service.fields); };
  const wanted = service.extraTickets.filter(holdsFor);
  if (!wanted.length) return [];
  const tm = require('./ticketManager').createManager(db, client, guildId);
  const actor = { id: 'system', tag: `Catalogue · ${service.name}`.slice(0, 100), username: `Catalogue · ${service.name}`.slice(0, 100), source: 'system' };
  // 'web': an internal note — the requester reads the 'system' ones (utils/memberPortal.js)
  const note = (id, content) => db("INSERT INTO ticket_notes (ticket_id, author_id, author_tag, content, source) VALUES (?, 'system', ?, ?, 'web')", [id, actor.tag, content]);
  const out = [];
  for (const x of wanted) {
    try {
      const r = await tm.createTicket(user, message, [], x.title, { forceNew: true, distinct: true, confidential });
      const id = r.ticket.id;
      out.push({ id, subject: x.title });
      // Linked before anything else: a child does not count in the daily limit of the requester
      const link = await require('./ticketLinks').setLink(db, ticketId, id, 'child', actor);
      if (link.error) console.error('catalogue: lien', guildId, ticketId, id, link.error);
      await applyTemplate({ db, client, guildId, ticketId: id, service: { id: service.id, name: service.name, template: { type: x.type, priority: x.priority, teamId: x.teamId }, taskTemplateId: x.taskTemplateId || null } });
      if (x.note) await note(id, `📌 ${x.note}`);
      require('./sse').broadcast('new_ticket', { id, ownerTag: user.username, subject: x.title }, guildId);
    } catch (err) {
      console.error('catalogue: ticket supplémentaire', guildId, ticketId, x.title, err.message);
      if (!out.some(o => o.subject === x.title)) await note(ticketId, `⚠️ Le ticket « ${x.title} » de cette demande n'a pas pu être ouvert : il est à ouvrir à la main.`).catch(() => null);
    }
  }
  return out;
}

// What a requester is told of a service: never what the ticket becomes (team, priority, tasks, custom
// fields…). v19.2: the usual delay, and whether an agreement comes first
const forRequester = ({ id, name, description, icon, category, fields, askMessage, delayDays, orgApproval, approverId }) =>
  ({ id, name, description, icon, category, fields: fields.map(({ fieldId, ...f }) => f), askMessage, delayDays, approval: orgApproval ? 'org' : approverId ? 'service' : null });
// On their ticket: { delayDays, asked } or null
async function followedBy(db, ticketId) {
  const [r] = await db(`SELECT s.delay_days, EXISTS (SELECT 1 FROM ticket_approvals a WHERE a.ticket_id = t.id AND a.status = 'pending' AND a.kind IN ('org', 'service')) AS asked
    FROM tickets t LEFT JOIN catalog_services s ON s.id = t.catalog_service_id WHERE t.id = ?`, [ticketId]).catch(() => []);
  return r && (r.delay_days || Number(r.asked)) ? { delayDays: r.delay_days || null, asked: !!Number(r.asked) } : null;
}

// The form behind an address (v14): one that is offered, in a space whose member space is on
async function serviceAt(db, address) {
  const a = String(address || '').toLowerCase();
  if (!ADDRESS_RE.test(a)) return null;
  return (await listServices(db, { activeOnly: true })).find(s => s.address === a) || null;
}

// v8: the services a requester sees — those for everyone, and those of their organisations
// (a parent organisation's services count for its sub-organisations)
async function memberOrgs(db, ids) {
  const rows = await db('SELECT c.organization_id, o.parent_id FROM contact_identities ci JOIN contacts c ON c.id = ci.contact_id LEFT JOIN organizations o ON o.id = c.organization_id WHERE ci.value IN (?) AND c.organization_id IS NOT NULL', [ids.length ? ids : ['-']]).catch(() => []);
  return [...new Set(rows.flatMap(r => [r.organization_id, r.parent_id]).filter(Boolean).map(Number))];
}
const visibleTo = (service, orgs) => !service.organizationIds.length || service.organizationIds.some(id => orgs.includes(id));

module.exports = { memberOrgs, visibleTo, TYPES, contentOf, listServices, serviceOf, cleanFields, checkService, saveService, fieldValue, saveAnswers, forRequester, followedBy, deleteService, opsOf, shown, checkAnswers, colleagues, summaryOf, applyTemplate, openExtras, serviceAt, REASONS };

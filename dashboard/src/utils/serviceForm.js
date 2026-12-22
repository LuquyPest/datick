// Rules of a form of the catalogue, on the side of the page (v14): the same as utils/catalog.js, which
// checks everything again. Which fields are shown, the screens they make, what is still missing.
export const SILENT = ['step', 'info'];
export const rulesOf = c => (!c ? [] : Array.isArray(c.rules) ? c.rules : c.key ? [{ key: c.key, op: 'is', value: c.equals ?? '' }] : []);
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
export function shownField(field, answers, fields) {
  if (field.type !== 'step') {
    const step = fields.slice(0, Math.max(0, fields.indexOf(field))).findLast(f => f.type === 'step');
    if (step && !shownField(step, answers, fields)) return false;
  }
  const rules = rulesOf(field.showIf);
  if (!rules.length) return true;
  const ok = r => {
    const target = fields.find(f => f.key === r.key);
    return !!target && target !== field && shownField(target, answers, fields) && holds(r, target, answers[r.key]);
  };
  return field.showIf.match === 'any' ? rules.some(ok) : rules.every(ok);
}

export const answered = (f, v) => (f.type === 'checkbox' ? !!v : Array.isArray(v) ? v.length > 0 : !!String(v ?? '').trim());
// The screens of a form: [{ step, fields }], without those hidden or left with nothing to show
export function screensOf(fields, answers) {
  const out = [{ step: null, fields: [] }];
  for (const f of fields) {
    if (!shownField(f, answers, fields)) continue;
    if (f.type === 'step') out.push({ step: f, fields: [] }); else out.at(-1).fields.push(f);
  }
  return out.filter(s => s.fields.length || s.step?.help);
}
export const ready = fields => answers => fields.every(f => SILENT.includes(f.type) || !f.required || answered(f, answers[f.key]));
// What the form starts with
export const defaultsOf = fields => Object.fromEntries(fields.filter(f => f.default).map(f => [f.key, f.type === 'checkbox' ? f.default === 'oui' : f.default]));

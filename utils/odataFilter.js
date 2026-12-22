// The $filter of an OData address (v14.5, web/routes/odata.js) → { sql, params } or { error }.
// What the reporting tools send for a refresh by period or a filtered table: comparisons (eq ne gt ge lt le)
// between a column and a value, « and », « or », « not », brackets. Columns come from utils/biData.js and
// values are always parameters: nothing of the address is written in the SQL.
const { columnOf } = require('./biData');

const OPS = { eq: '=', ne: '<>', gt: '>', ge: '>=', lt: '<', le: '<=' };
const TOKEN = /\s*(?:(\()|(\))|'((?:[^']|'')*)'|(\d{4}-\d\d-\d\d(?:T\d\d:\d\d(?::\d\d(?:\.\d+)?)?(?:Z|[+-]\d\d:\d\d))?)(?![\w.])|(-?\d+(?:\.\d+)?)(?![\w.])|([A-Za-z_]\w*))/y;
const MAX_TERMS = 30;

function tokens(text) {
  const out = [];
  TOKEN.lastIndex = 0;
  while (TOKEN.lastIndex < text.trimEnd().length) {
    const m = TOKEN.exec(text);
    if (!m) return null;
    out.push(m[1] ? { t: '(' } : m[2] ? { t: ')' } : m[3] !== undefined ? { t: 'value', kind: 'text', v: m[3].replace(/''/g, '\'') }
      : m[4] ? { t: 'value', kind: 'date', v: new Date(m[4]) } : m[5] ? { t: 'value', kind: 'number', v: Number(m[5]) } : { t: 'word', v: m[6] });
  }
  return out;
}

function parse(table, text) {
  const list = typeof text === 'string' && text.length <= 2000 ? tokens(text) : null;
  if (!list || !list.length) return { error: '$filter illisible' };
  let i = 0, terms = 0;
  const params = [];
  const word = w => list[i]?.t === 'word' && list[i].v === w;
  const bad = m => { throw Object.assign(new Error(m), { filter: true }); };
  const either = () => { let sql = both(); while (word('or')) { i++; sql = `(${sql} OR ${both()})`; } return sql; };
  const both = () => { let sql = one(); while (word('and')) { i++; sql = `(${sql} AND ${one()})`; } return sql; };
  const one = () => {
    if (++terms > MAX_TERMS) bad('$filter trop long');
    if (word('not')) { i++; return `NOT (${one()})`; }
    if (list[i]?.t === '(') {
      i++;
      const sql = either();
      if (list[i]?.t !== ')') bad('$filter : parenthèse manquante');
      i++;
      return `(${sql})`;
    }
    const col = list[i]?.t === 'word' ? columnOf(table, list[i].v) : null;
    if (!col) bad('$filter : colonne inconnue');
    const op = list[i + 1]?.t === 'word' && Object.prototype.hasOwnProperty.call(OPS, list[i + 1].v) ? OPS[list[i + 1].v] : null;
    if (!op) bad('$filter : seules les comparaisons eq, ne, gt, ge, lt, le sont prises en charge');
    const val = list[i + 2];
    i += 3;
    if (val?.t === 'word' && val.v === 'null') {
      if (op !== '=' && op !== '<>') bad('$filter : null se compare avec eq ou ne');
      return `${col[2]} IS ${op === '=' ? '' : 'NOT '}NULL`;
    }
    const kind = { int: 'number', number: 'number', text: 'text', date: 'date' }[col[1]];
    if (val?.t !== 'value' || val.kind !== kind || (kind === 'date' && isNaN(val.v))) bad('$filter : valeur invalide pour cette colonne');
    params.push(val.v);
    // « different from » keeps the rows without a value, as OData says
    return op === '<>' ? `(${col[2]} IS NULL OR ${col[2]} <> ?)` : `${col[2]} ${op} ?`;
  };
  try {
    const sql = either();
    if (i < list.length) bad('$filter illisible');
    return { sql, params };
  } catch (err) { if (err.filter) return { error: err.message }; throw err; }
}

module.exports = { parse };

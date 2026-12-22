// Report builder (v12, ROADMAP 3.7, conception/v12.md §3.27): the tickets opened over a period,
// grouped by one dimension in rows and, optionally, a second one in columns (cross table), with
// the measures chosen, and the same figures over the previous period of the same length.
// Read through GET /api/analytics/builder and exported as CSV (web/routes/analytics.js).
// Each figure is computed on the tickets of its cell, never added up from other cells: a total
// of medians is the median of all the tickets, not a sum.
const B = require('./breakdownReport');
const { median, percentile } = require('./stageStats');

const TIME_DIMENSIONS = ['month', 'week', 'weekday'];
const DIMENSIONS = [...B.DIMENSIONS, 'status', ...TIME_DIMENSIONS];
const MAX_ROWS = 200;
const MAX_COLS = 20; // other columns are grouped in « Autres » (the time ones are all kept)
const MAX_TIME_COLS = 60;
const OTHERS = '__others';
const WEEKDAYS = ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche'];

const minutes = (a, b) => Math.max(0, (new Date(b) - new Date(a)) / 60000);
const round1 = v => Math.round(v * 10) / 10;
const met = (list, due, done) => {
  const l = list.filter(t => t[due] && done(t));
  return l.length ? Math.round((100 * l.filter(t => new Date(done(t)) <= new Date(t[due])).length) / l.length) : null;
};
const responded = list => list.filter(t => t.first_response_at).map(t => minutes(t.created_at, t.first_response_at));
const resolved = list => list.filter(t => t.status === 'closed' && t.closed_at).map(t => minutes(t.created_at, t.closed_at));
const ratings = list => list.filter(t => t.rating != null).map(t => Number(t.rating));

// id → [label, how to compute it on a list of tickets, better when higher ('up') or lower ('down')]
const MEASURES = {
  opened: ['Tickets ouverts', l => l.length, null],
  closed: ['Fermés', l => resolved(l).length, null],
  stillOpen: ['Encore ouverts', l => l.filter(t => t.status !== 'closed').length, 'down'],
  firstResponseMedianMin: ['1re réponse, médiane (min)', l => { const v = median(responded(l)); return v == null ? null : Math.round(v); }, 'down'],
  firstResponseP90Min: ['1re réponse, 90e centile (min)', l => { const v = percentile(responded(l), 90); return v == null ? null : Math.round(v); }, 'down'],
  resolutionMedianHours: ['Résolution, médiane (h)', l => { const v = median(resolved(l)); return v == null ? null : round1(v / 60); }, 'down'],
  resolutionP90Hours: ['Résolution, 90e centile (h)', l => { const v = percentile(resolved(l), 90); return v == null ? null : round1(v / 60); }, 'down'],
  avgRating: ['Note moyenne', l => { const r = ratings(l); return r.length ? Math.round((r.reduce((a, b) => a + b, 0) / r.length) * 100) / 100 : null; }, 'up'],
  ttoMetPct: ['Prise en charge dans le délai (%)', l => met(l, 'tto_due_at', t => t.first_response_at), 'up'],
  ttrMetPct: ['Résolution dans le délai (%)', l => met(l, 'ttr_due_at', t => t.resolved_at || t.closed_at), 'up'],
  timeHours: ['Temps passé (h)', l => round1(l.reduce((n, t) => n + Number(t.seconds || 0), 0) / 3600), null],
};

const pad = n => String(n).padStart(2, '0');
const dayKey = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
function keyOf(by, t) {
  if (by === 'status') return t.status === 'closed' ? 'closed' : 'open';
  if (TIME_DIMENSIONS.includes(by)) {
    const d = new Date(t.created_at);
    if (by === 'month') return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
    if (by === 'weekday') return String(((d.getDay() + 6) % 7) + 1); // 1 = Monday
    const monday = new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7));
    return dayKey(monday);
  }
  return B.keyOf(by, t);
}
async function labeler(db, by) {
  if (by === 'status') return k => (k === 'closed' ? 'Fermés' : 'Ouverts');
  if (by === 'month') return k => k;
  if (by === 'week') return k => `Semaine du ${k}`;
  if (by === 'weekday') return k => WEEKDAYS[Number(k) - 1] || k;
  return B.labeler(db, by);
}

// The figures of each requested measure on a list of tickets
const figures = (list, measures) => Object.fromEntries(measures.map(m => [m, MEASURES[m][1](list)]));
const group = (list, by) => {
  const g = new Map();
  for (const t of list) { const k = keyOf(by, t); if (!g.has(k)) g.set(k, []); g.get(k).push(t); }
  return g;
};

// Options read from the request (web/routes/analytics.js): unknown values fall back, never throw
function options(q = {}) {
  const rows = DIMENSIONS.includes(q.rows) ? q.rows : 'team';
  const cols = DIMENSIONS.includes(q.cols) && q.cols !== rows ? q.cols : null;
  let measures = String(q.measures || '').split(',').filter(m => Object.prototype.hasOwnProperty.call(MEASURES, m));
  measures = [...new Set(measures)];
  if (!measures.length) measures = ['opened'];
  if (cols) measures = measures.slice(0, 1); // a cross table shows one measure
  return { rows, cols, measures, compare: q.compare === '1' || q.compare === 'true' || q.compare === true };
}

// Columns: the most frequent ones, the others grouped; in time order for a time dimension
function columnsOf(tickets, cols, colLabel) {
  const time = TIME_DIMENSIONS.includes(cols);
  const counts = [...group(tickets, cols).entries()].map(([key, l]) => ({ key, n: l.length }));
  if (time) counts.sort((a, b) => a.key.localeCompare(b.key, 'en', { numeric: true }));
  else counts.sort((a, b) => b.n - a.n || colLabel(a.key).localeCompare(colLabel(b.key)));
  const max = time ? MAX_TIME_COLS : MAX_COLS;
  const kept = counts.slice(0, counts.length > max ? max - 1 : max);
  const keptKeys = new Set(kept.map(c => c.key));
  const columns = kept.map(c => ({ key: c.key, label: colLabel(c.key) }));
  if (counts.length > kept.length) columns.push({ key: OTHERS, label: 'Autres' });
  return { columns, colOf: t => { const k = keyOf(cols, t); return keptKeys.has(k) ? k : OTHERS; } };
}

// The tickets behind a figure (v14.5, utils/drill.js): of a row, of a column, or of the whole table when
// they are not given; for a measure, those it is computed on (for a share of deadlines met: the ones missed)
const missed = (due, done) => t => t[due] && done(t) && new Date(done(t)) > new Date(t[due]);
const answeredT = t => t.first_response_at, closedT = t => t.status === 'closed' && t.closed_at;
const BEHIND = {
  opened: () => true, closed: closedT, stillOpen: t => t.status !== 'closed',
  firstResponseMedianMin: answeredT, firstResponseP90Min: answeredT, resolutionMedianHours: closedT, resolutionP90Hours: closedT,
  avgRating: t => t.rating != null, timeHours: t => Number(t.seconds) > 0,
  ttoMetPct: missed('tto_due_at', t => t.first_response_at), ttrMetPct: missed('ttr_due_at', t => t.resolved_at || t.closed_at),
};
async function idsBehind(db, vis, { rows, cols, measure, row = null, col = null }, period) {
  let list = await B.fetchTickets(db, vis, period);
  if (cols && col !== null) { const { colOf } = columnsOf(list, cols, await labeler(db, cols)); list = list.filter(t => colOf(t) === col); }
  if (row !== null) list = list.filter(t => keyOf(rows, t) === row);
  return list.filter(BEHIND[measure]).map(t => t.id);
}

// period: { from, to } (Date, to excluded)
async function build(db, vis, { rows, cols, measures, compare }, period) {
  const length = period.to - period.from;
  const previous = compare ? { from: new Date(period.from.getTime() - length), to: new Date(period.from) } : null;
  const [tickets, before] = await Promise.all([
    B.fetchTickets(db, vis, period),
    previous ? B.fetchTickets(db, vis, previous) : null,
  ]);
  const [rowLabel, colLabel] = await Promise.all([labeler(db, rows), cols ? labeler(db, cols) : null]);
  const timeRows = TIME_DIMENSIONS.includes(rows), timeCols = cols && TIME_DIMENSIONS.includes(cols);

  const { columns, colOf } = cols ? columnsOf(tickets, cols, colLabel) : { columns: null, colOf: null };
  const cellsOf = list => {
    if (!cols) return undefined;
    const by = new Map();
    for (const t of list) { const k = colOf(t); if (!by.has(k)) by.set(k, []); by.get(k).push(t); }
    return Object.fromEntries(columns.map(c => [c.key, figures(by.get(c.key) || [], measures)]));
  };

  const prevGroups = before ? group(before, rows) : null;
  // A time dimension does not compare group by group (last month is not this month): only the total
  const comparable = before && !timeRows && !timeCols;
  const lines = [...group(tickets, rows).entries()].map(([key, list]) => {
    const prevList = comparable ? prevGroups.get(key) || [] : null;
    return {
      key, label: rowLabel(key), tickets: list.length,
      total: figures(list, measures),
      prev: prevList ? figures(prevList, measures) : null,
      cells: cellsOf(list),
      prevCells: prevList && cols ? (() => {
        const by = new Map();
        for (const t of prevList) { const k = colOf(t); if (!by.has(k)) by.set(k, []); by.get(k).push(t); }
        return Object.fromEntries(columns.map(c => [c.key, figures(by.get(c.key) || [], measures)]));
      })() : null,
    };
  });
  if (timeRows) lines.sort((a, b) => a.key.localeCompare(b.key, 'en', { numeric: true }));
  else lines.sort((a, b) => b.tickets - a.tickets || a.label.localeCompare(b.label));

  return {
    rows, cols, measures, compare,
    period: { from: period.from, to: period.to },
    previous: previous ? { from: previous.from, to: previous.to, tickets: before.length } : null,
    total: tickets.length,
    truncated: tickets.length >= B.MAX_TICKETS || (before?.length || 0) >= B.MAX_TICKETS,
    columns,
    lines: lines.slice(0, MAX_ROWS),
    moreLines: Math.max(0, lines.length - MAX_ROWS),
    grand: { total: figures(tickets, measures), prev: before ? figures(before, measures) : null, cells: cellsOf(tickets) },
  };
}

const DIMENSION_LABEL = {
  team: 'Équipe', category: 'Catégorie', subject: 'Sujet', channel: 'Canal', type: 'Type', organization: 'Organisation',
  assignee: 'Personne', priority: 'Priorité', status: 'État', month: 'Mois', week: 'Semaine', weekday: 'Jour de la semaine',
};

// The table as CSV rows (header first): one column per measure (and its previous value), or per column of the cross table
function csvRows(r) {
  const head = [DIMENSION_LABEL[r.rows]];
  const out = [];
  if (r.cols) {
    const m = r.measures[0];
    head.push(...r.columns.map(c => c.label), 'Total');
    out.push(head);
    for (const l of r.lines) out.push([l.label, ...r.columns.map(c => l.cells[c.key][m] ?? ''), l.total[m] ?? '']);
    out.push(['Total', ...r.columns.map(c => r.grand.cells[c.key][m] ?? ''), r.grand.total[m] ?? '']);
    return out;
  }
  for (const m of r.measures) head.push(MEASURES[m][0], ...(r.compare ? [`${MEASURES[m][0]}, période précédente`] : []));
  out.push(head);
  const line = (label, total, prev) => [label, ...r.measures.flatMap(m => [total[m] ?? '', ...(r.compare ? [prev ? (prev[m] ?? '') : ''] : [])])];
  for (const l of r.lines) out.push(line(l.label, l.total, l.prev));
  out.push(line('Total', r.grand.total, r.grand.prev));
  return out;
}

module.exports = { idsBehind, build, options, csvRows, DIMENSIONS, TIME_DIMENSIONS, MEASURES, DIMENSION_LABEL, OTHERS };

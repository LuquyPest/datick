// Workload forecast (v14.3): how many tickets to expect over the next two or four weeks, from the last
// twelve. Kept simple enough to be explained on the page, with its margin and its past error:
//   - each day of the week has its own average, where a recent week counts more (× WEIGHT per week back);
//   - the exceptional closed days of the calendar are left out of the averages, and forecast like the
//     calmest day of the week;
//   - the range holds 8 days out of 10: the spread seen on that day of the week, at least the one of a
//     count of that size (Poisson);
//   - « error »: the same method run on each of the last four weeks, with only what was known before.
// Below MIN_DAYS of history, no figure at all. `vis`: visibility of the reader, as in teamStats.js.
const HISTORY = 84, MIN_DAYS = 28, WEIGHT = 0.85, Z80 = 1.2816;
const HORIZONS = [14, 28];
const TIMED_MIN = 10; // tickets with time spent needed to speak of hours

const DAY = 864e5;
const ms = key => Date.parse(`${key}T00:00:00Z`);
const shift = (key, n) => new Date(ms(key) + n * DAY).toISOString().slice(0, 10);
const weekday = key => new Date(ms(key)).getUTCDay();
const range = (from, n) => Array.from({ length: n }, (_, i) => shift(from, i));
const r1 = n => Math.round(n * 10) / 10;
const sum = a => a.reduce((x, y) => x + y, 0);

// counts: Map(day → number); days: the days known, oldest first; closed(day) → exceptional closed day.
// → day => { mean, sd }
function model(counts, days, closed = () => false) {
  const last = days[days.length - 1];
  const per = Array.from({ length: 7 }, () => []);
  for (const d of days) if (!closed(d)) per[weekday(d)].push([counts.get(d) || 0, WEIGHT ** Math.floor((ms(last) - ms(d)) / (7 * DAY))]);
  const stat = per.map(list => {
    const w = sum(list.map(x => x[1]));
    if (!w) return null;
    const mean = sum(list.map(([v, k]) => v * k)) / w;
    return { mean, sd: Math.sqrt(Math.max(sum(list.map(([v, k]) => k * (v - mean) ** 2)) / w, mean)) };
  });
  const calm = stat.filter(Boolean).sort((a, b) => a.mean - b.mean)[0] || { mean: 0, sd: 0 };
  return d => (closed(d) ? calm : stat[weekday(d)] || calm);
}

// How far the method was from what happened, over the last four full weeks: average gap in %, or null
function pastError(counts, days, closed) {
  const gaps = [];
  for (let k = 4; k >= 1; k--) {
    const cut = days.length - 7 * k;
    if (cut < MIN_DAYS) return null;
    const at = model(counts, days.slice(0, cut), closed), week = days.slice(cut, cut + 7);
    const real = sum(week.map(d => counts.get(d) || 0));
    if (real) gaps.push(Math.abs(sum(week.map(d => at(d).mean)) - real) / real);
  }
  return gaps.length ? Math.round((sum(gaps) / gaps.length) * 100) : null;
}

async function forecast(db, vis, { days: asked, teamId = null } = {}) {
  const horizon = HORIZONS.includes(Number(asked)) ? Number(asked) : HORIZONS[0];
  const team = teamId ? 'AND t.team_id = ?' : '', teamP = teamId ? [teamId] : [];
  const where = `${vis.sql} ${team}`, params = [...vis.params, ...teamP];
  const [{ today }] = await db("SELECT DATE_FORMAT(CURDATE(), '%Y-%m-%d') AS today");
  const perDay = async col => new Map((await db(`SELECT DATE_FORMAT(t.${col}, '%Y-%m-%d') AS d, COUNT(*) AS n FROM tickets t
    WHERE t.${col} >= CURDATE() - INTERVAL ${HISTORY} DAY AND t.${col} < CURDATE() AND t.merged_into IS NULL AND ${where} GROUP BY d`, params)).map(r => [r.d, Number(r.n)]));
  const [opened, closedPerDay, [first], [open], [time], cal] = await Promise.all([
    perDay('created_at'), perDay('closed_at'),
    db(`SELECT DATEDIFF(CURDATE(), MIN(t.created_at)) AS age FROM tickets t WHERE ${where}`, params),
    db(`SELECT COUNT(*) AS n FROM tickets t WHERE t.status = 'open' AND ${where}`, params),
    db(`SELECT COUNT(DISTINCT t.id) AS n, SUM(tt.seconds) AS s FROM tickets t JOIN ticket_time tt ON tt.ticket_id = t.id
      WHERE t.closed_at >= CURDATE() - INTERVAL ${HISTORY} DAY AND tt.seconds > 0 AND ${where}`, params),
    require('./calendars').calendarForTicket(db, { team_id: teamId }),
  ]);
  const known = Math.min(HISTORY, Number(first?.age) || 0);
  const out = { horizon, today, known, needed: MIN_DAYS, ready: known >= MIN_DAYS, open: Number(open.n) };
  if (!out.ready) return out;

  const past = range(shift(today, -known), known);
  const closedDays = cal?.closed || [];
  const closed = d => closedDays.some(c => d >= c.from && d <= (c.to || c.from));
  const arrivals = model(opened, past, closed), leaving = model(closedPerDay, past, closed);
  const staff = await presence(db, teamId, today, horizon);
  let backlog = out.open;
  const next = range(today, horizon).map((date, i) => {
    const a = arrivals(date);
    backlog = Math.max(0, backlog + a.mean - leaving(date).mean);
    return {
      date, expected: r1(a.mean), low: Math.max(0, Math.floor(a.mean - Z80 * a.sd)), high: Math.ceil(a.mean + Z80 * a.sd),
      closed: closed(date), open: Math.round(backlog), present: staff.total ? staff.total - staff.away[i] : null,
    };
  });
  const raw = range(today, horizon).map(d => arrivals(d));
  const total = sum(raw.map(a => a.mean)), sd = Math.sqrt(sum(raw.map(a => a.sd ** 2)));
  const before = sum(past.slice(-horizon).map(d => opened.get(d) || 0));
  const timed = Number(time.n) || 0, perTicket = timed >= TIMED_MIN ? Number(time.s) / timed / 3600 : null;
  return {
    ...out,
    history: past.slice(-28).map(date => ({ date, count: opened.get(date) || 0 })),
    next,
    total: { expected: Math.round(total), low: Math.max(0, Math.round(total - Z80 * sd)), high: Math.round(total + Z80 * sd) },
    // Compared with as many days just before today, when they are all known
    before: known >= horizon ? before : null,
    change: known >= horizon && before ? Math.round(((total - before) / before) * 100) : null,
    openAtEnd: next[next.length - 1].open,
    hours: perTicket === null ? null : { perTicket: r1(perTicket), total: Math.round(perTicket * total), timed },
    staff: staff.total,
    error: pastError(opened, past, closed),
  };
}

// The staff of the space (or of the team), and how many are away each day
async function presence(db, teamId, today, horizon) {
  const people = teamId
    ? await db("SELECT m.user_id FROM team_members m JOIN dashboard_users u ON u.user_id = m.user_id WHERE m.team_id = ? AND u.role IN ('support', 'fondateur')", [teamId])
    : await db("SELECT user_id FROM dashboard_users WHERE role IN ('support', 'fondateur')");
  const ids = people.map(p => p.user_id), away = Array(horizon).fill(0);
  if (!ids.length) return { total: 0, away };
  const rows = await db(`SELECT user_id, DATE_FORMAT(starts_at, '%Y-%m-%d') AS a, DATE_FORMAT(ends_at - INTERVAL 1 SECOND, '%Y-%m-%d') AS b FROM staff_absences
    WHERE state <> 'done' AND user_id IN (?) AND ends_at > ? AND starts_at < ?`, [ids, today, shift(today, horizon)]);
  range(today, horizon).forEach((d, i) => { away[i] = new Set(rows.filter(r => d >= r.a && d <= r.b).map(r => r.user_id)).size; });
  return { total: ids.length, away };
}

const CSV_HEADER = ['Jour', 'Tickets attendus', 'Au moins', 'Au plus', 'Ouverts en fin de journée', 'Personnes présentes'];
const csvRows = f => (f.next || []).map(d => [d.date, d.expected, d.low, d.high, d.open, d.present ?? '']);

module.exports = { HORIZONS, MIN_DAYS, model, pastError, forecast, CSV_HEADER, csvRows };

// Reports sent by e-mail on a schedule (v5.6, conception/v5.md §3.16): a breakdown report
// (utils/breakdownReport.js) by team, organisation, person… over the last N days, as XLSX, PDF or
// CSV, every week or every month, to chosen addresses. Computed with what its author sees.
// Founders send them to any address; the view_audit permission only to their own.
const { csvCell } = require('./csv');
const exportLib = require('./reportExport');
const report = require('./breakdownReport');
const recurring = require('./recurring');
const builder = require('./reportBuilder');
const sendings = require('./reportSendings');
const { parseJsonField } = require('./jsonField');

const FORMATS = ['xlsx', 'pdf', 'csv'];
const MAX = 30;
const EMAIL_RE = /^[^\s@]{1,64}@[^\s@]{1,253}\.[^\s@]{1,63}$/;
const BY_NAME = { team: 'équipe', category: 'catégorie', subject: 'sujet', channel: 'canal', type: 'type', organization: 'organisation', assignee: 'personne', priority: 'priorité' };

// { buffer, type } of a table in a format
async function renderRows(rows, fmt, { sheet, title, subtitle }) {
  if (fmt === 'xlsx') return { buffer: exportLib.xlsx(rows, { sheet: sheet.replace(/[\\/?*[\]:]/g, ' ') }), type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' };
  if (fmt === 'pdf') return { buffer: await exportLib.pdf(rows, { title, subtitle }), type: 'application/pdf' };
  return { buffer: Buffer.from(`\ufeff${rows.map(l => l.map(csvCell).join(',')).join('\r\n')}`), type: 'text/csv; charset=utf-8' };
}
// The same, of a report by group
function render(r, fmt) {
  const period = r.from ? `du ${r.from.toISOString().slice(0, 10)} au ${new Date(r.to.getTime() - 864e5).toISOString().slice(0, 10)}` : `${r.days} derniers jours`, by = `par ${BY_NAME[r.by] || r.by}`;
  return renderRows([report.CSV_HEADER, ...report.csvRows(r)], fmt, { sheet: `P${by.slice(1)}`, title: `Rapport ${by}`, subtitle: `${period} · ${r.total} ticket(s)` });
}

// content (v19.1): breakdown (one row per group, as before), builder (a table of the report builder, its
// choices in options), monthly (the PDF of the month before)
const CONTENTS = ['breakdown', 'builder', 'monthly'];
const shape = x => ({ id: x.id, name: x.name, content: CONTENTS.includes(x.content) ? x.content : 'breakdown', options: parseJsonField(x.options, null), by: x.dimension, days: x.days, format: x.format, frequency: x.frequency, weekday: x.weekday, monthday: x.monthday, time: x.run_time,
  timezone: x.timezone, recipients: JSON.parse(x.recipients || '[]'), active: !!Number(x.active), nextRunAt: x.next_run_at, lastSentAt: x.last_sent_at, ownerId: x.owner_id });
async function list(db, { ownerId = null } = {}) {
  return (await db(`SELECT * FROM scheduled_reports ${ownerId ? 'WHERE owner_id = ?' : ''} ORDER BY name`, ownerId ? [ownerId] : []).catch(() => [])).map(shape);
}

async function ownEmail(userId) {
  const [a] = await require('./globalDb').globalQuery('SELECT email FROM accounts WHERE id = ? AND email_verified = 1', [String(userId)]).catch(() => []);
  return a?.email ? String(a.email).toLowerCase() : null;
}
// draft: for the preview, without a name nor an address yet
async function clean(input = {}, { isFounder, userId }, { draft = false } = {}) {
  const name = typeof input.name === 'string' ? input.name.replace(/\s+/g, ' ').trim().slice(0, 80) : '';
  if (!name && !draft) return { error: 'Nom du rapport requis' };
  const content = input.content === undefined ? 'breakdown' : input.content;
  if (!CONTENTS.includes(content)) return { error: 'Contenu du rapport inconnu' };
  // The PDF of the month: one format, once a month
  if (content === 'monthly') input = { ...input, by: 'team', days: 30, format: 'pdf', frequency: 'monthly' };
  let options = null;
  if (content === 'builder') {
    if (!builder.DIMENSIONS.includes(input.options?.rows)) return { error: 'Regroupement inconnu' };
    const o = input.options;
    options = builder.options({ ...o, measures: Array.isArray(o.measures) ? o.measures.join(',') : o.measures });
    input = { ...input, by: 'team' };
  }
  if (!report.DIMENSIONS.includes(input.by)) return { error: 'Regroupement inconnu' };
  if (!FORMATS.includes(input.format)) return { error: 'Format : xlsx, pdf ou csv' };
  if (!['weekly', 'monthly'].includes(input.frequency)) return { error: 'Envoi chaque semaine ou chaque mois' };
  const days = Number(input.days);
  if (!Number.isInteger(days) || days < 1 || days > 365) return { error: 'Période : de 1 à 365 jours' };
  const recipients = [...new Set((Array.isArray(input.recipients) ? input.recipients : String(input.recipients || '').split(/[\s,;]+/)).map(e => String(e).trim().toLowerCase()).filter(Boolean))].slice(0, 20);
  if ((!recipients.length && !draft) || recipients.some(e => !EMAIL_RE.test(e) || e.length > 254)) return { error: 'Indique des adresses e-mail valides' };
  if (!isFounder && !(draft && !recipients.length)) {
    const mine = await ownEmail(userId);
    if (!mine || recipients.some(e => e !== mine)) return { error: 'Tu ne peux l\'envoyer qu\'à ta propre adresse vérifiée (les fondateurs à n\'importe qui)' };
  }
  const sched = { frequency: input.frequency === 'monthly' ? 'monthly' : 'weekly', weekday: Number.isInteger(Number(input.weekday)) ? Number(input.weekday) % 7 : 1,
    monthday: Math.min(Math.max(Number(input.monthday) || 1, 1), 28), time: /^([01]\d|2[0-3]):[0-5]\d$/.test(input.time || '') ? input.time : '08:00',
    timezone: require('./calendars').validTz(input.timezone) ? input.timezone : 'Europe/Paris' };
  return { value: { name, content, options, by: input.by, days, format: input.format, recipients, active: input.active !== false, ...sched } };
}
async function save(db, id, input, actor) {
  const r = await clean(input, actor);
  if (r.error) return r;
  const v = r.value;
  const next = v.active ? recurring.nextRun(v) : null;
  const vals = [v.name, v.content, v.options ? JSON.stringify(v.options) : null, v.by, v.days, v.format, v.frequency, v.weekday, v.monthday, v.time, v.timezone, JSON.stringify(v.recipients), v.active ? 1 : 0, next];
  if (id) {
    const res = await db(`UPDATE scheduled_reports SET name = ?, content = ?, options = ?, dimension = ?, days = ?, format = ?, frequency = ?, weekday = ?, monthday = ?, run_time = ?, timezone = ?, recipients = ?, active = ?, next_run_at = ?
      WHERE id = ?${actor.isFounder ? '' : ' AND owner_id = ?'}`, [...vals, id, ...(actor.isFounder ? [] : [actor.userId])]);
    return res.affectedRows ? { ok: true, id } : { error: 'Rapport introuvable', status: 404 };
  }
  const [n] = await db('SELECT COUNT(*) AS n FROM scheduled_reports');
  if (Number(n.n) >= MAX) return { error: `${MAX} rapports programmés au plus` };
  const ins = await db(`INSERT INTO scheduled_reports (name, content, options, dimension, days, format, frequency, weekday, monthday, run_time, timezone, recipients, active, next_run_at, owner_id)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, [...vals, actor.userId]);
  return { ok: true, id: ins.insertId };
}
async function remove(db, id, actor) {
  const r = await db(`DELETE FROM scheduled_reports WHERE id = ?${actor.isFounder ? '' : ' AND owner_id = ?'}`, [id, ...(actor.isFounder ? [] : [actor.userId])]);
  return r.affectedRows ? { ok: true } : { error: 'Rapport introuvable', status: 404 };
}

// The monthly report counts every ticket, restricted ones included: only for those who may download it
async function maySeeAll(db, userId) {
  const [u] = await db('SELECT role FROM dashboard_users WHERE user_id = ?', [String(userId)]);
  return u?.role === 'fondateur' || (!!u && (await require('./gradePermissions').getUserPermissions(String(userId), db)).has('view_audit'));
}
const spaceName = async guildId => (await require('./globalDb').globalQuery('SELECT guild_name FROM guilds WHERE guild_id = ?', [guildId]).catch(() => []))[0]?.guild_name || 'Support';
const day = d => d.toISOString().slice(0, 10);

// What a report holds at that moment, with its author's visibility: the file, its table, the e-mail that carries it
async function produce(db, guildId, rec, now = Date.now()) {
  const space = await spaceName(guildId), name = rec.name || 'Rapport';
  if (rec.content === 'monthly') {
    if (!await maySeeAll(db, rec.ownerId)) throw Object.assign(new Error('Permission insuffisante'), { reason: 'rights' });
    const M = require('./monthlyReport'), month = M.previousMonth(new Date(now)), stats = await M.computeMonthlyStats(db, month);
    return { buffer: await M.renderReportPdf(stats, space), type: 'application/pdf', filename: `rapport-${month}.pdf`, rows: null, stats, month: stats.label, total: stats.opened,
      template: 'scheduledMonthly', vars: { space, name, month: stats.label, opened: stats.opened, closed: stats.closed } };
  }
  const vis = await require('./planning').visFor(db, rec.ownerId);
  if (rec.content === 'builder') {
    const period = { from: new Date(now - rec.days * 864e5), to: new Date(now) };
    const r = await builder.build(db, vis, rec.options, period), rows = builder.csvRows(r);
    const out = await renderRows(rows, rec.format, { sheet: name, title: name, subtitle: `${rec.days} derniers jours · ${r.total} ticket(s)` });
    return { ...out, filename: `rapport-${r.rows}${r.cols ? `-${r.cols}` : ''}-${day(period.to)}.${rec.format}`, rows, period, total: r.total, template: 'scheduledReport', vars: { space, name, days: rec.days, total: r.total } };
  }
  const r = await report.breakdown(db, vis, { by: rec.by, days: rec.days }), out = await render(r, rec.format);
  return { ...out, filename: `rapport-${rec.by}-${day(new Date(now))}.${rec.format}`, rows: [report.CSV_HEADER, ...report.csvRows(r)], period: { from: new Date(now - rec.days * 864e5), to: new Date(now) },
    total: r.total, template: 'scheduledReport', vars: { space, name, days: rec.days, total: r.total } };
}

// Builds a report and sends it to each of its addresses: one that refuses it does not deprive the others.
// Always written in the history (utils/reportSendings.js). { sent, failed: [{ to, why }], result, reason }
async function sendNow(db, guildId, rec, { mode = 'auto', to = rec.recipients, now = Date.now() } = {}) {
  const line = { kind: 'scheduled', refId: rec.id, name: rec.name, ownerId: rec.ownerId, mode, format: rec.format };
  let out;
  try { out = await produce(db, guildId, rec, now); } catch (err) {
    const reason = err.reason || 'build';
    if (reason === 'build') require('./logger').error('Rapport programmé', { guildId, id: rec.id || null, err: err.message });
    await sendings.write(db, { ...line, recipients: to.map(x => ({ to: x, ok: false })), result: 'failed', reason });
    return { sent: 0, failed: to.map(x => ({ to: x, why: reason })), result: 'failed', reason };
  }
  const done = [];
  for (const x of to) {
    try {
      await require('./instanceMail').sendInstanceMail({ to: x, template: out.template, vars: out.vars, attachments: [{ filename: out.filename, content: out.buffer, contentType: out.type }] });
      done.push({ to: x, ok: true });
    } catch (err) { done.push({ to: x, ok: false, why: sendings.reasonOf(err) }); }
  }
  const failed = done.filter(x => !x.ok), sent = done.length - failed.length;
  const result = !failed.length ? 'done' : sent ? 'partial' : 'failed', reason = failed[0]?.why || null;
  await sendings.write(db, { ...line, recipients: done, total: out.total, result, reason });
  return { sent, failed, result, reason };
}

// What would leave now, without sending it (v19.1). input: the form, saved or not; « id » keeps its author's view
async function draftOf(db, input, actor) {
  const r = await clean(input, actor, { draft: true });
  if (r.error) return r;
  let ownerId = actor.userId;
  if (input.id) {
    const [now] = await db(`SELECT owner_id FROM scheduled_reports WHERE id = ?${actor.isFounder ? '' : ' AND owner_id = ?'}`, [Number(input.id) || 0, ...(actor.isFounder ? [] : [actor.userId])]);
    if (!now) return { error: 'Rapport introuvable', status: 404 };
    ownerId = now.owner_id;
  }
  return { rec: { ...r.value, id: Number(input.id) || null, ownerId } };
}
const SHOWN = 8;
async function preview(db, guildId, input, actor, now = Date.now()) {
  const d = await draftOf(db, input, actor);
  if (d.error) return d;
  let out;
  try { out = await produce(db, guildId, d.rec, now); } catch (err) { if (err.reason !== 'rights') throw err; return { error: 'Son auteur ne peut plus voir ce rapport : il ne partirait pas', status: 409 }; }
  const mail = require('./instanceMail').renderMail(out.template, 'fr', out.vars), next = [];
  for (let at = now; next.length < 3;) { const n = recurring.nextRun(d.rec, at); if (!n) break; next.push(n); at = n.getTime(); }
  const [header, ...rows] = out.rows || [[]];
  return { subject: mail.subject, text: mail.text, total: out.total, period: out.period || null, month: out.month || null, next, file: { name: out.filename, size: out.buffer.length, format: d.rec.format },
    table: out.rows ? { header, rows: rows.slice(0, SHOWN), more: Math.max(0, rows.length - SHOWN) } : null, stats: out.stats || null };
}
async function previewFile(db, guildId, input, actor) {
  const d = await draftOf(db, input, actor);
  if (d.error) return d;
  try { return await produce(db, guildId, d.rec); } catch (err) { if (err.reason !== 'rights') throw err; return { error: 'Son auteur ne peut plus voir ce rapport : il ne partirait pas', status: 409 }; }
}
// To oneself only, at the address of one's account
async function test(db, guildId, input, actor) {
  const mine = await ownEmail(actor.userId);
  if (!mine) return { error: 'Confirme d\'abord une adresse e-mail dans ton profil', status: 400 };
  const d = await draftOf(db, { ...input, recipients: [] }, actor);
  if (d.error) return d;
  if (await sendings.recent(db, { ownerId: String(actor.userId), mode: 'test' }) >= 3) return { error: 'Trop d\'essais d\'affilée : réessaie dans une minute', status: 429 };
  return { ...await sendNow(db, guildId, { ...d.rec, ownerId: String(actor.userId), name: d.rec.name || 'Rapport' }, { mode: 'test', to: [mine] }), to: mine };
}
// To its addresses, without changing its next date
async function sendSaved(db, guildId, id, actor) {
  const [x] = await db(`SELECT * FROM scheduled_reports WHERE id = ?${actor.isFounder ? '' : ' AND owner_id = ?'}`, [id, ...(actor.isFounder ? [] : [actor.userId])]);
  if (!x) return { error: 'Rapport introuvable', status: 404 };
  if (await sendings.recent(db, { refId: x.id, mode: 'manual' })) return { error: 'Ce rapport vient de partir : réessaie dans une minute', status: 429 };
  const rec = shape(x), r = await sendNow(db, guildId, rec, { mode: 'manual' });
  await mark(db, rec, r);
  return { ...r, name: rec.name };
}
// last_error: its reason only
const mark = (db, rec, r) => db(`UPDATE scheduled_reports SET ${r.sent ? 'last_sent_at = NOW(), ' : ''}last_error = ? WHERE id = ?`, [r.reason, rec.id]).catch(() => null);

// Everything that leaves by itself (v19.1): the scheduled reports with their last sending, and for the
// founders those of the settings: weekly and monthly in Discord, monthly of each organisation
async function overview(db, actor) {
  const [reports, last, mail] = [await list(db, { ownerId: actor.isFounder ? null : actor.userId }), await sendings.latest(db), await require('./instanceMail').mailSettings().catch(() => ({}))];
  const names = new Map((await db('SELECT user_id, username FROM dashboard_users')).map(u => [String(u.user_id), u.username]));
  const out = { reports: reports.map(r => ({ ...r, ownerName: names.get(String(r.ownerId)) || null, last: last.get(`scheduled:${r.id}`) || null })), mail: !!mail.enabled, others: [] };
  if (!actor.isFounder) return out;
  const [cfg] = await db('SELECT weekly_report_channel_id AS weekly, monthly_report_channel_id AS monthly FROM guild_config WHERE id = 1');
  const [orgs] = await db('SELECT COUNT(*) AS n FROM organizations WHERE monthly_report = 1 AND manager_id IS NOT NULL').catch(() => [{ n: 0 }]);
  // The hours of utils/jobQueue.js
  const at = o => recurring.nextRun({ time: '09:00', timezone: 'Europe/Paris', ...o }), month = { frequency: 'monthly', monthday: 1 };
  out.others = [
    { kind: 'weekly', active: !!cfg?.weekly, nextRunAt: cfg?.weekly ? at({ frequency: 'weekly', weekday: 1 }) : null },
    { kind: 'monthly', active: !!cfg?.monthly, nextRunAt: cfg?.monthly ? at(month) : null },
    { kind: 'org', active: Number(orgs.n) > 0, count: Number(orgs.n), nextRunAt: Number(orgs.n) ? at(month) : null },
  ].map(x => ({ ...x, last: last.get(x.kind) || null }));
  return out;
}

async function runForGuild({ db, guildId }, now = Date.now()) {
  const due = (await db('SELECT * FROM scheduled_reports WHERE active = 1 AND next_run_at IS NOT NULL AND next_run_at <= ?', [new Date(now)]).catch(() => [])).map(shape);
  let n = 0;
  for (const rec of due) {
    const claim = await db('UPDATE scheduled_reports SET next_run_at = ? WHERE id = ? AND next_run_at = ?', [recurring.nextRun(rec, now), rec.id, rec.nextRunAt]);
    if (!claim.affectedRows) continue;
    const journal = (result, detail) => require('./automationJournal').write(db, { kind: 'report', refId: rec.id, name: rec.name, result, detail });
    const r = await sendNow(db, guildId, rec, { now });
    await mark(db, rec, r);
    if (r.sent) n++;
    await journal(r.result === 'done' ? 'done' : 'failed', { ...(r.sent ? { done: ['send'] } : {}), ...(r.failed.length ? { failed: [{ action: 'send' }] } : {}) });
  }
  await sendings.purge(db).catch(() => null);
  return n;
}
async function runScheduledReports() {
  const { getActiveGuilds } = require('./guildScan');
  const { getTenantDb } = require('./tenantDb');
  for (const { guild_id } of await getActiveGuilds().catch(() => [])) await runForGuild({ db: getTenantDb(guild_id), guildId: guild_id }).catch(() => null);
}

module.exports = { FORMATS, render, renderRows, overview, preview, previewFile, test, sendSaved, list, save, remove, sendNow, runForGuild, runScheduledReports };

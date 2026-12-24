// Monthly report of one organisation (v11, conception/v11.md §3.4): its tickets (and those of its
// sub-organisations) over a month: volume, first response and resolution times, satisfaction, top
// subjects, contract use. Downloadable from Organisations, and sent by e-mail on the 1st of the
// month to the organisation's manager when « rapport mensuel » is ticked (BullMQ job 'org-reports').
// Computed with the visibility of who reads it (the manager for the e-mail): restricted tickets
// stay out of the figures.
const { median, avg } = require('./stageStats');
const { previousMonth } = require('./monthlyReport');
const logger = require('./logger');

const MONTHS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
const fmtMin = m => {
  if (m == null) return '—';
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  return h < 24 ? `${h} h ${String(m % 60).padStart(2, '0')}` : `${Math.floor(h / 24)} j ${h % 24} h`;
};

function range(month) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(String(month))) throw Object.assign(new Error('Mois invalide (AAAA-MM)'), { status: 400, expose: true });
  const [y, mo] = month.split('-').map(Number);
  return { from: `${month}-01 00:00:00`, to: `${mo === 12 ? y + 1 : y}-${String(mo === 12 ? 1 : mo + 1).padStart(2, '0')}-01 00:00:00`, label: `${MONTHS[mo - 1]} ${y}` };
}

// vis: visibilityFilter(…, 't.visibility_grade_id')
async function compute(db, orgId, month, vis) {
  const [org] = await db('SELECT id, name, manager_id FROM organizations WHERE id = ?', [orgId]);
  if (!org) throw Object.assign(new Error('Organisation introuvable'), { status: 404, expose: true });
  const { from, to, label } = range(month);
  const inOrg = '(t.organization_id = ? OR t.organization_id IN (SELECT id FROM organizations WHERE parent_id = ?))';
  const base = [orgId, orgId, ...vis.params];
  const where = `${inOrg} AND t.merged_into IS NULL AND ${vis.sql}`;
  const [[counts], times, [rating], subjects, [stillOpen]] = await Promise.all([
    db(`SELECT SUM(t.created_at >= ? AND t.created_at < ?) AS opened, SUM(t.closed_at >= ? AND t.closed_at < ?) AS closed FROM tickets t WHERE ${where}`, [from, to, from, to, ...base]),
    db(`SELECT TIMESTAMPDIFF(MINUTE, t.created_at, t.first_response_at) AS fr, TIMESTAMPDIFF(MINUTE, t.created_at, t.closed_at) AS res, t.closed_at
        FROM tickets t WHERE t.created_at >= ? AND t.created_at < ? AND ${where}`, [from, to, ...base]),
    db(`SELECT ROUND(AVG(r.rating), 1) AS average, COUNT(*) AS n FROM ticket_ratings r JOIN tickets t ON t.id = r.ticket_id
        WHERE r.rated_at >= ? AND r.rated_at < ? AND ${where}`, [from, to, ...base]),
    db(`SELECT COALESCE(NULLIF(t.subject, ''), '(sans sujet)') AS subject, COUNT(*) AS n FROM tickets t
        WHERE t.created_at >= ? AND t.created_at < ? AND ${where} GROUP BY subject ORDER BY n DESC LIMIT 5`, [from, to, ...base]),
    db(`SELECT COUNT(*) AS n FROM tickets t WHERE t.status = 'open' AND t.created_at < ? AND ${where}`, [to, ...base]),
  ]);
  const fr = times.map(r => r.fr).filter(v => v != null && v >= 0);
  const res = times.filter(r => r.closed_at).map(r => r.res).filter(v => v != null && v >= 0);
  const contract = await require('./contracts').activeFor(db, orgId).catch(() => null);
  return {
    organization: { id: org.id, name: org.name, managerId: org.manager_id || null }, month, label,
    opened: Number(counts?.opened) || 0, closed: Number(counts?.closed) || 0, stillOpen: Number(stillOpen?.n) || 0,
    firstResponse: { median: fr.length ? Math.round(median(fr)) : null, average: fr.length ? Math.round(avg(fr)) : null },
    resolution: { median: res.length ? Math.round(median(res)) : null },
    satisfaction: { average: rating?.average != null ? Number(rating.average) : null, count: Number(rating?.n) || 0 },
    subjects: subjects.map(s => ({ subject: s.subject, count: Number(s.n) })),
    contract: contract ? { name: contract.name, kind: contract.kind, quota: contract.quota, used: contract.used, remaining: contract.remaining } : null,
  };
}

function rows(s) {
  const out = [['Indicateur', 'Valeur'],
    ['Tickets ouverts', s.opened], ['Tickets fermés', s.closed], ['Encore ouverts en fin de mois', s.stillOpen],
    ['Première réponse (médiane)', fmtMin(s.firstResponse.median)], ['Première réponse (moyenne)', fmtMin(s.firstResponse.average)],
    ['Résolution (médiane)', fmtMin(s.resolution.median)],
    ['Satisfaction', s.satisfaction.average != null ? `${s.satisfaction.average}/5 (${s.satisfaction.count} avis)` : '—']];
  if (s.contract) out.push(['Contrat', `${s.contract.name}${s.contract.quota != null ? ` : ${s.contract.used} / ${s.contract.quota} utilisés` : ''}`]);
  s.subjects.forEach((x, i) => out.push([i ? '' : 'Sujets les plus fréquents', `${x.subject} (${x.count})`]));
  return out;
}

async function pdf(s) {
  return require('./reportExport').pdf(rows(s), { title: `${s.organization.name} — rapport de ${s.label}`, subtitle: 'Tickets de l\'organisation et de ses sous-organisations' });
}

async function managerEmail(userId) {
  const [a] = await require('./globalDb').globalQuery('SELECT email FROM accounts WHERE id = ? AND email_verified = 1', [String(userId)]).catch(() => []);
  return a?.email ? String(a.email).toLowerCase() : null;
}

// One space: every organisation with the monthly report ticked and a manager with a verified e-mail
async function sendForGuild({ db, guildId, guildName }, month = previousMonth()) {
  const sendings = require('./reportSendings');
  const list = await db('SELECT id, name, manager_id FROM organizations WHERE monthly_report = 1 AND manager_id IS NOT NULL').catch(() => []);
  let sent = 0;
  for (const o of list) {
    const line = { kind: 'org', refId: o.id, name: o.name, format: 'pdf' };
    let to = null;
    try {
      to = await managerEmail(o.manager_id);
      if (!to) { await sendings.write(db, { ...line, result: 'failed', reason: 'no_email' }); continue; }
      const vis = await require('./planning').visFor(db, o.manager_id);
      const s = await compute(db, o.id, month, vis);
      await require('./instanceMail').sendInstanceMail({ to, template: 'orgReport',
        vars: { space: guildName || 'Support', organization: s.organization.name, month: s.label, opened: s.opened, closed: s.closed },
        attachments: [{ filename: `rapport-${month}.pdf`, content: await pdf(s), contentType: 'application/pdf' }] });
      sent++;
      await sendings.write(db, { ...line, recipients: [{ to, ok: true }], total: s.opened, result: 'done' });
    } catch (err) { await sendings.write(db, { ...line, recipients: to ? [{ to, ok: false }] : [], result: 'failed', reason: sendings.reasonOf(err) }); logger.error('Rapport d\'organisation', { guildId, organizationId: o.id, err: err.message }); }
  }
  return sent;
}
async function sendOrgReports() {
  const { getActiveGuilds } = require('./guildScan');
  const { getTenantDb } = require('./tenantDb');
  let n = 0;
  for (const { guild_id, guild_name } of await getActiveGuilds().catch(() => [])) n += await sendForGuild({ db: getTenantDb(guild_id), guildId: guild_id, guildName: guild_name }).catch(() => 0);
  return n;
}

module.exports = { compute, rows, pdf, sendForGuild, sendOrgReports };

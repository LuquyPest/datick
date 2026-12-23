// API v3, the ITSM records (v14.6): problems, changes, loans and contracts, with the rules of the dashboard
// (utils/problems.js, changes.js, assetLoans.js, contracts.js). Two permissions: read_itsm, write_itsm.
// What a key never does: approve a change (its approvers do, one by one) nor delete anything.
const P = require('../../utils/problems');
const C = require('../../utils/changes');
const L = require('../../utils/assetLoans');
const K = require('../../utils/contracts');
const { NOT_CONFIDENTIAL } = require('./apiV1');

const VIS = { sql: NOT_CONFIDENTIAL, params: [] };
const ymd = d => (d ? String(d instanceof Date ? d.toISOString() : d).slice(0, 10) : null);
const ID = what => [{ name: 'id', type: 'integer', description: `Identifiant ${what}` }];
const OFFSET = { name: 'offset', type: 'integer', description: 'Décalage' };
const PAGE = 200;
const page = (rows, req) => rows.slice(Math.max(0, parseInt(req.query.offset) || 0)).slice(0, PAGE);
// Keys of the API → keys of the modules; an unknown one is said rather than ignored
function renamed(body, keys) {
  const b = body && typeof body === 'object' && !Array.isArray(body) ? body : {};
  const odd = Object.keys(b).find(k => !Object.prototype.hasOwnProperty.call(keys, k));
  if (odd) return { error: `${odd.slice(0, 40)} : champ inconnu (${Object.keys(keys).join(', ')})` };
  return { value: Object.fromEntries(Object.entries(b).map(([k, v]) => [keys[k], v])) };
}
const refuse = (res, r) => res.status(r.status || 400).json({ error: r.error });

const PROBLEM_OUT = { id: 3, title: 'Coupures du VPN', description: '', symptoms: 'Déconnexion toutes les 10 min', cause: '', workaround: 'Passer par le partage 4G', solution: '', status: 'known_error', assignee_id: '234567890123456789', team_id: 2, tickets: 4, open_tickets: 2, created_at: '2026-12-01T09:00:00.000Z', resolved_at: null };
const problemOut = p => ({ id: p.id, title: p.title, description: p.description, symptoms: p.symptoms, cause: p.cause, workaround: p.workaround, solution: p.solution, status: p.status, assignee_id: p.assigneeId, team_id: p.teamId, tickets: p.tickets, open_tickets: p.openTickets, created_at: p.createdAt, resolved_at: p.resolvedAt });
const PROBLEM_KEYS = { title: 'title', description: 'description', symptoms: 'symptoms', cause: 'cause', workaround: 'workaround', status: 'status', assignee_id: 'assigneeId', team_id: 'teamId' };
const CHANGE_OUT = { id: 8, title: 'Mise à jour du pare-feu', description: '', reason: 'Faille corrigée par le constructeur', deploy_plan: '1. Sauvegarde…', rollback_plan: 'Restaurer la sauvegarde', risks: '', impact: 'Coupure de 5 min', risk: 'medium', status: 'approved', assignee_id: '234567890123456789', team_id: 2, starts_at: '2026-12-28T20:00:00.000Z', ends_at: '2026-12-28T21:00:00.000Z', blackout_reason: '', created_at: '2026-12-10T09:00:00.000Z' };
const changeOut = c => ({ id: c.id, title: c.title, description: c.description, reason: c.reason, deploy_plan: c.deployPlan, rollback_plan: c.rollbackPlan, risks: c.risks, impact: c.impact, risk: c.risk, status: c.status, assignee_id: c.assigneeId, team_id: c.teamId, starts_at: c.startsAt, ends_at: c.endsAt, blackout_reason: c.blackoutReason, created_at: c.createdAt });
const CHANGE_KEYS = { title: 'title', description: 'description', reason: 'reason', deploy_plan: 'deployPlan', rollback_plan: 'rollbackPlan', risks: 'risks', impact: 'impact', risk: 'risk', assignee_id: 'assigneeId', team_id: 'teamId', starts_at: 'startsAt', ends_at: 'endsAt', blackout_reason: 'blackoutReason' };
const LOAN_OUT = { id: 15, asset_id: 12, asset_name: 'PC-PRET-02', state: 'out', contact_id: 7, staff_id: null, borrower: 'Camille', ticket_id: 87, starts_on: '2026-12-20', due_on: '2026-12-27', out_at: '2026-12-20T09:00:00.000Z', returned_at: null, note: '', return_note: '' };
const loanOut = l => ({ id: l.id, asset_id: l.assetId, asset_name: l.assetName, state: l.state, contact_id: l.contactId, staff_id: l.staffId, borrower: l.borrower, ticket_id: l.ticketId, starts_on: l.startsOn, due_on: l.dueOn, out_at: l.outAt, returned_at: l.returnedAt, note: l.note, return_note: l.returnNote });
const LOAN_KEYS = { asset_id: 'assetId', contact_id: 'contactId', staff_id: 'staffId', ticket_id: 'ticketId', starts_on: 'startsOn', due_on: 'dueOn', note: 'note', hand_over: 'handOver' };
const CONTRACT_OUT = { id: 6, organization_id: 4, name: 'Maintenance 2027', kind: 'hours', quota: 1200, used: 340, remaining: 860, percent: 28, state: 'active', starts_on: '2026-12-01', ends_on: '2027-11-30', sla_policy_id: null, calendar_id: null, alert_percent: 80, alert_days: 30, auto_renew: true, notes: '' };
const contractOut = c => ({ id: c.id, organization_id: c.organizationId, name: c.name, kind: c.kind, quota: c.quota, used: c.used, remaining: c.remaining, percent: c.percent, state: c.state, starts_on: ymd(c.startsOn), ends_on: ymd(c.endsOn), sla_policy_id: c.slaPolicyId, calendar_id: c.calendarId, alert_percent: c.alertPercent, alert_days: c.alertDays, auto_renew: c.autoRenew, notes: c.notes });
const CONTRACT_KEYS = { organization_id: 'organizationId', name: 'name', kind: 'kind', quota: 'quota', starts_on: 'startsOn', ends_on: 'endsOn', sla_policy_id: 'slaPolicyId', calendar_id: 'calendarId', alert_percent: 'alertPercent', alert_days: 'alertDays', auto_renew: 'autoRenew', notes: 'notes' };

module.exports = (endpoint, actorOf) => {
  // An endpoint of a part the space may have left off
  const on = (check, message, handler) => async (req, res) => ((await check(req.guildDb)) ? handler(req, res) : res.status(404).json({ error: message }));
  const problems = h => on(P.enabled, 'Les problèmes ne sont pas activés', h);
  const changes = h => on(C.enabled, 'Les changements ne sont pas activés', h);
  const loans = h => on(require('../../utils/assets').enabled, 'Le parc n\'est pas activé sur cet espace', h);

  // ── Problems ──
  const problemView = async (req, id) => {
    const p = await P.getProblem(req.guildDb, id, VIS);
    return p && { ...problemOut(p), ticket_ids: p.linked.map(t => t.id), tasks: p.tasks };
  };
  const PROBLEM_FULL = { ...PROBLEM_OUT, ticket_ids: [87, 85], tasks: [{ id: 1, title: 'Lire les journaux du concentrateur', done: true }] };
  endpoint({
    method: 'get', path: '/problems', perm: 'read_itsm', summary: 'Lister les problèmes',
    description: `Les problèmes de l'espace, ${PAGE} au plus par page. Filtre \`status\` : open, known_error, resolved, closed.`,
    query: [{ name: 'status', enum: P.STATUSES, description: 'Statut' }, OFFSET], example: { total: 1, problems: [PROBLEM_OUT] }, errors: [404],
  }, problems(async (req, res) => {
    const all = await P.listProblems(req.guildDb, { status: P.STATUSES.includes(req.query.status) ? req.query.status : null });
    res.json({ total: all.length, problems: page(all, req).map(problemOut) });
  }));
  endpoint({
    method: 'get', path: '/problems/{id}', perm: 'read_itsm', summary: 'Lire un problème',
    description: 'Un problème, avec ses tickets (`ticket_ids`, sans les confidentiels) et ses tâches.', params: ID('du problème'), example: PROBLEM_FULL, errors: [404],
  }, problems(async (req, res) => {
    const p = await problemView(req, parseInt(req.params.id) || 0);
    return p ? res.json(p) : res.status(404).json({ error: 'Problème introuvable' });
  }));
  endpoint({
    method: 'post', path: '/problems', perm: 'write_itsm', summary: 'Créer un problème',
    description: 'Seul `title` est requis.', body: { title: 'Coupures du VPN', symptoms: 'Déconnexion toutes les 10 min', team_id: 2 }, example: PROBLEM_FULL, errors: [400, 404],
  }, problems(async (req, res) => {
    const i = renamed(req.body, PROBLEM_KEYS);
    const r = i.error ? i : i.value.status === 'resolved' ? { error: 'status : résous un problème avec /resolve' } : await P.createProblem(req.guildDb, i.value, actorOf(req));
    return r.error ? refuse(res, r) : res.json(await problemView(req, r.id));
  }));
  endpoint({
    method: 'patch', path: '/problems/{id}', perm: 'write_itsm', summary: 'Modifier un problème',
    description: 'Change ce qui est donné, le reste ne bouge pas. Pour le résoudre, utilise `/resolve`.', params: ID('du problème'), body: { status: 'known_error', workaround: 'Passer par le partage 4G' }, example: PROBLEM_FULL, errors: [400, 404],
  }, problems(async (req, res) => {
    const id = parseInt(req.params.id) || 0, i = renamed(req.body, PROBLEM_KEYS);
    const r = i.error ? i : i.value.status === 'resolved' ? { error: 'status : résous un problème avec /resolve' } : await P.updateProblem(req.guildDb, id, i.value, actorOf(req));
    return r.error ? refuse(res, r) : res.json(await problemView(req, id));
  }));
  const ticketOf = async (req, v) => (await req.guildDb(`SELECT id FROM tickets WHERE id = ? AND ${NOT_CONFIDENTIAL}`, [parseInt(v) || 0]))[0] || null;
  endpoint({
    method: 'post', path: '/problems/{id}/tickets', perm: 'write_itsm', summary: 'Rattacher un ticket à un problème',
    description: 'Le ticket reste inchangé ; le contournement du problème est proposé dans sa fiche.', params: ID('du problème'), body: { ticket_id: 87 }, example: PROBLEM_FULL, errors: [404],
  }, problems(async (req, res) => {
    const id = parseInt(req.params.id) || 0, t = await ticketOf(req, req.body?.ticket_id);
    const r = t ? await P.link(req.guildDb, id, t.id, actorOf(req)) : { error: 'Ticket introuvable', status: 404 };
    return r.error ? refuse(res, r) : res.json(await problemView(req, id));
  }));
  endpoint({
    method: 'post', path: '/problems/{id}/resolve', perm: 'write_itsm', summary: 'Résoudre un problème',
    description: 'Écrit la solution. Avec `resolve_tickets: true`, la propose aussi au demandeur de chaque ticket ouvert du problème ; il faut alors aussi `update_tickets`.', params: ID('du problème'),
    body: { solution: 'Micrologiciel du concentrateur mis à jour.', resolve_tickets: false }, example: { ...PROBLEM_FULL, status: 'resolved', resolved: 0, skipped: 0 }, errors: [400, 404],
  }, problems(async (req, res) => {
    const id = parseInt(req.params.id) || 0, tickets = req.body?.resolve_tickets === true;
    if (tickets && !req.apiKey.permissions.has('update_tickets')) return res.status(403).json({ error: 'Permission requise : update_tickets' });
    const r = await P.resolve({ db: req.guildDb, client: req.app.locals.client, guildId: req.guildId, id, solution: req.body?.solution, resolveTickets: tickets, actor: actorOf(req), vis: VIS });
    return r.error ? refuse(res, r) : res.json({ ...(await problemView(req, id)), resolved: r.resolved, skipped: r.skipped });
  }));

  // ── Changes ──
  const changeView = async (req, id) => {
    const c = await C.getChange(req.guildDb, id, VIS);
    return c && { ...changeOut(c), ticket_ids: c.tickets.map(t => t.id), problem_ids: c.problems.map(p => p.id), tasks: c.tasks, approvals: c.approvals.map(a => ({ approver_id: a.approverId, decision: a.decision, comment: a.comment, decided_at: a.decidedAt })) };
  };
  const CHANGE_FULL = { ...CHANGE_OUT, ticket_ids: [87], problem_ids: [3], tasks: [], approvals: [{ approver_id: '345678901234567890', decision: 'approved', comment: '', decided_at: '2026-12-12T09:00:00.000Z' }] };
  endpoint({
    method: 'get', path: '/changes', perm: 'read_itsm', summary: 'Lister les changements',
    description: `Les changements de l'espace, ${PAGE} au plus par page. Filtre \`status\` : ${C.STATUSES.join(', ')}.`,
    query: [{ name: 'status', enum: C.STATUSES, description: 'Statut' }, OFFSET], example: { total: 1, changes: [CHANGE_OUT] }, errors: [404],
  }, changes(async (req, res) => {
    const all = (await C.listChanges(req.guildDb)).filter(c => !C.STATUSES.includes(req.query.status) || c.status === req.query.status);
    res.json({ total: all.length, changes: page(all, req).map(changeOut) });
  }));
  endpoint({
    method: 'get', path: '/changes/{id}', perm: 'read_itsm', summary: 'Lire un changement',
    description: 'Un changement, avec ses tickets, ses problèmes, ses tâches et ses validations.', params: ID('du changement'), example: CHANGE_FULL, errors: [404],
  }, changes(async (req, res) => {
    const c = await changeView(req, parseInt(req.params.id) || 0);
    return c ? res.json(c) : res.status(404).json({ error: 'Changement introuvable' });
  }));
  endpoint({
    method: 'post', path: '/changes', perm: 'write_itsm', summary: 'Créer un changement',
    description: 'Un brouillon ; seul `title` est requis. `risk` : low, medium, high. Un créneau (`starts_at`, `ends_at`) dans une période bloquée demande `blackout_reason`.',
    body: { title: 'Mise à jour du pare-feu', risk: 'medium', starts_at: '2026-12-28T20:00:00Z', ends_at: '2026-12-28T21:00:00Z', deploy_plan: '1. Sauvegarde…', rollback_plan: 'Restaurer la sauvegarde' }, example: CHANGE_FULL, errors: [400, 404, 409],
  }, changes(async (req, res) => {
    const i = renamed(req.body, CHANGE_KEYS);
    const r = i.error ? i : await C.createChange(req.guildDb, i.value, actorOf(req));
    return r.error ? refuse(res, r) : res.json(await changeView(req, r.id));
  }));
  endpoint({
    method: 'patch', path: '/changes/{id}', perm: 'write_itsm', summary: 'Modifier un changement',
    description: 'Change ce qui est donné. Les plans et les risques sont figés une fois le changement validé.', params: ID('du changement'), body: { impact: 'Coupure de 5 min' }, example: CHANGE_FULL, errors: [400, 404, 409],
  }, changes(async (req, res) => {
    const id = parseInt(req.params.id) || 0, i = renamed(req.body, CHANGE_KEYS);
    const r = i.error ? i : await C.updateChange(req.guildDb, id, i.value, actorOf(req));
    return r.error ? refuse(res, r) : res.json(await changeView(req, id));
  }));
  endpoint({
    method: 'post', path: '/changes/{id}/status', perm: 'write_itsm', summary: 'Faire avancer un changement',
    description: 'Vers `pending` (demander les validations), `in_progress`, `done`, `failed`, `cancelled` ou `draft`, selon où il en est. Une clé ne valide jamais : `approved` et `refused` viennent des personnes choisies.',
    params: ID('du changement'), body: { status: 'in_progress' }, example: { ...CHANGE_FULL, status: 'in_progress' }, errors: [404, 409],
  }, changes(async (req, res) => {
    const id = parseInt(req.params.id) || 0;
    const r = await C.setStatus(req.guildDb, id, req.body?.status, actorOf(req), { blackoutReason: req.body?.blackout_reason });
    return r.error ? refuse(res, r) : res.json(await changeView(req, id));
  }));

  // ── Loans ──
  const loanView = async (req, id) => {
    const l = await L.get(req.guildDb, id);
    if (!l) return null;
    return loanOut((await L.list(req.guildDb, { view: l.returned_at || l.cancelled_at ? 'past' : 'active', assetId: l.asset_id })).find(x => x.id === l.id));
  };
  endpoint({
    method: 'get', path: '/loans', perm: 'read_itsm', summary: 'Lister les prêts de matériel',
    description: '`view` : active (réservés ou en cours, par défaut), late (en retard), past (rendus ou annulés). 300 au plus ; `asset_id` pour un seul élément.',
    query: [{ name: 'view', enum: ['active', 'late', 'past'], description: 'Vue' }, { name: 'asset_id', type: 'integer', description: 'Élément du parc' }], example: { total: 1, loans: [LOAN_OUT] }, errors: [404],
  }, loans(async (req, res) => {
    const rows = await L.list(req.guildDb, { view: ['active', 'late', 'past'].includes(req.query.view) ? req.query.view : 'active', assetId: parseInt(req.query.asset_id) || null });
    res.json({ total: rows.length, loans: rows.map(loanOut) });
  }));
  endpoint({
    method: 'post', path: '/loans', perm: 'write_itsm', summary: 'Réserver ou prêter un élément',
    description: 'Pour un contact (`contact_id`) ou un membre du staff (`staff_id`), jusqu\'à `due_on`. `hand_over: true` : remis tout de suite. Un élément déjà pris ces jours-là répond 409.',
    body: { asset_id: 12, contact_id: 7, starts_on: '2026-12-20', due_on: '2026-12-27', hand_over: true, ticket_id: 87 }, example: LOAN_OUT, errors: [400, 404, 409],
  }, loans(async (req, res) => {
    const i = renamed(req.body, LOAN_KEYS);
    if (i.error) return refuse(res, i);
    if (i.value.ticketId && !(await ticketOf(req, i.value.ticketId))) return res.status(404).json({ error: 'Ticket introuvable' });
    const r = await L.create(req.guildDb, i.value.assetId, i.value, actorOf(req));
    return r.error ? refuse(res, r) : res.json(await loanView(req, r.id));
  }));
  endpoint({
    method: 'post', path: '/loans/{id}/status', perm: 'write_itsm', summary: 'Remettre, prolonger, rendre ou annuler un prêt',
    description: '`action` : hand_over (remis à la personne), extend (avec `due_on`), return (rendu ; `maintenance: true` l\'envoie en maintenance, `note` au choix), cancel (réservation seulement).',
    params: ID('du prêt'), body: { action: 'return', maintenance: false, note: 'Chargeur manquant' }, example: { ...LOAN_OUT, state: 'returned', returned_at: '2026-12-26T16:00:00.000Z', return_note: 'Chargeur manquant' }, errors: [400, 404, 409],
  }, loans(async (req, res) => {
    const id = parseInt(req.params.id) || 0, b = req.body || {}, db = req.guildDb, a = actorOf(req);
    const run = { hand_over: () => L.handOver(db, id, a), extend: () => L.extend(db, id, b.due_on, a), return: () => L.giveBack(db, id, { note: b.note, maintenance: b.maintenance === true }, a), cancel: () => L.cancel(db, id, a) };
    if (!Object.prototype.hasOwnProperty.call(run, String(b.action))) return res.status(400).json({ error: `action : ${Object.keys(run).join(', ')}` });
    const r = await run[b.action]();
    return r.error ? refuse(res, r) : res.json(await loanView(req, id));
  }));

  // ── Contracts of the organisations ──
  const contractView = async (req, orgId, id) => { const c = (await K.listContracts(req.guildDb, orgId)).find(x => x.id === id); return c && contractOut(c); };
  endpoint({
    method: 'get', path: '/contracts', perm: 'read_itsm', summary: 'Lister les contrats des organisations',
    description: 'Avec ce qui en est consommé. `quota` et `used` : des minutes pour `hours`, un nombre de tickets pour `tickets`. Sans `organization_id`, ceux de toutes les organisations, 200 au plus par page.',
    query: [{ name: 'organization_id', type: 'integer', description: 'Organisation' }, OFFSET], example: { total: 1, contracts: [CONTRACT_OUT] }, errors: [404],
  }, async (req, res) => {
    const org = parseInt(req.query.organization_id) || 0;
    if (!org) {
      const [{ total }] = await req.guildDb('SELECT COUNT(*) AS total FROM contracts');
      const rows = await K.listEvery(req.guildDb, { limit: PAGE, offset: Math.max(0, parseInt(req.query.offset) || 0) });
      return res.json({ total: Number(total), contracts: rows.map(contractOut) });
    }
    if (!(await req.guildDb('SELECT 1 FROM organizations WHERE id = ?', [org])).length) return res.status(404).json({ error: 'Organisation introuvable' });
    const rows = await K.listContracts(req.guildDb, org);
    res.json({ total: rows.length, contracts: page(rows, req).map(contractOut) });
  });
  endpoint({
    method: 'post', path: '/contracts', perm: 'write_itsm', summary: 'Créer un contrat',
    description: '`kind` : hours (forfait en minutes), tickets, unlimited. Les échéances SLA des tickets ouverts de l\'organisation sont recalculées.',
    body: { organization_id: 4, name: 'Maintenance 2027', kind: 'hours', quota: 1200, starts_on: '2026-12-01', ends_on: '2027-11-30', auto_renew: true }, example: CONTRACT_OUT, errors: [400, 404],
  }, async (req, res) => {
    const i = renamed(req.body, CONTRACT_KEYS);
    if (i.error) return refuse(res, i);
    const org = Number(i.value.organizationId) || 0;
    const r = await K.saveContract(req.guildDb, org, null, i.value, actorOf(req));
    return r.error ? refuse(res, r) : res.json(await contractView(req, org, r.id));
  });
  endpoint({
    method: 'patch', path: '/contracts/{id}', perm: 'write_itsm', summary: 'Modifier un contrat',
    description: 'Change ce qui est donné. Un contrat ne change pas d\'organisation.', params: ID('du contrat'), body: { quota: 1500 }, example: { ...CONTRACT_OUT, quota: 1500 }, errors: [400, 404],
  }, async (req, res) => {
    const id = parseInt(req.params.id) || 0, i = renamed(req.body, CONTRACT_KEYS);
    if (i.error) return refuse(res, i);
    if ('organizationId' in i.value) return res.status(400).json({ error: 'organization_id : un contrat ne change pas d\'organisation' });
    const [row] = await req.guildDb('SELECT organization_id FROM contracts WHERE id = ?', [id]);
    if (!row) return res.status(404).json({ error: 'Contrat introuvable' });
    const cur = (await K.listContracts(req.guildDb, row.organization_id)).find(c => c.id === id);
    const r = await K.saveContract(req.guildDb, row.organization_id, id, { ...cur, ...i.value }, actorOf(req));
    return r.error ? refuse(res, r) : res.json(await contractView(req, row.organization_id, id));
  });
};

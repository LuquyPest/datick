// v18.0: everything the space does on its own, in one list (utils/automations.js)
module.exports.testAutomations = async function testAutomations({ check, req, app, db, G, sessions, mkSession }) {
  const P = 'automatisations v18.0: ', J = JSON.stringify, F = '100000000000000001', S = '100000000000001801';
  await db("INSERT INTO dashboard_users (user_id, username, role) VALUES (?, 'v18s', 'support') ON DUPLICATE KEY UPDATE role = 'support'", [S]);
  await mkSession('V18F', { user: { id: F, username: 'F', role: 'fondateur' }, currentGuildId: G });
  await mkSession('V18S', { user: { id: S, username: 'v18s', role: 'support' }, currentGuildId: G });
  const get = sid => req('GET', '/api/automations', { sid: sessions[sid] });
  const E = app('./utils/ruleEngine'), recurring = app('./utils/recurring');
  const made = [], tickets = [], [before] = await db('SELECT staff_reminder_enabled, resolution_enabled, resolution_autoclose_days FROM guild_config WHERE id = 1');
  const rule = async (name, more) => { const r = await E.saveRule(db, null, { name, match: 'all', conditions: [], actions: [{ type: 'priority', value: 'urgent' }], active: true, ...more }, { canGrade: true }); made.push(r.id); return r.id; };
  const extra = [];
  let policy, rec;
  try {
    const open = await rule('V18 ouverture', { triggers: ['created', 'member_reply'] }), late = await rule('V18 temps', { triggers: ['time'], timer: { basis: 'created', minutes: 60, direction: 'after', businessHours: false }, active: false }), hook = await rule('V18 appel', { triggers: ['webhook'] });
    await E.saveDraft(db, open, { name: 'V18 brouillon', triggers: ['created'], match: 'all', conditions: [], actions: [{ type: 'priority', value: 'low' }], active: true }, { canGrade: true });
    await E.noteFailure(db, hook, { action: 'priority', ticketId: 1, reason: 'essai' });
    const ticket = async (owner = '200000000000001801') => { const id = (await db("INSERT INTO tickets (owner_id, owner_tag, channel_id, status, subject, priority) VALUES (?, 'v18', ?, 'open', 'V18', 'normal')", [owner, `v18-${Math.random().toString(36).slice(2, 10)}`])).insertId; tickets.push(id); return id; };
    const [a, b, c] = [await ticket(), await ticket(), await ticket()];
    // Two tickets this week, one long ago: 2 in the last 7 days
    await db('INSERT INTO ticket_rule_runs (rule_id, ticket_id, runs, last_run_at) VALUES (?, ?, 3, NOW()), (?, ?, 1, NOW() - INTERVAL 2 DAY), (?, ?, 1, NOW() - INTERVAL 20 DAY)', [open, a, open, b, open, c]);
    policy = (await db("INSERT INTO sla_policies (name, ttr_minutes) VALUES ('V18 objectif', 60)")).insertId;
    const levels = [];
    for (const percent of [80, 120]) levels.push((await db("INSERT INTO sla_escalations (policy_id, objective, percent, actions) VALUES (?, 'ttr', ?, '{\"notify\":true}')", [policy, percent])).insertId);
    // The two levels on the same ticket: one ticket
    for (const l of levels) await db('INSERT INTO sla_escalation_fired (ticket_id, escalation_id) VALUES (?, ?)', [a, l]);
    rec = (await db("INSERT INTO recurring_tickets (name, content, frequency, run_time, weekday, monthday, timezone, active, next_run_at) VALUES ('V18 lundi', 'x', 'weekly', '08:00', 1, 1, 'Europe/Paris', 1, NOW() + INTERVAL 1 DAY)")).insertId;
    await ticket(recurring.ownerOf(G, rec));
    await db('UPDATE guild_config SET staff_reminder_enabled = 1, resolution_enabled = 1, resolution_autoclose_days = 5 WHERE id = 1');

    const r = await get('V18F'), of = id => r.body.automations?.find(x => x.id === id);
    const o = of(`rule:${open}`), t = of(`rule:${late}`), h = of(`rule:${hook}`);
    check(P + 'règles rangées par moment, brouillon, échec et état', r.status === 200 && o?.moment === 'open' && o.draft === true && o.name === 'V18 ouverture' && t?.moment === 'time' && t.active === false && h?.moment === 'during' && h.failures === 1 && h.lastFailure.action === 'priority', J([r.status, o, t, h]));
    check(P + 'tickets touchés dans les 7 derniers jours', o?.week === 2 && !!o.lastAt && h?.week === 0 && h.lastAt === null, J([o?.week, h?.week]));
    const p = of(`sla:${policy}`), m = of(`recurring:${rec}`);
    check(P + 'escalade SLA et ticket récurrent', p?.levels === 2 && p.week === 1 && p.href === '/reglages/horaires' && m?.moment === 'date' && m.week === 1 && !!m.nextAt && m.href === `/reglages/recurrents/${rec}`, J([p, m]));
    check(P + 'réglages de l\'espace : rappel, fermeture des résolus', of('reminder')?.active === true && of('resolved')?.active === true && of('resolved').days === 5 && of('survey')?.moment === 'closed', J([of('reminder'), of('resolved')]));
    // Neither the address of a rule's webhook nor the identities of the schedules
    const [{ hook_secret: secret }] = await db('SELECT hook_secret FROM ticket_rules WHERE id = ?', [hook]);
    const text = J(r.body);
    check(P + 'aucun secret dans la liste', !!secret && !text.includes(secret) && !text.includes('hookSecret') && !text.includes(recurring.ownerOf(G, rec)), String(text.length));
    // v18.2: each template, its blanks filled in, is a rule the server accepts, and refuses before that
    const { TEMPLATES } = await import('../../dashboard/src/components/rules/templates.js');
    const team = (await db("INSERT INTO teams (name) VALUES ('V18 équipe')")).insertId, tag = (await db("INSERT INTO ticket_tags (name, color) VALUES ('V18 tag', '#6366f1')")).insertId, tasks = (await db("INSERT INTO task_templates (name, tasks) VALUES ('V18 tâches', '[]')")).insertId;
    extra.push(['teams', team], ['ticket_tags', tag], ['task_templates', tasks]);
    const fillStep = a => (a.type === 'parallel' ? { ...a, value: { branches: a.value.branches.map(b => ({ ...b, actions: b.actions.map(fillStep) })) } }
      : a.type === 'approval' ? { ...a, value: { ...a.value, approverId: S } } : a.type === 'notify' ? { ...a, value: [S] } : { ...a, value: a.value === '' ? { team, tagAdd: tag, assign: S, tasks }[a.type] : a.value });
    const wrong = [], rules = TEMPLATES.filter(x => x.make);
    for (const x of rules) {
      const blank = x.make(v => v), full = { ...blank, conditions: blank.conditions.map(c => (c.values.length ? c : { ...c, values: ['V18 valeur'] })), actions: blank.actions.map(fillStep) };
      const refused = await E.saveRule(db, null, blank, { canGrade: true }), saved = await E.saveRule(db, null, full, { canGrade: true });
      for (const r of [refused, saved]) if (r.id) made.push(r.id);
      if (!saved.ok || saved.value.active || J(saved.value.actions) !== J(full.actions) || (!refused.error && x.id !== 'relance')) wrong.push([x.id, saved.error, refused.error]);
    }
    check(P + 'modèles : chacun donne une règle acceptée une fois complétée, éteinte', rules.length === 7 && TEMPLATES.length === 9 && !wrong.length, J(wrong));

    const s = await get('V18S');
    check(P + 'réservé aux fondateurs', s.status === 403, String(s.status));
  } finally {
    for (const id of made) await E.deleteRule(db, id);
    if (tickets.length) await db('DELETE FROM tickets WHERE id IN (?)', [tickets]);
    for (const [table, id] of extra) await db(`DELETE FROM ${table} WHERE id = ?`, [id]);
    if (policy) { await db('DELETE FROM sla_escalations WHERE policy_id = ?', [policy]); await db('DELETE FROM sla_policies WHERE id = ?', [policy]); }
    if (rec) await db('DELETE FROM recurring_tickets WHERE id = ?', [rec]);
    await db('UPDATE guild_config SET staff_reminder_enabled = ?, resolution_enabled = ?, resolution_autoclose_days = ? WHERE id = 1', Object.values(before));
  }
};

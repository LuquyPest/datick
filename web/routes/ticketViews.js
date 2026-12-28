// Saved ticket list views, per dashboard user (filters of the Tickets page). A view can be shared
// (read only for the others; only its author changes or removes it):
//   - with a team (v5.4) or a role (v12) the author belongs to (founders: any),
//   - with the whole staff of the space (v12), by those who manage the settings.
// v12: anyone can pin a view they see (their own or a shared one) in the sidebar (10 at most).
const express = require('express');
const router = express.Router();

const FILTER_KEYS = ['status', 'priority', 'stage', 'subject', 'claimed', 'assignee', 'dateFrom', 'dateTo', 'tag', 'sla', 'field', 'fieldValue', 'following', 'team', 'type', 'organization', 'archived', 'match', 'waiting',
  'board']; // v22.4: how the Kanban shows the view (its lines, its cards, what is folded); the list leaves it aside
const MAX_VIEWS = 20;
const MAX_PINS = 10;

// Keeps only known filter keys with short string values.
function cleanFilters(filters) {
  if (!filters || typeof filters !== 'object' || Array.isArray(filters)) return null;
  const out = {};
  for (const k of FILTER_KEYS) {
    const v = filters[k];
    if (v === undefined || v === null || v === '') continue;
    if (typeof v !== 'string' || v.length > 300) return null;
    out[k] = v;
  }
  return out;
}

const validName = n => typeof n === 'string' && n.trim().length >= 1 && n.trim().length <= 60;
const parse = v => (typeof v === 'string' ? JSON.parse(v) : v);
const canShareAll = req => req.userIsFondateur || req.userPermissions?.has('manage_settings');

// The team or role a view is shared with: one the author belongs to (founders: any)
async function cleanGroup(req, value, { table, members, column, label }) {
  if (value === undefined) return { value: undefined };
  if (value === null || value === '' || value === 0) return { value: null };
  const id = parseInt(value);
  if (!id || !(await req.guildDb(`SELECT 1 FROM ${table} WHERE id = ?`, [id])).length) return { error: `${label} introuvable` };
  if (!req.userIsFondateur && !(await req.guildDb(`SELECT 1 FROM ${members} WHERE ${column} = ? AND user_id = ?`, [id, req.session.user.id])).length) {
    return { error: label === 'Équipe' ? 'On ne partage qu\'avec une équipe dont on fait partie' : 'On ne partage qu\'avec un rôle que l\'on a' };
  }
  return { value: id };
}
const cleanTeam = (req, v) => cleanGroup(req, v, { table: 'teams', members: 'team_members', column: 'team_id', label: 'Équipe' });
const cleanRole = (req, v) => cleanGroup(req, v, { table: 'access_roles', members: 'access_role_members', column: 'role_id', label: 'Rôle' });
function cleanAll(req, v) {
  if (v === undefined) return { value: undefined };
  if (v && !canShareAll(req)) return { error: 'Partager avec tout le staff demande la permission « Paramètres »' };
  return { value: v ? 1 : 0 };
}

// Views someone sees: their own, and the others' shared with one of their teams, roles, or everyone
const VISIBLE_SQL = `(v.user_id = ?
  OR v.shared_all = 1
  OR v.team_id IN (SELECT team_id FROM team_members WHERE user_id = ?)
  OR v.role_id IN (SELECT role_id FROM access_role_members WHERE user_id = ?))`;
const visibleParams = req => [req.session.user.id, req.session.user.id, req.session.user.id];

async function listVisible(req, extraSql = '', extraParams = []) {
  const me = req.session.user.id;
  const rows = await req.guildDb(
    `SELECT v.id, v.user_id, v.name, v.filters, v.is_default, v.team_id, v.role_id, v.shared_all,
        t.name AS team_name, r.name AS role_name, COALESCE(u.username, v.user_id) AS author,
        (p.view_id IS NOT NULL) AS pinned
     FROM ticket_views v
     LEFT JOIN teams t ON t.id = v.team_id LEFT JOIN access_roles r ON r.id = v.role_id
     LEFT JOIN dashboard_users u ON u.user_id = v.user_id
     LEFT JOIN ticket_view_pins p ON p.view_id = v.id AND p.user_id = ?
     WHERE ${VISIBLE_SQL}${extraSql} ORDER BY v.name ASC`, [me, ...visibleParams(req), ...extraParams]);
  return rows.map(r => {
    const mine = r.user_id === me;
    return {
      id: r.id, name: r.name, filters: parse(r.filters), is_default: mine && !!r.is_default,
      team_id: r.team_id || null, role_id: r.role_id || null, shared_all: !!r.shared_all, pinned: !!Number(r.pinned),
      ...(mine ? {} : { shared: true, author: r.author, team_name: r.team_name || null, role_name: r.role_name || null }),
    };
  });
}

router.get('/', async (req, res) => {
  try { res.json(await listVisible(req)); }
  catch (err) { console.error(err); res.status(500).json({ error: 'Erreur serveur' }); }
});

// v12: where the reader can share a view — their teams and roles (founders: all), the whole staff
router.get('/share-options', async (req, res) => {
  try {
    const me = req.session.user.id, f = req.userIsFondateur;
    const teams = await req.guildDb(f ? 'SELECT id, name FROM teams ORDER BY name' : 'SELECT t.id, t.name FROM teams t JOIN team_members m ON m.team_id = t.id AND m.user_id = ? ORDER BY t.name', f ? [] : [me]);
    const roles = await req.guildDb(f ? 'SELECT id, name FROM access_roles ORDER BY position, name' : 'SELECT r.id, r.name FROM access_roles r JOIN access_role_members m ON m.role_id = r.id AND m.user_id = ? ORDER BY r.position, r.name', f ? [] : [me]);
    res.json({ teams, roles, all: !!canShareAll(req) });
  } catch (err) { console.error(err); res.status(500).json({ error: 'Erreur serveur' }); }
});

// v12: the views pinned in the sidebar
router.get('/pinned', async (req, res) => {
  try { res.json(await listVisible(req, ' AND EXISTS (SELECT 1 FROM ticket_view_pins pp WHERE pp.view_id = v.id AND pp.user_id = ?)', [req.session.user.id])); }
  catch (err) { console.error(err); res.status(500).json({ error: 'Erreur serveur' }); }
});

router.post('/', async (req, res) => {
  const { name, filters, is_default } = req.body;
  const clean = cleanFilters(filters);
  if (!validName(name)) return res.status(400).json({ error: 'Nom requis (60 caractères max)' });
  if (!clean) return res.status(400).json({ error: 'Filtres invalides' });
  try {
    const team = await cleanTeam(req, req.body.team_id);
    if (team.error) return res.status(400).json({ error: team.error });
    const role = await cleanRole(req, req.body.role_id);
    if (role.error) return res.status(400).json({ error: role.error });
    const all = cleanAll(req, req.body.shared_all);
    if (all.error) return res.status(403).json({ error: all.error });
    const [{ n }] = await req.guildDb('SELECT COUNT(*) AS n FROM ticket_views WHERE user_id = ?', [req.session.user.id]);
    if (n >= MAX_VIEWS) return res.status(400).json({ error: `Maximum ${MAX_VIEWS} vues` });
    if (is_default) await req.guildDb('UPDATE ticket_views SET is_default = 0 WHERE user_id = ?', [req.session.user.id]);
    const r = await req.guildDb(
      'INSERT INTO ticket_views (user_id, name, filters, is_default, team_id, role_id, shared_all) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [req.session.user.id, name.trim(), JSON.stringify(clean), is_default ? 1 : 0, team.value || null, role.value || null, all.value || 0]
    );
    res.status(201).json({ id: r.insertId, name: name.trim(), filters: clean, is_default: !!is_default, team_id: team.value || null, role_id: role.value || null, shared_all: !!all.value, pinned: false });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

router.patch('/:id', async (req, res) => {
  const id = parseInt(req.params.id);
  const { name, filters, is_default } = req.body;
  try {
    const [view] = await req.guildDb('SELECT id FROM ticket_views WHERE id = ? AND user_id = ?', [id, req.session.user.id]);
    if (!view) return res.status(404).json({ error: 'Vue introuvable' });
    const sets = [];
    const params = [];
    if (name !== undefined) {
      if (!validName(name)) return res.status(400).json({ error: 'Nom invalide' });
      sets.push('name = ?'); params.push(name.trim());
    }
    if (filters !== undefined) {
      const clean = cleanFilters(filters);
      if (!clean) return res.status(400).json({ error: 'Filtres invalides' });
      sets.push('filters = ?'); params.push(JSON.stringify(clean));
    }
    const team = await cleanTeam(req, req.body.team_id);
    if (team.error) return res.status(400).json({ error: team.error });
    const role = await cleanRole(req, req.body.role_id);
    if (role.error) return res.status(400).json({ error: role.error });
    const all = cleanAll(req, req.body.shared_all);
    if (all.error) return res.status(403).json({ error: all.error });
    if (team.value !== undefined) { sets.push('team_id = ?'); params.push(team.value); }
    if (role.value !== undefined) { sets.push('role_id = ?'); params.push(role.value); }
    if (all.value !== undefined) { sets.push('shared_all = ?'); params.push(all.value); }
    if (is_default !== undefined) {
      if (is_default) await req.guildDb('UPDATE ticket_views SET is_default = 0 WHERE user_id = ?', [req.session.user.id]);
      sets.push('is_default = ?'); params.push(is_default ? 1 : 0);
    }
    if (sets.length) await req.guildDb(`UPDATE ticket_views SET ${sets.join(', ')} WHERE id = ?`, [...params, id]);
    // No longer shared with someone who pinned it: their pin goes
    await req.guildDb(`DELETE p FROM ticket_view_pins p JOIN ticket_views v ON v.id = p.view_id
      WHERE p.view_id = ? AND p.user_id <> v.user_id AND v.shared_all = 0
        AND NOT (v.team_id IS NOT NULL AND EXISTS (SELECT 1 FROM team_members m WHERE m.team_id = v.team_id AND m.user_id = p.user_id))
        AND NOT (v.role_id IS NOT NULL AND EXISTS (SELECT 1 FROM access_role_members rm WHERE rm.role_id = v.role_id AND rm.user_id = p.user_id))`, [id]);
    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

router.delete('/:id', async (req, res) => {
  try {
    await req.guildDb('DELETE FROM ticket_views WHERE id = ? AND user_id = ?', [parseInt(req.params.id), req.session.user.id]);
    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

// v12: POST / DELETE /api/ticket-views/:id/pin — a view one sees, in one's sidebar
router.post('/:id/pin', async (req, res) => {
  try {
    const id = parseInt(req.params.id) || 0;
    const [v] = await req.guildDb(`SELECT v.id FROM ticket_views v WHERE v.id = ? AND ${VISIBLE_SQL}`, [id, ...visibleParams(req)]);
    if (!v) return res.status(404).json({ error: 'Vue introuvable' });
    const [{ n }] = await req.guildDb('SELECT COUNT(*) AS n FROM ticket_view_pins WHERE user_id = ? AND view_id <> ?', [req.session.user.id, id]);
    if (n >= MAX_PINS) return res.status(400).json({ error: `${MAX_PINS} vues épinglées au plus` });
    await req.guildDb('INSERT IGNORE INTO ticket_view_pins (user_id, view_id) VALUES (?, ?)', [req.session.user.id, id]);
    res.json({ pinned: true });
  } catch (err) { console.error(err); res.status(500).json({ error: 'Erreur serveur' }); }
});
router.delete('/:id/pin', async (req, res) => {
  try {
    await req.guildDb('DELETE FROM ticket_view_pins WHERE user_id = ? AND view_id = ?', [req.session.user.id, parseInt(req.params.id) || 0]);
    res.json({ pinned: false });
  } catch (err) { console.error(err); res.status(500).json({ error: 'Erreur serveur' }); }
});

module.exports = router;
module.exports.cleanFilters = cleanFilters;
module.exports.MAX_PINS = MAX_PINS;

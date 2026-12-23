// Custom ticket fields (utils/ticketFields.js). Read: staff; write: manage_settings.
// v12 (ROADMAP 2.6): who sees / changes each field (utils/fieldAccess.js). A field hidden from the
// person is not listed and cannot be changed by them; its rules can only be set to ones they meet.
const express = require('express');
const router = express.Router();
const { recordEvent, dashboardActor } = require('../../utils/audit');
const { TYPES, WITH_CHOICES, choicesOf, cleanChoices, fieldVar, VAR_RE, RESERVED_VARS } = require('../../utils/ticketFields');
const FA = require('../../utils/fieldAccess');

const out = f => {
  const { view_grade_ids, edit_grade_ids, ...rest } = f;
  return { ...rest, choices: choicesOf(f), ...FA.fieldAccessOut(f), required: !!f.required, active: !!f.active, variable: fieldVar(f) };
};

// The access rules of the body: checked, and kept within what the person meets themselves
async function accessOf(req, body, current = {}) {
  const r = await FA.cleanFieldAccess(req.guildDb, body);
  if (r.error) return r;
  if (!req.userIsFondateur) {
    const next = { ...current, ...r.value };
    const viewer = await FA.viewerOfReq(req);
    if (!FA.canEditField(next, viewer)) return { error: 'Tu ne peux pas donner à un champ un accès que tu n\'as pas toi-même', status: 403 };
  }
  return r;
}

const canManage = req => req.userIsFondateur || req.userPermissions?.has('manage_settings');

function clean(body, partial = false) {
  const out = {};
  if (!partial || body.label !== undefined) {
    if (typeof body.label !== 'string' || !body.label.trim() || body.label.length > 80) return { error: 'Libellé invalide (80 caractères max)' };
    out.label = body.label.trim();
  }
  if (!partial || body.type !== undefined) {
    const type = body.type ?? 'text';
    if (!TYPES.includes(type)) return { error: 'Type invalide' };
    out.type = type;
  }
  if (body.var_name !== undefined) {
    // Variable used in reply templates: {{var_name}} (empty = derived from the label)
    const v = typeof body.var_name === 'string' ? body.var_name.trim().toLowerCase() : '';
    if (v && (!VAR_RE.test(v) || RESERVED_VARS.has(v))) return { error: 'Variable invalide (lettres minuscules, chiffres et _, sans espace ; noms réservés exclus)' };
    out.var_name = v || null;
  }
  if (body.required !== undefined) out.required = body.required ? 1 : 0;
  if (body.active !== undefined) out.active = body.active ? 1 : 0;
  if (body.subject !== undefined) {
    if (body.subject !== null && (typeof body.subject !== 'string' || body.subject.length > 100)) return { error: 'Sujet invalide' };
    out.subject = body.subject?.trim() || null;
  }
  if (body.position !== undefined) {
    if (!Number.isInteger(body.position) || body.position < 0 || body.position > 1000) return { error: 'Position invalide' };
    out.position = body.position;
  }
  return { fields: out };
}

router.get('/', async (req, res) => {
  const rows = await req.guildDb('SELECT * FROM ticket_fields ORDER BY position ASC, id ASC');
  const viewer = await FA.viewerOfReq(req);
  // v16.4: on how many tickets each one is filled, for the settings
  const filled = req.query.counts ? new Map((await req.guildDb('SELECT field_id, COUNT(*) AS n FROM ticket_field_values GROUP BY field_id')).map(r => [r.field_id, Number(r.n)])) : null;
  res.json(rows.filter(f => FA.canSeeField(f, viewer)).map(f => ({ ...out(f), editable: FA.canEditField(f, viewer), ...(filled ? { tickets: filled.get(f.id) || 0 } : {}) })));
});

// PUT /api/fields/order { ids } — the whole order at once. The fields the person does not see keep their place
router.put('/order', async (req, res) => {
  if (!canManage(req)) return res.status(403).json({ error: 'Permission insuffisante' });
  const viewer = await FA.viewerOfReq(req);
  const rows = await req.guildDb('SELECT * FROM ticket_fields ORDER BY position ASC, id ASC');
  const seen = rows.filter(f => FA.canSeeField(f, viewer)).map(f => f.id);
  const ids = Array.isArray(req.body?.ids) ? req.body.ids.map(Number) : [];
  if (ids.length !== seen.length || new Set(ids).size !== ids.length || ids.some(id => !seen.includes(id))) return res.status(409).json({ error: 'La liste des champs a changé entre-temps : recharge la page' });
  const next = [...ids], order = rows.map(f => (seen.includes(f.id) ? next.shift() : f.id));
  for (const [i, id] of order.entries()) if (rows.find(f => f.id === id).position !== i) await req.guildDb('UPDATE ticket_fields SET position = ? WHERE id = ?', [i, id]);
  await recordEvent(req.guildDb, { actor: dashboardActor(req), action: 'field_update', targetType: 'field', details: { fields: ['position'] } });
  res.json({ ok: true });
});

// A field the person may see and change, or null (the response is sent)
async function ownField(req, res) {
  const [f] = await req.guildDb('SELECT * FROM ticket_fields WHERE id = ?', [parseInt(req.params.id) || 0]);
  if (!f || !FA.canSeeField(f, await FA.viewerOfReq(req))) { res.status(404).json({ error: 'Champ introuvable' }); return null; }
  if (!FA.canEditField(f, await FA.viewerOfReq(req))) { res.status(403).json({ error: 'Tu ne peux pas modifier ce champ' }); return null; }
  return f;
}

// Two fields cannot share a template variable
async function varConflict(req, fields, id = 0) {
  const rows = await req.guildDb('SELECT id, label, var_name FROM ticket_fields WHERE id <> ?', [id]);
  const [current] = id ? await req.guildDb('SELECT id, label, var_name FROM ticket_fields WHERE id = ?', [id]) : [null];
  const next = { id: id || 'nouveau', label: fields.label ?? current?.label, var_name: fields.var_name !== undefined ? fields.var_name : current?.var_name };
  const v = fieldVar(next);
  return rows.some(r => fieldVar(r) === v) ? `La variable {{${v}}} est déjà utilisée par un autre champ` : null;
}

router.post('/', async (req, res) => {
  if (!canManage(req)) return res.status(403).json({ error: 'Permission insuffisante' });
  const { fields, error } = clean(req.body);
  if (error) return res.status(400).json({ error });
  const conflict = await varConflict(req, fields);
  if (conflict) return res.status(400).json({ error: conflict });
  const choices = cleanChoices(fields.type, req.body.choices);
  if (choices.error) return res.status(400).json({ error: choices.error });
  if (choices.value) fields.choices = JSON.stringify(choices.value);
  const access = await accessOf(req, req.body);
  if (access.error) return res.status(access.status || 400).json({ error: access.error });
  Object.assign(fields, access.value);
  const [{ n }] = await req.guildDb('SELECT COUNT(*) AS n FROM ticket_fields');
  if (Number(n) >= 20) return res.status(400).json({ error: '20 champs au maximum' });
  const keys = Object.keys(fields);
  const r = await req.guildDb(`INSERT INTO ticket_fields (${keys.join(', ')}) VALUES (${keys.map(() => '?').join(', ')})`, keys.map(k => fields[k]));
  await recordEvent(req.guildDb, { actor: dashboardActor(req), action: 'field_create', targetType: 'field', targetId: r.insertId, details: { label: fields.label } });
  const [row] = await req.guildDb('SELECT * FROM ticket_fields WHERE id = ?', [r.insertId]);
  res.json(out(row));
});

router.patch('/:id', async (req, res) => {
  if (!canManage(req)) return res.status(403).json({ error: 'Permission insuffisante' });
  const { fields, error } = clean(req.body, true);
  if (error) return res.status(400).json({ error });
  const current = await ownField(req, res);
  if (!current) return;
  if (fields.type !== undefined || req.body.choices !== undefined) {
    const type = fields.type ?? current.type;
    const choices = cleanChoices(type, req.body.choices ?? choicesOf(current));
    if (choices.error) return res.status(400).json({ error: choices.error });
    if (WITH_CHOICES.includes(type) || current.choices) fields.choices = choices.value ? JSON.stringify(choices.value) : null;
  }
  const access = await accessOf(req, req.body, current);
  if (access.error) return res.status(access.status || 400).json({ error: access.error });
  Object.assign(fields, access.value);
  const conflict = await varConflict(req, fields, parseInt(req.params.id) || 0);
  if (conflict) return res.status(400).json({ error: conflict });
  const keys = Object.keys(fields);
  if (!keys.length) return res.status(400).json({ error: 'Aucune modification' });
  const r = await req.guildDb(`UPDATE ticket_fields SET ${keys.map(k => `${k} = ?`).join(', ')} WHERE id = ?`, [...keys.map(k => fields[k]), parseInt(req.params.id)]);
  if (!r.affectedRows) return res.status(404).json({ error: 'Champ introuvable' });
  await recordEvent(req.guildDb, { actor: dashboardActor(req), action: 'field_update', targetType: 'field', targetId: req.params.id, details: { fields: keys } });
  const [row] = await req.guildDb('SELECT * FROM ticket_fields WHERE id = ?', [parseInt(req.params.id)]);
  res.json(out(row));
});

router.delete('/:id', async (req, res) => {
  if (!canManage(req)) return res.status(403).json({ error: 'Permission insuffisante' });
  const f = await ownField(req, res);
  if (!f) return;
  await req.guildDb('DELETE FROM ticket_fields WHERE id = ?', [f.id]);
  await recordEvent(req.guildDb, { actor: dashboardActor(req), action: 'field_delete', targetType: 'field', targetId: f.id, details: { label: f.label } });
  res.json({ ok: true });
});

module.exports = router;

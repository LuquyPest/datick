const express = require('express');
const router = express.Router();
const { logAudit } = require('../../utils/gradePermissions');
const forms = require('../../utils/intakeForms');

// The forms with their questions, and the panel buttons each one is behind
async function list(db, id = null) {
  const rows = await db(`SELECT * FROM intake_forms ${id ? 'WHERE id = ?' : ''} ORDER BY id DESC`, id ? [id] : []);
  const used = rows.length ? await db('SELECT b.form_id, b.label, b.subject, p.id AS panel_id, p.name AS panel, p.message_id FROM panel_buttons b JOIN ticket_panels p ON p.id = b.panel_id WHERE b.form_id IN (?) ORDER BY p.name, b.position', [rows.map(f => f.id)]) : [];
  return Promise.all(rows.map(async f => ({ ...f, fields: await forms.fieldsOf(db, f.id), usedBy: used.filter(u => u.form_id === f.id).map(u => ({ panelId: u.panel_id, panel: u.panel, button: u.label, subject: u.subject || null, published: !!u.message_id })) })));
}
const one = async (db, id) => (await list(db, Number(id) || -1))[0] || null;
const text = v => (typeof v === 'string' ? v.trim().slice(0, 100) : '');

// GET /api/forms
router.get('/', async (req, res) => {
  try { res.json(await list(req.guildDb)); } catch (err) { console.error(err); res.status(500).json({ error: 'Erreur serveur' }); }
});
router.get('/:id', async (req, res) => {
  try {
    const form = await one(req.guildDb, req.params.id);
    if (!form) return res.status(404).json({ error: 'Formulaire introuvable' });
    res.json(form);
  } catch (err) { console.error(err); res.status(500).json({ error: 'Erreur serveur' }); }
});

// POST /api/forms/try { fields, answers } — what the ticket would say, by the rules of a real opening;
// nothing is written, no ticket is opened
router.post('/try', async (req, res) => {
  try {
    const c = forms.clean(req.body?.fields ?? []);
    if (c.error) return res.status(400).json({ error: c.error });
    const keyed = c.value.map((f, i) => ({ ...f, key: String(req.body.fields[i]?.key || `q${i}`), default: '', showIf: null }));
    const r = forms.check(keyed, req.body?.answers || {});
    if (r.error) return res.json({ ok: false, error: require('../../utils/i18n').withLang('fr', () => require('../../utils/i18n').t(forms.REASONS[r.error.reason], { label: r.error.label, ...r.error.params })) });
    res.json({ ok: true, content: forms.linesOf(keyed, r.value) });
  } catch (err) { console.error(err); res.status(500).json({ error: 'Erreur serveur' }); }
});

// POST /api/forms/:id/copy { name } — the same questions, off until it is switched on
router.post('/:id/copy', async (req, res) => {
  if (!req.userIsFondateur) return res.status(403).json({ error: 'Réservé au fondateur' });
  try {
    const form = await one(req.guildDb, req.params.id);
    if (!form) return res.status(404).json({ error: 'Formulaire introuvable' });
    const name = (text(req.body?.name) || `${form.name} (copie)`).slice(0, 100);
    const r = await req.guildDb('INSERT INTO intake_forms (name, subject, active) VALUES (?, ?, 0)', [name, form.subject]);
    await forms.saveFields(req.guildDb, r.insertId, form.fields.map(({ id, ...f }) => f));
    await logAudit(req.session.user.id, req.session.user.username, 'form_create', 'form', r.insertId, { name, from: form.name }, req.guildDb);
    res.status(201).json(await one(req.guildDb, r.insertId));
  } catch (err) { console.error(err); res.status(500).json({ error: 'Erreur serveur' }); }
});

// POST /api/forms
router.post('/', async (req, res) => {
  if (!req.userIsFondateur) return res.status(403).json({ error: 'Réservé au fondateur' });
  const { name, subject, active, fields = [] } = req.body;
  if (!name?.trim()) return res.status(400).json({ error: 'Nom requis' });
  const cleaned = forms.clean(fields);
  if (cleaned.error) return res.status(400).json({ error: cleaned.error });
  try {
    const r = await req.guildDb(
      'INSERT INTO intake_forms (name, subject, active) VALUES (?, ?, ?)',
      [name.trim(), subject || null, active === undefined || active ? 1 : 0]
    );
    const formId = r.insertId;
    await forms.saveFields(req.guildDb, formId, cleaned.value);
    await logAudit(req.session.user.id, req.session.user.username, 'form_create', 'form', formId, { name }, req.guildDb);
    res.status(201).json(await one(req.guildDb, formId));
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

// PATCH /api/forms/:id
router.patch('/:id', async (req, res) => {
  if (!req.userIsFondateur) return res.status(403).json({ error: 'Réservé au fondateur' });
  const { name, subject, active, fields } = req.body;
  const cleaned = fields === undefined ? null : forms.clean(fields); // before anything is written
  if (cleaned?.error) return res.status(400).json({ error: cleaned.error });
  if (name !== undefined && !text(name)) return res.status(400).json({ error: 'Nom requis' });
  try {
    const [form] = await req.guildDb('SELECT * FROM intake_forms WHERE id = ?', [req.params.id]);
    if (!form) return res.status(404).json({ error: 'Formulaire introuvable' });

    await req.guildDb(
      'UPDATE intake_forms SET name=?, subject=?, active=? WHERE id=?',
      [name === undefined ? form.name : text(name), subject !== undefined ? (subject || null) : form.subject, active !== undefined ? (active ? 1 : 0) : form.active, form.id]
    );

    if (cleaned) await forms.saveFields(req.guildDb, form.id, cleaned.value);

    await logAudit(req.session.user.id, req.session.user.username, 'form_update', 'form', form.id, { name }, req.guildDb);
    res.json(await one(req.guildDb, form.id));
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

// DELETE /api/forms/:id
router.delete('/:id', async (req, res) => {
  if (!req.userIsFondateur) return res.status(403).json({ error: 'Réservé au fondateur' });
  try {
    const [form] = await req.guildDb('SELECT * FROM intake_forms WHERE id = ?', [req.params.id]);
    if (!form) return res.status(404).json({ error: 'Formulaire introuvable' });
    await req.guildDb('DELETE FROM intake_forms WHERE id = ?', [form.id]);
    await logAudit(req.session.user.id, req.session.user.username, 'form_delete', 'form', form.id, { name: form.name }, req.guildDb);
    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

module.exports = router;

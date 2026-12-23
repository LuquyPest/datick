const express = require('express');
const router = express.Router();
const { logAudit } = require('../../utils/gradePermissions');
const { fetchGuildChannel } = require('../../utils/discordGuard');
const { STYLE_MAP, DISPLAYS, saveButtons, listPanels, onePanel, messageOf, fingerprint } = require('../../utils/panels');

const isHttpsUrl = v => { try { return new URL(v).protocol === 'https:'; } catch { return false; } };

// Returns an error message, or null when the panel payload is acceptable.
function validatePanel({ name, title, description, color, footer_text, image_url, buttons, display, placeholder }, partial = false) {
  if ((!partial || name !== undefined) && (typeof name !== 'string' || !name.trim() || name.length > 100)) return 'Nom requis (max 100)';
  if (title !== undefined && title !== null && (typeof title !== 'string' || title.length > 256)) return 'Titre invalide (max 256)';
  if (description !== undefined && description !== null && (typeof description !== 'string' || description.length > 4000)) return 'Description invalide (max 4000)';
  if (color !== undefined && color !== null && !/^#[0-9a-fA-F]{6}$/.test(color)) return 'Couleur invalide (#RRGGBB)';
  if (footer_text !== undefined && footer_text !== null && (typeof footer_text !== 'string' || footer_text.length > 2048)) return 'Pied de page invalide (max 2048)';
  if (image_url !== undefined && image_url !== null && image_url !== '' && (typeof image_url !== 'string' || image_url.length > 500 || !isHttpsUrl(image_url))) return 'Image : URL HTTPS requise';
  if (display !== undefined && !DISPLAYS.includes(display)) return 'Présentation inconnue : boutons ou liste';
  if (placeholder !== undefined && placeholder !== null && (typeof placeholder !== 'string' || placeholder.length > 150)) return 'Texte de la liste : 150 caractères au plus';
  if (buttons !== undefined) {
    if (!Array.isArray(buttons) || buttons.length > 25) return 'Boutons invalides (max 25)';
    for (const b of buttons) {
      if (typeof b?.label !== 'string' || !b.label.trim() || b.label.length > 80) return 'Libellé de bouton invalide (max 80)';
      if (b.style !== undefined && !(b.style in STYLE_MAP)) return 'Style de bouton invalide';
      if (b.subject != null && (typeof b.subject !== 'string' || b.subject.length > 100)) return 'Sujet de bouton invalide';
      if (b.emoji != null && (typeof b.emoji !== 'string' || b.emoji.length > 64)) return 'Emoji invalide';
    }
  }
  return null;
}

// Updates the message already on Discord → { ok } or { ok: false, reason }
async function refreshMessage(req, panel) {
  try {
    const client = req.app.get('botClient');
    if (!client?.isReady()) return { ok: false, reason: 'offline' };
    const ch = await fetchGuildChannel(client, req.guildId, panel.channel_id);
    const msg = ch && await ch.messages.fetch(panel.message_id).catch(() => null);
    if (!msg) return { ok: false, reason: 'gone' };
    await msg.edit(await messageOf(panel, req.guildId));
    await req.guildDb('UPDATE ticket_panels SET published_hash = ? WHERE id = ?', [fingerprint(panel), panel.id]);
    return { ok: true };
  } catch (err) {
    console.error('[panels] refresh:', err.message);
    return { ok: false, reason: 'refused' };
  }
}

// GET /api/panels
router.get('/', async (req, res) => {
  try {
    res.json(await listPanels(req.guildDb));
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

// A form deleted while the panel was being edited: said before anything is written
async function missingForm(db, buttons) {
  const ids = [...new Set((Array.isArray(buttons) ? buttons : []).map(b => Number(b.form_id)).filter(Boolean))];
  return ids.length > 0 && (await db('SELECT id FROM intake_forms WHERE id IN (?)', [ids])).length < ids.length;
}
const GONE = 'Un des formulaires choisis n\'existe plus : choisis-en un autre.';

// POST /api/panels
router.post('/', async (req, res) => {
  if (!req.userIsFondateur) return res.status(403).json({ error: 'Réservé au fondateur' });
  const { name, title, description, color, footer_text, image_url, buttons = [], display, placeholder } = req.body;
  const invalid = validatePanel(req.body);
  if (invalid) return res.status(400).json({ error: invalid });
  try {
    if (await missingForm(req.guildDb, buttons)) return res.status(400).json({ error: GONE });
    const r = await req.guildDb(
      'INSERT INTO ticket_panels (name, title, description, color, footer_text, image_url, display, placeholder) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      [name.trim(), title || 'Support', description || null, color || '#6366f1', footer_text || null, image_url || null, display || 'buttons', placeholder?.trim() || null]
    );
    const panelId = r.insertId;
    await saveButtons(req.guildDb, panelId, buttons);
    await logAudit(req.session.user.id, req.session.user.username, 'panel_create', 'panel', panelId, { name }, req.guildDb);
    res.status(201).json(await onePanel(req.guildDb, panelId));
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

// PATCH /api/panels/:id
router.patch('/:id', async (req, res) => {
  if (!req.userIsFondateur) return res.status(403).json({ error: 'Réservé au fondateur' });
  const { name, title, description, color, footer_text, image_url, buttons, display, placeholder } = req.body;
  const invalid = validatePanel(req.body, true);
  if (invalid) return res.status(400).json({ error: invalid });
  try {
    const [panel] = await req.guildDb('SELECT * FROM ticket_panels WHERE id = ?', [req.params.id]);
    if (!panel) return res.status(404).json({ error: 'Panel introuvable' });
    if (await missingForm(req.guildDb, buttons)) return res.status(400).json({ error: GONE });

    await req.guildDb(
      'UPDATE ticket_panels SET name=?, title=?, description=?, color=?, footer_text=?, image_url=?, display=?, placeholder=? WHERE id=?',
      [
        name ?? panel.name,
        title ?? panel.title,
        description !== undefined ? (description || null) : panel.description,
        color ?? panel.color,
        footer_text !== undefined ? (footer_text || null) : panel.footer_text,
        image_url   !== undefined ? (image_url   || null) : panel.image_url,
        display ?? panel.display,
        placeholder !== undefined ? (placeholder?.trim() || null) : panel.placeholder,
        panel.id,
      ]
    );

    if (Array.isArray(buttons)) await saveButtons(req.guildDb, panel.id, buttons);

    await logAudit(req.session.user.id, req.session.user.username, 'panel_update', 'panel', panel.id, { name }, req.guildDb);
    let updated = await onePanel(req.guildDb, panel.id);
    // v16.1: a published panel follows on Discord; « discord » says whether it worked
    if (updated.message_id && updated.channel_id) {
      const discord = await refreshMessage(req, updated);
      updated = { ...await onePanel(req.guildDb, panel.id), discord };
    }
    res.json(updated);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

// POST /api/panels/:id/copy { name } — the same panel, not published
router.post('/:id/copy', async (req, res) => {
  if (!req.userIsFondateur) return res.status(403).json({ error: 'Réservé au fondateur' });
  try {
    const panel = await onePanel(req.guildDb, req.params.id);
    if (!panel) return res.status(404).json({ error: 'Panel introuvable' });
    const name = (typeof req.body?.name === 'string' && req.body.name.trim() ? req.body.name.trim() : `${panel.name} (copie)`).slice(0, 100);
    const r = await req.guildDb('INSERT INTO ticket_panels (name, title, description, color, footer_text, image_url, display, placeholder) SELECT ?, title, description, color, footer_text, image_url, display, placeholder FROM ticket_panels WHERE id = ?', [name, panel.id]);
    await saveButtons(req.guildDb, r.insertId, panel.buttons.map(({ id, ...b }) => b));
    await logAudit(req.session.user.id, req.session.user.username, 'panel_create', 'panel', r.insertId, { name, from: panel.name }, req.guildDb);
    res.status(201).json(await onePanel(req.guildDb, r.insertId));
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

// DELETE /api/panels/:id
router.delete('/:id', async (req, res) => {
  if (!req.userIsFondateur) return res.status(403).json({ error: 'Réservé au fondateur' });
  try {
    const [panel] = await req.guildDb('SELECT * FROM ticket_panels WHERE id = ?', [req.params.id]);
    if (!panel) return res.status(404).json({ error: 'Panel introuvable' });

    if (panel.message_id && panel.channel_id) {
      const client = req.app.get('botClient');
      if (client?.isReady()) {
        const ch = await fetchGuildChannel(client, req.guildId, panel.channel_id);
        if (ch) await ch.messages.delete(panel.message_id).catch(() => null);
      }
    }

    await req.guildDb('DELETE FROM ticket_panels WHERE id = ?', [panel.id]);
    await logAudit(req.session.user.id, req.session.user.username, 'panel_delete', 'panel', panel.id, { name: panel.name }, req.guildDb);
    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

// POST /api/panels/:id/publish — poste ou met à jour le message Discord
router.post('/:id/publish', async (req, res) => {
  if (!req.userIsFondateur) return res.status(403).json({ error: 'Réservé au fondateur' });
  const { channel_id } = req.body;
  if (!channel_id) return res.status(400).json({ error: 'channel_id requis' });

  const client = req.app.get('botClient');
  if (!client?.isReady()) return res.status(503).json({ error: 'Bot non connecté' });

  try {
    const panel = await onePanel(req.guildDb, req.params.id);
    if (!panel) return res.status(404).json({ error: 'Panel introuvable' });
    const payload = await messageOf(panel, req.guildId);

    // Must be a channel of *this* guild — never let a tenant make the bot post elsewhere
    const ch = await fetchGuildChannel(client, req.guildId, String(channel_id));
    if (!ch?.isTextBased()) return res.status(400).json({ error: 'Salon introuvable ou invalide' });

    let messageId = panel.message_id;

    if (messageId && panel.channel_id === channel_id) {
      const existing = await ch.messages.fetch(messageId).catch(() => null);
      if (existing) {
        await existing.edit(payload);
      } else {
        const msg = await ch.send(payload);
        messageId = msg.id;
      }
    } else {
      if (panel.message_id && panel.channel_id) {
        const oldCh = await fetchGuildChannel(client, req.guildId, panel.channel_id);
        if (oldCh) await oldCh.messages.delete(panel.message_id).catch(() => null);
      }
      const msg = await ch.send(payload);
      messageId = msg.id;
    }

    await req.guildDb(
      'UPDATE ticket_panels SET channel_id = ?, message_id = ?, published_hash = ? WHERE id = ?',
      [channel_id, messageId, fingerprint(panel), panel.id]
    );

    await logAudit(req.session.user.id, req.session.user.username, 'panel_publish', 'panel', panel.id, { channel_id }, req.guildDb);
    res.json({ ok: true, message_id: messageId, channel_id });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Publication impossible — vérifie les permissions du bot dans ce salon et le contenu du panel' });
  }
});

// DELETE /api/panels/:id/publish — retire le message Discord
router.delete('/:id/publish', async (req, res) => {
  if (!req.userIsFondateur) return res.status(403).json({ error: 'Réservé au fondateur' });
  try {
    const [panel] = await req.guildDb('SELECT * FROM ticket_panels WHERE id = ?', [req.params.id]);
    if (!panel) return res.status(404).json({ error: 'Panel introuvable' });

    if (panel.message_id && panel.channel_id) {
      const client = req.app.get('botClient');
      if (client?.isReady()) {
        const ch = await fetchGuildChannel(client, req.guildId, panel.channel_id);
        if (ch) await ch.messages.delete(panel.message_id).catch(() => null);
      }
      await req.guildDb('UPDATE ticket_panels SET channel_id = NULL, message_id = NULL, published_hash = NULL WHERE id = ?', [panel.id]);
    }

    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

module.exports = router;

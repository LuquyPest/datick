const { EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, StringSelectMenuBuilder } = require('discord.js');

// The buttons of a panel and the fields of an opening form keep their number when they are edited: a message
// published on Discord names each button by its number, and a form open on someone's screen names its fields.

// Which kept row each given item is: its own number, else the row with the same label
function pair(rows, items) {
  const free = new Map(rows.map(r => [Number(r.id), r]));
  const kept = items.map(x => { const r = free.get(Number(x.id)); if (r) free.delete(Number(r.id)); return r?.id ?? null; });
  return {
    ids: kept.map((id, i) => {
      if (id !== null) return id;
      const same = [...free.values()].find(r => r.label === String(items[i].label).trim() || r.label === items[i].label);
      if (same) free.delete(Number(same.id));
      return same?.id ?? null;
    }),
    gone: [...free.keys()],
  };
}

const MAX_ROWS = 25; // what Discord takes; the routes refuse more, an import cuts
async function saveRows(db, table, parent, parentId, given, valuesOf) {
  const items = Array.isArray(given) ? given.slice(0, MAX_ROWS) : [];
  const { ids, gone } = pair(await db(`SELECT id, label FROM ${table} WHERE ${parent} = ? ORDER BY position ASC, id ASC`, [parentId]), items);
  if (gone.length) await db(`DELETE FROM ${table} WHERE id IN (?)`, [gone]);
  for (let i = 0; i < items.length; i++) {
    const values = { ...valuesOf(items[i]), position: i }, cols = Object.keys(values);
    if (ids[i] !== null) await db(`UPDATE ${table} SET ${cols.map(c => `${c} = ?`).join(', ')} WHERE id = ?`, [...Object.values(values), ids[i]]);
    else await db(`INSERT INTO ${table} (${parent}, ${cols.join(', ')}) VALUES (?, ${cols.map(() => '?').join(', ')})`, [parentId, ...Object.values(values)]);
  }
}

const saveButtons = (db, panelId, buttons) => saveRows(db, 'panel_buttons', 'panel_id', panelId, buttons, b => ({
  label: b.label, emoji: b.emoji || null, style: b.style || 'primary', subject: b.subject || null, form_id: b.form_id || null,
}));

// The button a member clicked. A message published before v16.1 may carry numbers that no longer exist:
// the panel is then found by its message, and the button by its label.
async function clickedButton(db, id, { messageId = null, label = null } = {}) {
  const [btn] = await db('SELECT * FROM panel_buttons WHERE id = ?', [Number(id) || 0]);
  if (btn || !messageId || !label) return btn || null;
  const [old] = await db('SELECT b.* FROM panel_buttons b JOIN ticket_panels p ON p.id = b.panel_id WHERE p.message_id = ? AND b.label = ? ORDER BY b.position LIMIT 1', [messageId, label]);
  return old || null;
}

// ── The message on Discord ──
const DISPLAYS = ['buttons', 'select'];
const STYLE_MAP = {
  primary:   ButtonStyle.Primary,
  secondary: ButtonStyle.Secondary,
  success:   ButtonStyle.Success,
  danger:    ButtonStyle.Danger,
};

function hexToInt(hex) {
  return parseInt((hex || '#6366f1').replace('#', ''), 16);
}

function embedOf(panel) {
  const embed = new EmbedBuilder()
    .setTitle(panel.title || 'Support')
    .setColor(hexToInt(panel.color));
  if (panel.description) embed.setDescription(panel.description);
  if (panel.footer_text) embed.setFooter({ text: panel.footer_text });
  if (panel.image_url)   embed.setImage(panel.image_url);
  return embed;
}

function componentsOf(panel, choose) {
  const { buttons } = panel;
  if (!buttons.length) return [];
  if (panel.display === 'select') {
    const menu = new StringSelectMenuBuilder().setCustomId(`panel_select_${panel.id}`).setPlaceholder(panel.placeholder || choose)
      .addOptions(buttons.map(b => ({ label: b.label, value: String(b.id), ...(b.emoji ? { emoji: b.emoji } : {}) })));
    return [new ActionRowBuilder().addComponents(menu)];
  }
  const rows = [];
  for (let i = 0; i < buttons.length; i += 5) {
    const chunk = buttons.slice(i, i + 5);
    const row = new ActionRowBuilder();
    for (const btn of chunk) {
      const b = new ButtonBuilder()
        .setCustomId(`panel_btn_${btn.id}`)
        .setLabel(btn.label)
        .setStyle(STYLE_MAP[btn.style] || ButtonStyle.Primary);
      if (btn.emoji) b.setEmoji(btn.emoji);
      row.addComponents(b);
    }
    rows.push(row);
  }
  return rows;
}

// { embeds, components }: a row of buttons, or a list to pick from (v16.2)
async function messageOf(panel, guildId) {
  const { inMemberLang, t } = require('./i18n');
  const choose = panel.placeholder ? '' : await inMemberLang(null, guildId, null, async () => t('panel.choose'));
  return { embeds: [embedOf(panel)], components: componentsOf(panel, choose) };
}

// What the message shows, in short: compared with what was published, it says whether the panel changed since
const fingerprint = p => require('crypto').createHash('sha256').update(JSON.stringify([p.title, p.description, p.color, p.footer_text, p.image_url, p.display, p.display === 'select' ? p.placeholder : null,
  p.buttons.map(b => [Number(b.id), b.label, b.emoji, p.display === 'select' ? null : b.style])])).digest('hex');

async function listPanels(db, id = null) {
  const panels = await db(`SELECT * FROM ticket_panels ${id ? 'WHERE id = ?' : ''} ORDER BY id DESC`, id ? [id] : []);
  const buttons = panels.length ? await db('SELECT * FROM panel_buttons WHERE panel_id IN (?) ORDER BY position ASC, id ASC', [panels.map(p => p.id)]) : [];
  return panels.map(({ published_hash, ...p }) => {
    const panel = { ...p, buttons: buttons.filter(b => b.panel_id === p.id) };
    return { ...panel, outdated: !!(p.message_id && published_hash) && published_hash !== fingerprint(panel) };
  });
}
const onePanel = async (db, id) => (await listPanels(db, Number(id) || -1))[0] || null;

module.exports = { STYLE_MAP, DISPLAYS, saveRows, saveButtons, clickedButton, messageOf, fingerprint, listPanels, onePanel };

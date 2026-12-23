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

async function saveRows(db, table, parent, parentId, items, valuesOf) {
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

module.exports = { saveRows, saveButtons, clickedButton };

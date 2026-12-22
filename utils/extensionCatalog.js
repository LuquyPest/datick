// Extension catalogue of the instance (v14.6): the owner chooses the extensions its spaces are offered
// (Instance → Extensions); a founder installs one in a click (Réglages → Extensions et webhooks). What is
// kept is the manifest as it was read and checked that day: a catalogue entry never changes by itself.
// Kept in the instance settings: { items: [{ id, manifest, source, addedAt }] }
const crypto = require('crypto');
const { getSetting, setSetting } = require('./instanceSettings');
const X = require('./extensions');

const KEY = 'extension_catalog', MAX = 50;
const items = async () => { const s = await getSetting(KEY, { items: [] }); return Array.isArray(s.items) ? s.items : []; };
const shape = i => ({ id: i.id, name: i.manifest.name, version: i.manifest.version || '', description: i.manifest.description || '', panel: !!i.manifest.panel, permissions: i.manifest.permissions || [],
  events: i.manifest.webhook?.events || [], hosts: [...new Set([i.manifest.panel?.url, i.manifest.webhook?.url].filter(Boolean).map(u => new URL(u).host))], source: i.source || null, addedAt: i.addedAt });
const list = async () => (await items()).map(shape).sort((a, b) => a.name.localeCompare(b.name));
const manifestOf = async id => (await items()).find(i => i.id === id)?.manifest || null;

// { manifest | manifestUrl }: the entry of the same name is replaced (its new version)
async function add(input = {}) {
  const r = await X.readManifest(input);
  if (r.error) return r;
  const all = await items(), old = all.find(i => i.manifest.name === r.value.name);
  if (!old && all.length >= MAX) return { error: `${MAX} extensions au plus` };
  const item = { id: old?.id || crypto.randomBytes(6).toString('hex'), manifest: r.value, source: input.manifestUrl || null, addedAt: new Date().toISOString() };
  await setSetting(KEY, { items: [...all.filter(i => i !== old), item] });
  return { item: shape(item), replaced: !!old };
}
async function remove(id) {
  const all = await items(), left = all.filter(i => i.id !== id);
  if (left.length === all.length) return { error: 'Extension introuvable', status: 404 };
  await setSetting(KEY, { items: left });
  return { ok: true };
}

module.exports = { list, manifestOf, add, remove };

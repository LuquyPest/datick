// v15.0: the tickets this person opened lately, kept on this device to be read without a network
// (public/offline.html, served by public/sw.js when a page cannot be loaded). Two agreements are
// needed: the space allows it (offlineReadingEnabled, off by default) and the person turns it on for
// this device (Profile). The text only: no file, no confidential or restricted ticket. Everything goes
// at sign-out, for another account, when the space no longer allows it, and after MAX_DAYS.
const DB = 'datick-offline', STORE = 'tickets', FLAG = 'offlineReading';
export const MAX_TICKETS = 30, MAX_DAYS = 7;

export const offlineSupported = () => typeof indexedDB !== 'undefined' && 'serviceWorker' in navigator;
export const offlineAllowed = user => !!user?.offlineReading && offlineSupported();
export const offlineOn = user => { try { return offlineAllowed(user) && localStorage.getItem(FLAG) === String(user.id); } catch { return false; } };

const open = () => new Promise((ok, ko) => {
  const r = indexedDB.open(DB, 1);
  r.onupgradeneeded = () => r.result.createObjectStore(STORE, { keyPath: 'key' });
  r.onsuccess = () => ok(r.result);
  r.onerror = () => ko(r.error);
});

// work(store, list): changes made in one transaction, with what is kept, the latest first
async function change(work) {
  const db = await open();
  try {
    await new Promise((ok, ko) => {
      const tx = db.transaction(STORE, 'readwrite'), store = tx.objectStore(STORE), all = store.getAll();
      all.onsuccess = () => work(store, all.result.sort((a, b) => b.keptAt - a.keptAt));
      tx.oncomplete = ok;
      tx.onerror = tx.onabort = () => ko(tx.error);
    });
  } finally { db.close(); }
}
// A device without room, or a private window: reading offline is then simply not there
const quietly = work => (offlineSupported() ? change(work).catch(() => {}) : Promise.resolve());

const spaceOf = user => `${user.id}:${user.guildId}:`;

export function keepTicket(user, ticket, notes) {
  if (!offlineOn(user) || !user.guildId) return Promise.resolve();
  const key = spaceOf(user) + ticket.id;
  if (ticket.visibility_grade_id || ticket.anonymized_at) return quietly(store => store.delete(key));
  const entry = {
    key, id: ticket.id, space: user.guildName || '', keptAt: Date.now(),
    subject: ticket.subject || '', requester: ticket.owner_tag || '', closed: ticket.status === 'closed', createdAt: ticket.created_at,
    messages: notes.filter(n => !n.deleted_at && n.content).map(n => ({ who: n.author_tag || '', at: n.created_at, text: String(n.content), internal: n.source === 'web' || n.source === 'discord', system: n.source === 'system' })),
  };
  return quietly((store, list) => {
    store.put(entry);
    const limit = Date.now() - MAX_DAYS * 86400e3;
    list.filter(x => x.key !== key).forEach((x, i) => { if (i >= MAX_TICKETS - 1 || x.keptAt < limit) store.delete(x.key); });
  });
}

// A ticket this person can no longer open
export const forgetTicket = (user, id) => (user ? quietly(store => store.delete(spaceOf(user) + id)) : Promise.resolve());
export const eraseOffline = () => quietly(store => store.clear());

export async function setOffline(user, on) {
  try { if (on) localStorage.setItem(FLAG, String(user.id)); else localStorage.removeItem(FLAG); } catch { /* storage unavailable */ }
  if (!on) await eraseOffline();
}

// At each start of the dashboard, once the server said who is signed in (null: nobody)
export function checkOffline(user) {
  if (!user) return eraseOffline();
  return quietly((store, list) => list.forEach(x => {
    if (!x.key.startsWith(`${user.id}:`) || !offlineOn({ ...user, offlineReading: true }) || (user.guildId && !user.offlineReading && x.key.startsWith(spaceOf(user)))) store.delete(x.key);
  }));
}

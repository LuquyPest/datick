// Which replies this browser has already shown (v20.1): « Nouvelle réponse » in the lists. Kept on
// the device only; what was there before the first visit is not new.
const KEY = 'member-seen', KEEP = 200;
const time = d => new Date(d).getTime() || 0;
function read() {
  try { const v = JSON.parse(localStorage.getItem(KEY)); if (v && typeof v.since === 'number' && v.at && typeof v.at === 'object') return v; } catch { /* storage unavailable */ }
  const first = { since: Date.now(), at: {} };
  try { localStorage.setItem(KEY, JSON.stringify(first)); } catch { /* storage unavailable */ }
  return first;
}
export const seenNow = read;
export const isFresh = (seen, guildId, t) => t.status === 'open' && t.last?.from === 'support' && time(t.last.at) > (seen.at[`${guildId}-${t.id}`] || seen.since);
export function markSeen(guildId, ticketId, messages) {
  const last = Math.max(0, ...messages.filter(m => m.kind === 'staff').map(m => time(m.created_at)));
  const v = read(), k = `${guildId}-${ticketId}`;
  if (last <= (v.at[k] || 0)) return;
  const at = Object.fromEntries([...Object.entries(v.at).filter(([x]) => x !== k), [k, last]].slice(-KEEP));
  try { localStorage.setItem(KEY, JSON.stringify({ ...v, at })); } catch { /* storage unavailable */ }
}

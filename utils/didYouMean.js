// Searches that forgive a typing mistake (v12.3): when nothing is found, each unknown word is compared to
// the words of the recent subjects and names the person can see; the closest one replaces it and the
// search runs again. The ticket list says so (« Résultats pour … »). Nothing leaves the space, and a
// word of a ticket the person may not see is never suggested.
const { norm } = require('./subjectMatch');

const RECENT = 5000;
const words = s => String(s || '').toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
const allowed = len => (len >= 8 ? 2 : len >= 4 ? 1 : 0);

// Edits between two words (insertion, removal, replacement, two letters swapped); > max: max + 1
function distance(a, b, max) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let before = null, prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + cost);
      if (cost && i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) row[j] = Math.min(row[j], before[j - 2] + 1);
      if (row[j] < best) best = row[j];
    }
    if (best > max) return max + 1;
    before = prev; prev = row;
  }
  return prev[b.length];
}

// known: Map normalised word → { word, n }. → the corrected text, or null when there is nothing to change
function correct(text, known) {
  let changed = false;
  const out = String(text).replace(/[\p{L}\p{N}]+/gu, w => {
    const n = norm(w), max = allowed(n.length);
    if (!max || /^\d+$/.test(n) || known.has(n)) return w;
    let best = null;
    for (const [k, v] of known) {
      const d = distance(n, k, max);
      if (d <= max && (!best || d < best.d || (d === best.d && v.n > best.n))) best = { d, n: v.n, word: v.word };
    }
    if (!best) return w;
    changed = true;
    return best.word;
  });
  return changed ? out : null;
}

// vis: { sql, params } on the `tickets` table (gradePermissions.visibilityFilter); extra: other texts
// the person can see (titles of articles, organisations…)
async function suggest(db, text, vis, extra = []) {
  if (!words(text).some(w => allowed(norm(w).length))) return null;
  const rows = await db(`SELECT subject, owner_tag FROM tickets WHERE ${vis.sql} ORDER BY id DESC LIMIT ${RECENT}`, vis.params);
  const known = new Map();
  for (const s of [...rows.flatMap(r => [r.subject, r.owner_tag]), ...extra]) {
    for (const w of words(s)) {
      const k = norm(w);
      if (k.length < 3) continue;
      const cur = known.get(k);
      if (cur) cur.n++; else known.set(k, { word: w, n: 1 });
    }
  }
  return correct(text, known);
}

module.exports = { suggest, correct, distance };

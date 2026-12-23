// Two versions of an article compared (v15.5): the lines kept, removed, added or changed, and inside
// a changed line the words. Longest common subsequence, on texts of 5000 characters at most.
function common(a, b, same = (x, y) => x === y) {
  const w = b.length + 1, table = new Uint16Array((a.length + 1) * w);
  for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) {
    table[i * w + j] = same(a[i], b[j]) ? table[(i + 1) * w + j + 1] + 1 : Math.max(table[(i + 1) * w + j], table[i * w + j + 1]);
  }
  const steps = [];
  let i = 0, j = 0;
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && same(a[i], b[j])) steps.push(['same', a[i++], b[j++]]);
    else if (j >= b.length || (i < a.length && table[(i + 1) * w + j] >= table[i * w + j + 1])) steps.push(['del', a[i++], null]);
    else steps.push(['add', null, b[j++]]);
  }
  return steps;
}

// One line: → [left, right], each a list of { text, changed }
export function wordDiff(a, b) {
  const cut = s => s.match(/\s+|[\p{L}\p{N}_]+|[^\s\p{L}\p{N}_]/gu) || [];
  const left = [], right = [];
  const put = (list, text, changed) => { const last = list.at(-1); if (last && last.changed === changed) last.text += text; else list.push({ text, changed }); };
  for (const [kind, x, y] of common(cut(a), cut(b))) {
    if (kind !== 'add') put(left, x, kind === 'del');
    if (kind !== 'del') put(right, y, kind === 'add');
  }
  return [left, right];
}

// → [{ kind: 'same' | 'del' | 'add' | 'change', left, right }]; left and right are lists of parts, or null
export function lineDiff(before, after) {
  const cut = s => String(s || '').replace(/\r\n/g, '\n').split('\n');
  const plain = text => [{ text, changed: false }], rows = [];
  let gone = [], come = [];
  const flush = () => {
    for (let i = 0; i < Math.max(gone.length, come.length); i++) {
      if (i < gone.length && i < come.length) { const [left, right] = wordDiff(gone[i], come[i]); rows.push({ kind: 'change', left, right }); }
      else if (i < gone.length) rows.push({ kind: 'del', left: [{ text: gone[i], changed: true }], right: null });
      else rows.push({ kind: 'add', left: null, right: [{ text: come[i], changed: true }] });
    }
    gone = []; come = [];
  };
  for (const [kind, x, y] of common(cut(before), cut(after))) {
    if (kind === 'del') gone.push(x);
    else if (kind === 'add') come.push(y);
    else { flush(); rows.push({ kind, left: plain(x), right: plain(y) }); }
  }
  flush();
  return rows;
}

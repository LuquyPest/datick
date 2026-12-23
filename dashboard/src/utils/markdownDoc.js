// Markdown ⇄ document of the visual editor (v12.3, components/VisualEditor.jsx). What is stored and sent
// stays the Markdown that Discord, the e-mails and the member space already render: the visual editor
// is only another way to type it. One line of Markdown = one paragraph; anything not listed here
// (spoilers, images of articles…) stays as typed.
const INLINE = /(`[^`\n]+`)|\[([^\]\n]+)\]\(((?:https?:\/\/|mailto:)[^)\s]+)\)|\*\*([^\n]+?)\*\*|__([^\n]+?)__|~~([^\n]+?)~~|(?<![*\w])\*([^*\s](?:[^*\n]*[^*\s])?)\*(?![*\w])/;

function inline(text, marks = []) {
  const out = [];
  const put = (t, m) => { if (t) out.push({ type: 'text', text: t, ...(m.length ? { marks: m } : {}) }); };
  let rest = text;
  while (rest) {
    const m = INLINE.exec(rest);
    if (!m) { put(rest, marks); break; }
    put(rest.slice(0, m.index), marks);
    if (m[1]) put(m[1].slice(1, -1), [{ type: 'code' }]);
    else if (m[2]) out.push(...inline(m[2], [...marks, { type: 'link', attrs: { href: m[3] } }]));
    else {
      const [type, inner] = m[4] ? ['bold', m[4]] : m[5] ? ['underline', m[5]] : m[6] ? ['strike', m[6]] : ['italic', m[7]];
      if (marks.some(k => k.type === type)) put(m[0], marks); else out.push(...inline(inner, [...marks, { type }]));
    }
    rest = rest.slice(m.index + m[0].length);
  }
  return out;
}
const para = text => { const content = inline(text); return { type: 'paragraph', ...(content.length ? { content } : {}) }; };

// ── Articles of the knowledge base only (v15.5): images of the space, tables, alert blocks, rules and
// nested lists. The replies to tickets keep the short list above: nothing changes for them.
//   > [!NOTE]        | Colonne | Colonne |
//   > Le texte       | --- | --- |
export const ALERTS = ['NOTE', 'TIP', 'WARNING', 'CAUTION'];
export const KB_IMAGE = /^!\[([^\]\n]{0,200})\]\((\/api\/kb\/\d{17,20}\/images\/[0-9a-f]{32})\)\s*$/;
const LIST = /^(\s*)(?:[-*•]|(\d+)[.)])\s+(.*)$/;
const SEPARATOR = /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/;
const isRow = l => /^\s*\|.*\|\s*$/.test(l || '');
const cellsOf = l => l.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map(c => c.trim().replace(/\\\|/g, '|'));

// The list starting at « from »: [node, index of the line after it]
function listAt(lines, from) {
  const [, pad, number] = LIST.exec(lines[from]);
  const depth = pad.length, items = [];
  let i = from;
  while (i < lines.length) {
    const m = LIST.exec(lines[i]);
    if (!m) {
      // A line set back under an item belongs to it
      if (!lines[i].trim() || !/^\s{2,}/.test(lines[i]) || depth >= /^\s*/.exec(lines[i])[0].length) break;
      items.at(-1).content.push(para(lines[i].trim())); i++;
    } else if (m[1].length > depth) { const [inner, next] = listAt(lines, i); items.at(-1).content.push(inner); i = next; }
    else if (m[1].length < depth || !m[2] !== !number) break;
    else { items.push({ type: 'listItem', content: [para(m[3])] }); i++; }
  }
  return [{ type: number ? 'orderedList' : 'bulletList', ...(number ? { attrs: { start: parseInt(number) || 1 } } : {}), content: items }, i];
}
// One of these blocks at line « i », or null
function articleBlock(lines, i, inside) {
  const line = lines[i];
  if (LIST.test(line)) return listAt(lines, i);
  if (inside) return null;
  if (/^\s*(-{3,}|\*{3,})\s*$/.test(line)) return [{ type: 'horizontalRule' }, i + 1];
  const img = KB_IMAGE.exec(line);
  if (img) return [{ type: 'image', attrs: { src: img[2], alt: img[1] } }, i + 1];
  const alert = /^>\s?\[!(\w+)\]\s*$/.exec(line);
  if (alert && ALERTS.includes(alert[1].toUpperCase())) {
    let end = i + 1;
    while (/^>/.test(lines[end] || '')) end++;
    const inner = lines.slice(i + 1, end).map(l => l.replace(/^>\s?/, '')), content = [];
    for (let j = 0; j < inner.length;) { const b = articleBlock(inner, j, true) || [para(inner[j]), j + 1]; content.push(b[0]); j = b[1]; }
    return [{ type: 'alert', attrs: { kind: alert[1].toUpperCase() }, content: content.length ? content : [{ type: 'paragraph' }] }, end];
  }
  if (isRow(line) && isRow(lines[i + 1]) && SEPARATOR.test(lines[i + 1])) {
    let end = i + 2;
    while (isRow(lines[end])) end++;
    const rows = [line, ...lines.slice(i + 2, end)].map(cellsOf), width = rows[0].length;
    return [{ type: 'table', content: rows.map((r, n) => ({ type: 'tableRow', content: Array.from({ length: width }, (_, c) => ({ type: n ? 'tableCell' : 'tableHeader', content: [para(r[c] || '')] })) })) }, end];
  }
  return null;
}

export function markdownToDoc(md, { article = false } = {}) {
  const lines = String(md || '').replace(/\r\n/g, '\n').split('\n');
  const content = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (/^```/.test(line)) {
      const end = lines.findIndex((l, j) => j > i && /^```\s*$/.test(l));
      if (end > 0) {
        const text = lines.slice(i + 1, end).join('\n');
        content.push({ type: 'codeBlock', attrs: { language: line.slice(3).trim() || null }, ...(text ? { content: [{ type: 'text', text }] } : {}) });
        i = end;
        continue;
      }
    }
    const block = article && articleBlock(lines, i, false);
    if (block) { content.push(block[0]); i = block[1] - 1; continue; }
    const kind = l => (/^[-*•]\s+/.test(l) ? 'bulletList' : /^\d+[.)]\s+/.test(l) ? 'orderedList' : /^>\s?/.test(l) ? 'blockquote' : null);
    const k = kind(line);
    if (k) {
      const items = [];
      for (; i < lines.length && kind(lines[i]) === k; i++) items.push(lines[i].replace(k === 'bulletList' ? /^[-*•]\s+/ : k === 'orderedList' ? /^\d+[.)]\s+/ : /^>\s?/, ''));
      i--;
      content.push(k === 'blockquote' ? { type: k, content: items.map(para) }
        : { type: k, ...(k === 'orderedList' ? { attrs: { start: parseInt(line) || 1 } } : {}), content: items.map(t => ({ type: 'listItem', content: [para(t)] })) });
      continue;
    }
    const h = /^(#{1,3})\s+(.+)$/.exec(line);
    content.push(h ? { type: 'heading', attrs: { level: h[1].length }, content: inline(h[2]) } : para(line));
  }
  return { type: 'doc', content: content.length ? content : [{ type: 'paragraph' }] };
}

const WRAP = { bold: '**', italic: '*', underline: '__', strike: '~~' };
const ORDER = ['link', 'bold', 'underline', 'strike', 'italic'];

// Runs of text with the same mark share one pair of signs: « **a *b* c** »; spaces stay outside them
function inlineToMd(nodes = [], from = 0) {
  let out = '';
  for (let i = 0; i < nodes.length;) {
    const n = nodes[i];
    if (n.type === 'hardBreak') { out += '\n'; i++; continue; }
    if (n.type !== 'text') { i++; continue; }
    const marks = n.marks || [];
    if (marks.some(m => m.type === 'code')) { out += `\`${n.text}\``; i++; continue; }
    const at = ORDER.findIndex((t, x) => x >= from && marks.some(m => m.type === t));
    if (at < 0) { out += n.text; i++; continue; }
    const type = ORDER[at], mark = marks.find(m => m.type === type);
    let j = i;
    const same = x => x?.type === 'text' && !(x.marks || []).some(m => m.type === 'code')
      && (x.marks || []).some(m => m.type === type && (type !== 'link' || m.attrs?.href === mark.attrs?.href))
      && !ORDER.slice(from, at).some(t => (x.marks || []).some(m => m.type === t));
    while (same(nodes[j])) j++;
    const inner = inlineToMd(nodes.slice(i, j).map(x => ({ ...x, marks: x.marks.filter(m => m.type !== type) })), 0);
    if (type === 'link') out += inner.trim() === mark.attrs?.href ? inner : `[${inner}](${mark.attrs?.href})`;
    else {
      const [, a, core, b] = /^(\s*)([\s\S]*?)(\s*)$/.exec(inner);
      out += core ? `${a}${WRAP[type]}${core}${WRAP[type]}${b}` : inner;
    }
    i = j;
  }
  return out;
}

function blockLines(node, depth = 0) {
  const pad = '  '.repeat(depth);
  switch (node.type) {
    case 'heading': return [`${'#'.repeat(Math.min(3, node.attrs?.level || 1))} ${inlineToMd(node.content)}`];
    case 'codeBlock': return ['```' + (node.attrs?.language || ''), ...(node.content || []).map(c => c.text).join('').split('\n'), '```'];
    case 'blockquote': return (node.content || []).flatMap(c => blockLines(c)).map(l => `> ${l}`);
    case 'bulletList': case 'orderedList': {
      const start = node.attrs?.start || 1;
      return (node.content || []).flatMap((item, i) => {
        const [first, ...others] = item.content || [];
        const mark = node.type === 'bulletList' ? '-' : `${start + i}.`;
        return [`${pad}${mark} ${inlineToMd(first?.content).replace(/\n/g, ' ')}`,
          ...others.flatMap(o => (o.type === 'paragraph' ? [`${pad}  ${inlineToMd(o.content)}`] : blockLines(o, depth + 1)))];
      });
    }
    case 'horizontalRule': return ['---'];
    case 'alert': return [`> [!${node.attrs?.kind || 'NOTE'}]`, ...(node.content || []).flatMap(c => blockLines(c)).map(l => `> ${l}`)];
    case 'image': return [`![${String(node.attrs?.alt || '').replace(/[[\]\n]/g, ' ')}](${node.attrs?.src})`];
    case 'table': {
      const rows = (node.content || []).map(r => (r.content || []).map(c => (c.content || []).map(p => inlineToMd(p.content)).join(' ').replace(/\n/g, ' ').replace(/(?<!\\)\|/g, '\\|').trim()));
      const width = Math.max(1, ...rows.map(r => r.length)), row = r => `| ${Array.from({ length: width }, (_, i) => r[i] || '').join(' | ')} |`;
      return rows.length ? [row(rows[0]), row(Array(width).fill('---')), ...rows.slice(1).map(row)] : [];
    }
    default: return inlineToMd(node.content).split('\n');
  }
}

export const docToMarkdown = doc => (doc?.content || []).flatMap(n => blockLines(n)).join('\n').replace(/\s+$/, '');

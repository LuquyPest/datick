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

export function markdownToDoc(md) {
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
    default: return inlineToMd(node.content).split('\n');
  }
}

export const docToMarkdown = doc => (doc?.content || []).flatMap(n => blockLines(n)).join('\n').replace(/\s+$/, '');

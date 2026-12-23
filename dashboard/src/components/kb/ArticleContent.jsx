import React, { useMemo } from 'react';
import { Info, Lightbulb, OctagonAlert, TriangleAlert } from 'lucide-react';
import MessageContent from '../MessageContent';
import { markdownToDoc } from '../../utils/markdownDoc';

// The text of an article as readers see it (v15.5). Built as elements from utils/markdownDoc.js, never
// from HTML: what someone wrote stays text, links are http(s) or mailto, images are those of the space.
//   heading  level given to « # » (the page keeps its own titles above)
//   labels   the words added around the text, for the pages with their own dictionary (i18n/member.js)
export const ALERT_LOOK = {
  NOTE: ['À savoir', Info, 'border-sky-500/50 bg-sky-500/8', 'text-sky-300'], TIP: ['Astuce', Lightbulb, 'border-emerald-500/50 bg-emerald-500/8', 'text-emerald-300'],
  WARNING: ['Attention', TriangleAlert, 'border-amber-500/50 bg-amber-500/8', 'text-amber-300'], CAUTION: ['Important', OctagonAlert, 'border-red-500/50 bg-red-500/8', 'text-red-300'],
};
const MARK = {
  bold: c => <strong className="font-bold text-ink-1">{c}</strong>, italic: c => <em>{c}</em>, underline: c => <u>{c}</u>, strike: c => <s>{c}</s>,
  code: c => <code className="font-mono text-[.9em] px-1 rounded bg-overlay/10">{c}</code>,
  link: (c, a) => <a href={a.href} target="_blank" rel="noopener noreferrer" className="underline text-primary-light break-words">{c}</a>,
};

function Inline({ nodes = [] }) {
  return nodes.map((n, i) => {
    const marks = n.marks || [], bare = marks.some(m => m.type === 'code' || m.type === 'link');
    const text = bare ? <span translate="no">{n.text}</span> : <MessageContent text={n.text} linkClass="underline text-primary-light break-all" />;
    return <React.Fragment key={i}>{[...marks].reverse().reduce((c, m) => (MARK[m.type] ? MARK[m.type](c, m.attrs || {}) : c), text)}</React.Fragment>;
  });
}

function Block({ node, heading, labels }) {
  const inner = () => (node.content || []).map((c, i) => <Block key={i} node={c} heading={heading} labels={labels} />);
  switch (node.type) {
    case 'paragraph': return node.content?.length ? <p className="wrap-anywhere"><Inline nodes={node.content} /></p> : <div className="h-2.5" />;
    case 'heading': {
      const Tag = `h${Math.min(6, heading + node.attrs.level - 1)}`;
      return <Tag className={`font-semibold text-ink-1 pt-2 ${['text-lg', 'text-base', 'text-sm'][node.attrs.level - 1]}`}><Inline nodes={node.content} /></Tag>;
    }
    case 'bulletList': return <ul className="list-disc pl-5 space-y-0.5">{inner()}</ul>;
    case 'orderedList': return <ol start={node.attrs?.start || 1} className="list-decimal pl-5 space-y-0.5">{inner()}</ol>;
    case 'listItem': return <li>{inner()}</li>;
    case 'blockquote': return <blockquote className="border-l-2 border-primary/50 pl-3 text-ink-3">{inner()}</blockquote>;
    case 'codeBlock': return <pre translate="no" tabIndex={0} className="overflow-x-auto rounded-lg bg-overlay/6 px-3 py-2 text-xs font-mono">{(node.content || []).map(c => c.text).join('')}</pre>;
    case 'horizontalRule': return <hr className="border-overlay/12 my-3" />;
    case 'image': return <img src={node.attrs.src} alt={node.attrs.alt || ''} translate="no" loading="lazy" className="max-w-full h-auto rounded-lg my-2" />;
    case 'alert': {
      const [name, Icon, box, tone] = ALERT_LOOK[node.attrs.kind];
      return (
        <div role="note" className={`rounded-lg border-l-4 px-3 py-2 my-1 ${box}`}>
          <p className={`flex items-center gap-1.5 text-xs font-semibold ${tone}`}><Icon size={13} aria-hidden="true" />{labels?.[node.attrs.kind] || name}</p>{inner()}
        </div>
      );
    }
    case 'table': {
      const [head, ...rows] = node.content;
      const cell = (c, Tag, i, extra) => <Tag key={i} {...extra} className={`border border-overlay/12 px-2.5 py-1.5 align-top ${Tag === 'th' ? 'bg-overlay/5 font-semibold text-ink-1' : ''}`}><Inline nodes={c.content[0].content} /></Tag>;
      return (
        <div tabIndex={0} role="region" aria-label={labels?.table || 'Tableau'} className="overflow-x-auto my-1">
          <table className="text-left border-collapse"><thead><tr>{head.content.map((c, i) => cell(c, 'th', i, { scope: 'col' }))}</tr></thead>
            <tbody>{rows.map((r, j) => <tr key={j}>{r.content.map((c, i) => cell(c, 'td', i))}</tr>)}</tbody></table>
        </div>
      );
    }
    default: return null;
  }
}

export default function ArticleContent({ text, heading = 2, labels = null, className = 'text-sm text-ink-2 leading-relaxed' }) {
  const doc = useMemo(() => markdownToDoc(text, { article: true }), [text]);
  return <div className={`space-y-1 min-w-0 ${className}`}>{doc.content.map((n, i) => <Block key={i} node={n} heading={heading} labels={labels} />)}</div>;
}

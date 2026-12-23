import React, { useMemo, useState } from 'react';
import { lineDiff } from '../../utils/textDiff';

// Two versions side by side (v15.5), one under the other on a phone. What was removed or added is told
// by a sign, a line through or under the words and hidden words for screen readers, never by the
// colour alone. fields: [{ label, before, after }]
const SIGN = { del: ['−', 'Retiré :'], add: ['+', 'Ajouté :'] };

function Cell({ parts, side, kind }) {
  if (!parts) return <td className="max-sm:hidden w-1/2 bg-overlay/3" />;
  const marked = kind !== 'same', Tag = side === 'del' ? 'del' : 'ins';
  const tone = !marked ? '' : side === 'del' ? 'bg-red-500/8' : 'bg-emerald-500/8';
  return (
    <td className={`block sm:table-cell sm:w-1/2 align-top px-2 py-1 ${tone} ${!marked && side === 'add' ? 'max-sm:hidden' : ''}`}>
      <span className="flex gap-2">
        <span className="w-3 shrink-0 text-ink-3 select-none" aria-hidden="true">{marked ? SIGN[side][0] : ''}</span>
        {marked && <span className="sr-only">{SIGN[side][1]}</span>}
        <span className="min-w-0 whitespace-pre-wrap wrap-anywhere text-ink-1" translate="no">
          {parts.map((p, i) => (p.changed && p.text
            ? <Tag key={i} className={side === 'del' ? 'line-through decoration-2 bg-red-500/20 rounded-sm' : 'underline decoration-2 underline-offset-2 bg-emerald-500/20 rounded-sm'}>{p.text}</Tag>
            : <React.Fragment key={i}>{p.text}</React.Fragment>))}
          {!parts.some(p => p.text) && '\u00a0'}
        </span>
      </span>
    </td>
  );
}

export default function VersionDiff({ fields, before, after }) {
  const [all, setAll] = useState(false);
  const blocks = useMemo(() => fields.map(f => ({ ...f, rows: lineDiff(f.before, f.after) })).filter(f => f.rows.some(r => r.kind !== 'same')), [fields]);
  if (!blocks.length) return <p className="text-sm text-ink-3">Ces deux versions sont identiques.</p>;
  const count = k => blocks.reduce((n, b) => n + b.rows.filter(r => r.kind === k || r.kind === 'change').length, 0);
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink-3">
        <span role="status">{`${count('del')} ligne(s) retirée(s), ${count('add')} ligne(s) ajoutée(s)`}</span>
        <label className="ml-auto flex items-center gap-2 py-1"><input type="checkbox" checked={all} onChange={e => setAll(e.target.checked)} className="accent-primary" />Montrer aussi ce qui n'a pas changé</label>
      </div>
      {blocks.map(b => (
        <section key={b.label} className="rounded-2xl border border-overlay/6 bg-surface-card overflow-hidden">
          <h3 className="px-3 py-2 text-xs font-semibold text-ink-1 border-b border-overlay/6">{b.label}</h3>
          <table className="block sm:table w-full table-fixed text-xs leading-relaxed">
            <thead className="hidden sm:table-header-group"><tr className="text-left text-ink-3"><th scope="col" className="px-2 py-1.5 font-medium">{before}</th><th scope="col" className="px-2 py-1.5 font-medium">{after}</th></tr></thead>
            <tbody className="block sm:table-row-group">
              {b.rows.map((r, i) => ((all || r.kind !== 'same') && (
                <tr key={i} className="block sm:table-row"><Cell parts={r.left} side="del" kind={r.kind} /><Cell parts={r.right} side="add" kind={r.kind} /></tr>
              )))}
            </tbody>
          </table>
        </section>
      ))}
    </div>
  );
}

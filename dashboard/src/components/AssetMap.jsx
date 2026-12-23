import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import api from '../api';
import { ASSET_RELATIONS, ASSET_STATUS, withIcon } from '../utils/assets';

// v15.3: the map of an element of the inventory (utils/assets.js, mapOf). On the left what rests on
// it, on the right what it rests on, two steps each way. The list under it says the same in words.
const W = 176, H = 46, GAP_X = 64, GAP_Y = 12, HEAD = 26;
// Sizes follow the text: a reader with larger text gets larger boxes, and lines that still meet them
const em = n => `${n / 16}em`;
const DASH = { depends_on: undefined, installed_on: '7 4', part_of: '2 4' };
const DOT = { in_use: 'bg-emerald-400', in_stock: 'bg-sky-400', maintenance: 'bg-amber-400', retired: 'bg-ink-4' };

export default function AssetMap({ assetId, version }) {
  const [data, setData] = useState(null);
  const box = useRef(null), self = useRef(null);
  useEffect(() => { let live = true; api.get(`/assets/${assetId}/map`).then(r => { if (live) setData(Array.isArray(r.data?.nodes) ? r.data : false); }).catch(() => { if (live) setData(false); }); return () => { live = false; }; }, [assetId, version]);
  const levels = data ? [...new Set(data.nodes.map(n => n.level))].sort((a, b) => a - b) : [];
  // On a narrow screen, the element itself is what is seen first
  useEffect(() => { const b = box.current, s = self.current; if (b && s) b.scrollLeft = s.offsetLeft + s.parentElement.offsetLeft + s.offsetWidth / 2 - b.clientWidth / 2; }, [data]);
  if (data === null) return <Loader2 size={16} className="animate-spin text-ink-4" />;
  if (!data) return <p className="text-xs text-ink-3">Carte indisponible.</p>;
  if (data.nodes.length < 2) return null;
  const columns = levels.map(l => data.nodes.filter(n => n.level === l));
  const height = Math.max(...columns.map(c => c.length)) * (H + GAP_Y) - GAP_Y;
  const pos = new Map();
  columns.forEach((c, i) => c.forEach((n, j) => pos.set(n.id, { x: i * (W + GAP_X), y: HEAD + (height - (c.length * (H + GAP_Y) - GAP_Y)) / 2 + j * (H + GAP_Y) + H / 2 })));
  const path = e => {
    const a = pos.get(e.from), b = pos.get(e.to);
    if (a.x === b.x) return `M${a.x + W} ${a.y} C${a.x + W + 36} ${a.y} ${b.x + W + 36} ${b.y} ${b.x + W} ${b.y}`;
    const [x1, x2] = a.x < b.x ? [a.x + W, b.x] : [a.x, b.x + W], half = (x2 - x1) / 2;
    return `M${x1} ${a.y} C${x1 + half} ${a.y} ${x2 - half} ${b.y} ${x2} ${b.y}`;
  };
  const width = columns.length * (W + GAP_X) - GAP_X;
  const kinds = Object.keys(ASSET_RELATIONS).filter(k => data.edges.some(e => e.kind === k));
  return (
    <figure className="space-y-2">
      <div ref={box} data-scroll-x className="relative overflow-x-auto rounded-xl border border-overlay/6 bg-surface p-3" tabIndex={0} role="region" aria-label="Carte des relations">
        <div className="relative mx-auto text-base" style={{ width: em(width), height: em(height + HEAD) }}>
          <svg aria-hidden="true" viewBox={`0 0 ${width} ${height + HEAD}`} preserveAspectRatio="none" className="absolute inset-0 w-full h-full text-ink-4 overflow-visible">
            {data.edges.map(e => <path key={`${e.from}-${e.to}-${e.kind}`} d={path(e)} fill="none" stroke="currentColor" strokeWidth="1.5" strokeDasharray={DASH[e.kind]} />)}
          </svg>
          {levels.map((l, i) => (l === 0 || Math.abs(l) === 1) && (
            <div key={l} className="absolute top-0" style={{ left: em(i * (W + GAP_X)), width: em(W) }}><p className="text-[11px] font-semibold text-ink-3 text-center">{l === 0 ? 'Cet élément' : l < 0 ? 'En a besoin' : 'Ce dont il a besoin'}</p></div>
          ))}
          {data.nodes.map(n => {
            const p = pos.get(n.id), mine = n.level === 0;
            const inside = <><span className="block truncate text-xs font-medium text-ink-1" translate="no">{withIcon(n)}</span>
              <span className="flex items-center gap-1.5 text-[11px] text-ink-3 min-w-0"><span aria-hidden="true" className={`w-1.5 h-1.5 rounded-full shrink-0 ${DOT[n.status]}`} /><span className="shrink-0">{ASSET_STATUS[n.status]}</span><span className="truncate" translate="no">{n.typeName}</span></span></>;
            const cls = `absolute flex flex-col justify-center rounded-lg border px-2.5 ${mine ? 'border-primary bg-primary/10' : 'border-overlay/12 bg-surface-card hover:border-primary/50'}`;
            const style = { left: em(p.x), top: em(p.y - H / 2), width: em(W), height: em(H) };
            return mine ? <div key={n.id} ref={self} className={cls} style={style}>{inside}</div> : <Link key={n.id} to={`/parc/${n.id}?onglet=relations`} className={cls} style={style}>{inside}</Link>;
          })}
        </div>
      </div>
      <figcaption className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-ink-3">
        {kinds.map(k => <span key={k} className="inline-flex items-center gap-1.5"><svg aria-hidden="true" width="24" height="6"><path d="M0 3H24" stroke="currentColor" strokeWidth="1.5" strokeDasharray={DASH[k]} /></svg><span>{ASSET_RELATIONS[k][0]}</span></span>)}
        {data.more && <span>D'autres éléments sont plus loin : ouvre-en un pour continuer.</span>}
      </figcaption>
    </figure>
  );
}

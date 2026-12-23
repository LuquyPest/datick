import React, { useEffect, useId, useRef, useState } from 'react';
import { BookOpen, Layers, Loader2 } from 'lucide-react';
import api from '../api';

// v15.2: in the reply box, « :: » opens the templates and macros, « ?? » the articles of the knowledge
// base; what follows filters them. The focus stays in the text (aria-activedescendant): arrows to
// choose, Enter or Tab inserts, Escape closes. The box gives the line up to the cursor (`before`);
// what is chosen takes the place of the signs and of the words typed after them.
const plain = s => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const TRIGGER = /^(.*\s)?(::|\?\?)([^\s?!.,;:)][^\n]{0,39})?$/;

export function findTrigger(before) {
  const m = TRIGGER.exec(before);
  if (!m) return null;
  const q = m[3] || '';
  // « Pourquoi ?? » is also how people write: nothing is chosen in advance, Enter still goes to the line
  return { kind: m[2], q, length: 2 + q.length, start: (m[1] || '').length, sure: m[2] === '::' || !!q || !(m[1] || '').trim() };
}

export default function useInsertMenu({ ticketId, mode, templates, onTemplate, onArticle }) {
  const [trigger, setTrigger] = useState(null);
  const [active, setActive] = useState(-1);
  const [articles, setArticles] = useState(null); // { q, list }
  const closed = useRef(null); // the signs Escape closed the list on
  const list = useRef(null);
  const base = useId();

  const watch = before => {
    const t = before === null ? null : findTrigger(before);
    if (!t) { closed.current = null; setTrigger(null); return; }
    const key = `${t.kind}${t.start}`;
    if (closed.current === key) { setTrigger(null); return; }
    closed.current = null;
    setTrigger(cur => (cur && cur.kind === t.kind && cur.q === t.q && cur.start === t.start ? cur : t));
  };

  const kind = trigger?.kind, q = trigger?.q;
  useEffect(() => {
    if (kind !== '??') { setArticles(null); return undefined; }
    let live = true;
    const t = setTimeout(() => {
      api.get(`/tickets/${ticketId}/kb-search`, { params: { q, mode } })
        .then(r => { if (live) setArticles({ q, list: Array.isArray(r.data) ? r.data : [] }); })
        .catch(() => { if (live) setArticles({ q, list: [] }); });
    }, q ? 200 : 0);
    return () => { live = false; clearTimeout(t); };
  }, [kind, q, ticketId, mode]);
  useEffect(() => { setActive(trigger?.sure ? 0 : -1); }, [trigger]);

  const words = plain(q).split(/\s+/).filter(Boolean);
  const loading = kind === '??' && articles?.q !== q;
  const options = kind === '::'
    ? templates.filter(t => words.every(w => plain(`${t.name} ${t.content}`).includes(w)))
      .sort((a, b) => words.every(w => plain(b.name).includes(w)) - words.every(w => plain(a.name).includes(w)))
      .map(t => ({ key: t.id, title: t.name, text: t.content, tag: t.actions ? 'macro' : null, pick: () => onTemplate(t, trigger.length) }))
    : kind === '??' ? (articles?.list || []).map(a => ({ key: a.id, title: a.question, text: a.answer, tag: mode === 'note' || a.url ? 'lien' : 'texte', pick: () => onArticle(a, trigger.length) })) : [];
  // Nothing found: the list steps aside, except to say so just after the signs
  const open = !!trigger && (options.length > 0 || (trigger.sure && (loading || !q)));
  const at = Math.min(active, options.length - 1);
  useEffect(() => { list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' }); }, [at, open]);

  const close = () => { if (trigger) closed.current = `${trigger.kind}${trigger.start}`; setTrigger(null); };
  const choose = o => { setTrigger(null); o.pick(); };
  // → true when the key was for the list
  const onKey = e => {
    if (!open || e.ctrlKey || e.metaKey || e.altKey || e.isComposing || e.nativeEvent?.isComposing) return false;
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (step && options.length) { e.preventDefault(); setActive((at + step + options.length + (at < 0 && step < 0 ? 1 : 0)) % options.length); return true; }
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); return true; }
    if ((e.key === 'Enter' && !e.shiftKey) || (e.key === 'Tab' && !e.shiftKey)) {
      if (options[at]) { e.preventDefault(); choose(options[at]); return true; }
      if (loading && trigger.sure && e.key === 'Enter') { e.preventDefault(); return true; }
    }
    return false;
  };

  const label = kind === '??' ? 'Articles à insérer' : 'Modèles à insérer';
  const Icon = kind === '??' ? BookOpen : Layers;
  const aria = open ? { 'aria-haspopup': 'listbox', 'aria-autocomplete': 'list', ...(options.length ? { 'aria-controls': `${base}l` } : {}), ...(options[at] ? { 'aria-activedescendant': `${base}${at}` } : {}) } : {};
  const menu = (
    <>
      <p role="status" className="sr-only">{open && !loading ? (options.length ? `${options.length} proposition(s), flèches pour choisir` : 'Aucune proposition') : ''}</p>
      {open && (
        <div data-insert-menu className="absolute left-0 bottom-full mb-1.5 z-30 w-full max-w-lg rounded-xl border border-overlay/10 bg-surface-elevated shadow-card overflow-hidden">
          <p className="flex items-center gap-1.5 px-3 pt-2.5 pb-1.5 text-[11px] font-semibold text-ink-3">
            <Icon size={12} aria-hidden="true" /><span>{kind === '??' ? 'Articles' : 'Modèles et macros'}</span>
            {loading && <Loader2 size={11} className="animate-spin" aria-hidden="true" />}
            <span className="ml-auto font-normal hidden sm:inline">Entrée : insérer · Échap : fermer</span>
          </p>
          {options.length > 0 && <ul ref={list} id={`${base}l`} role="listbox" aria-label={label} className="max-h-60 overflow-y-auto px-1.5 pb-1.5">
            {options.map((o, i) => (
              // mousedown: the text keeps the focus and its cursor
              <li key={o.key} id={`${base}${i}`} role="option" aria-selected={i === at} onMouseDown={e => { e.preventDefault(); choose(o); }} onMouseMove={() => { if (i !== at) setActive(i); }}
                className={`px-2.5 py-2 rounded-lg cursor-pointer ${i === at ? 'bg-primary/15' : ''}`}>
                <span className="flex items-center gap-2"><span className="text-xs font-semibold text-ink-1 truncate" translate="no">{o.title}</span>
                  {o.tag && <span className="ml-auto shrink-0 text-[10px] text-ink-3">{o.tag}</span>}</span>
                <span className="block text-[11px] text-ink-3 truncate" translate="no">{String(o.text || '').replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/[#*_`>]/g, '').replace(/\s+/g, ' ').slice(0, 140)}</span>
              </li>
            ))}
          </ul>}
          {!options.length && !loading && <p className="px-3 pb-3 text-xs text-ink-3">{kind === '??' ? 'Aucun article à proposer.' : 'Aucun modèle enregistré'}</p>}
        </div>
      )}
    </>
  );
  return { watch, onKey, aria, menu, close };
}

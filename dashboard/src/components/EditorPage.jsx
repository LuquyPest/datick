import React from 'react';
import { Link } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';

// v16.2: the page of something written on the left and seen on the right (a form, a service of the
// catalogue, a panel), with the bar of the record pages (RecordPage.jsx) at the top
export const StateBadge = ({ on, yes, no }) => <span className={`px-2 py-0.5 rounded-full text-[11px] font-medium ${on ? 'bg-emerald-500/10 text-emerald-400' : 'bg-overlay/6 text-ink-3'}`}>{on ? yes : no}</span>;

// said: the title is a word of Datick, not a name somebody typed (v21.4)
// scroll: what is on the right can be taller than the screen, and is written in
export default function EditorPage({ list, listLabel, title, badge, dirty, actions, preview, previewLabel = 'Aperçu', scroll, said = false, children }) {
  return (
    <div>
      <div className="sticky top-0 z-10 glass-dark border-b border-overlay/6 pl-14 lg:pl-6 pr-3 sm:pr-6 py-2.5 flex flex-wrap items-center gap-x-3 gap-y-2">
        <nav aria-label="Fil d'Ariane" className="flex flex-wrap items-center gap-1.5 text-sm min-w-0">
          <Link to={list} className="py-0.5 font-medium text-primary-light hover:underline">{listLabel}</Link>
          <ChevronRight size={14} className="text-ink-4 shrink-0" aria-hidden="true" />
          {/* « Nouveau … » is said by Datick; any other title was typed by someone */}
          <h1 aria-current="page" translate={said || /^Nouve(au|l|lle) /.test(title) ? undefined : 'no'} className="font-semibold text-ink-1 truncate max-w-60">{title}</h1>
        </nav>
        {badge}
        {dirty && <span role="status" className="text-xs text-amber-400">Modifications non enregistrées</span>}
        <div className="ml-auto flex flex-wrap items-center gap-1.5">{actions}</div>
      </div>
      <div className="p-4 sm:p-6 grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,26rem)] items-start">
        <div className="min-w-0 space-y-4">{children}</div>
        <aside aria-label={previewLabel} className={`min-w-0 space-y-3 lg:sticky lg:top-20 ${scroll ? 'lg:max-h-[calc(100vh-6rem)] lg:overflow-y-auto lg:p-1 lg:-m-1' : ''}`}>
          <h2 className="text-sm font-semibold text-ink-1">{previewLabel}</h2>
          {preview}
        </aside>
      </div>
    </div>
  );
}

import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, X } from 'lucide-react';
import { fmtDate } from '../../utils/format';
import BulkDialog from './BulkDialog';
import { PRIORITY_LABELS, STAGE_CLS, STAGE_LABELS } from './shared';

// What is done to the tickets ticked in the list (pages/Tickets.jsx). v20: one menu open at a time, and
// every action is shown before it is applied (BulkDialog.jsx)
const BTN = 'flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-surface border border-overlay/8 text-ink-2 text-xs font-medium hover:bg-surface-hover hover:text-ink-1 transition-all disabled:opacity-50';
const ITEM = 'w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs text-left text-ink-2 hover:bg-overlay/6 hover:text-ink-1';
const TITLE = 'px-2.5 pt-2 pb-1 text-[11px] font-semibold text-ink-3';
const plain = s => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

function Choices({ list, onPick, name = x => x.name, dot, detail }) {
  const [q, setQ] = useState('');
  const shown = list.filter(x => plain(name(x)).includes(plain(q)));
  return (
    <>
      {list.length > 8 && <input value={q} onChange={e => setQ(e.target.value)} placeholder="Chercher…" aria-label="Chercher" className="w-full mb-1 bg-surface border border-overlay/8 text-ink-1 placeholder-ink-4 rounded-lg px-2.5 py-1.5 text-xs" />}
      {!shown.length && <p className="px-2.5 py-2 text-xs text-ink-3">Aucun résultat.</p>}
      {shown.map(x => (
        <button key={x.id ?? x.user_id} type="button" onClick={() => onPick(x)} translate="no" className={ITEM}>
          {dot && <span className="w-2 h-2 rounded-full shrink-0" style={{ background: x.color || '#7c6ef3' }} aria-hidden="true" />}
          <span className="min-w-0"><span className="block wrap-anywhere">{name(x)}</span>{detail && <span className="block truncate text-ink-3">{detail(x)}</span>}</span>
        </button>
      ))}
    </>
  );
}

const nine = days => { const d = new Date(); d.setDate(d.getDate() + days); d.setHours(9, 0, 0, 0); return d; };
function Snooze({ onPick }) {
  const [at, setAt] = useState('');
  return (
    <form className="px-2.5 pb-2 space-y-2" onSubmit={e => { e.preventDefault(); if (at) onPick(new Date(at)); }}>
      <div className="flex flex-wrap gap-1.5">{[[1, 'Demain 9 h'], [3, 'Dans 3 jours'], [7, 'Dans une semaine']].map(([n, l]) => <button key={n} type="button" onClick={() => onPick(nine(n))} className="px-2 py-1.5 rounded-lg border border-overlay/8 text-xs text-ink-2 hover:text-ink-1">{l}</button>)}</div>
      <label className="block space-y-1 text-xs text-ink-3"><span className="block">Jusqu'à une date</span><input type="datetime-local" value={at} onChange={e => setAt(e.target.value)} className="w-full bg-surface border border-overlay/8 text-ink-1 rounded-lg px-2 py-1.5 text-xs scheme-dark" /></label>
      <button type="submit" disabled={!at} className="w-full px-3 py-1.5 rounded-lg bg-primary text-white text-xs font-semibold disabled:opacity-40">Choisir cette date</button>
    </form>
  );
}

export default function BulkBar({ bulkAction, bulkLoading, can, canBulk, selected, setSelected, someSelected, staffList, tagList, teamList, templates }) {
  const [menu, setMenu] = useState(null), [ask, setAsk] = useState(null), [tagMode, setTagMode] = useState('add_tag');
  const bar = useRef(null);
  useEffect(() => {
    if (!menu) return undefined;
    bar.current?.querySelector('[data-menu] input, [data-menu] button')?.focus();
    const out = e => { if (!bar.current?.contains(e.target)) setMenu(null); };
    document.addEventListener('mousedown', out);
    return () => document.removeEventListener('mousedown', out);
  }, [menu]);
  if (!canBulk || (!someSelected && !ask)) return null;
  const pick = (action, value, label, detail, own) => { setMenu(null); setAsk({ action, value, label, detail, own }); };
  const reply = can('reply_ticket'), claim = can('claim_ticket'), close = can('close_ticket');
  const menus = [
    claim && ['assign', 'Attribuer', () => <>
      <p className={TITLE}>À une personne</p><Choices list={staffList} name={s => s.username} onPick={s => pick('assign', s.user_id, 'Attribuer à', s.username, true)} />
      {teamList.length > 0 && <><p className={TITLE}>À une équipe</p><Choices list={teamList} onPick={t => pick('team', t.id, 'Confier à l\'équipe', t.name, true)} />
        <button type="button" onClick={() => pick('team', null, 'Retirer de leur équipe')} className={ITEM}>Sans équipe</button></>}
    </>],
    reply && ['stage', 'Statut', () => <>
      {Object.entries(STAGE_LABELS).map(([v, l]) => <button key={v} type="button" onClick={() => pick('stage', v, 'Passer au statut', l)} className={`${ITEM} ${STAGE_CLS[v]}`}>{l}</button>)}
      <p className={TITLE}>Mettre en attente</p><Snooze onPick={d => pick('snooze', d.toISOString(), 'Mettre en attente jusqu\'au', fmtDate(d, { dateStyle: 'medium', timeStyle: 'short' }), true)} />
    </>],
    reply && ['priority', 'Priorité', () => Object.entries(PRIORITY_LABELS).map(([v, l]) => <button key={v} type="button" onClick={() => pick('priority', v, 'Passer en priorité', l)} className={ITEM}>{l}</button>)],
    reply && tagList.length > 0 && ['tag', 'Tag', () => <>
      <div className="flex mb-1 rounded-lg bg-overlay/4 p-0.5" role="group" aria-label="Ajouter ou retirer">
        {[['add_tag', 'Ajouter'], ['remove_tag', 'Retirer']].map(([m, l]) => <button key={m} type="button" onClick={() => setTagMode(m)} aria-pressed={tagMode === m} className={`flex-1 px-2 py-1.5 rounded-md text-[11px] font-medium ${tagMode === m ? 'bg-surface-elevated text-ink-1 shadow-card' : 'text-ink-3'}`}>{l}</button>)}
      </div>
      <Choices list={tagList} dot onPick={t => pick(tagMode, t.id, tagMode === 'add_tag' ? 'Ajouter le tag' : 'Retirer le tag', t.name, true)} />
    </>],
    reply && templates.length > 0 && ['reply', 'Répondre', () => <><p className={TITLE}>Envoyer un modèle</p><Choices list={templates} detail={t => t.content} onPick={t => pick('send_template', t.id, 'Envoyer le modèle', t.name, true)} /></>],
    close && ['more', 'Plus', () => <>
      <button type="button" onClick={() => pick('reopen', undefined, 'Réouvrir ces tickets')} className={ITEM}>Réouvrir</button>
      {reply && selected.size > 1 && <button type="button" onClick={() => pick('merge', undefined, 'Fusionner ces tickets')} className={ITEM}>Fusionner dans le plus récent</button>}
    </>],
  ].filter(Boolean);
  return (
    <>
      {someSelected && (
        <div ref={bar} role="region" aria-label="Actions sur la sélection" onKeyDown={e => { if (e.key === 'Escape' && menu) { e.stopPropagation(); bar.current.querySelector(`[data-opens="${menu}"]`)?.focus(); setMenu(null); } }}
          className="fixed bottom-4 sm:bottom-6 left-1/2 -translate-x-1/2 z-30 w-max max-w-[calc(100vw-1.5rem)] animate-slide-up flex flex-wrap items-center justify-center gap-2 bg-surface-elevated border border-overlay/10 rounded-2xl shadow-[0_8px_40px_rgba(0,0,0,0.7)] px-4 py-3">
          <span className="text-sm font-semibold text-ink-1 tabular-nums mr-1" role="status">{`${selected.size} sélectionné(s)`}</span>
          {menus.map(([id, label, render]) => (
            <div key={id} className="sm:relative">
              <button type="button" data-opens={id} onClick={() => setMenu(m => (m === id ? null : id))} aria-expanded={menu === id} disabled={bulkLoading} className={BTN}>{label}<ChevronDown size={11} className={menu === id ? 'rotate-180' : ''} aria-hidden="true" /></button>
              {menu === id && <div data-menu role="group" aria-label={label} className="absolute bottom-full mb-2 left-2 right-2 sm:left-0 sm:right-auto sm:w-64 max-h-[60vh] overflow-y-auto bg-surface-elevated border border-overlay/10 rounded-xl shadow-[0_8px_32px_rgba(0,0,0,0.6)] p-1.5">{render()}</div>}
            </div>
          ))}
          {close && <button type="button" onClick={() => pick('close', undefined, 'Fermer ces tickets')} disabled={bulkLoading} className="px-3 py-1.5 rounded-xl bg-red-500/10 border border-red-500/20 text-red-400 text-xs font-medium hover:bg-red-500/20 disabled:opacity-50">Fermer</button>}
          <button type="button" aria-label="Tout désélectionner" onClick={() => { setSelected(new Set()); setMenu(null); }} className="tap text-ink-3 hover:text-ink-1 p-1"><X size={14} /></button>
        </div>
      )}
      {ask && <BulkDialog ask={ask} ids={[...selected]} onApply={bulkAction} onClose={() => setAsk(null)} />}
    </>
  );
}

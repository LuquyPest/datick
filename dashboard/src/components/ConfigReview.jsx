import React, { useState } from 'react';
import { ArrowRight, Loader2, Undo2 } from 'lucide-react';
import useDialog from '../hooks/useDialog';
import { fmtDate } from '../utils/format';
import { PRIMARY, SECONDARY } from './RecordPage';
import { labelOf, lines, value } from '../settings/words';

// Before the settings are saved (v22.0): what changes, before and after, each line can be undone. And when
// somebody else changed the same thing meanwhile: the two values, one to choose for each.
//   changes [{ field, before, after }] · conflicts [{ field, mine, theirs, secret?, by, at }]
const Change = ({ l }) => (
  <p className="flex flex-wrap items-start gap-x-2 gap-y-0.5 text-xs">
    {l.what && <span className="font-medium text-ink-2">{l.what}</span>}
    {l.before !== undefined && <del className="min-w-0 max-h-32 overflow-y-auto wrap-anywhere text-ink-3 decoration-ink-4/60">{l.before}</del>}
    {l.before !== undefined && l.after !== undefined && <ArrowRight size={12} className="mt-0.5 shrink-0 text-ink-4" aria-label="devient" role="img" />}
    {l.after !== undefined && <ins className="min-w-0 max-h-32 overflow-y-auto wrap-anywhere text-ink-1 no-underline">{l.after}</ins>}
  </p>
);

export default function ConfigReview({ changes, conflicts = null, ctx, busy, onUndo, onSave, onResolve, onClose }) {
  const ref = useDialog(onClose, { busy });
  const [picked, setPicked] = useState({});
  const ready = !conflicts || conflicts.every(c => picked[c.field]);
  const said = (c, v) => (c.secret ? 'Un nouveau secret' : value(c.field, v, ctx));
  return (
    <div className="fixed inset-0 z-[90] m-0 flex items-center justify-center bg-black/60 p-3 sm:p-4" onMouseDown={e => { if (e.target === e.currentTarget && !busy) onClose(); }}>
      <form ref={ref} onSubmit={e => { e.preventDefault(); if (!ready || busy) return; if (conflicts) onResolve(picked); else onSave(); }}
        className="flex max-h-[90vh] w-full max-w-2xl flex-col rounded-2xl border border-overlay/10 bg-surface-card shadow-2xl">
        <div className="space-y-1 border-b border-overlay/6 px-5 py-4">
          <h2 className="text-base font-semibold text-ink-1">{conflicts ? 'Quelqu\'un a changé la même chose' : 'Ce qui va changer'}</h2>
          <p className="text-xs text-ink-3">{conflicts ? 'Rien n\'a été enregistré. Choisis la valeur à garder pour chaque réglage.' : 'Seules ces lignes sont enregistrées. Le reste de l\'espace n\'est pas touché.'}</p>
        </div>
        <ul className="min-h-0 flex-1 space-y-2 overflow-y-auto px-5 py-4">
          {conflicts ? conflicts.map(c => (
            <li key={c.field}><fieldset className="space-y-2 rounded-xl border border-overlay/8 p-3">
              <legend className="px-1 text-sm font-medium text-ink-1">{labelOf(c.field)}</legend>
              {[['mine', 'Ta valeur', c.mine], ['theirs', 'La valeur actuelle', c.theirs]].map(([k, title, v]) => (
                <label key={k} className={`flex cursor-pointer items-start gap-2.5 rounded-lg border px-3 py-2 text-xs ${picked[c.field] === k ? 'border-primary/50 bg-primary/8' : 'border-overlay/8 hover:bg-overlay/3'}`}>
                  <input type="radio" name={`choix-${c.field}`} checked={picked[c.field] === k} onChange={() => setPicked(p => ({ ...p, [c.field]: k }))} className="mt-0.5 accent-primary" />
                  <span className="min-w-0 flex-1">
                    <span className="block text-ink-3"><span>{title}</span>{k === 'theirs' && c.by && <>{' · '}<span translate="no">{c.by}</span></>}{k === 'theirs' && c.at && <>{' · '}<time>{fmtDate(c.at)}</time></>}</span>
                    <span className="block max-h-32 overflow-y-auto wrap-anywhere text-sm text-ink-1">{said(c, v)}</span>
                  </span>
                </label>
              ))}
            </fieldset></li>
          )) : changes.map(c => (
            <li key={c.field} className="flex items-start gap-3 rounded-xl border border-overlay/8 p-3">
              <div className="min-w-0 flex-1 space-y-1">
                <p className="text-sm font-medium text-ink-1">{labelOf(c.field)}</p>
                {c.field === 'webhookSecret' ? <p className="text-xs text-ink-3">{c.after ? 'Remplacé (valeur masquée)' : 'Retiré'}</p> : lines(c.field, c.before, c.after, ctx).map((l, i) => <Change key={i} l={l} />)}
              </div>
              <button type="button" onClick={() => onUndo(c.field)} disabled={busy} className={SECONDARY}><Undo2 size={12} aria-hidden="true" /><span>Annuler</span><span className="sr-only">{' : '}</span><span className="sr-only">{labelOf(c.field)}</span></button>
            </li>
          ))}
        </ul>
        <div className="flex flex-wrap justify-end gap-2 border-t border-overlay/6 px-5 py-4">
          <button type="button" onClick={onClose} disabled={busy} className={SECONDARY}>Continuer à modifier</button>
          <button type="submit" autoFocus={!conflicts} disabled={busy || !ready} className={PRIMARY}>{busy && <Loader2 size={12} className="animate-spin" aria-hidden="true" />}{conflicts ? 'Garder ces choix' : 'Enregistrer'}</button>
        </div>
      </form>
    </div>
  );
}

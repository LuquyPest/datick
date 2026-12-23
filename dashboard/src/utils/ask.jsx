import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import useDialog from '../hooks/useDialog';

// v17.1: the questions asked before an action, in a window of Datick instead of the grey one of the
// browser. Same use, awaited:  if (!await ask('Supprimer … ?')) return;   const name = await askText('Nom :');
// The message stays one text, so that its translation is found (src/i18n).
const DELETES = /^(Supprimer|Effacer)/;
const BTN = 'px-3 py-2 rounded-lg text-sm font-semibold';

function Question({ message, text, value, yes, onAnswer }) {
  const [typed, setTyped] = useState(value || '');
  const ref = useDialog(() => onAnswer(text ? null : false));
  const danger = !text && DELETES.test(message);
  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 p-4" onMouseDown={e => { if (e.target === e.currentTarget) onAnswer(text ? null : false); }}>
      <form ref={ref} role={text ? 'dialog' : 'alertdialog'} aria-labelledby="ask-message" onSubmit={e => { e.preventDefault(); onAnswer(text ? typed : true); }}
        className="w-full max-w-md max-h-[90vh] overflow-y-auto rounded-2xl border border-overlay/10 bg-surface-card shadow-2xl p-5 space-y-4">
        {text ? <label className="block space-y-2"><span id="ask-message" className="block text-sm font-medium text-ink-1">{message}</span>
          <input autoFocus value={typed} onChange={e => setTyped(e.target.value)} onFocus={e => e.target.select()} className="w-full bg-surface border border-overlay/8 text-ink-1 rounded-lg px-3 py-2 text-sm focus:outline-hidden focus:border-primary" /></label>
          : <p id="ask-message" className="text-sm leading-relaxed text-ink-1 wrap-anywhere">{message}</p>}
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" autoFocus={danger} onClick={() => onAnswer(text ? null : false)} className={`${BTN} border border-overlay/8 text-ink-2 hover:text-ink-1 hover:bg-overlay/6`}>Annuler</button>
          <button type="submit" autoFocus={!danger && !text} className={`${BTN} text-white ${danger ? 'bg-red-600 hover:bg-red-700' : 'bg-primary'}`}>{yes || (danger ? 'Supprimer' : text ? 'Valider' : 'Confirmer')}</button>
        </div>
      </form>
    </div>
  );
}

function open(props) {
  return new Promise(resolve => {
    const box = document.body.appendChild(document.createElement('div')), root = createRoot(box);
    // Closed first: the focus is back where it was when the action goes on
    const onAnswer = v => { root.unmount(); box.remove(); resolve(v); };
    root.render(<Question {...props} onAnswer={onAnswer} />);
  });
}
export const ask = (message, yes) => open({ message, yes });
export const askText = (message, value = '') => open({ message, value, text: true });

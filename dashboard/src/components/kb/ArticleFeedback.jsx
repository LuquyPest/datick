import React, { useState } from 'react';
import { STR } from '../../i18n/member';

// « Did it help? » under an article (v5.6; v19.3: in the member space too), once per article.
//   send(helpful, comment) → a promise; what goes wrong is not the reader's problem
const INPUT = 'w-full bg-surface border border-overlay/8 rounded-xl px-3 py-2 text-sm text-ink-1 placeholder-ink-4 focus:outline-hidden focus:border-primary/50';
const CHOICE = 'px-3 py-1.5 rounded-lg text-xs border border-overlay/8 text-ink-1 hover:border-overlay/15';

export default function ArticleFeedback({ send, className = 'rounded-xl border border-overlay/8 p-3 space-y-2' }) {
  const [state, setState] = useState(null); // null, 'no', 'sent'
  const [comment, setComment] = useState('');
  const tell = async (helpful, text = '') => { await Promise.resolve(send(helpful, text)).catch(() => {}); setState('sent'); };
  if (state === 'sent') return <p className="text-xs text-emerald-300" role="status">{STR.kbThanks}</p>;
  return (
    <div className={className}>
      <p className="text-sm text-ink-2">{STR.kbHelpful}</p>
      {state === 'no' ? (
        <div className="space-y-2">
          <textarea value={comment} onChange={e => setComment(e.target.value)} rows={2} maxLength={1000} placeholder={STR.kbWhatMissing} aria-label={STR.kbWhatMissing} className={INPUT} />
          <button type="button" onClick={() => tell(false, comment)} className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-primary text-white">{STR.kbSend}</button>
        </div>
      ) : (
        <div className="flex gap-2">
          <button type="button" onClick={() => tell(true)} className={CHOICE}>{STR.kbYes}</button>
          <button type="button" onClick={() => setState('no')} className={CHOICE}>{STR.kbNo}</button>
        </div>
      )}
    </div>
  );
}

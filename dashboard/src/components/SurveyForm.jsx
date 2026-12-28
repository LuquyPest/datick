import React from 'react';
import { Star } from 'lucide-react';
import { t } from '../i18n/clientPages';
import { STR } from '../i18n/member';
import ClientPage, { Explain, FIELD, Main, Trouble } from './ClientPage';

// The survey as the client gets it: the page /enquete and its preview (Satisfaction → Enquête) are this very form.
//   info: { space, brand, ticketId, subject, questions } · value: { rating, comment, answers } · onChange(patch)
function Stars({ value, onChange, label }) {
  return (
    <div role="radiogroup" aria-label={label} className="flex gap-1">
      {[1, 2, 3, 4, 5].map(n => (
        <button key={n} type="button" role="radio" aria-checked={value === n} aria-label={`${n} / 5`} onClick={() => onChange(n)} className="p-1">
          <Star size={26} className={n <= (value || 0) ? 'text-amber-400 fill-amber-400' : 'text-ink-4'} />
        </button>
      ))}
    </div>
  );
}
const Scale = ({ q, value, onChange }) => (
  <div>
    <div className="flex flex-wrap gap-1" role="radiogroup" aria-label={q.label}>
      {(q.type === 'nps' ? [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10] : [1, 2, 3, 4, 5, 6, 7]).map(n => <button key={n} type="button" role="radio" aria-checked={value === n} onClick={() => onChange(n)}
        className={`min-w-9 min-h-9 rounded-lg text-sm border tabular-nums ${value === n ? 'border-primary/50 bg-primary/15 text-ink-1' : 'border-overlay/8 text-ink-2 hover:text-ink-1'}`}>{n}</button>)}
    </div>
    <p className="flex justify-between gap-3 text-[11px] text-ink-4 mt-1"><span>{q.type === 'nps' ? STR.npsLow : STR.cesLow}</span><span className="text-right">{q.type === 'nps' ? STR.npsHigh : STR.cesHigh}</span></p>
  </div>
);
const YesNo = ({ q, value, onChange }) => (
  <div className="flex gap-2" role="radiogroup" aria-label={q.label}>
    {[['yes', STR.kbYes], ['no', STR.kbNo]].map(([v, l]) => <button key={v} type="button" role="radio" aria-checked={value === v} onClick={() => onChange(v)}
      className={`px-3 py-1.5 rounded-lg text-xs border ${value === v ? 'border-primary/50 bg-primary/10 text-ink-1' : 'border-overlay/8 text-ink-2'}`}>{l}</button>)}
  </div>
);

// The whole page: /enquete, and its preview in the editor (inside a ClientSample)
export function SurveyView({ info, value, onChange, onSend, busy = false, trouble }) {
  const set = (id, v) => onChange({ answers: { ...value.answers, [id]: v } });
  const about = [info.ticketId ? `#${info.ticketId}` : null, info.subject].filter(Boolean).join(' · ');
  return (
    <ClientPage brand={info.brand || { name: info.space }} title={STR.surveyTitle} from={about || null}>
      {info.trial && <p className="text-sm text-ink-1 rounded-xl border border-primary/25 bg-primary/8 px-3 py-2">{STR.surveyTrial}</p>}
      <Explain ask={t('suAsk')} effect={t('suEffect')} next={t('suNext')} />
      <Stars value={value.rating} onChange={v => onChange({ rating: v })} label={STR.surveyRating} />
      {info.questions.map(q => (
        <div key={q.id} className="space-y-1">
          <p className="text-sm text-ink-2 wrap-anywhere">{q.label}</p>
          {q.type === 'rating' ? <Stars value={value.answers[q.id]} onChange={v => set(q.id, v)} label={q.label} />
            : q.type === 'yesno' ? <YesNo q={q} value={value.answers[q.id]} onChange={v => set(q.id, v)} />
            : q.type === 'nps' || q.type === 'ces' ? <Scale q={q} value={value.answers[q.id]} onChange={v => set(q.id, v)} />
            : <textarea value={value.answers[q.id] || ''} onChange={e => set(q.id, e.target.value)} rows={2} maxLength={500} aria-label={q.label} className={FIELD} />}
        </div>
      ))}
      <textarea value={value.comment} onChange={e => onChange({ comment: e.target.value })} rows={3} maxLength={1000} placeholder={STR.surveyComment} aria-label={STR.surveyComment} className={FIELD} />
      <Trouble trouble={trouble} />
      <Main brand={info.brand} busy={busy} disabled={!value.rating} aria-describedby={value.rating ? undefined : 'survey-pick'} onClick={onSend} className="w-full">{trouble ? t('retry') : STR.kbSend}</Main>
      {!value.rating && <p id="survey-pick" className="text-xs text-ink-3">{t('suPick')}</p>}
    </ClientPage>
  );
}

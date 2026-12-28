import React, { useEffect, useState } from 'react';
import { CheckCircle2, Loader2 } from 'lucide-react';
import api from '../api';
import SurveyForm from '../components/SurveyForm';
import { STR, MEMBER_LANG } from '../i18n/member';

// /enquete#<space>.<token>: the satisfaction survey of a closed ticket (utils/surveys.js). The
// token stays in the fragment: never sent in a URL to the server.
// v22.2: #essai-<space>.<token> is a trial somebody of the team sent to themselves, nothing is saved
export default function Survey() {
  const token = window.location.hash.slice(1);
  const [info, setInfo] = useState(null);
  const [error, setError] = useState('');
  const [value, setValue] = useState({ rating: 0, comment: '', answers: {} });
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  useEffect(() => {
    if (done) return; // the address is cleaned once answered
    if (!token) { setError(STR.solGone); return; }
    api.post('/survey/link', { token }).then(r => setInfo(r.data)).catch(() => setError(STR.solGone));
  }, [token, done]);
  const send = async () => {
    setBusy(true);
    try { await api.post('/survey/answer', { token, ...value }); setDone(true); window.history.replaceState(null, '', '/enquete'); }
    catch (err) { setError(err.response?.status === 410 ? STR.solGone : (err.response?.data?.error || STR.error2)); }
    setBusy(false);
  };
  return (
    <div data-no-translate lang={MEMBER_LANG} className="min-h-screen bg-base flex items-center justify-center p-4">
      <main className="w-full max-w-lg bg-surface-card border border-overlay/8 rounded-2xl p-6 space-y-4">
        {error ? <p className="text-sm text-ink-2 text-center" role="alert">{error}</p>
          : !info ? <div className="flex justify-center py-6"><Loader2 className="animate-spin text-ink-4" /></div>
          : done ? <p role="status" className="text-sm text-ink-1 text-center inline-flex items-center gap-2 w-full justify-center"><CheckCircle2 size={16} className="text-emerald-400" aria-hidden="true" />{info.trial ? STR.surveyTrialDone : STR.surveyThanks}</p>
          : <SurveyForm info={info} value={value} onChange={p => setValue(v => ({ ...v, ...p }))} onSend={send} busy={busy} />}
      </main>
    </div>
  );
}

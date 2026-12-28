import React, { useState } from 'react';
import ClientPage, { Done, Gone, Waiting, useClient, useLink, useSend, useToken } from '../components/ClientPage';
import { SurveyView } from '../components/SurveyForm';
import { STR } from '../i18n/member';

// /enquete#<space>.<token>: the satisfaction survey of a closed ticket (utils/surveys.js). The
// token stays in the fragment: never sent in a URL to the server.
// v22.2: #essai-<space>.<token> is a trial somebody of the team sent to themselves, nothing is saved
export default function Survey() {
  const { api } = useClient();
  const [token, forget] = useToken('/enquete');
  const link = useLink(() => (token ? api.post('/survey/link', { token }).then(r => r.data) : Promise.reject({ gone: true })), [token]);
  const { send, busy, trouble } = useSend();
  const [value, setValue] = useState({ rating: 0, comment: '', answers: {} });
  const [done, setDone] = useState(false);
  const [gone, setGone] = useState(null);
  if (gone || link.gone) return <Gone reason={gone || link.gone} brand={link.info?.brand} />;
  if (!link.info) return <Waiting link={link} />;
  const { info } = link;
  const answer = async () => { if (await send(JSON.stringify(value), attempt => api.post('/survey/answer', { token, ...value, attempt }), setGone)) { setDone(true); forget(); } };
  if (done) return <ClientPage brand={info.brand} title={STR.surveyTitle}><Done>{info.trial ? STR.surveyTrialDone : STR.surveyThanks}</Done></ClientPage>;
  return <SurveyView info={info} value={value} onChange={p => setValue(v => ({ ...v, ...p }))} onSend={answer} busy={busy} trouble={trouble} />;
}

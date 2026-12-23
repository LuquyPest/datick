import React, { useState } from 'react';
import RequestForm, { useScreens } from '../ServiceForm';
import { defaultsOf } from '../../utils/serviceForm';
import { MEMBER_LANG, STR } from '../../i18n/member';

// The form as the requester sees it, with invented elements and colleagues
export default function SitePreview({ service, answers: given, setAnswers: setGiven, files: givenFiles, setFiles: setGivenFiles }) {
  const fields = service.fields.map(f => ({ ...f, label: f.label || '…', choices: (f.choices || []).filter(Boolean) }));
  // Its own answers, or those of the page that tries the form (pages/FormPage.jsx)
  const [own, setOwn] = useState(() => defaultsOf(fields)), [ownFiles, setOwnFiles] = useState({});
  const answers = given || own, setAnswers = setGiven || setOwn, files = givenFiles || ownFiles, setFiles = setGivenFiles || setOwnFiles;
  const [screen, setScreen] = useState(0);
  const { screens, at, last, screenReady } = useScreens({ fields }, answers, screen);
  const btn = 'px-3 py-1.5 rounded-lg border border-overlay/10 text-xs text-ink-2 disabled:opacity-50';
  return (
    <div data-no-translate lang={MEMBER_LANG} className="rounded-xl border border-overlay/8 bg-base p-4 space-y-4">
      <RequestForm screens={screens} at={at} answers={answers} setAnswers={setAnswers} idPrefix={`preview-${service.id || 'new'}`} ctx={{ assets: [{ id: 1, name: 'PC-042', typeName: 'PC', typeIcon: '💻' }], people: [{ id: 1, name: 'Camille' }, { id: 2, name: 'Sacha' }], files, setFiles, rules: null }} />
      {last && service.askMessage !== false && <div aria-hidden="true" className="rounded-xl border border-dashed border-overlay/15 p-3 text-sm text-ink-3">{STR.message}</div>}
      <div className="flex gap-2">
        {at > 0 && <button type="button" onClick={() => setScreen(at - 1)} className={btn}>{STR.formSteps.back}</button>}
        {!last && <button type="button" onClick={() => setScreen(at + 1)} disabled={!screenReady} className={btn}>{STR.formSteps.next}</button>}
      </div>
    </div>
  );
}

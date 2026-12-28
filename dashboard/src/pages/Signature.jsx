import React, { useState } from 'react';
import { PenLine } from 'lucide-react';
import ClientPage, { Confirm, Done, Explain, FIELD, Gone, Main, OTHER, Trouble, Waiting, useClient, useLink, useSend, useToken } from '../components/ClientPage';
import { pageDate, t } from '../i18n/clientPages';

// /signature#<token> (v8, utils/signatures.js): someone reads a document (a change, a release, a
// delivery) and signs it by typing their name and ticking « je valide », or refuses it. The token
// stays in the fragment: never sent in a URL to the server. The tick is the confirmation of a signature;
// a refusal has its own.
export default function Signature() {
  const { api, heading } = useClient();
  const [token, forget] = useToken('/signature');
  const link = useLink(() => (token ? api.post('/signature/link', { token }).then(r => r.data) : Promise.reject({ gone: true })), [token]);
  const { send, busy, trouble, clear } = useSend();
  const [name, setName] = useState('');
  const [agree, setAgree] = useState(false);
  const [refusing, setRefusing] = useState(false);
  const [sure, setSure] = useState(false);
  const [reason, setReason] = useState('');
  const [done, setDone] = useState(null);
  const [gone, setGone] = useState(null);
  if (gone || link.gone) return <Gone reason={gone || link.gone} brand={link.info?.brand} />;
  if (!link.info) return <Waiting link={link} />;
  const { brand, title, document, hash, signer, requestedBy, expiresAt } = link.info;
  const Sub = heading === 'h1' ? 'h2' : 'h4';
  const answer = async accept => {
    const r = await send(JSON.stringify([accept, name, reason]), attempt => api.post('/signature/answer', { token, accept, name, reason, attempt }), setGone);
    if (r) { setDone(accept ? 'signed' : 'declined'); forget(); }
  };
  return (
    <ClientPage brand={brand} icon={PenLine} title={t('siTitle')} from={!done && t('siFrom', { by: requestedBy || t('siTeam'), signer })} wide>
      {done ? <Done>{t(done === 'signed' ? 'siDoneYes' : 'apDoneNo')}</Done> : <>
        <Explain ask={t('siAsk')} effect={t('siEffect')} next={t('siNext')} />
        <div className="space-y-2">
          <Sub className="text-base font-semibold text-ink-1 wrap-anywhere">{title}</Sub>
          <div role="region" className="text-sm text-ink-1 bg-overlay/4 rounded-xl px-3 py-2.5 whitespace-pre-wrap wrap-anywhere max-h-96 overflow-y-auto" tabIndex={0} aria-label={t('siDocument')}>{document}</div>
          <p className="text-xs text-ink-3 break-all">{t('siHash', { hash })}</p>
        </div>
        {!refusing ? (
          <form onSubmit={e => { e.preventDefault(); if (agree && name.trim().length > 1) answer(true); }} className="space-y-4">
            <label className="block text-sm text-ink-2">{t('siName')}
              <input value={name} onChange={e => setName(e.target.value)} maxLength={100} autoComplete="name" disabled={busy} className={FIELD} />
            </label>
            <label className="flex items-start gap-2 text-sm text-ink-1"><input type="checkbox" checked={agree} onChange={e => setAgree(e.target.checked)} disabled={busy} className="accent-primary mt-1 w-4 h-4 shrink-0" />{t('siAgree')}</label>
            <Trouble trouble={trouble} />
            <div className="flex flex-wrap gap-2">
              <Main type="submit" brand={brand} busy={busy} disabled={!agree || name.trim().length < 2} className="flex-1 min-w-40">{trouble ? t('retry') : t('siSign')}</Main>
              <button type="button" onClick={() => { setRefusing(true); clear(); }} disabled={busy} className={`${OTHER} flex-1 min-w-40`}>{t('apNo')}</button>
            </div>
          </form>
        ) : (
          <div className="space-y-4">
            <label className="block text-sm text-ink-2">{t('siWhy')}
              <textarea value={reason} onChange={e => setReason(e.target.value)} maxLength={1000} rows={3} disabled={busy} className={FIELD} />
            </label>
            {sure ? <Confirm brand={brand} title={t('siRefuse')} yes={t('apDoNo')} onYes={() => answer(false)} onBack={() => { setSure(false); clear(); }} busy={busy} trouble={trouble} />
              : <div className="flex flex-wrap gap-2">
                <button type="button" onClick={() => setSure(true)} disabled={!reason.trim()} className={`${OTHER} flex-1 min-w-40`}>{t('siRefuse')}</button>
                <button type="button" onClick={() => setRefusing(false)} className={OTHER}>{t('back')}</button>
              </div>}
          </div>
        )}
        <p className="text-xs text-ink-3">{t('siKept')} {expiresAt && t('until', { date: pageDate(expiresAt) })} {t('only')}</p>
      </>}
    </ClientPage>
  );
}

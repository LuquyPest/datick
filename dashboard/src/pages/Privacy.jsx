import React, { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Languages } from 'lucide-react';
import { useInstanceInfo } from '../hooks/useInstanceInfo';
import { MEMBER_LANG, MEMBER_LANGS, setMemberLang } from '../i18n/member';
import T from '../i18n/privacy';

// Built-in privacy notice, valid for any instance: what is stored, why, who sees it, for how long and
// whom to contact, in the visitor's language. The owner can replace it with their own page (PRIVACY_URL).
export default function Privacy() {
  const info = useInstanceInfo();
  const mail = info?.contactEmail?.replace(/^mailto:/, '');
  useEffect(() => {
    if (info?.privacyUrl) window.location.replace(info.privacyUrl);
    document.title = T.title;
  }, [info]);

  return (
    <div data-no-translate lang={MEMBER_LANG} className="min-h-screen bg-base text-ink-2">
      <main className="max-w-2xl mx-auto px-4 py-10 text-sm leading-relaxed">
        <Link to="/login" className="inline-flex items-center gap-1.5 text-xs text-ink-3 hover:text-ink-1"><ArrowLeft size={13} aria-hidden="true" /> {T.back}</Link>
        <h1 className="text-2xl font-bold text-ink-1 mt-6">{T.title}</h1>
        <p className="mt-2 text-ink-3">{T.intro.replace('{name}', () => info?.name || 'Datick')}</p>
        {T.sections.map(([title, body]) => (
          <section key={title}>
            <h2 className="text-base font-semibold text-ink-1 mt-8 mb-2">{title}</h2>
            {Array.isArray(body) ? <ul className="list-disc pl-5 space-y-1">{body.map(x => <li key={x}>{x}</li>)}</ul> : <p>{body}</p>}
          </section>
        ))}
        <section>
          <h2 className="text-base font-semibold text-ink-1 mt-8 mb-2">{T.rights}</h2>
          <p>{T.rightsText} {mail ? <>{T.contact} <a className="text-primary-light underline wrap-anywhere" href={`mailto:${mail}`}>{mail}</a></> : T.noContact}</p>
        </section>
        <label className="mt-10 inline-flex items-center gap-1.5 text-xs text-ink-3">
          <Languages size={12} aria-hidden="true" />
          <select value={MEMBER_LANG} onChange={e => setMemberLang(e.target.value)} aria-label={T.language}
            className="bg-transparent text-xs text-ink-2 border border-overlay/8 rounded-md px-1.5 py-0.5">
            {MEMBER_LANGS.map(([code, name]) => <option key={code} value={code} lang={code}>{name}</option>)}
          </select>
        </label>
      </main>
    </div>
  );
}

import React, { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, CircleCheck, Send } from 'lucide-react';
import { MEMBER_LANG, STR } from '../i18n/member';
import ServiceForm, { useScreens } from '../components/ServiceForm';
import { FaqList, suggestArticles } from '../components/PortalHome';
import ServiceFacts from '../components/catalog/ServiceFacts';
import { defaultsOf, shownField } from '../utils/serviceForm';
import ClientPage, { Explain, Gone, Main, Trouble, Waiting, useClient, useLink, useSend } from '../components/ClientPage';
import PortalLegal from '../components/PortalLegal';
import { t } from '../i18n/clientPages';
import { GuildBanner, INPUT } from './portal/shell';
import { FilePicker } from './portal/ticket';

// A form of the catalogue with its own address (v14, /formulaire/<space>/<address>): filled without
// signing in, with an e-mail address (web/routes/publicForm.js) — or, when the space asks to sign in,
// a way into the member space, straight to this form.
const P = STR.publicForm;
const TYPED = ['step', 'info', 'file'];
// v14.9: answers given in the address (?key=value), as someone who shares the form wrote it
function fromAddress(fields) {
  const q = new URLSearchParams(window.location.search), out = {};
  for (const f of fields) {
    const all = q.getAll(f.key).map(x => x.trim().slice(0, f.type === 'textarea' ? 2000 : 300)).filter(Boolean);
    if (!all.length || TYPED.includes(f.type)) continue;
    if (f.type === 'checkbox') out[f.key] = ['oui', 'true', '1'].includes(all[0].toLowerCase());
    else if (f.type === 'multi') out[f.key] = all.filter(x => f.choices.includes(x));
    else if (!f.choices?.length || f.choices.includes(all[0])) out[f.key] = all[0];
  }
  return out;
}
// What is being written stays in this tab until it is sent: a reload loses nothing but the files
const draftKey = base => `formdraft:${base}`;
const readDraft = base => { try { return JSON.parse(sessionStorage.getItem(draftKey(base))) || null; } catch { return null; } };
const writeDraft = (base, v) => { try { if (v) sessionStorage.setItem(draftKey(base), JSON.stringify(v)); else sessionStorage.removeItem(draftKey(base)); } catch { /* storage unavailable */ } };
const EMAIL = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]{2,}$/;

export default function PublicForm() {
  const real = useParams(), { api, sample, heading: Heading, params = real } = useClient();
  const { guildId, address } = params;
  const navigate = useNavigate();
  const base = `/form/${guildId}/${encodeURIComponent(address)}`;
  const [form, setForm] = useState(null);
  const [answers, setAnswers] = useState({});
  const [files, setFiles] = useState({}); // by field
  const [others, setOthers] = useState([]); // when the form asks for no file
  const [who, setWho] = useState({ name: '', email: '', website: '' });
  const [content, setContent] = useState('');
  const [screen, setScreen] = useState(0);
  const { send, busy, trouble, clear } = useSend();
  const [error, setError] = useState('');
  const [sent, setSent] = useState(null);
  const [help, setHelp] = useState(null); // the public articles, once something is written
  const top = useRef(null);
  const typed = content.trim().length > 7;
  useEffect(() => {
    if (!form?.kb || !typed || help) return;
    setHelp([]);
    api.get(`/kb/${guildId}`, { params: { lang: MEMBER_LANG } }).then(r => setHelp(Array.isArray(r.data?.articles) ? r.data.articles : [])).catch(() => {});
  }, [form, typed, help, guildId, api]);

  const link = useLink(async () => {
    const { data } = await api.get(base);
    if (data?.signIn) { navigate(`/espace/nouveau?guild=${guildId}&service=${data.serviceId}`, { replace: true }); return null; }
    if (!Array.isArray(data?.service?.fields)) return Promise.reject({ gone: true });
    return data;
  }, [base, guildId]);
  useEffect(() => {
    const data = link.info;
    if (!data) return;
    const draft = sample ? null : readDraft(base), inputs = data.service.fields.filter(f => !TYPED.includes(f.type)).map(f => f.key);
    setAnswers({ ...defaultsOf(data.service.fields), ...(sample ? {} : fromAddress(data.service.fields)), ...Object.fromEntries(Object.entries(draft?.answers || {}).filter(([k]) => inputs.includes(k))) });
    if (draft) { setContent(String(draft.content || '')); setWho(w => ({ ...w, name: String(draft.name || ''), email: String(draft.email || '') })); }
    setForm(data);
  }, [link.info, base, sample]);

  useEffect(() => {
    if (!form || sent || sample) return;
    const kept = Object.fromEntries(form.service.fields.filter(f => f.type !== 'file' && answers[f.key] !== undefined).map(f => [f.key, answers[f.key]]));
    writeDraft(base, { answers: kept, content, name: who.name, email: who.email });
  }, [form, sent, sample, base, answers, content, who.name, who.email]);

  const service = form ? { ...form.service, fields: form.service.fields.filter(f => f.type !== 'file' || form.upload?.enabled) } : null;
  const { screens, at, last, screenReady, allReady } = useScreens(service, answers, screen);
  const focusTop = () => requestAnimationFrame(() => { top.current?.focus(); top.current?.scrollIntoView({ block: 'start' }); });

  if (link.gone) return <Gone title={P.gone} text={t('pfGoneText')} what={t('pfGoneDo')} />;
  if (!form) return <Waiting link={link} />;

  const asksFiles = service.fields.some(f => f.type === 'file');
  const picked = [...service.fields.filter(f => f.type === 'file' && shownField(f, answers, service.fields)).flatMap(f => (files[f.key] || []).map(x => [f.key, x])), ...(asksFiles ? [] : others.map(x => ['', x]))];
  const max = form.upload?.maxFiles || 5;
  const ready = allReady && EMAIL.test(who.email.trim()) && (service.askMessage === false || content.trim());
  const goTo = n => { setScreen(n); setError(''); clear(); focusTop(); };

  const submit = async e => {
    e.preventDefault();
    if (!last) { if (screenReady) goTo(at + 1); return; }
    if (!ready || busy) return;
    if (picked.length > max) { setError(P.tooManyFiles.replace('{max}', max)); return; }
    setError('');
    const fd = new FormData();
    const kept = Object.fromEntries(Object.entries(answers).filter(([k]) => { const f = service.fields.find(x => x.key === k); return f && shownField(f, answers, service.fields); }));
    for (const [k, v] of Object.entries({ ...who, email: who.email.trim(), content: content.trim(), catalog: JSON.stringify(kept), fileKeys: JSON.stringify(picked.map(([k]) => k)), t: form.t })) fd.append(k, v);
    for (const [, x] of picked) fd.append('files', x);
    // The same content sent again after a cut opens no second request (web/routes/publicForm.js)
    const same = JSON.stringify([kept, content.trim(), who.email.trim(), who.name, picked.map(([k, x]) => [k, x.name, x.size, x.lastModified])]);
    const done = await send(same, attempt => { fd.append('attempt', attempt); return api.post(`${base}/tickets`, fd).catch(err => {
      const d = err.response?.data;
      if (d?.t) setForm(x => ({ ...x, t: d.t }));
      if (!err.response || err.response.status >= 500 || err.response.status === 409) throw err;
      setError(d?.error || STR.error2);
      return { data: { refused: true } };
    }); });
    if (!done || done.refused) return;
    setSent({ filesFailed: !!done.filesFailed }); if (!sample) writeDraft(base, null); focusTop();
  };

  const suggestions = suggestArticles(help || [], content);
  const input = (key, label, props) => (
    <label className="block">
      <span className="text-sm text-ink-2 font-medium block mb-1">{label}</span>
      <input value={who[key]} onChange={e => setWho(w => ({ ...w, [key]: e.target.value }))} className={INPUT} {...props} />
    </label>
  );
  return (
    <ClientPage brand={form.space} title="" head={service.name} home wide plain>
      <div ref={top} tabIndex={-1} className="space-y-4 outline-hidden scroll-mt-4">
        <GuildBanner guild={form.space} />
        <div>
          <Heading className="text-xl font-bold text-ink-1 wrap-anywhere" translate="no">{service.icon ? `${service.icon} ` : ''}{service.name}</Heading>
          {service.description && <p className="text-sm text-ink-2 mt-1" translate="no">{service.description}</p>}
          <div className="mt-2 empty:hidden"><ServiceFacts service={service} /></div>
        </div>
        {sent ? (
          <div role="status" className="rounded-2xl border border-emerald-500/25 bg-emerald-500/8 p-5 space-y-2">
            <p className="text-[1rem] font-semibold text-ink-1 flex items-center gap-2"><CircleCheck size={18} className="text-emerald-400" aria-hidden="true" />{P.sent}</p>
            <p className="text-sm text-ink-2">{P.sentHint.replace('{email}', who.email.trim())}</p>
            {service.followLink && <p className="text-sm text-ink-2">{STR.follow.sent}</p>}
            {sent.filesFailed && <p className="text-sm text-ink-1">{P.filesFailed}</p>}
          </div>
        ) : (
          <form onSubmit={submit} noValidate className="space-y-4">
            {at === 0 && <Explain ask={t('pfAsk')} effect={t('pfEffect')} next={t('pfNext')} />}
            <ServiceForm screens={screens} at={at} answers={answers} setAnswers={setAnswers} ctx={{ typed: true, assets: [], people: [], files, setFiles, rules: form.upload?.enabled ? form.upload : null }} />
            {last && <>
              {service.askMessage !== false && <label className="block">
                <span className="text-sm text-ink-2 font-medium block mb-1">{STR.message}</span>
                <textarea value={content} onChange={e => setContent(e.target.value)} rows={5} maxLength={2000} placeholder={STR.messagePh} className={INPUT} />
              </label>}
              {suggestions.length > 0 && (
                <div role="region" aria-label={STR.maybe} className="rounded-xl border border-primary/25 bg-primary/5 p-3 space-y-2">
                  <p className="text-xs font-semibold text-primary-light">{STR.maybe}</p><FaqList entries={suggestions} />
                </div>
              )}
              {!asksFiles && <FilePicker files={others} setFiles={setOthers} rules={form.upload} />}
              <fieldset className="rounded-xl border border-overlay/8 p-3 space-y-3">
                <legend className="text-sm font-semibold text-ink-2 px-1">{P.you}</legend>
                {input('email', P.email, { type: 'email', autoComplete: 'email', maxLength: 254, 'aria-required': true, 'aria-describedby': 'pf-email' })}
                <p id="pf-email" className="text-xs text-ink-3">{P.emailHint}</p>
                {input('name', <>{P.name}<span className="text-ink-4 font-normal"> ({STR.optional})</span></>, { autoComplete: 'name', maxLength: 100 })}
              </fieldset>
              {/* Robots fill it in; hidden from everyone else */}
              <div aria-hidden="true" className="absolute -left-[9999px] w-px h-px overflow-hidden"><input name="website" tabIndex={-1} autoComplete="off" value={who.website} onChange={e => setWho(w => ({ ...w, website: e.target.value }))} /></div>
            </>}
            {error && <p className="text-sm text-red-400" role="alert">{error}</p>}
            <Trouble trouble={trouble} />
            <div className="flex flex-wrap items-center gap-3">
              {at > 0 && <button type="button" onClick={() => goTo(at - 1)} className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-overlay/10 text-ink-2 text-sm font-semibold hover:text-ink-1"><ArrowLeft size={14} aria-hidden="true" /> {STR.formSteps.back}</button>}
              <Main type="submit" brand={form.space} busy={busy} icon={last ? Send : undefined} disabled={!(last ? ready : screenReady)}>{trouble ? t('retry') : last ? P.send : STR.formSteps.next}</Main>
            </div>
          </form>
        )}
        <PortalLegal guild={form.space} className="pt-2 border-t border-overlay/6" />
      </div>
    </ClientPage>
  );
}

import React, { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, CircleCheck, Loader2, Send } from 'lucide-react';
import api from '../api';
import { STR } from '../i18n/member';
import ServiceForm, { useScreens } from '../components/ServiceForm';
import { defaultsOf, shownField } from '../utils/serviceForm';
import PortalLegal, { usePortalHead } from '../components/PortalLegal';
import { FilePicker, GuildBanner, INPUT, Shell, accent } from './MemberPortal';

// A form of the catalogue with its own address (v14, /formulaire/<space>/<address>): filled without
// signing in, with an e-mail address (web/routes/publicForm.js) — or, when the space asks to sign in,
// a way into the member space, straight to this form.
const P = STR.publicForm;
const EMAIL = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]{2,}$/;

export default function PublicForm() {
  const { guildId, address } = useParams();
  const navigate = useNavigate();
  const base = `/form/${guildId}/${encodeURIComponent(address)}`;
  const [form, setForm] = useState(null); // null: loading, false: not available
  const [answers, setAnswers] = useState({});
  const [files, setFiles] = useState({}); // by field
  const [others, setOthers] = useState([]); // when the form asks for no file
  const [who, setWho] = useState({ name: '', email: '', website: '' });
  const [content, setContent] = useState('');
  const [screen, setScreen] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState(null);
  const top = useRef(null);

  useEffect(() => {
    let gone = false;
    api.get(base).then(({ data }) => {
      if (gone) return;
      if (data?.signIn) { navigate(`/espace/nouveau?guild=${guildId}&service=${data.serviceId}`, { replace: true }); return; }
      if (!Array.isArray(data?.service?.fields)) { setForm(false); return; }
      setForm(data); setAnswers(defaultsOf(data.service.fields));
    }).catch(() => { if (!gone) setForm(false); });
    return () => { gone = true; };
  }, [base, guildId, navigate]);

  const service = form ? { ...form.service, fields: form.service.fields.filter(f => f.type !== 'file' || form.upload?.enabled) } : null;
  const { screens, at, last, screenReady, allReady } = useScreens(service, answers, screen);
  usePortalHead(form ? form.space : null, service?.name || '');
  const focusTop = () => requestAnimationFrame(() => { top.current?.focus(); top.current?.scrollIntoView({ block: 'start' }); });

  if (form === null) return <Shell me={null}><div className="flex justify-center py-16"><Loader2 className="animate-spin text-ink-4" /></div></Shell>;
  if (form === false) return <Shell me={null}><p role="status" className="text-sm text-ink-2 py-16 text-center">{P.gone}</p></Shell>;

  const asksFiles = service.fields.some(f => f.type === 'file');
  const picked = [...service.fields.filter(f => f.type === 'file' && shownField(f, answers, service.fields)).flatMap(f => (files[f.key] || []).map(x => [f.key, x])), ...(asksFiles ? [] : others.map(x => ['', x]))];
  const max = form.upload?.maxFiles || 5;
  const ready = allReady && EMAIL.test(who.email.trim()) && (service.askMessage === false || content.trim());
  const goTo = n => { setScreen(n); setError(''); focusTop(); };

  const submit = async e => {
    e.preventDefault();
    if (!last) { if (screenReady) goTo(at + 1); return; }
    if (!ready || busy) return;
    if (picked.length > max) { setError(P.tooManyFiles.replace('{max}', max)); return; }
    setBusy(true); setError('');
    const fd = new FormData();
    const kept = Object.fromEntries(Object.entries(answers).filter(([k]) => { const f = service.fields.find(x => x.key === k); return f && shownField(f, answers, service.fields); }));
    for (const [k, v] of Object.entries({ ...who, email: who.email.trim(), content: content.trim(), catalog: JSON.stringify(kept), fileKeys: JSON.stringify(picked.map(([k]) => k)), t: form.t })) fd.append(k, v);
    for (const [, x] of picked) fd.append('files', x);
    try {
      const { data } = await api.post(`${base}/tickets`, fd);
      setSent({ filesFailed: !!data?.filesFailed }); focusTop();
    } catch (err) {
      const d = err.response?.data;
      if (d?.t) setForm(x => ({ ...x, t: d.t }));
      setError(d?.error || STR.error2);
    }
    setBusy(false);
  };

  const input = (key, label, props) => (
    <label className="block">
      <span className="text-sm text-ink-2 font-medium block mb-1">{label}</span>
      <input value={who[key]} onChange={e => setWho(w => ({ ...w, [key]: e.target.value }))} className={INPUT} {...props} />
    </label>
  );
  return (
    <Shell me={null} brand={form.space}>
      <div ref={top} tabIndex={-1} className="space-y-4 outline-hidden scroll-mt-4">
        <GuildBanner guild={form.space} />
        <div>
          <h1 className="text-xl font-bold text-ink-1" translate="no">{service.icon ? `${service.icon} ` : ''}{service.name}</h1>
          {service.description && <p className="text-sm text-ink-2 mt-1" translate="no">{service.description}</p>}
        </div>
        {sent ? (
          <div role="status" className="rounded-2xl border border-emerald-500/25 bg-emerald-500/8 p-5 space-y-2">
            <p className="text-[1rem] font-semibold text-ink-1 flex items-center gap-2"><CircleCheck size={18} className="text-emerald-400" aria-hidden="true" />{P.sent}</p>
            <p className="text-sm text-ink-2">{P.sentHint.replace('{email}', who.email.trim())}</p>
            {sent.filesFailed && <p className="text-sm text-ink-1">{P.filesFailed}</p>}
          </div>
        ) : (
          <form onSubmit={submit} noValidate className="space-y-4">
            <ServiceForm screens={screens} at={at} answers={answers} setAnswers={setAnswers} ctx={{ assets: [], people: [], files, setFiles, rules: form.upload?.enabled ? form.upload : null }} />
            {last && <>
              {service.askMessage !== false && <label className="block">
                <span className="text-sm text-ink-2 font-medium block mb-1">{STR.message}</span>
                <textarea value={content} onChange={e => setContent(e.target.value)} rows={5} maxLength={2000} placeholder={STR.messagePh} className={INPUT} />
              </label>}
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
            <div className="flex flex-wrap items-center gap-3">
              {at > 0 && <button type="button" onClick={() => goTo(at - 1)} className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-overlay/10 text-ink-2 text-sm font-semibold hover:text-ink-1"><ArrowLeft size={14} aria-hidden="true" /> {STR.formSteps.back}</button>}
              <button type="submit" disabled={busy || !(last ? ready : screenReady)} style={accent(form.space)} className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-primary text-white text-sm font-semibold disabled:opacity-50">
                {last && (busy ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} aria-hidden="true" />)} {last ? P.send : STR.formSteps.next}
              </button>
            </div>
          </form>
        )}
        <PortalLegal guild={form.space} className="pt-2 border-t border-overlay/6" />
      </div>
    </Shell>
  );
}

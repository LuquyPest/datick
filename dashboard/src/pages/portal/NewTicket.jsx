import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Loader2, Send } from 'lucide-react';
import { FaqList } from '../../components/PortalHome';
import { FilePicker, sendFiles } from './ticket';
import { GuildBanner, INPUT, accent } from './shell';
import { GuildPicker, useGuilds } from './guilds';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import PortalLegal, { usePortalHead } from '../../components/PortalLegal';
import { STR } from '../../i18n/member';
import ServiceForm, { useScreens } from '../../components/ServiceForm';
import api from '../../api';
import { defaultsOf, shownField } from '../../utils/serviceForm';
import { dropScan, readScan } from './kept';
import { normTxt } from './HelpPage';

// Opening a ticket: the space, the service, its form (pages/MemberPortal.jsx)

export function ServicePicker({ services, onPick }) {
  const cats = [...new Set(services.map(s => s.category || ''))];
  return (
    <div className="space-y-4">
      <p className="text-sm text-ink-2 font-medium">{STR.catalogTitle}</p>
      {cats.map(c => (
        <section key={c} className="space-y-2">
          {c && <h2 className="text-xs font-semibold text-ink-3 uppercase tracking-wider">{c}</h2>}
          <div className="grid gap-2 sm:grid-cols-2">
            {services.filter(s => (s.category || '') === c).map(s => (
              <button key={s.id} type="button" onClick={() => onPick(s)} className="text-left bg-surface-card border border-overlay/6 rounded-2xl p-4 hover:border-primary/40 transition-colors">
                <p className="text-sm font-semibold text-ink-1">{s.icon ? <span className="mr-1.5" aria-hidden="true">{s.icon}</span> : null}{s.name}</p>
                {s.description && <p className="text-xs text-ink-3 mt-1">{s.description}</p>}
              </button>
            ))}
          </div>
        </section>
      ))}
      <button type="button" onClick={() => onPick('other')} className="text-sm text-primary-light underline">{STR.otherRequest}</button>
    </div>
  );
}

// The subject a service of the catalogue gives its tickets (what the duplicate check compares)
export const usingServiceName = service => (service && service !== 'other' ? service.name : '');

export function NewTicket({ me }) {
  const navigate = useNavigate();
  const { guilds, guildId, setGuildId } = useGuilds();
  const wanted = Number(useSearchParams()[0].get('service')) || null; // v14: a request chosen on the home page
  const [services, setServices] = useState([]);
  const [service, setService] = useState(null); // a service of the catalogue, 'other', or null (to pick)
  const [catalogAnswers, setCatalogAnswers] = useState({});
  const [formFiles, setFormFiles] = useState({}); // v14: files of the form, by field
  const [people, setPeople] = useState([]);
  const [screen, setScreen] = useState(0);
  const formRef = useRef(null);
  const pick = s => { setService(s); setCatalogAnswers(s && s !== 'other' ? defaultsOf(s.fields) : {}); setFormFiles({}); setScreen(0); };
  const [subjects, setSubjects] = useState(null);
  const [subject, setSubject] = useState('');
  const [form, setForm] = useState({ fields: [], questions: [] });
  const [fields, setFields] = useState({});
  const [answers, setAnswers] = useState([]);
  const [content, setContent] = useState('');
  const [confidential, setConfidential] = useState(false);
  const [myAssets, setMyAssets] = useState([]);
  const [assetId, setAssetId] = useState('');
  const [formGone, setFormGone] = useState(false); // v14: the form asked for is not offered to them
  const [scanned, setScanned] = useState(null); // { code, name, typeName, typeIcon }
  useEffect(() => {
    const s = readScan();
    if (!guildId || s?.guild !== guildId) { setScanned(null); return; }
    api.get(`/member/guilds/${guildId}/element/${s.code}`).then(r => { if (r.data?.element) setScanned({ code: s.code, ...r.data.element }); else { setScanned(null); dropScan(); } }).catch(() => setScanned(null));
  }, [guildId]);
  const [newFiles, setNewFiles] = useState([]);
  const [uploadRules, setUploadRules] = useState(null);
  const [faq, setFaq] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  usePortalHead(guilds?.find(g => g.id === guildId), STR.tabs.new);

  useEffect(() => {
    if (!guildId) return;
    setSubjects(null); setSubject('');
    api.get(`/member/guilds/${guildId}/form`).then(r => { setSubjects(r.data.subjects); setUploadRules(r.data.upload || null); }).catch(() => setSubjects([]));
    api.get(`/member/guilds/${guildId}/faq`).then(r => setFaq(r.data)).catch(() => setFaq([]));
    pick(null);
    api.get(`/member/guilds/${guildId}/catalog`).then(r => { const list = r.data.services || []; setServices(list); setPeople(r.data.people || []); pick(list.find(s => s.id === wanted) || null); setFormGone(!!wanted && !list.some(s => s.id === wanted)); }).catch(() => { setServices([]); setFormGone(!!wanted); });
    setAssetId(''); api.get(`/member/guilds/${guildId}/assets`).then(r => setMyAssets(Array.isArray(r.data?.assets) ? r.data.assets : [])).catch(() => setMyAssets([]));
  }, [guildId]);
  useEffect(() => {
    if (!guildId || subjects === null || (subjects.length && !subject)) { setForm({ fields: [], questions: [] }); return; }
    api.get(`/member/guilds/${guildId}/form`, { params: { subject } }).then(r => { setForm(r.data); setFields({}); setAnswers([]); }).catch(() => {});
  }, [guildId, subject, subjects]);

  // FAQ entries sharing distinctive words with the request: maybe no ticket is needed
  const words = normTxt(`${subject} ${content}`).split(/[^\p{L}\p{N}]+/u).filter(w => w.length >= 4);
  const suggestions = words.length ? faq.filter(e => words.filter(w => normTxt(`${e.question} ${e.answer}`).includes(w)).length >= Math.min(2, words.length)).slice(0, 3) : [];

  // Their own open tickets about the same thing (v7): answer there rather than open another one
  const [already, setAlready] = useState([]);
  const dupSubject = usingServiceName(service) || subject;
  useEffect(() => {
    if (!guildId || (!dupSubject && content.trim().length < 12)) { setAlready([]); return undefined; }
    const timer = setTimeout(() => {
      api.post(`/member/guilds/${guildId}/duplicate-check`, { subject: dupSubject, content: content.trim() })
        .then(r => setAlready(Array.isArray(r.data?.tickets) ? r.data.tickets : [])).catch(() => setAlready([]));
    }, 700);
    return () => clearTimeout(timer);
  }, [guildId, dupSubject, content]);

  const usingService = service && service !== 'other';
  // An answer « file » is dropped where the space takes no file
  const formOf = usingService ? { ...service, fields: service.fields.filter(f => f.type !== 'file' || uploadRules?.enabled) } : null;
  const { screens, at, last, screenReady, allReady } = useScreens(formOf, catalogAnswers, screen);
  const goTo = n => { setScreen(n); setError(''); requestAnimationFrame(() => { formRef.current?.focus(); formRef.current?.scrollIntoView({ block: 'start' }); }); };

  const submit = async () => {
    setBusy(true); setError('');
    try {
      const body = service && service !== 'other'
        ? { serviceId: service.id, catalog: Object.fromEntries(Object.entries(catalogAnswers).filter(([k]) => { const f = service.fields.find(x => x.key === k); return f && shownField(f, catalogAnswers, service.fields); })), content: content.trim(), confidential, assetId: assetId || undefined, element: scanned?.code }
        : { subject, fields, answers, content: content.trim(), confidential, assetId: assetId || undefined, element: scanned?.code };
      const { data } = await api.post(`/member/guilds/${guildId}/tickets`, body);
      dropScan();
      // The files follow the opening, as a second message
      let filesFailed = false;
      const send = (label, list) => sendFiles(data.guildId, data.ticketId, label, list).catch(() => { filesFailed = true; });
      if (usingService) for (const f of service.fields.filter(x => x.type === 'file' && formFiles[x.key]?.length && shownField(x, catalogAnswers, service.fields))) await send(f.label, formFiles[f.key]);
      if (newFiles.length) await send('', newFiles);
      navigate(`/espace/${data.guildId}/${data.ticketId}`, { state: { filesFailed, extra: data.extra } });
    } catch (err) { setError(err.response?.data?.error || STR.error2); }
    setBusy(false);
  };

  if (!guilds) return <div className="flex justify-center py-16"><Loader2 className="animate-spin text-ink-4" /></div>;
  if (!guilds.length) return <p className="text-sm text-ink-3 py-10 text-center">{me?.email ? STR.noGuildWeb : STR.noGuild}</p>;
  const serviceReady = usingService && allReady;
  const finalScreen = !usingService || last;
  const asksMessage = !usingService || service.askMessage !== false;
  const ready = (!asksMessage || content.trim()) && (usingService ? serviceReady : (!subjects?.length || subject) && form.questions.every((_, i) => answers[i]?.trim()) && form.fields.every(f => !f.required || String(fields[f.id] || '').trim()));
  const picking = services.length > 0 && !service;

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-bold text-ink-1">{STR.tabs.new}</h1>
      <GuildPicker guilds={guilds} guildId={guildId} setGuildId={setGuildId} />
      <GuildBanner guild={guilds.find(g => g.id === guildId)} />
      {scanned && (
        <div className="flex items-center gap-2 rounded-xl border border-primary/25 bg-primary/5 p-3 text-sm">
          <span className="min-w-0"><span className="block text-xs text-ink-3">{STR.scannedLabel}</span><span className="block font-semibold text-ink-1 wrap-break-word">{`${scanned.typeIcon ? `${scanned.typeIcon} ` : ''}${scanned.name} · ${scanned.typeName}`}</span></span>
          <button type="button" onClick={() => { setScanned(null); dropScan(); }} className="tap ml-auto shrink-0 text-xs text-primary-light underline">{STR.scannedRemove}</button>
        </div>
      )}
      {formGone && !service && <p role="status" className="rounded-xl border border-amber-500/30 bg-amber-500/8 p-3 text-sm text-ink-1">{STR.publicForm.notForYou}</p>}
      {picking && <ServicePicker services={services} onPick={s => pick(s)} />}
      {!picking && <>
      {service && (
        <div className="flex items-center gap-2 text-sm">
          <span className="font-semibold text-ink-1">{usingService ? `${service.icon ? `${service.icon} ` : ''}${service.name}` : STR.otherRequest}</span>
          <button type="button" onClick={() => pick(null)} className="text-xs text-primary-light underline">{STR.changeService}</button>
        </div>
      )}
      {usingService && <div ref={formRef} tabIndex={-1} className="outline-hidden scroll-mt-4"><ServiceForm screens={screens} at={at} answers={catalogAnswers} setAnswers={setCatalogAnswers} ctx={{ assets: myAssets, people, files: formFiles, setFiles: setFormFiles, rules: uploadRules }} /></div>}
      {!usingService && (subjects === null ? <Loader2 className="animate-spin text-ink-4" /> : (
        <label className="block">
          <span className="text-sm text-ink-2 font-medium block mb-1">{STR.subject}</span>
          {subjects.length ? (
            <select value={subject} onChange={e => setSubject(e.target.value)} className={INPUT}>
              <option value="">—</option>
              {subjects.map(s => <option key={s} value={s}>{s}</option>)}
            </select>
          ) : <input value={subject} onChange={e => setSubject(e.target.value)} maxLength={100} placeholder={STR.subjectPh} className={INPUT} />}
        </label>
      ))}
      {!usingService && form.fields.map(f => (
        <label key={f.id} className="block">
          <span className="text-sm text-ink-2 font-medium block mb-1">{f.label}{!f.required && <span className="text-ink-4 font-normal"> ({STR.optional})</span>}</span>
          <input type={f.type === 'number' ? 'number' : 'text'} value={fields[f.id] || ''} onChange={e => setFields(v => ({ ...v, [f.id]: e.target.value }))} maxLength={200} className={INPUT} />
        </label>
      ))}
      {finalScreen && myAssets.length > 0 && !(usingService && service.fields.some(f => f.type === 'asset')) && (
        <label className="block">
          <span className="text-sm text-ink-2 font-medium block mb-1">{STR.assetLabel}</span>
          <select value={assetId} onChange={e => setAssetId(e.target.value)} className={INPUT}>
            <option value="">{STR.assetNone}</option>
            {myAssets.map(a => <option key={a.id} value={a.id}>{`${a.typeIcon ? `${a.typeIcon} ` : ''}${a.name} · ${a.typeName}`}</option>)}
          </select>
        </label>
      )}
      {finalScreen && asksMessage && <label className="block">
        <span className="text-sm text-ink-2 font-medium block mb-1">{STR.message}</span>
        <textarea value={content} onChange={e => setContent(e.target.value)} rows={5} maxLength={2000} placeholder={STR.messagePh} className={INPUT} />
      </label>}
      {suggestions.length > 0 && (
        <div className="rounded-xl border border-primary/25 bg-primary/5 p-3 space-y-2">
          <p className="text-xs font-semibold text-primary-light">{STR.maybe}</p>
          <FaqList entries={suggestions} query="" />
        </div>
      )}
      {already.length > 0 && (
        <div role="status" className="rounded-xl border border-amber-500/30 bg-amber-500/8 p-3 space-y-1.5">
          <p className="text-xs font-semibold text-ink-1">{STR.alreadyOpen}</p>
          <ul className="space-y-1">
            {already.map(t => <li key={t.id}><Link to={`/espace/${guildId}/${t.id}`} className="text-sm text-primary-light underline">{`#${t.id} — ${t.subject || '…'}`}</Link></li>)}
          </ul>
          <p className="text-xs text-ink-3">{STR.alreadyOpenHint}</p>
        </div>
      )}
      {!usingService && form.questions.length > 0 && (
        <fieldset className="space-y-3">
          <legend className="text-sm font-semibold text-ink-2 mb-1">{STR.form}</legend>
          {form.questions.map((q, i) => (
            <label key={i} className="block">
              <span className="text-sm text-ink-2 block mb-1">{q}</span>
              <input value={answers[i] || ''} onChange={e => setAnswers(a => { const n = [...a]; n[i] = e.target.value; return n; })} maxLength={500} className={INPUT} />
            </label>
          ))}
        </fieldset>
      )}
      {finalScreen && <>
      {!(usingService && service.fields.some(f => f.type === 'file')) && <FilePicker files={newFiles} setFiles={setNewFiles} rules={uploadRules} />}
      <label className="flex items-start gap-2 text-sm text-ink-2 rounded-xl border border-overlay/8 p-3">
        <input type="checkbox" checked={confidential} onChange={e => setConfidential(e.target.checked)} className="mt-1" />
        <span>🔒 {STR.confidential}</span>
      </label>
      </>}
      {error && <p className="text-sm text-red-400" role="alert">{error}</p>}
      <div className="flex flex-wrap items-center gap-3">
      {usingService && at > 0 && <button type="button" onClick={() => goTo(at - 1)} className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-overlay/10 text-ink-2 text-sm font-semibold hover:text-ink-1"><ArrowLeft size={14} aria-hidden="true" /> {STR.formSteps.back}</button>}
      {!finalScreen && <button type="button" onClick={() => goTo(at + 1)} disabled={!screenReady} style={accent(guilds.find(g => g.id === guildId))} className="px-5 py-2.5 rounded-xl bg-primary text-white text-sm font-semibold disabled:opacity-50">{STR.formSteps.next}</button>}
      {finalScreen && <button onClick={submit} disabled={!ready || busy} style={accent(guilds.find(g => g.id === guildId))}
        className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-primary text-white text-sm font-semibold disabled:opacity-50">
        {busy ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />} {STR.open}
      </button>}
      </div>
      {/* The space's terms and privacy policy, next to where the request is sent (v12) */}
      <PortalLegal guild={guilds.find(g => g.id === guildId)} />
      </>}
    </div>
  );
}

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { AlertTriangle, History, Loader2, RotateCcw, Send } from 'lucide-react';
import api from '../api';
import toast from 'react-hot-toast';
import EditorPage from '../components/EditorPage';
import { PRIMARY, SECONDARY } from '../components/RecordPage';
import useLeaveGuard from '../hooks/useLeaveGuard';
import { fmtDate } from '../utils/format';
import { getLang } from '../i18n';
import { LANGS, MODEL_NAMES, NAMES, OFF, PARTS, ROLES, TRY, VARIABLES, WAYS, langName, problemOf } from '../settings/messages';

// Réglages → Messages envoyés → one message (v22.1, utils/outgoingEdit.js): its texts on the left, language by
// language, what each way makes of them on the right. The preview comes from the server, which builds the
// message as it would to send it; a trial goes to the person asking and nobody else.
const LIST = '/reglages/messages-envoyes', CARD = 'rounded-2xl border border-overlay/6 bg-surface-card p-4';
const BOX = 'w-full bg-surface border border-overlay/8 text-ink-1 rounded-lg px-3 py-2 text-sm focus:outline-hidden focus:border-primary';
const key = JSON.stringify;
const TAB = on => `px-3 py-2 text-sm whitespace-nowrap border-b-2 -mb-px ${on ? 'border-primary text-ink-1 font-medium' : 'border-transparent text-ink-3 hover:text-ink-1'}`;

// Discord's bold, and nothing else to interpret: the rest is shown as written
const Rich = ({ text }) => String(text || '').split(/(\*\*[^*]+\*\*)/).map((x, i) => (/^\*\*[^*]+\*\*$/.test(x) ? <strong key={i} className="font-semibold">{x.slice(2, -2)}</strong> : x));

function Discord({ m }) {
  if (m.content) return <div translate="no" className="whitespace-pre-wrap wrap-anywhere rounded-lg bg-surface p-3 text-sm text-ink-1"><Rich text={m.content} /></div>;
  const e = m.embeds[0];
  return (
    <div translate="no" className="space-y-1.5 rounded-lg border-l-4 bg-surface p-3 text-sm wrap-anywhere" style={{ borderLeftColor: `#${(e.color || 0).toString(16).padStart(6, '0')}` }}>
      <p className="text-xs font-medium text-ink-2">{e.author?.name}</p>
      {e.title && <p className="font-semibold text-ink-1">{e.title}</p>}
      {e.description && <p className="whitespace-pre-wrap text-ink-1"><Rich text={e.description} /></p>}
      {(e.fields || []).map(f => <p key={f.name} className="text-xs"><span className="block font-semibold text-ink-1">{f.name}</span><span className="text-ink-2">{f.value}</span></p>)}
      {e.footer && <p className="text-xs text-ink-3">{e.footer.text}</p>}
    </div>
  );
}
function Seen({ way, v }) {
  if (way === 'discord') return <Discord m={v} />;
  if (way === 'email') return <><p className="text-xs text-ink-3"><span>Objet :</span>{' '}<span translate="no" className="text-ink-1">{v.subject}</span></p><iframe title="Aperçu de l'e-mail" sandbox="" srcDoc={v.html} className="h-96 w-full rounded-lg border border-overlay/8 bg-white" /></>;
  return <>{v.subject && <p className="text-xs text-ink-3"><span>Objet :</span>{' '}<span translate="no" className="text-ink-1">{v.subject}</span></p>}<div translate="no" className="space-y-1 whitespace-pre-wrap wrap-anywhere rounded-lg bg-surface p-3 text-sm text-ink-1">{v.title && <p className="font-semibold">{v.title}</p>}<p>{v.text ?? v.body}</p></div></>;
}

function Preview({ id, m, lang, draft, blocked }) {
  const [seen, setSeen] = useState(null), [way, setWay] = useState(null), [busy, setBusy] = useState(null), [result, setResult] = useState(null);
  const asked = key([lang, draft]);
  useEffect(() => {
    let live = true;
    const wait = setTimeout(() => api.post(`/outgoing/${id}/preview`, { lang, draft }).then(r => { if (live) setSeen(r.data.ways); }).catch(() => { if (live) setSeen(s => s || false); }), 250);
    return () => { live = false; clearTimeout(wait); };
  }, [id, asked]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setResult(null); }, [asked]);
  const ways = seen ? Object.keys(seen) : [], shown = ways.includes(way) ? way : ways.find(w => m.open[w]) || ways[0];
  const attempt = async w => {
    setBusy(w); setResult(null);
    try { setResult({ way: w, ...(await api.post(`/outgoing/${id}/try`, { way: w, lang, draft })).data }); } catch (err) { setResult({ way: w, error: err.response?.data?.error || 'Erreur' }); }
    setBusy(null);
  };
  return (
    <>
      <div className={`${CARD} min-h-72 space-y-3`}>
        {seen === null ? <Loader2 size={16} className="animate-spin text-ink-4" aria-label="Chargement" /> : !seen ? <p role="alert" className="text-sm text-ink-3">Aperçu indisponible.</p> : <>
          {ways.length > 1 && <div role="group" aria-label="Moyen d'envoi" className="flex flex-wrap gap-1.5">{ways.map(w => <button key={w} type="button" aria-pressed={w === shown} onClick={() => setWay(w)} className={`rounded-lg border px-2.5 py-1.5 text-xs ${w === shown ? 'border-primary/50 bg-primary/10 text-ink-1' : 'border-overlay/8 text-ink-2 hover:text-ink-1'}`}>{WAYS[w] || (w === 'team' ? 'Titre' : w)}</button>)}</div>}
          {shown && m.open[shown] === false && <p className="text-xs text-ink-3">Ce moyen n'est pas branché dans cet espace.</p>}
          {shown && <Seen way={shown} v={seen[shown]} />}
          <p className="text-xs text-ink-3">Les valeurs sont des exemples.</p>
        </>}
      </div>
      {m.kind === 'text' && (
        <section aria-label="Essai" className={`${CARD} space-y-3`}>
          <div><h3 className="text-sm font-semibold text-ink-1">M'envoyer un essai</h3><p className="text-xs text-ink-3">Le texte de l'écran, même pas enregistré, à toi seul.</p></div>
          <div className="flex flex-wrap gap-2">{[['discord', 'Sur Discord'], ['email', 'Par e-mail']].map(([w, label]) => <button key={w} type="button" onClick={() => attempt(w)} disabled={!!busy || blocked} className={SECONDARY}>{busy === w ? <Loader2 size={12} className="animate-spin" aria-hidden="true" /> : <Send size={12} aria-hidden="true" />}{label}</button>)}</div>
          <p role="status" className={`min-h-4 text-xs ${result?.sent ? 'text-emerald-400' : 'text-amber-400'}`}>{result && (result.sent ? 'Essai envoyé' : result.error || TRY[result.why] || 'Essai non parti')}</p>
        </section>
      )}
    </>
  );
}

// A text: its variables add themselves where the cursor is; what is wrong is said under it
function Text({ label, value, onChange, variables, needs, origin, onOrigin, rows = 3, hint }) {
  const box = useRef(null), bad = problemOf(value, { variables, needs });
  const add = v => {
    const el = box.current, a = el?.selectionStart ?? value.length, b = el?.selectionEnd ?? a, text = `{${v}}`;
    onChange(value.slice(0, a) + text + value.slice(b));
    requestAnimationFrame(() => { el?.focus(); el?.setSelectionRange(a + text.length, a + text.length); });
  };
  return (
    <div className="space-y-1.5">
      <label className="block space-y-1.5"><span className="text-sm font-medium text-ink-2">{label}</span>
        <textarea ref={box} value={value} onChange={e => onChange(e.target.value)} rows={rows} maxLength={1500} translate="no" aria-invalid={!!bad || undefined} className={BOX} /></label>
      {bad && <p role="alert" className="flex flex-wrap items-center gap-x-1.5 text-xs text-red-400"><AlertTriangle size={12} aria-hidden="true" /><span>{bad.unknown ? 'Variable inconnue :' : 'Il manque le lien :'}</span><code translate="no">{`{${bad.unknown || bad.lost}}`}</code></p>}
      <div className="flex flex-wrap items-center gap-1.5">
        {variables.map(v => <button key={v} type="button" onClick={() => add(v)} title={VARIABLES[v] || v} className="min-h-6 rounded-md border border-overlay/8 px-2 py-0.5 text-xs text-ink-2 hover:border-primary/40 hover:text-ink-1"><span>{VARIABLES[v] || v}</span></button>)}
        {origin && <button type="button" onClick={onOrigin} className="ml-auto inline-flex min-h-6 items-center gap-1 rounded-md px-2 py-0.5 text-xs text-ink-3 hover:text-ink-1"><RotateCcw size={12} aria-hidden="true" />Revenir au texte d'origine</button>}
      </div>
      {hint && <p className="text-xs text-ink-3">{hint}</p>}
    </div>
  );
}

const empty = s => ({ one: s?.one || '', subjects: s?.subjects || {}, texts: s?.texts || {} });
// What the page changes, and the values it showed for it
function changesOf(base, form) {
  const texts = {}, was = {};
  for (const [l] of LANGS) for (const k of new Set([...Object.keys(base.texts[l] || {}), ...Object.keys(form.texts[l] || {})])) {
    const a = base.texts[l]?.[k] || '', b = (form.texts[l]?.[k] || '').trim();
    if (a !== b) { (texts[l] = texts[l] || {})[k] = b; (was[l] = was[l] || {})[k] = a || null; }
  }
  const tidy = o => key(Object.entries(o).filter(([, v]) => v.trim()).sort()), out = {}, expected = {};
  if (Object.keys(texts).length) { out.texts = texts; expected.texts = was; }
  if (base.one !== form.one.trim()) { out.one = form.one.trim(); expected.one = base.one || null; }
  if (tidy(base.subjects) !== tidy(form.subjects)) { out.subjects = form.subjects; expected.subjects = base.subjects; }
  return Object.keys(out).length ? { ...out, expected } : null;
}

function Versions({ list, current, onTake }) {
  const [open, setOpen] = useState(false), [all, setAll] = useState(false);
  if (!list.length) return null;
  const said = s => s.one || Object.values(s.texts)[0]?.[Object.keys(Object.values(s.texts)[0])[0]] || Object.values(s.subjects)[0];
  return (
    <section className={CARD}>
      <h2><button type="button" onClick={() => setOpen(o => !o)} aria-expanded={open} aria-controls="versions" className="flex w-full items-center gap-2 text-left text-sm font-semibold text-ink-1"><History size={15} className="text-ink-3" aria-hidden="true" /><span>Versions précédentes</span><span className="font-normal text-ink-3 tabular-nums">{list.length}</span></button></h2>
      {open && <ol id="versions" className="mt-3 space-y-2">
        {(all ? list : list.slice(0, 5)).map(v => (
          <li key={v.id} className="flex flex-wrap items-center gap-3 rounded-xl border border-overlay/6 p-3 text-xs">
            <span className="min-w-0 flex-1 space-y-0.5"><span className="block text-ink-3">{v.by ? <span translate="no">{v.by}</span> : <span>Écrit depuis une autre page</span>}{' · '}<time>{fmtDate(v.at)}</time></span>
              {said(v.state) ? <span translate="no" className="line-clamp-2 text-ink-1 wrap-anywhere">{said(v.state)}</span> : <span className="block text-ink-1">Le texte de Datick</span>}</span>
            {key(empty(v.state)) === key(current) ? <span className="text-ink-3">Version actuelle</span> : <button type="button" onClick={() => onTake(v.state)} className={SECONDARY}>Reprendre</button>}
          </li>
        ))}
        {!all && list.length > 5 && <li><button type="button" onClick={() => setAll(true)} className={SECONDARY}>Voir les autres</button></li>}
      </ol>}
    </section>
  );
}

export default function OutgoingMessage() {
  const { messageId: id } = useParams(), [params, setParams] = useSearchParams();
  const [m, setM] = useState(null), [form, setForm] = useState(null), [busy, setBusy] = useState(false), [clash, setClash] = useState(null), [mode, setMode] = useState('each'), [subject, setSubject] = useState('');
  const load = () => api.get(`/outgoing/${id}`).then(r => { setM(r.data); setForm(empty(r.data.state)); setMode(r.data.state.one ? 'one' : 'each'); setClash(null); }).catch(err => setM(err.response?.status === 404 ? 404 : false));
  useEffect(() => { setM(null); load(); }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  const clashBox = useRef(null);
  // Out of the screen on a phone: brought into sight, and read
  useEffect(() => { if (clash) { clashBox.current?.scrollIntoView({ block: 'start' }); clashBox.current?.focus({ preventScroll: true }); } }, [clash]);
  const base = useMemo(() => empty(m?.state), [m]);
  const change = form && m ? changesOf(base, mode === 'each' ? { ...form, one: '' } : form) : null, dirty = !!change;
  useLeaveGuard(dirty, { samePage: true });
  if (m === 404 || m === false) return <p role="alert" className="p-6 text-sm text-ink-3">{m === 404 ? 'Message introuvable.' : 'Indisponible.'}</p>;
  if (!m || !form) return <div className="flex justify-center p-10"><Loader2 size={18} className="animate-spin text-ink-4" aria-label="Chargement" /></div>;
  const [name, when, who] = NAMES[id] || [id, '', ''], lang = LANGS.some(([l]) => l === params.get('langue')) ? params.get('langue') : m.language !== 'auto' ? m.language : LANGS.some(([l]) => l === getLang()) ? getLang() : 'fr';
  const setLang = l => setParams(p => { const n = new URLSearchParams(p); n.set('langue', l); return n; }, { replace: true });
  const setText = (k, v) => { const std = m.parts.find(p => p.key === k).standard[lang]; setForm(f => ({ ...f, texts: { ...f.texts, [lang]: { ...f.texts[lang], [k]: v === std ? '' : v } } })); };
  const parts = m.parts.filter(p => !(mode === 'one' && p.role === 'body')), body = m.parts.find(p => p.role === 'body');
  const wrong = LANGS.flatMap(([l]) => m.parts.map(p => (mode === 'one' && p.role === 'body' ? null : problemOf(form.texts[l]?.[p.key], p) && l))).filter(Boolean);
  const wrongOne = (mode === 'one' && problemOf(form.one, { variables: m.oneVariables })) || Object.values(form.subjects).some(v => problemOf(v, { variables: m.oneVariables }));
  const draft = { one: mode === 'one' ? form.one : '', subjects: form.subjects, texts: form.texts, ...(subject ? { subject } : {}) };
  if (!m.oneText) delete draft.one;
  if (!m.bySubject) delete draft.subjects;
  const save = async (expected = change.expected) => {
    setBusy(true);
    const sent = form;
    // What was typed while it was being saved stays, still to be saved
    try { const { data } = await api.put(`/outgoing/${id}`, { ...change, expected }); setM(data); setForm(f => (f === sent ? empty(data.state) : f)); setClash(null); toast.success('Message enregistré'); }
    catch (err) { const c = err.response?.status === 409 && err.response.data?.conflict; if (c?.state) setClash(c); else toast.error(err.response?.data?.error || 'Erreur'); }
    setBusy(false);
  };
  const take = s => { setForm(empty(s)); setMode(s.one ? 'one' : 'each'); };
  const model = x => {
    if (mode === 'one') { const text = x.texts[lang]?.[body.key]; if (text) setForm(f => ({ ...f, one: text })); return; }
    setForm(f => ({ ...f, texts: Object.fromEntries(LANGS.map(([l]) => [l, { ...f.texts[l], ...x.texts[l] }])) }));
  };
  return (
    <EditorPage list={LIST} listLabel="Messages envoyés" title={name} said dirty={dirty} previewLabel="Ce que la personne reçoit" scroll preview={<Preview id={id} m={m} lang={lang} draft={m.kind === 'text' ? draft : {}} blocked={wrong.length > 0 || !!wrongOne} />}
      actions={m.kind === 'text' && <>
        {dirty && <button type="button" onClick={() => take(m.state)} disabled={busy} className={SECONDARY}>Annuler les modifications</button>}
        <button type="button" onClick={() => save()} disabled={busy || !dirty || wrong.length > 0 || !!wrongOne} className={PRIMARY}>{busy && <Loader2 size={12} className="animate-spin" aria-hidden="true" />}Enregistrer</button>
      </>}>
      <section className={`${CARD} space-y-1.5 text-sm text-ink-2`}>
        <p><span>{when}</span></p>
        <p className="text-xs text-ink-3"><span>{who}</span>{m.ways.length > 0 && <>{' · '}{m.ways.map((w, i) => <React.Fragment key={w}>{i > 0 && ', '}<span>{WAYS[w]}</span></React.Fragment>)}</>}</p>
        {m.off && <p role="status" className="inline-flex flex-wrap items-center gap-1.5 text-xs text-amber-400"><AlertTriangle size={13} aria-hidden="true" /><span>Ne part pas en ce moment :</span> <span>{OFF[m.off] || m.off}</span></p>}
        {m.setting && <p><Link to={m.setting} className="text-xs text-primary-light underline">{m.kind === 'event' ? 'Choisir qui est prévenu, et comment' : 'Ouvrir ses réglages'}</Link></p>}
        {m.kind !== 'text' && <p className="text-xs text-ink-3">{m.kind === 'event' ? 'Son texte ne se change pas : il dit seulement ce qui s\'est passé et sur quel ticket.' : 'Son texte est écrit dans Datick et ne se change pas.'}</p>}
      </section>

      {clash && (
        <section ref={clashBox} tabIndex={-1} role="alert" aria-label="Changé entre-temps" className="scroll-mt-44 space-y-3 rounded-2xl border border-amber-500/30 bg-amber-500/6 p-4 text-sm">
          <p className="font-semibold text-ink-1">Quelqu'un a changé le même texte</p>
          <p className="text-xs text-ink-2">{clash.by && <><span translate="no">{clash.by}</span>{' · '}</>}{clash.at && <><time>{fmtDate(clash.at)}</time>{' · '}</>}<span>Rien n'a été enregistré. Voici ce qui est en place :</span></p>
          <ul className="space-y-1.5 text-xs">{clash.items.map((x, i) => <li key={i} className="rounded-lg border border-overlay/8 p-2"><span className="block text-ink-3">{x.lang ? langName(x.lang) : x.subjects ? 'Textes par sujet' : 'Texte unique'}</span>{typeof x.current === 'string' ? <span translate="no" className="text-ink-1 wrap-anywhere">{x.current}</span> : <span className="text-ink-1">{x.subjects ? `${Object.keys(x.current || {}).length} sujet(s)` : 'Le texte de Datick'}</span>}</li>)}</ul>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={load} className={SECONDARY}>Reprendre le texte actuel</button>
            <button type="button" onClick={() => save({ one: clash.state.one, subjects: clash.state.subjects, texts: clash.state.texts })} disabled={busy} className={SECONDARY}>Garder le mien</button>
          </div>
        </section>
      )}

      {m.kind === 'text' && <>
        {m.models.length > 0 && (
          <section className={`${CARD} space-y-2`} aria-labelledby="modeles">
            <h2 id="modeles" className="text-sm font-semibold text-ink-1">Partir d'un modèle</h2>
            <div className="flex flex-wrap gap-2">{m.models.map(x => <button key={x.id} type="button" onClick={() => model(x)} className={SECONDARY}>{MODEL_NAMES[x.id] || x.id}</button>)}</div>
            <p className="text-xs text-ink-3">{mode === 'one' ? 'Il remplit le texte dans la langue choisie.' : 'Il remplit les 6 langues. Rien n\'est enregistré tant que tu ne le demandes pas.'}</p>
          </section>
        )}
        <section className={`${CARD} space-y-4`} aria-label="Textes">
          {m.oneText && (
            <fieldset className="flex flex-wrap gap-x-5 gap-y-2 text-sm text-ink-1"><legend className="sr-only">Langues du texte</legend>
              {[['each', 'Un texte par langue'], ['one', 'Le même texte pour tout le monde']].map(([v, l]) => <label key={v} className="inline-flex items-center gap-2"><input type="radio" name="langues" checked={mode === v} onChange={() => setMode(v)} className="accent-primary" />{l}</label>)}
            </fieldset>
          )}
          {mode === 'one' && <Text label="Texte" value={form.one} onChange={v => setForm(f => ({ ...f, one: v }))} variables={m.oneVariables} rows={4} hint="Chaque personne le reçoit tel quel, dans la langue où tu l'écris." />}
          <div role="tablist" aria-label="Langue du message" className="flex gap-1 overflow-x-auto border-b border-overlay/8">
            {LANGS.map(([l, label]) => <button key={l} type="button" role="tab" aria-selected={l === lang} aria-controls="textes-langue" id={`langue-${l}`} onClick={() => setLang(l)} className={TAB(l === lang)}><span>{label}</span>{Object.values(form.texts[l] || {}).some(Boolean) && <span className="ml-1.5 inline-block h-1.5 w-1.5 rounded-full bg-primary-light align-middle" role="img" aria-label="Réécrit" />}{wrong.includes(l) && <AlertTriangle size={12} className="ml-1 inline text-red-400" role="img" aria-label="À corriger" />}</button>)}
          </div>
          <div id="textes-langue" role="tabpanel" aria-labelledby={`langue-${lang}`} className="space-y-4">
            {parts.map(p => { const own = form.texts[lang]?.[p.key]; return (
              <Text key={`${lang}/${p.key}`} label={PARTS[p.key] || ROLES[p.role]} value={own || p.standard[lang]} variables={p.variables} needs={p.needs} rows={p.role === 'body' ? 4 : 2} onChange={v => setText(p.key, v)} origin={!!own} onOrigin={() => setText(p.key, p.standard[lang])} />
            ); })}
          </div>
        </section>
        {m.bySubject && (
          <section className={`${CARD} space-y-3`} aria-labelledby="par-sujet">
            <h2 id="par-sujet" className="text-sm font-semibold text-ink-1">Un texte pour certains sujets</h2>
            <p className="text-xs text-ink-3">Il remplace le texte ci-dessus pour les tickets de ce sujet, dans toutes les langues.</p>
            <label className="block space-y-1"><span className="block text-xs text-ink-3">Sujet</span>
              <select value={subject} onChange={e => setSubject(e.target.value)} className={BOX}><option value="">Choisir un sujet…</option>{[...new Set([...m.subjects, ...Object.keys(form.subjects)])].map(s => <option key={s} value={s} translate="no">{s}{form.subjects[s] ? ' ●' : ''}</option>)}</select></label>
            {subject && <Text label="Texte pour ce sujet" value={form.subjects[subject] || ''} onChange={v => setForm(f => ({ ...f, subjects: { ...f.subjects, [subject]: v } }))} variables={m.oneVariables} rows={4} hint="Vide : le texte ci-dessus." />}
          </section>
        )}
        {m.calendars.length > 0 && (
          <section className={`${CARD} space-y-2`} aria-labelledby="par-horaire">
            <h2 id="par-horaire" className="text-sm font-semibold text-ink-1">Selon l'horaire</h2>
            <p className="text-xs text-ink-3">Un horaire peut avoir son propre texte : il remplace celui-ci dans toutes les langues.</p>
            <ul className="space-y-1.5 text-xs">{m.calendars.map(k => <li key={k.id} className="flex flex-wrap items-center gap-2"><Link to={`/reglages/horaires/${k.id}`} translate="no" className="text-primary-light underline">{k.name}</Link>{k.text ? <span translate="no" className="text-ink-2 wrap-anywhere">{k.text}</span> : <span className="text-ink-3">Utilise ce message</span>}</li>)}</ul>
          </section>
        )}
        <Versions list={m.versions} current={base} onTake={take} />
      </>}
    </EditorPage>
  );
}

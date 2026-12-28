import React, { createContext, useCallback, useContext, useEffect, useId, useRef, useState } from 'react';
import { CheckCircle2, Languages, Loader2, RotateCw, Unlink, WifiOff } from 'lucide-react';
import api from '../api';
import { Link } from 'react-router-dom';
import { useInstanceInfo } from '../hooks/useInstanceInfo';
import { LANG_NAMES, LANGS } from '../i18n';
import { PAGE_LANG, setPageLang, t } from '../i18n/clientPages';
import { STR } from '../i18n/member';
import { GuildIcon, accent } from '../pages/portal/shell';
import { privacyHref } from '../utils/privacy';
import { usePortalHead } from './PortalLegal';

// The pages a client opens from a link (v22.5): agreement, signature, solution, follow-up, survey, secret,
// guest access, invitation, form, password. One frame: the look of the space (or of the organisation), what
// is asked, what the gesture does, what comes next; why a link no longer works; a step back before what
// cannot be undone; nothing lost when the network cuts, nothing done twice.

// Réglages → Pages vues par les clients shows these very pages with an example: { api, token, params,
// heading, sample: true }. Nothing then leaves for the server, and the address bar is left alone.
const Sample = createContext(null);
export const ClientSample = Sample.Provider;
const REAL = { api, sample: false, heading: 'h1' };
export const useClient = () => useContext(Sample) || REAL;
// The token of the link, from the fragment (never sent in an address); forget: once used, out of the bar
export function useToken(path) {
  const { sample, token } = useClient();
  const [value] = useState(() => (sample ? token : window.location.hash.slice(1)));
  const forget = useCallback(() => { if (!sample) window.history.replaceState(null, '', path); }, [sample, path]);
  return [value, forget];
}

const GONE = [401, 404, 410];
const troubleOf = err => (!err.response ? 'cut' : err.response.status === 429 ? 'many' : 'server');

// What the link is about. → { info, gone: reason | null, trouble, loading, reload }
export function useLink(load, deps) {
  const [state, setState] = useState({ loading: true });
  const [turn, setTurn] = useState(0);
  useEffect(() => {
    let left = false;
    setState({ loading: true });
    Promise.resolve().then(load).then(info => { if (!left) setState({ info }); })
      .catch(err => { if (!left) setState(GONE.includes(err.response?.status) || err.gone ? { gone: err.response?.data?.reason || 'unknown' } : { trouble: err.response ? troubleOf(err) : 'cutLoad' }); });
    return () => { left = true; };
  }, [...deps, turn]); // eslint-disable-line react-hooks/exhaustive-deps
  return { ...state, reload: () => setTurn(n => n + 1) };
}

// A gesture that counts once. `what` names the answer: the same one sent again after a cut keeps its mark,
// and the server says « done » instead of doing it twice (utils/closedLinks.js).
const newMark = () => [...window.crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, '0')).join('');
export function useSend() {
  const going = useRef(false), mark = useRef(null);
  const [busy, setBusy] = useState(false);
  const [trouble, setTrouble] = useState(null);
  // run(attempt) → the answer of the server, else undefined; onGone(reason): the link no longer works
  const send = async (what, run, onGone) => {
    if (going.current) return undefined;
    going.current = true; setBusy(true); setTrouble(null);
    if (mark.current?.what !== what) mark.current = { what, id: newMark() };
    try { return (await run(mark.current.id)).data ?? {}; }
    catch (err) {
      const r = err.response;
      if (r && onGone && (GONE.includes(r.status) || r.data?.gone)) onGone(r.data?.reason || 'unknown', r);
      else setTrouble(r && r.status === 400 && r.data?.error ? { said: r.data.error } : troubleOf(err));
      return undefined;
    } finally { going.current = false; setBusy(false); }
  };
  return { send, busy, trouble, clear: () => setTrouble(null) };
}

export default function ClientPage({ brand, title, head, home = false, icon: Icon, from, wide = false, plain = false, children }) {
  const { sample, heading: Heading } = useClient();
  const info = useInstanceInfo();
  usePortalHead(sample ? null : { name: brand?.name || info?.name || 'Datick', favicon: brand?.favicon }, head || title || '');
  // The space is not known (a link that no longer works, a password): the name of the instance
  const shown = brand?.name ? brand : title && { name: info?.name || 'Datick' };
  const Main = sample ? 'div' : 'main', Head = sample ? 'div' : 'header', Foot = sample ? 'div' : 'footer';
  const Name = home ? Link : 'span', width = wide ? 'max-w-3xl' : 'max-w-xl';
  return (
    <div data-no-translate data-client-page lang={PAGE_LANG} className={`${sample ? '' : 'min-h-screen'} bg-base flex flex-col`}>
      <div className="h-1.5 shrink-0" style={{ background: brand?.color || 'var(--color-primary)' }} aria-hidden="true" />
      <Head className="border-b border-overlay/6 bg-surface/60">
        <div className={`${width} mx-auto px-4 py-3 min-h-14 flex items-center gap-3`}>
          {shown && <><GuildIcon guild={shown} /><Name {...(home ? { to: '/espace' } : {})} className="min-w-0 text-sm font-bold text-ink-1 wrap-anywhere">{shown.name}</Name></>}
        </div>
      </Head>
      <Main className={`${width} w-full mx-auto px-4 py-6 flex-1`}>
        <div className={plain ? 'space-y-5' : 'bg-surface-card border border-overlay/8 rounded-2xl p-5 sm:p-6 space-y-5'}>
          {title && <div className="space-y-1">
            <Heading className="text-xl font-bold text-ink-1 flex items-start gap-2.5 wrap-anywhere">{Icon && <Icon size={20} className="shrink-0 mt-1" aria-hidden="true" />}<span className="min-w-0">{title}</span></Heading>
            {from && <p className="text-sm text-ink-2 wrap-anywhere">{from}</p>}
          </div>}
          {children}
        </div>
      </Main>
      <Foot className={`${width} w-full mx-auto px-4 pb-8 flex flex-wrap items-center justify-center gap-4`}>
        <a href={privacyHref(info)} className="text-xs text-ink-3 underline hover:text-ink-1">{STR.privacy}</a>
        <label className="inline-flex items-center gap-1.5 text-xs text-ink-3">
          <Languages size={12} aria-hidden="true" />
          <select value={PAGE_LANG} disabled={sample} onChange={e => setPageLang(e.target.value)} aria-label={STR.language} className="bg-transparent text-xs text-ink-2 border border-overlay/8 rounded-md px-1.5 py-1">
            {LANGS.map(l => <option key={l} value={l} lang={l}>{LANG_NAMES[l]}</option>)}
          </select>
        </label>
      </Foot>
    </div>
  );
}

// The three things every page says, always in this order
export function Explain({ ask, effect, next }) {
  return (
    <dl className="rounded-xl bg-overlay/4 px-4 py-3 space-y-2.5">
      {[['ask', ask], ['effect', effect], ['next', next]].filter(([, v]) => v).map(([k, v]) => (
        <div key={k}><dt className="text-xs font-semibold text-ink-3">{t(k)}</dt><dd className="text-sm text-ink-1 wrap-anywhere">{v}</dd></div>
      ))}
    </dl>
  );
}

const BUTTON = 'min-h-11 px-4 py-2.5 rounded-xl text-sm font-semibold inline-flex items-center justify-center gap-2 disabled:opacity-50';
export const MAIN = `${BUTTON} border border-overlay/15 bg-primary text-white`;
export const OTHER = `${BUTTON} border border-overlay/12 text-ink-1 hover:bg-overlay/5`;
export const FIELD = 'mt-1 w-full bg-surface border border-overlay/12 text-ink-1 placeholder-ink-4 rounded-xl px-3 py-2.5 text-sm focus:outline-hidden focus:border-primary';

// The main button, in the colour of the space: the text over it is always readable (utils/color.js)
export function Main({ brand, busy, icon: Icon, children, className = '', ...props }) {
  return (
    <button type="button" {...props} disabled={busy || props.disabled} style={accent(brand)} className={`${MAIN} ${className}`}>
      {busy ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : Icon && <Icon size={16} aria-hidden="true" />}{children}
    </button>
  );
}

// said: the words of the server, when it refuses what was typed
export function Trouble({ trouble, said }) {
  if (!trouble) return null;
  return (
    <p role="alert" className="flex items-start gap-2 rounded-xl border border-amber-500/30 bg-amber-500/8 px-3 py-2.5 text-sm text-ink-1">
      <WifiOff size={16} className="shrink-0 mt-0.5 text-amber-400" aria-hidden="true" /><span className="min-w-0">{trouble.said ? (said ? said(trouble.said) : t('server')) : t(trouble)}</span>
    </p>
  );
}

// Said once more before what cannot be undone. Escape or « Revenir » goes back, everything typed is kept
export function Confirm({ brand, title, text, yes, onYes, onBack, busy, trouble }) {
  const box = useRef(null), id = useId();
  useEffect(() => { box.current?.focus({ preventScroll: true }); box.current?.scrollIntoView?.({ block: 'nearest' }); }, []);
  return (
    <div ref={box} tabIndex={-1} role="group" aria-labelledby={id} onKeyDown={e => { if (e.key === 'Escape' && !busy) { e.stopPropagation(); onBack(); } }}
      className="rounded-xl border border-primary/40 p-4 space-y-3 outline-hidden">
      <p id={id} className="text-base font-semibold text-ink-1">{title}</p>
      <p className="text-sm text-ink-2">{text || t('sure')}</p>
      <Trouble trouble={trouble} />
      <div className="flex flex-wrap gap-2">
        <Main brand={brand} busy={busy} icon={trouble ? RotateCw : undefined} onClick={onYes} className="flex-1 min-w-40">{trouble ? t('retry') : yes}</Main>
        <button type="button" onClick={onBack} disabled={busy} className={OTHER}>{t('back')}</button>
      </div>
    </div>
  );
}

// It is done: said, and read aloud
export function Done({ children, text }) {
  const box = useRef(null);
  useEffect(() => { box.current?.focus({ preventScroll: true }); }, []);
  return (
    <div ref={box} tabIndex={-1} role="status" className="space-y-1.5 outline-hidden">
      <p className="flex items-start gap-2 text-base font-semibold text-ink-1"><CheckCircle2 size={20} className="shrink-0 mt-0.5 text-emerald-400" aria-hidden="true" /><span className="min-w-0 wrap-anywhere">{children}</span></p>
      <p className="text-sm text-ink-2">{text || t('close')}</p>
    </div>
  );
}

// A link that no longer works: why, when it is known, and what to do. Never whether a ticket exists.
const KNOWN = ['expired', 'used', 'revoked', 'replaced'];
export function Gone({ reason, brand, title, text, what, children }) {
  const r = KNOWN.includes(reason) ? reason : 'unknown';
  return (
    <ClientPage brand={brand} icon={Unlink} title={title || t(`${r}Title`)}>
      <div role="status" className="space-y-4">
        <p className="text-sm text-ink-1">{text || t(`${r}Text`)}</p>
        <div className="rounded-xl bg-overlay/4 px-4 py-3"><p className="text-xs font-semibold text-ink-3">{t('what')}</p><p className="text-sm text-ink-1">{what || t(`${r}Do`)}</p></div>
      </div>
      {children}
    </ClientPage>
  );
}

// While the link is read, or when it could not be
export function Waiting({ link }) {
  return (
    <ClientPage title="">
      {link.trouble ? <><Trouble trouble={link.trouble} /><Main icon={RotateCw} onClick={link.reload} className="w-full">{t('retry')}</Main></>
        : <p role="status" className="flex items-center justify-center gap-2 py-8 text-sm text-ink-2"><Loader2 size={16} className="animate-spin" aria-hidden="true" />{t('loading')}</p>}
    </ClientPage>
  );
}

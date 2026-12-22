import React, { useEffect, useRef, useState } from 'react';
import { Copy, Languages, Loader2, Sparkles, StickyNote } from 'lucide-react';
import api from '../api';
import toast from 'react-hot-toast';
import { getLang, uiLocale } from '../i18n';

// AI writing help (v12, utils/aiAssist.js): shown only when the instance has a provider and the space
// allows it. What it writes stays in front of the person, who reads, corrects and sends it.
const errorOf = err => toast.error(err.response?.data?.error || 'Erreur');

export function useAi() {
  const [ai, setAi] = useState(null);
  useEffect(() => { api.get('/ai').then(r => setAi(r.data?.ready ? r.data : null)).catch(() => setAi(null)); }, []);
  return ai;
}

const ask = (ticketId, body) => api.post(`/tickets/${ticketId}/ai`, body, { timeout: 150000 }).then(r => r.data);

// v12.4: the requester's messages in the language of the reader, when the space turned it on
// (utils/aiTranslate.js). Asked when the ticket opens and when a message arrives or changes
export function useTranslations(ai, ticketId, notes, on) {
  const [state, setState] = useState({ ticketId: null, byNote: {}, error: '' });
  const key = notes.filter(n => n.source === 'user' && !n.deleted_at).map(n => `${n.id}:${n.edited_at || ''}`).join();
  const active = !!(ai?.translate && on && key);
  useEffect(() => {
    if (!active) return undefined;
    let stop = false, timer = null, rounds = 0;
    const ask = async () => {
      try {
        const { data } = await api.post(`/tickets/${ticketId}/translations`, { lang: getLang() }, { timeout: 150000 });
        if (stop) return;
        setState({ ticketId, byNote: data.translations || {}, error: '' });
        // A long ticket comes in several times; wait: a colleague's request is under way
        if (data.more && ++rounds < 20) timer = setTimeout(ask, data.wait ? 4000 : 0);
      } catch (err) { if (!stop) setState(s => ({ ticketId, byNote: s.ticketId === ticketId ? s.byNote : {}, error: err.response?.data?.error || 'Erreur' })); }
    };
    ask();
    return () => { stop = true; clearTimeout(timer); };
  }, [active, ticketId, key]);
  return active && state.ticketId === ticketId ? state : { byNote: {}, error: '' };
}
const languageName = code => { try { return new Intl.DisplayNames([uiLocale()], { type: 'language' }).of(code); } catch { return code; } };
export function MessageTranslation({ t }) {
  return (
    <details open className="mt-2 border-l-2 border-primary/40 pl-3">
      <summary className="cursor-pointer select-none text-[11px] text-ink-3"><Languages size={11} className="inline mr-1" aria-hidden="true" /><span>{`Traduit par l'IA : ${languageName(t.from)}`}</span></summary>
      <p translate="no" className="mt-1 text-ink-1 whitespace-pre-wrap wrap-break-word">{t.text}</p>
      {t.cut && <p className="mt-1 text-[11px] text-amber-400">Message très long : seul le début est traduit.</p>}
    </details>
  );
}

// In the composer: draft of a reply, correction, translation. setText takes a function, as a state does
export function AiCompose({ ai, ticketId, mode, text, setText }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [before, setBefore] = useState(null); // the person's own text, to come back to it
  const ref = useRef(null);
  const current = useRef(`${ticketId}:${mode}`);
  current.current = `${ticketId}:${mode}`;
  useEffect(() => { setBefore(null); setOpen(false); }, [ticketId, mode]);
  useEffect(() => { if (!text) setBefore(null); }, [text]);
  useEffect(() => {
    if (!open) return undefined;
    const away = e => { if (e.type === 'keydown' ? e.key === 'Escape' : !ref.current?.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', away); document.addEventListener('keydown', away);
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('keydown', away); };
  }, [open]);

  const run = async task => {
    setOpen(false); setBusy(true);
    const where = current.current, sent = text;
    try {
      const r = await ask(ticketId, { task, ...(task === 'reply' ? {} : { text: sent }) });
      if (current.current !== where) return; // another ticket is open now
      setBefore(sent);
      // Written meanwhile: nothing of the person's is replaced
      setText(now => (task !== 'reply' && now === sent ? r.text : now?.trim() ? `${now}\n\n${r.text}` : r.text));
    } catch (err) { errorOf(err); } finally { setBusy(false); }
  };
  const choices = [
    ...(mode === 'reply' ? [['reply', 'Proposer une réponse', false]] : []),
    ['improve', 'Corriger mon texte', !text.trim()],
    ...(mode === 'reply' ? [['translate', 'Traduire pour le demandeur', !text.trim()]] : []),
  ];
  return (
    <>
      <div className="relative" ref={ref}>
        <button type="button" onClick={() => setOpen(o => !o)} disabled={busy} aria-expanded={open} aria-haspopup="menu" title={`Le texte est envoyé à ${ai.host}`}
          className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border bg-surface text-ink-3 border-overlay/[0.07] hover:text-ink-1 hover:border-overlay/12 disabled:opacity-60">
          {busy ? <Loader2 size={11} className="animate-spin" /> : <Sparkles size={11} aria-hidden="true" />}<span>{busy ? 'L\'IA écrit…' : 'IA'}</span>
        </button>
        {open && (
          <div role="menu" className="absolute bottom-full mb-1 left-0 z-20 w-56 bg-surface-elevated border border-overlay/10 rounded-xl shadow-lg overflow-hidden py-0.5">
            {choices.map(([task, label, off]) => (
              <button key={task} type="button" role="menuitem" disabled={off} onClick={() => run(task)}
                className="block w-full text-left px-3 py-2 text-xs text-ink-2 hover:bg-overlay/4 hover:text-ink-1 disabled:opacity-40">{label}</button>
            ))}
          </div>
        )}
      </div>
      {before !== null && (
        <span className="text-[10px] text-amber-400 font-medium inline-flex flex-wrap gap-1">
          <span>Écrit par l'IA : relis avant d'envoyer</span>
          <button type="button" onClick={() => { setText(() => before); setBefore(null); }} className="underline hover:text-amber-300">Revenir à mon texte</button>
        </span>
      )}
    </>
  );
}

// Column of the ticket: summary, for the staff only
export function AiSummary({ ai, ticketId, panelCard, onNote = null }) {
  const [r, setR] = useState(null);
  const [busy, setBusy] = useState(false);
  const current = useRef(ticketId);
  current.current = ticketId;
  useEffect(() => { setR(null); }, [ticketId]);
  const run = async () => {
    setBusy(true);
    try { const d = await ask(ticketId, { task: 'summary', lang: getLang() }); if (current.current === ticketId) setR(d); } catch (err) { errorOf(err); } finally { setBusy(false); }
  };
  const copy = () => navigator.clipboard.writeText(r.text).then(() => toast.success('Copié'), () => toast.error('Copie impossible'));
  const small = 'inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] border border-overlay/8 text-ink-2 hover:text-ink-1';
  return (
    <section aria-label="Résumé par l'IA" className={panelCard}>
      <h3 className="text-xs font-semibold text-ink-2 inline-flex items-center gap-1.5 mb-2"><Sparkles size={12} aria-hidden="true" />Résumé par l'IA</h3>
      <div role="status" className="space-y-2">
        {r && <p className="text-xs text-ink-1 whitespace-pre-wrap break-words" translate="no">{r.text}</p>}
        {r && r.left > 0 && <p className="text-[11px] text-amber-300">{`Ticket long : ${r.left} message(s) plus ancien(s) non lu(s)`}</p>}
        {r && <p className="text-[10px] text-ink-4">L'IA peut se tromper : vérifie dans les messages.</p>}
      </div>
      <div className="flex flex-wrap gap-1.5 mt-2">
        <button type="button" onClick={run} disabled={busy} title={`Les messages et les notes internes sont envoyés à ${ai.host}, sans les secrets ni les adresses`} className={`${small} disabled:opacity-60`}>
          {busy && <Loader2 size={11} className="animate-spin" />}<span>{busy ? 'L\'IA lit le ticket…' : r ? 'Recommencer' : 'Résumer le ticket'}</span>
        </button>
        {r && <button type="button" onClick={copy} className={small}><Copy size={11} aria-hidden="true" />Copier</button>}
        {r && onNote && <button type="button" onClick={() => onNote(r.text)} className={small}><StickyNote size={11} aria-hidden="true" />Mettre en note</button>}
      </div>
    </section>
  );
}

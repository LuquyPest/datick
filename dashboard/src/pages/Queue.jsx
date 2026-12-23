import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Keyboard, ListTodo, Loader2, PanelRight, UserPlus } from 'lucide-react';
import api from '../api';
import toast from 'react-hot-toast';
import { useSSE } from '../hooks/useSSE';
import { useAuth } from '../App';
import NextStep from '../components/NextStep';
import TicketReason from '../components/TicketReason';
import PlayButton from '../components/PlayButton';
import ShortcutsHelp from '../components/ShortcutsHelp';
import SplitList from '../components/TicketPreview';
import { useStages } from '../hooks/useStages';
import { isSingleKey, singleKeysOn } from '../utils/displayPrefs';
import { isTyping } from '../utils/typing';

// « Ma file » (utils/ticketQueue.js). v20: by what is expected: a deadline first, then the requesters who
// wait for an answer, then the rest; the ticket can be read beside the list
const STAGE_LABEL = { open: 'Ouvert', waiting: 'En attente', in_progress: 'En cours' }; // + custom statuses (Queue)
const GROUPS = [
  ['late', 'Délai dépassé ou proche', 'À traiter en premier : un délai est dépassé, ou va l\'être.'],
  ['reply', 'Attendent une réponse', 'Le demandeur a écrit en dernier, ou personne ne lui a encore répondu.'],
  ['rest', 'Rien d\'urgent', 'La réponse est attendue du demandeur, ou aucun délai n\'approche.'],
];
const groupOf = t => (GROUPS.some(([g]) => g === t.group) ? t.group : 'rest');

export default function Queue() {
  const stages = useStages();
  for (const st of stages) STAGE_LABEL[st.key] = st.label;
  const { user } = useAuth();
  const { state: from } = useLocation(); // back from « Traiter à la suite », or sent by the home page
  const [scope, setScope] = useState(['team', 'unassigned'].includes(from?.scope) ? from.scope : 'mine');
  const [myTeams, setMyTeams] = useState([]);
  useEffect(() => { api.get('/teams/mine').then(r => setMyTeams(Array.isArray(r.data) ? r.data : [])).catch(() => {}); }, []);
  const [data, setData] = useState(null);
  const [openId, setOpenId] = useState(null), [at, setAt] = useState(null), [help, setHelp] = useState(false);
  const canClaim = user?.role === 'fondateur' || user?.permissions?.includes('claim_ticket');

  const load = useCallback(() => {
    api.get('/tickets/queue', { params: { scope } }).then(r => setData(r.data)).catch(err => toast.error(err.response?.data?.error || 'Erreur chargement'));
  }, [scope]);
  useEffect(() => { setData(null); setOpenId(null); setAt(null); load(); }, [load]);

  // Live: refresh (debounced) when tickets or messages change
  const timer = useRef(null);
  const refresh = () => { clearTimeout(timer.current); timer.current = setTimeout(load, 800); };
  useEffect(() => () => clearTimeout(timer.current), []);
  useSSE({ ticket: refresh, note: refresh, new_ticket: refresh, assigned: refresh, resync: refresh });

  // In the order shown: « Traiter à la suite » and the keyboard follow it
  const groups = useMemo(() => GROUPS.map(([key, title, hint]) => ({ key, title, hint, tickets: (data?.tickets || []).filter(t => groupOf(t) === key) })).filter(g => g.tickets.length), [data]);
  const ids = useMemo(() => groups.flatMap(g => g.tickets.map(t => t.id)), [groups]);
  const peek = id => { setAt(id); setOpenId(cur => (cur === id ? null : id)); };

  useEffect(() => {
    const onKey = e => {
      if (isTyping() || e.ctrlKey || e.metaKey || e.altKey || (isSingleKey(e) && !singleKeysOn())) return;
      if (document.activeElement?.closest?.('[data-ticket-preview]')) return;
      const step = { j: 1, ArrowDown: 1, k: -1, ArrowUp: -1 }[e.key];
      if (step && ids.length) {
        e.preventDefault();
        const next = ids[at === null ? 0 : Math.max(0, Math.min(ids.length - 1, ids.indexOf(at) + step))];
        setAt(next); document.getElementById(`file-${next}`)?.focus();
        if (openId) setOpenId(next);
      } else if (e.key === 'p' && at) { e.preventDefault(); peek(at); }
      else if (e.key === '?') { e.preventDefault(); setHelp(true); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [ids, at, openId]);

  const claim = async t => {
    try { await api.post(`/tickets/${t.id}/assignees`, { user_id: user.id }); toast.success(`Ticket #${t.id} pris en charge`); load(); }
    catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
  };

  return (
    <SplitList openId={openId} onClose={() => setOpenId(null)}>
      {help && <ShortcutsHelp which="queue" onClose={() => setHelp(false)} />}
      <div className="p-4 sm:p-6 space-y-5 max-w-5xl">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h1 className="text-xl font-bold text-ink-1 flex items-center gap-2"><ListTodo size={20} aria-hidden="true" /> Ma file</h1>
          <div className="flex items-center gap-2">
            <button type="button" onClick={() => setHelp(true)} aria-label="Raccourcis clavier" title="Raccourcis clavier (?)" className="tap p-2 rounded-lg border border-overlay/8 text-ink-3 hover:text-ink-1"><Keyboard size={13} aria-hidden="true" /></button>
            <PlayButton disabled={!ids.length} load={async () => ids} back={{ path: '/queue', state: { scope } }}
              label={scope === 'mine' ? 'Mes tickets' : scope === 'team' ? 'Mes équipes' : 'Non attribués'} />
          </div>
        </div>
        <div className="flex flex-wrap gap-1 p-1 rounded-xl bg-surface-card border border-overlay/6 w-fit" role="group" aria-label="Quels tickets">
          {[['mine', 'Mes tickets'], ...(myTeams.length ? [['team', myTeams.length === 1 ? `Équipe ${myTeams[0].name}` : 'Mes équipes']] : []), ['unassigned', 'Non attribués']].map(([v, label]) => (
            <button key={v} type="button" aria-pressed={scope === v} onClick={() => setScope(v)}
              className={`px-3.5 py-2 rounded-lg text-sm font-medium ${scope === v ? 'bg-primary/15 text-primary-light' : 'text-ink-3 hover:text-ink-1'}`}>
              {label}{data && scope === v ? ` (${data.tickets.length})` : ''}
            </button>
          ))}
        </div>

        {!data ? (
          <div className="flex justify-center py-16"><Loader2 size={20} className="animate-spin text-ink-3" /></div>
        ) : data.tickets.length === 0 ? (
          <p className="py-16 text-center text-sm text-ink-3">{scope === 'mine' ? 'Aucun ticket ne t\'est attribué. 🎉' : scope === 'team' ? 'Aucun ticket ouvert dans tes équipes.' : 'Aucun ticket non attribué.'}</p>
        ) : groups.map(g => (
          <section key={g.key} aria-labelledby={`file-groupe-${g.key}`} data-group={g.key} className="space-y-2">
            <div>
              <h2 id={`file-groupe-${g.key}`} className="flex items-center gap-2 text-sm font-semibold text-ink-1"><span>{g.title}</span><span className="text-xs font-normal text-ink-3 tabular-nums">{g.tickets.length}</span></h2>
              <p className="text-xs text-ink-3">{g.hint}</p>
            </div>
            <ol className="rounded-2xl border border-overlay/6 bg-surface-card divide-y divide-overlay/5 overflow-hidden">
              {g.tickets.map(t => (
                <li key={t.id} className={`flex flex-wrap items-center gap-x-2 gap-y-1 pr-3 ${openId === t.id ? 'bg-primary/5' : 'hover:bg-overlay/2'}`}>
                  <Link id={`file-${t.id}`} to={`/tickets/${t.id}`} onFocus={() => setAt(t.id)} className="flex-1 min-w-[min(14rem,100%)] px-4 py-3 space-y-1 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary">
                    <span className="flex items-baseline gap-2"><span className="text-xs font-mono text-ink-3 tabular-nums">{`#${t.id}`}</span><span className="min-w-0 truncate text-sm font-semibold text-ink-1" translate={t.subject ? 'no' : undefined}>{t.subject || 'Sans sujet'}</span></span>
                    <span className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-ink-3">
                      <NextStep next={t.next} />
                      {t.reasons.filter(r => r.type !== 'member_waiting' || !t.next).map(r => <TicketReason key={r.type} r={r} />)}
                      <span translate="no">{t.owner_tag}</span><span>{STAGE_LABEL[t.stage] || 'Ouvert'}</span>
                    </span>
                  </Link>
                  {scope !== 'mine' && canClaim && !(t.assignees || []).length && (
                    <button type="button" onClick={() => claim(t)} aria-label={`Prendre le ticket #${t.id}`} className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold text-primary-light bg-primary/10 border border-primary/20 hover:bg-primary/20"><UserPlus size={11} aria-hidden="true" /> Prendre</button>
                  )}
                  <button type="button" onClick={() => peek(t.id)} aria-pressed={openId === t.id} aria-label={`Aperçu du ticket #${t.id}`} title="Aperçu à côté de la liste (p)" className={`tap p-2 rounded-lg hover:bg-overlay/6 hover:text-primary-light ${openId === t.id ? 'text-primary-light' : 'text-ink-3'}`}><PanelRight size={14} aria-hidden="true" /></button>
                </li>
              ))}
            </ol>
          </section>
        ))}
      </div>
    </SplitList>
  );
}

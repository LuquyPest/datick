import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Loader2, Search as SearchIcon } from 'lucide-react';
import api from '../api';
import CorrectedNotice from '../components/CorrectedNotice';
import Pagination from '../components/Pagination';
import Hit from '../components/search/Hit';
import Recent from '../components/search/Recent';
import { countOf, searchable, SEARCH_TYPES } from '../utils/searchTypes';

// v21.1: one search in everything the person may read (GET /api/search/results, the engine of the palette),
// by type with their numbers. What is typed, the type, the filters and the page are in the address: it can
// be sent, and « back » returns to it. From the field, the arrows go through the results.
const PAGE = 20;
const REST = Object.keys(SEARCH_TYPES).filter(t => t !== 'messages').join();
const FILTERS = [ // address, request, label, choices
  ['statut', 'status', 'Statut', [['', 'Tous les statuts'], ['open', 'Ouverts'], ['closed', 'Fermés']]],
  ['periode', 'days', 'Période', [['', 'Toutes les dates'], ['7', '7 derniers jours'], ['30', '30 derniers jours'], ['90', '90 derniers jours'], ['365', '12 derniers mois']]],
  ['equipe', 'team', 'Équipe', null],
  ['priorite', 'priority', 'Priorité', [['', 'Toutes les priorités'], ['urgent', 'Urgent'], ['normal', 'Normal'], ['low', 'Faible']]],
  ['auteur', 'source', 'Écrit par', [['', 'Tous les messages'], ['member', 'Le demandeur'], ['staff', 'L\'équipe'], ['notes', 'Notes internes']]],
];
const OF_TICKETS = ['tickets', 'messages'];
const SELECT = 'max-w-full rounded-lg border border-overlay/8 bg-surface px-2.5 py-1.5 text-xs text-ink-1';

export default function Search() {
  const [params, setParams] = useSearchParams();
  const q = (params.get('q') || '').trim(), asked = params.get('type'), type = Object.hasOwn(SEARCH_TYPES, asked || '') ? asked : '';
  const page = Math.max(1, parseInt(params.get('page')) || 1);
  const [typed, setTyped] = useState(params.get('q') || '');
  const [all, setAll] = useState(null), [one, setOne] = useState(null), [searching, setBusy] = useState(false), [reading, setReading] = useState(false), [error, setError] = useState('');
  const [recent, setRecent] = useState([]), [teams, setTeams] = useState([]);
  const input = useRef(null), zone = useRef(null), sent = useRef(q), turn = useRef(0), pageTurn = useRef(0), timer = useRef(null);

  const put = useCallback((change, replace = true) => setParams(p => {
    const n = new URLSearchParams(p);
    for (const [k, v] of Object.entries({ page: '', ...change })) { if (v) n.set(k, v); else n.delete(k); }
    return n;
  }, { replace }), [setParams]);
  const search = useCallback(text => { clearTimeout(timer.current); sent.current = text.trim(); put({ q: text.trim() }); }, [put]);
  const typing = text => { setTyped(text); clearTimeout(timer.current); timer.current = setTimeout(() => search(text), 250); };
  // « back », a link: the field follows the address, never what is being typed
  useEffect(() => { if (q !== sent.current) { sent.current = q; setTyped(q); } }, [q]);
  useEffect(() => () => clearTimeout(timer.current), []);

  const keep = data => setRecent(Array.isArray(data) ? data : []);
  useEffect(() => { api.get('/search/recent').then(r => keep(r.data)).catch(() => {}); api.get('/teams').then(r => setTeams(Array.isArray(r.data) ? r.data : [])).catch(() => {}); }, []);
  const remember = () => { if (q.length >= 2) api.post('/search/recent', { q }).then(r => keep(r.data)).catch(() => {}); };
  const forget = text => api.delete('/search/recent', { data: text === null ? {} : { q: text } }).then(r => { keep(r.data); input.current?.focus(); }).catch(() => {});

  // What is shown stays until the answer to the last question asked. The messages, longer to read in a big
  // space, have a request of their own: the rest does not wait for them. Nothing anywhere: once more, forgiving
  // a typing mistake
  const filters = FILTERS.map(([k]) => params.get(k) || '').join('|'), key = `${q}|${filters}`;
  const ask = useCallback(async (text, given, more) => {
    const values = given.split('|');
    const { data } = await api.get('/search/results', { params: { q: text, ...Object.fromEntries(FILTERS.map(([, name], i) => [name, values[i] || undefined])), ...more } });
    return { terms: [], ...data, groups: Array.isArray(data?.groups) ? data.groups : [] };
  }, []);
  useEffect(() => {
    const n = ++turn.current, now = () => n === turn.current;
    setError('');
    if (!searchable(q)) { setAll(null); setOne(null); setBusy(false); return; }
    setBusy(true);
    let rest = null, messages = null;
    const show = () => { if (now() && rest) setAll({ key, q, used: q, terms: rest.terms, waiting: !messages, groups: [...rest.groups.filter(g => g.type === 'tickets'), ...(messages || []), ...rest.groups.filter(g => g.type !== 'tickets')] }); };
    Promise.all([
      ask(q, filters, { types: REST, exact: 1 }).then(d => { rest = { ...d, groups: d.groups.filter(g => g.type !== 'messages') }; show(); }),
      ask(q, filters, { types: 'messages', exact: 1 }).then(d => { messages = d.groups.filter(g => g.type === 'messages'); }, () => { messages = [{ type: 'messages', total: 0, items: [], failed: true }]; }).then(show),
    ]).then(async () => {
      if (!now() || q.length < 4 || [...rest.groups, ...messages].some(g => g.total || g.broad || g.failed)) return;
      const again = await ask(q, filters, {});
      if (now() && again.corrected) setAll({ ...again, key, q, used: again.corrected });
    }).catch(err => { if (now()) setError(err.response?.data?.error || 'Recherche impossible'); }).finally(() => { if (now()) setBusy(false); });
  }, [q, filters, key, ask]);
  // The page of the type chosen
  const used = all?.key === key ? all.used : null;
  useEffect(() => {
    const n = ++pageTurn.current;
    if (!type || !used) return;
    setReading(true);
    ask(used, filters, { type, page, exact: 1 }).then(d => { if (n === pageTurn.current) setOne({ key, type, page, group: d.groups.find(g => g.type === type) || null }); })
      .catch(err => { if (n === pageTurn.current) setError(err.response?.data?.error || 'Recherche impossible'); }).finally(() => { if (n === pageTurn.current) setReading(false); });
  }, [used, filters, key, type, page, ask]);

  // ↓ and ↑ go through the results, from the field and back to it
  const move = e => {
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key) || e.target.tagName === 'SELECT') return;
    const hits = [...(zone.current?.querySelectorAll('[data-hit]') || [])], at = hits.indexOf(document.activeElement), inField = e.target === input.current;
    if (at < 0 && !(inField && e.key === 'ArrowDown')) return;
    e.preventDefault();
    const to = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: hits.length - 1 }[e.key];
    if (to < 0) input.current?.focus(); else hits[Math.min(to, hits.length - 1)]?.focus();
  };

  const busy = searching || (!!type && reading);
  const groups = all?.groups || [], sum = groups.reduce((n, g) => n + g.total, 0), more = groups.some(g => g.capped), terms = all?.terms || [];
  const shown = type ? groups.filter(g => g.type === type).map(g => (one?.key === all.key && one.type === type && one.group ? one.group : g)) : groups.filter(g => g.total || g.broad || g.failed);
  const onTickets = groups.some(g => OF_TICKETS.includes(g.type)) && (!type || OF_TICKETS.includes(type)), filtered = filters.replaceAll('|', '') !== '';
  const total = type ? groups.find(g => g.type === type)?.total || 0 : sum;

  return (
    <div className="p-4 sm:p-6 space-y-4 max-w-4xl" onKeyDown={move} ref={zone}>
      <h1 className="text-xl font-bold text-ink-1">Recherche</h1>
      <form role="search" onSubmit={e => { e.preventDefault(); search(typed); if (typed.trim().length >= 2) api.post('/search/recent', { q: typed.trim() }).then(r => keep(r.data)).catch(() => {}); }}>
        <div className="relative">
          <SearchIcon size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-4 pointer-events-none" aria-hidden="true" />
          <input ref={input} type="search" value={typed} onChange={e => typing(e.target.value)} autoFocus maxLength={100} autoComplete="off"
            aria-label="Rechercher partout" placeholder="Ticket, message, contact, article…" aria-describedby="aide-recherche"
            className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-surface-card border border-overlay/8 text-sm text-ink-1 placeholder-ink-4 outline-hidden focus:border-primary/50 transition-colors" />
        </div>
        <p id="aide-recherche" className="mt-1.5 text-[11px] text-ink-3">#42 pour un numéro de ticket, ↓ et ↑ pour parcourir les résultats.</p>
      </form>

      {!searchable(q) ? (typed.trim() ? <p className="py-10 text-center text-sm text-ink-3">Saisis au moins 2 caractères</p> : <Recent list={recent} onPick={text => { setTyped(text); search(text); input.current?.focus(); }} onForget={forget} />) : (
        <>
          {groups.length > 0 && (
            <div role="group" aria-label="Type de résultat" className="flex flex-wrap gap-1.5">
              {[{ type: '', total: sum, capped: more }, ...groups].map(g => (
                <button key={g.type} type="button" aria-pressed={type === g.type} onClick={() => put({ type: g.type }, false)}
                  className={`flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium ${type === g.type ? 'bg-primary/15 border-primary/40 text-ink-1' : 'bg-surface border-overlay/8 text-ink-2 hover:text-ink-1'}`}>
                  <span>{g.type ? SEARCH_TYPES[g.type].label : 'Tout'}</span><span className="tabular-nums text-ink-3">{g.broad || g.failed ? '…' : countOf(g)}</span>
                </button>
              ))}
              {all.waiting && <span className="self-center text-xs text-ink-3">Lecture des messages…</span>}
            </div>
          )}
          {onTickets && (
            <div role="group" aria-label="Filtres des tickets et des messages" className="flex flex-wrap items-center gap-2">
              {!type && <span className="text-xs text-ink-3">Tickets et messages :</span>}
              {FILTERS.filter(([k]) => (k !== 'auteur' || type !== 'tickets') && (k !== 'equipe' || teams.length > 0)).map(([k, , label, choices]) => (
                <select key={k} aria-label={label} value={params.get(k) || ''} onChange={e => put({ [k]: e.target.value })} className={SELECT}>
                  {(choices || [['', 'Toutes les équipes'], ...teams.map(t => [String(t.id), t.name])]).map(([v, l]) => <option key={v} value={v} translate={choices || !v ? undefined : 'no'}>{l}</option>)}
                </select>
              ))}
              {filtered && <button type="button" onClick={() => put(Object.fromEntries(FILTERS.map(([k]) => [k, ''])))} className="text-xs text-primary-light hover:underline">Retirer les filtres</button>}
            </div>
          )}
          <p role="status" className="flex items-center gap-2 text-xs text-ink-3">{busy && <Loader2 size={12} className="animate-spin" aria-hidden="true" />}{all && !error && <span>{`${total}${(type ? groups.find(g => g.type === type)?.capped : more) ? '+' : ''} résultat(s)`}</span>}</p>
          {all?.corrected && <CorrectedNotice typed={all.q} used={all.corrected} />}
          {error && <p role="alert" className="text-sm text-red-400">{error}</p>}
          <div aria-busy={busy} className={`space-y-4 ${busy ? 'opacity-70' : ''}`}>
            {shown.map(g => {
              const T = SEARCH_TYPES[g.type];
              return (
                <section key={g.type} aria-labelledby={`type-${g.type}`} data-results={g.type} className="rounded-2xl border border-overlay/6 bg-surface-card p-2">
                  <h2 id={`type-${g.type}`} className="px-3 pt-1.5 pb-1 text-sm font-semibold text-ink-1">{T.label}</h2>
                  {g.failed ? <p className="px-3 py-2 text-sm text-ink-2">Indisponible pour l'instant.</p> : g.broad ? <p className="px-3 py-2 text-sm text-ink-2">Trop de résultats pour les parcourir : ajoute un mot plus précis ou un filtre.</p>
                    : <ul>{g.items.map(x => <Hit key={x.id} type={g.type} x={x} terms={terms} onOpen={remember} />)}</ul>}
                  {!type && g.total > g.items.length && <p className="px-3 pt-1 pb-1.5 text-xs"><button type="button" data-hit onClick={() => { put({ type: g.type }, false); input.current?.focus(); }} className="text-primary-light hover:underline">{`Voir les ${countOf(g)} résultats`}</button></p>}
                </section>
              );
            })}
            {all && !busy && !error && (type ? !shown.some(g => g.total || g.broad || g.failed) : !shown.length) && <p className="py-10 text-center text-sm text-ink-3">{filtered ? 'Aucun résultat avec ces filtres.' : 'Aucun résultat'}</p>}
            {type && one?.key === key && one.type === type && one.group && <Pagination page={page} pages={Math.min(500, Math.ceil(one.group.total / PAGE))} onChange={n => put({ page: n > 1 ? String(n) : '' }, false)} />}
          </div>
        </>
      )}
    </div>
  );
}

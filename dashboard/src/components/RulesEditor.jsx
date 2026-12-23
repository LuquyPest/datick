import React, { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { AlertTriangle, ArrowDown, ArrowUp, Loader2, Plus, Search, Workflow } from 'lucide-react';
import api from '../api';
import toast from 'react-hot-toast';
import { fmtDate } from '../utils/format';
import useRuleContext from '../hooks/useRuleContext';
import FilterChips from './FilterChips';
import { PRIMARY, SECONDARY } from './RecordPage';
import RulePhrase from './rules/RulePhrase';
import Switch from './Switch';

// Réglages → Règles (v5.2, utils/ruleEngine.js). v16: the list, in the order they are applied — each
// one as a sentence, with its state, its last run, its runs and its failures. A rule is written on
// its own page (pages/RulePage.jsx).
const STATES = [{ value: 'on', label: 'Active' }, { value: 'off', label: 'Inactive' }, { value: 'draft', label: 'Avec un brouillon' }, { value: 'failed', label: 'En échec' }];
const IS = { on: r => r.active, off: r => !r.active, draft: r => !!r.draft, failed: r => r.failures > 0 };
const plain = s => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const TAG = 'px-2 py-0.5 rounded-full text-[11px] font-medium';

export default function RulesEditor() {
  const [list, setList] = useState(null);
  const [busy, setBusy] = useState(false);
  const [params, setParams] = useSearchParams();
  const ctx = useRuleContext();
  useEffect(() => { api.get('/rules').then(r => setList(r.data)).catch(() => setList(false)); }, []);
  if (list === null) return <Loader2 size={16} className="animate-spin text-ink-4" />;
  if (list === false) return <p className="text-xs text-ink-4">Réservé aux fondateurs et à la permission « Gérer les règles automatiques ».</p>;
  const run = async (fn, ok) => {
    setBusy(true);
    try { const r = await fn(); setList(l => ({ ...l, ...r.data })); toast.success(ok); } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
    setBusy(false);
  };
  const rules = list.rules || [];
  const q = params.get('q') || '', state = params.get('etat') || '';
  const setParam = (k, v) => setParams(p => { const n = new URLSearchParams(p); if (v) n.set(k, v); else n.delete(k); return n; }, { replace: true });
  const shown = rules.filter(r => (!state || IS[state]?.(r)) && plain(r.name).includes(plain(q).trim()));
  const move = (i, d) => { const ids = rules.map(r => r.id), j = i + d; [ids[i], ids[j]] = [ids[j], ids[i]]; run(() => api.put('/rules/order', { ids }), 'Ordre enregistré'); };
  // Moved among all the rules: not while some are hidden
  const sortable = rules.length > 1 && shown.length === rules.length;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start gap-3">
        <p className="flex-1 min-w-60 text-sm text-ink-3">Quand quelque chose arrive à un ticket, si ses conditions sont remplies, la règle agit. Les règles passent dans l'ordre de la liste ; chacune est notée au journal du ticket.</p>
        <Link to="/reglages/modeles" className={SECONDARY}>Partir d'un modèle</Link>
        <Link to="/reglages/regles/nouvelle" className={PRIMARY}><Plus size={13} aria-hidden="true" />Nouvelle règle</Link>
      </div>
      {!rules.length ? (
        <div className="rounded-2xl border border-dashed border-overlay/12 px-6 py-12 text-center text-sm text-ink-3 space-y-2">
          <Workflow size={22} className="mx-auto text-ink-4" aria-hidden="true" />
          <p>Aucune règle pour l'instant. Exemple : quand un ticket est ouvert, si le demandeur est « @client-vip.fr », alors la priorité devient urgente.</p>
        </div>
      ) : (<>
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-full sm:w-72">
            <Search size={13} aria-hidden="true" className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-4 pointer-events-none" />
            <input value={q} onChange={e => setParam('q', e.target.value)} placeholder="Chercher une règle" aria-label="Chercher une règle" className="w-full bg-surface border border-overlay/8 text-ink-1 placeholder-ink-4 rounded-lg pl-8 pr-3 py-1.5 text-xs focus:outline-hidden focus:border-primary" />
          </div>
          <FilterChips filters={[{ id: 'etat', label: 'État', options: STATES, value: state, onChange: v => setParam('etat', v), clear: () => setParam('etat', '') }]} />
          <span role="status" className="ml-auto text-xs text-ink-3 tabular-nums">{`${shown.length} sur ${rules.length}`}</span>
        </div>
        {!shown.length && <p className="rounded-2xl border border-overlay/6 bg-surface-card px-6 py-10 text-center text-sm text-ink-3">Rien ne correspond.</p>}
        <ol aria-label="Règles, dans l'ordre où elles s'appliquent" className="space-y-2">
          {shown.map(r => {
            const i = rules.indexOf(r);
            return (
              <li key={r.id} className="flex items-start gap-3 rounded-2xl border border-overlay/6 bg-surface-card p-3 sm:p-4 hover:border-overlay/15">
                <div className="shrink-0 flex flex-col items-center w-6">
                  {sortable && i > 0 && <button type="button" disabled={busy} onClick={() => move(i, -1)} aria-label={`Monter « ${r.name} »`} className="p-1.5 rounded text-ink-3 hover:text-ink-1 hover:bg-overlay/6"><ArrowUp size={12} aria-hidden="true" /></button>}
                  <span className="text-xs font-semibold text-ink-3 tabular-nums py-1">{i + 1}</span>
                  {sortable && i < rules.length - 1 && <button type="button" disabled={busy} onClick={() => move(i, 1)} aria-label={`Descendre « ${r.name} »`} className="p-1.5 rounded text-ink-3 hover:text-ink-1 hover:bg-overlay/6"><ArrowDown size={12} aria-hidden="true" /></button>}
                </div>
                <div className="flex-1 min-w-0 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link to={`/reglages/regles/${r.id}`} translate="no" className="text-sm font-semibold text-ink-1 hover:text-primary-light hover:underline wrap-anywhere">{r.name}</Link>
                    {r.draft && <span className={`${TAG} bg-amber-500/10 text-amber-400`}>Brouillon à publier</span>}
                    {r.stop && <span className={`${TAG} bg-overlay/6 text-ink-3`}>S'arrête ici</span>}
                  </div>
                  <RulePhrase rule={r} ctx={ctx} className="text-xs leading-relaxed line-clamp-3" />
                  <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-ink-3">
                    {r.stats?.runs ? <><span>{`${r.stats.runs} exécution(s)`}</span><span><span>Dernier passage :</span> <time>{fmtDate(r.stats.lastRunAt)}</time></span></> : <span>Pas encore appliquée</span>}
                    {r.running > 0 && <span>{`En cours sur ${r.running} ticket(s)`}</span>}
                    {r.failures > 0 && <span className="inline-flex items-center gap-1 text-red-400"><AlertTriangle size={11} aria-hidden="true" /><span>{`${r.failures} échec(s)`}</span></span>}
                  </p>
                </div>
                <div className="shrink-0 flex flex-col items-end gap-1">
                  <Switch checked={r.active} onChange={active => run(() => api.patch(`/rules/${r.id}`, { active }), active ? 'Règle activée' : 'Règle désactivée')} aria-label={`Activer « ${r.name} »`} />
                  <span className="text-[11px] text-ink-3">{r.active ? 'Active' : 'Inactive'}</span>
                </div>
              </li>
            );
          })}
        </ol>
      </>)}
      {list.simple > 0 && <p className="text-xs text-ink-3">{`Plus ${list.simple} règle(s) simple(s) par sujet ou mots-clés (Réglages → Sujets et priorités), appliquées à l'ouverture avant celles-ci.`}</p>}
      <p className="text-xs text-ink-4">Une modification faite par une règle ne relance pas les règles ; 50 actions au plus par événement.</p>
    </div>
  );
}

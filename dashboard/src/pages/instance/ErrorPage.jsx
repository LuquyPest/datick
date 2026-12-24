import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Bug, CheckCircle2, Copy, Loader2, RotateCcw, Trash2 } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../api';
import RecordPage, { PRIMARY, Property, SECONDARY } from '../../components/RecordPage';
import { fmtDate } from '../../utils/format';
import { StateTag } from './Errors';

const CARD = 'rounded-2xl border border-overlay/6 bg-surface-card';

function Entries({ g, onDelete }) {
  const [open, setOpen] = useState(g.entries[0]?.id ?? null);
  return (
    <>
      <ul className="space-y-2">
        {g.entries.map(e => (
          <li key={e.id} className={CARD}>
            <div className="flex items-center gap-2 pr-3">
              <button type="button" onClick={() => setOpen(o => (o === e.id ? null : e.id))} aria-expanded={open === e.id} className="flex-1 min-w-0 px-4 py-3 text-left rounded-2xl hover:bg-overlay/3">
                <span className="block text-sm text-ink-1 wrap-anywhere" translate="no">{e.message}</span>
                <span className="block text-xs text-ink-3"><time>{fmtDate(e.created_at, { dateStyle: 'short', timeStyle: 'medium' })}</time>{' · '}{e.guild_id ? <span translate="no">{e.guild_name || e.guild_id}</span> : <span>global</span>}</span>
              </button>
              <button type="button" onClick={() => onDelete(e)} title="Supprimer" aria-label={`Supprimer l'occurrence du ${fmtDate(e.created_at)}`} className="tap p-1.5 rounded-md text-ink-4 hover:text-red-400 hover:bg-red-400/10"><Trash2 size={14} /></button>
            </div>
            {open === e.id && (
              <div className="px-4 pb-4 space-y-2">
                <pre tabIndex={0} role="region" aria-label="Trace" translate="no" className="p-3 max-h-96 overflow-auto rounded-lg bg-surface border border-overlay/6 text-xs text-ink-2 whitespace-pre-wrap break-all">{e.stack || 'Pas de trace disponible'}</pre>
                {e.stack && <button type="button" onClick={() => navigator.clipboard?.writeText(`${e.message}\n${e.stack}`).then(() => toast.success('Copié'))} className={SECONDARY}><Copy size={12} aria-hidden="true" />Copier la trace</button>}
              </div>
            )}
          </li>
        ))}
      </ul>
      {g.total > g.entries.length && <p className="text-xs text-ink-3">{`Les ${g.entries.length} plus récentes sont affichées.`}</p>}
    </>
  );
}

// Instance → Erreurs → one error (v21.5, utils/errorGroups.js): since when, how often, where, and whether it
// is dealt with
export default function ErrorPage() {
  const { id } = useParams(), navigate = useNavigate();
  const [g, setG] = useState(null), [note, setNote] = useState(''), [busy, setBusy] = useState(false);
  const load = useCallback(() => api.get(`/instance/error-groups/${id}`).then(r => { setG(r.data); setNote(r.data.note); return r.data; }).catch(err => { setG({ error: err.response?.data?.error || 'Indisponible.' }); return null; }), [id]);
  useEffect(() => { setG(null); load(); }, [load]);
  if (!g) return <div className="p-6"><Loader2 size={18} className="animate-spin text-ink-4" /></div>;
  if (g.error) return <div className="p-6 space-y-3"><p role="alert" className="text-sm text-ink-2">{g.error}</p><Link to="/instance/errors" className="text-sm text-primary-light underline">Retour aux erreurs</Link></div>;
  const mark = async handled => {
    setBusy(true);
    try {
      const { data } = await api.post(`/instance/error-groups/${id}/handled`, { handled, note, lastId: g.lastId });
      setG(data);
      if (handled && data.state !== 'handled') toast('Une occurrence vient d\'arriver : l\'erreur reste à traiter.');
      else toast.success(handled ? 'Erreur traitée : elle se rouvrira si elle revient' : 'Erreur rouverte');
    } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
    setBusy(false);
  };
  const remove = async e => {
    try { await api.delete(`/instance/error-logs/${e.id}`); } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); return; }
    if (g.total <= 1) navigate('/instance/errors', { replace: true }); else load();
  };
  const on = g.state === 'handled', max = Math.max(1, ...g.days.map(d => d.n)), per = Array.from({ length: 30 }, (_, i) => ({ ago: 29 - i, n: g.days.find(d => d.ago === 29 - i)?.n || 0 }));
  const banner = (
    <div className="space-y-4">
      <section className={`${CARD} p-4 space-y-3`} aria-labelledby="suivi">
        <div className="flex flex-wrap items-center gap-2"><h2 id="suivi" className="text-sm font-semibold text-ink-1">Suivi</h2><StateTag state={g.state} /></div>
        <p className="text-xs text-ink-3">{on ? 'Elle se rouvrira d\'elle-même à la prochaine occurrence.' : g.state === 'back' ? 'Elle avait été traitée, puis elle est revenue.' : 'Une fois la cause corrigée, marque-la comme traitée : ses occurrences restent au journal.'}</p>
        {g.handledAt && <p className="text-xs text-ink-3"><span>{`Traitée le ${fmtDate(g.handledAt)}`}</span>{g.handledBy && <> · <span translate="no">{g.handledBy}</span></>}{g.note && <> · <span translate="no" className="wrap-anywhere">{g.note}</span></>}</p>}
        {!on && <label className="block text-xs text-ink-3">Note (facultatif)<input value={note} onChange={e => setNote(e.target.value)} maxLength={300} placeholder="Ce qui a été fait" className="mt-1 w-full bg-surface border border-overlay/8 rounded-lg px-3 py-2 text-sm text-ink-1" /></label>}
        <button type="button" disabled={busy} onClick={() => mark(!on)} className={on ? SECONDARY : PRIMARY}>{on ? <><RotateCcw size={13} aria-hidden="true" />Rouvrir</> : <><CheckCircle2 size={13} aria-hidden="true" />Marquer comme traitée</>}</button>
      </section>
      <section className={`${CARD} p-4`} aria-labelledby="rythme">
        <h2 id="rythme" className="text-sm font-semibold text-ink-1">Sur 30 jours</h2>
        <div role="img" aria-label={`${g.days.reduce((n, d) => n + d.n, 0)} occurrence(s) en 30 jours, ${g.days.find(d => d.ago === 0)?.n || 0} dans les dernières 24 heures`} className="mt-3 flex items-end gap-0.5 h-16">
          {per.map(d => <span key={d.ago} title={`${fmtDate(Date.now() - d.ago * 864e5, { day: '2-digit', month: '2-digit' })} : ${d.n}`} className={`flex-1 rounded-t-sm ${d.n ? 'bg-(--viz-2)' : 'bg-overlay/8'}`} style={{ height: d.n ? `${Math.max(8, d.n / max * 100)}%` : 2 }} />)}
        </div>
      </section>
    </div>
  );
  return (
    <RecordPage list="/instance/errors" listLabel="Erreurs" icon={Bug} title={g.message.slice(0, 200)} maxTitle={200} badge={<StateTag state={g.state} />} banner={banner} actions={null}
      tabs={[
        { id: 'occurrences', label: 'Occurrences', count: g.total, content: <Entries key={g.lastId} g={g} onDelete={remove} /> },
        { id: 'espaces', label: 'Espaces touchés', count: g.spaces.filter(s => s.id).length, content: (
          <ul className={`${CARD} divide-y divide-overlay/5`}>
            {g.spaces.map(s => <li key={s.id || 'global'} className="flex items-center justify-between gap-3 px-4 py-3 text-sm">{s.id ? <Link to={`/instance/guilds/${s.id}`} className="text-ink-1 hover:text-primary-light wrap-anywhere" translate="no">{s.name}</Link> : <span className="text-ink-2">Global (sans espace)</span>}<span className="tabular-nums text-ink-3">{`${s.n} fois`}</span></li>)}
          </ul>
        ) },
      ]}
      side={<>
        <Property label="Première fois">{fmtDate(g.firstAt)}</Property>
        <Property label="Dernière fois">{fmtDate(g.lastAt)}</Property>
        <Property label="Occurrences">{String(g.total)}</Property>
        <Property label="Dont 24 heures">{String(g.day)}</Property>
        <Property label="Source"><code translate="no" className="wrap-anywhere">{g.context}</code></Property>
      </>} />
  );
}

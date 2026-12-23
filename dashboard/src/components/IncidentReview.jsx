import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ClipboardCheck, Plus, Trash2 } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../api';
import { fmtDate, fmtDay, fmtDuration } from '../utils/format';

// Review after an incident (v14.8, utils/incidentReviews.js): what happened, why, what is done about it
const FIELD = 'w-full bg-surface border border-overlay/8 text-ink-1 placeholder-ink-4 rounded-lg px-3 py-2 text-xs focus:outline-hidden focus:border-primary';
const BTN = 'px-3 py-2 rounded-lg border border-overlay/8 text-xs text-ink-2 hover:text-ink-1 disabled:opacity-50 inline-flex items-center gap-1.5';
const TEXTS = [['summary', 'Ce qui s\'est passé'], ['impact', 'Qui a été touché, et comment'], ['cause', 'La cause'], ['good', 'Ce qui a bien marché'], ['bad', 'Ce qui a manqué']];
const fail = err => toast.error(err.response?.data?.error || 'Erreur');
const span = m => (m == null ? '—' : m === 0 ? '< 1 min' : fmtDuration(m * 60));

function Figures({ f }) {
  return (
    <dl className="grid grid-cols-2 sm:grid-cols-3 gap-2">
      {[['Durée', span(f.duration)], ['Cause identifiée après', span(f.identified)], ['Première mise à jour après', span(f.firstUpdate)], ['Mises à jour', f.updates], ['Tickets', f.tickets], ['Demandeurs touchés', f.members]].map(([l, v]) => (
        <div key={l} className="rounded-lg bg-overlay/3 px-3 py-2"><dt className="text-[11px] text-ink-3">{l}</dt><dd className="text-sm font-semibold text-ink-1 tabular-nums">{v}</dd></div>
      ))}
    </dl>
  );
}

function Actions({ inc, d, canManage, staff, act }) {
  const [a, setA] = useState({ title: '', ownerId: '', dueOn: '' });
  const url = `/incidents/${inc.id}/actions`;
  if (!d.actions.length && !canManage) return null;
  return (
    <div className="space-y-2">
      <h3 className="text-xs font-semibold text-ink-2">Pour que ça n'arrive plus</h3>
      <ul className="space-y-1">
        {d.actions.map(x => (
          <li key={x.id} className="flex items-start gap-2 text-xs min-h-7">
            <label className="flex-1 min-w-0 flex items-start gap-2">
              <input type="checkbox" checked={!!x.doneAt} disabled={!canManage} onChange={e => act(api.patch(`${url}/${x.id}`, { done: e.target.checked }))} className="accent-primary mt-0.5" />
              <span className="min-w-0"><span className={x.doneAt ? 'line-through text-ink-3' : 'text-ink-1'} translate="no">{x.title}</span>
                {(x.ownerTag || x.dueOn) && <span className="block text-[11px] text-ink-3">{x.ownerTag && <span translate="no">{x.ownerTag}</span>}{x.dueOn && <span className={x.late ? 'text-red-400' : ''}>{`${x.ownerTag ? ' · ' : ''}${x.late ? 'en retard, prévue le' : 'pour le'} ${fmtDay(x.dueOn)}`}</span>}</span>}</span>
            </label>
            {canManage && <button type="button" onClick={() => act(api.delete(`${url}/${x.id}`))} aria-label={`Supprimer l'action « ${x.title} »`} className="p-1.5 text-ink-3 hover:text-red-400"><Trash2 size={12} /></button>}
          </li>
        ))}
      </ul>
      {canManage && (
        <div className="flex flex-wrap items-center gap-2">
          <input value={a.title} onChange={e => setA(x => ({ ...x, title: e.target.value }))} maxLength={200} placeholder="Ce qu'il faut faire" aria-label="Nouvelle action" className={`${FIELD} flex-1 min-w-48 w-auto!`} />
          <select value={a.ownerId} onChange={e => setA(x => ({ ...x, ownerId: e.target.value }))} aria-label="Personne chargée de l'action" className={`${FIELD} w-40!`}><option value="">Personne : aucune</option>{staff.map(s => <option key={s.user_id} value={s.user_id}>{s.username}</option>)}</select>
          <input type="date" value={a.dueOn} onChange={e => setA(x => ({ ...x, dueOn: e.target.value }))} aria-label="Échéance de l'action" className={`${FIELD} w-36!`} />
          <button type="button" disabled={!a.title.trim()} onClick={() => act(api.post(url, { ...a, ownerId: a.ownerId || null, dueOn: a.dueOn || null })).then(ok => ok && setA({ title: '', ownerId: '', dueOn: '' }))} className={BTN}><Plus size={12} /> Ajouter l'action</button>
        </div>
      )}
    </div>
  );
}

export default function IncidentReview({ inc, canManage, onChange }) {
  const [d, setD] = useState(null);
  const [f, setF] = useState(null); // the texts being written
  const [staff, setStaff] = useState([]);
  const [problems, setProblems] = useState([]);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    api.get(`/incidents/${inc.id}/review`).then(r => setD(r.data)).catch(() => setD(false));
    if (!canManage) return;
    api.get('/tickets/staff').then(r => setStaff(Array.isArray(r.data) ? r.data : [])).catch(() => {});
    api.get('/problems').then(r => setProblems(r.data.problems || [])).catch(() => {}); // off in this space: nothing to link
  }, [inc.id, canManage]);
  if (d === null) return <div className="h-16 rounded-xl bg-overlay/2.5 animate-pulse" />;
  if (!d) return null;
  const act = async (call, ok) => { setBusy(true); try { setD((await call).data); onChange?.(); if (ok) toast.success(ok); return true; } catch (err) { fail(err); return false; } finally { setBusy(false); } };
  const start = () => setF({ ...Object.fromEntries(TEXTS.map(([k]) => [k, d[k] || ''])), problemId: d.problem?.id || '' });
  const save = published => act(api.put(`/incidents/${inc.id}/review`, { ...f, problemId: f.problemId || null, published }), published ? 'Revue publiée' : 'Brouillon enregistré').then(ok => ok && setF(null));
  const written = TEXTS.some(([k]) => d[k]);
  return (
    <section aria-label="Revue de l'incident" className="space-y-3">
      <h2 className="text-xs font-semibold text-ink-2 flex flex-wrap items-center gap-1.5"><ClipboardCheck size={12} aria-hidden="true" /> Revue de l'incident
        {written && <span className={`px-1.5 py-0.5 rounded-md text-[11px] ${d.published ? 'bg-emerald-500/10 text-emerald-400' : 'bg-overlay/5 text-ink-3'}`}>{d.published ? 'Publiée' : 'Brouillon'}</span>}
        {d.updatedAt && <span className="font-normal text-ink-3" translate="no">{`${d.updatedBy || ''} · ${fmtDate(d.updatedAt)}`}</span>}</h2>
      <Figures f={d.figures} />
      {f ? (
        <div className="space-y-2">
          {TEXTS.map(([k, l]) => <label key={k} className="block text-[11px] text-ink-3">{l}<textarea value={f[k]} onChange={e => setF(x => ({ ...x, [k]: e.target.value }))} maxLength={5000} rows={k === 'summary' ? 3 : 2} className={`${FIELD} mt-0.5`} /></label>)}
          {problems.length > 0 && <label className="block text-[11px] text-ink-3">Problème lié<select value={f.problemId} onChange={e => setF(x => ({ ...x, problemId: e.target.value }))} className={`${FIELD} mt-0.5`}><option value="">Aucun</option>{problems.map(p => <option key={p.id} value={p.id}>{`#${p.id} ${p.title}`}</option>)}</select></label>}
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={busy || !f.summary.trim() || !f.cause.trim()} onClick={() => save(true)} className="px-3 py-2 rounded-lg bg-primary text-white text-xs font-semibold disabled:opacity-50">Publier à l'équipe</button>
            <button type="button" disabled={busy} onClick={() => save(false)} className={BTN}>Garder en brouillon</button>
            <button type="button" onClick={() => setF(null)} className={BTN}>Annuler</button>
          </div>
        </div>
      ) : (
        <>
          {!written && !canManage && <p className="text-xs text-ink-4">Pas encore de revue publiée.</p>}
          {TEXTS.filter(([k]) => d[k]).map(([k, l]) => <div key={k} className="text-xs"><h3 className="font-semibold text-ink-2">{l}</h3><p className="text-ink-2 whitespace-pre-wrap" translate="no">{d[k]}</p></div>)}
          {d.problem && <p className="text-xs"><span className="text-ink-3">Problème lié</span> <Link to={`/problemes/${d.problem.id}`} className="text-primary-light hover:underline" translate="no">{`#${d.problem.id} ${d.problem.title}`}</Link></p>}
          {canManage && <button type="button" onClick={start} className={BTN}>{written ? 'Modifier la revue' : 'Écrire la revue'}</button>}
        </>
      )}
      <Actions inc={inc} d={d} canManage={canManage} staff={staff} act={act} />
    </section>
  );
}

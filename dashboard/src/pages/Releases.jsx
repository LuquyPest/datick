import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Check, Circle, Loader2, Plus, Rocket, Trash2, X } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../api';
import { useAuth } from '../App';
import DataList, { eachRow } from '../components/DataList';
import ObjectPicker, { INPUT } from '../components/ObjectPicker';
import RecordPage, { PRIMARY, Property, SECONDARY, TextBlock } from '../components/RecordPage';
import { HistoryTab } from '../components/services/History';
import NextStep, { openField } from '../components/services/NextStep';
import RecordLinks from '../components/services/RecordLinks';
import TemplatePicker, { KeepAsTemplate, TemplateContent } from '../components/services/TemplatePicker';
import SignaturesPanel from '../components/SignaturesPanel';
import StageTrack, { Pill } from '../components/StageTrack';
import WindowField, { windowBody, WindowInputs, windowText } from '../components/WindowField';
import useCreateFrom from '../hooks/useCreateFrom';
import { staffOptions, useStaff } from '../hooks/useStaff';
import { CHANGE_STATUS, RELEASE_STATUS, RISK, TONES, options } from '../utils/changeLabels';
import { searchChanges } from '../utils/searchChanges';
import { fmtDate } from '../utils/format';
import { ask } from '../utils/ask';

// Mises en production (v7, utils/releases.js): changes taken to production together, stage by stage.
// v15.4: a list and a page, like the changes
const STAGES = ['preparation', 'test', 'deployment', 'verification'];
const NEXT = { preparation: ['test', 'cancelled'], test: ['deployment', 'preparation', 'cancelled'], deployment: ['verification', 'rolled_back'], verification: ['done', 'rolled_back'], done: [], rolled_back: ['preparation'], cancelled: ['preparation'] };
const ACTION = { test: 'Passer au test', deployment: 'Déployer', verification: 'Passer à la vérification', done: 'Terminer', rolled_back: 'Revenir en arrière', cancelled: 'Annuler la mise en production', preparation: 'Revenir en préparation' };
const FORWARD = ['test', 'deployment', 'verification', 'done'];
const ENDED = ['done', 'rolled_back', 'cancelled'];
const STEPS = [...STAGES, 'done'].map(id => ({ id, label: RELEASE_STATUS[id] }));
const CARD = 'rounded-2xl border border-overlay/6 bg-surface-card p-4';
const failed = err => { toast.error(err.response?.data?.error || 'Erreur'); return false; };

function Checklist({ r, canEdit, act, url }) {
  const [step, setStep] = useState({ stage: STAGES.includes(r.status) ? r.status : 'preparation', title: '' });
  const at = STAGES.indexOf(r.status);
  return (
    <>
      <p className="text-xs text-ink-3">On passe à l'étape suivante une fois les points de l'étape en cours cochés.</p>
      {STAGES.map((s, i) => {
        const list = r.steps.filter(x => x.stage === s), left = list.filter(x => !x.done).length;
        return (
          <section key={s} aria-label={RELEASE_STATUS[s]} className={`${CARD} ${i === at ? 'border-primary/40!' : ''} space-y-1.5`}>
            <h2 className="text-sm font-semibold text-ink-1 flex flex-wrap items-center gap-2"><span>{RELEASE_STATUS[s]}</span>{i === at && <Pill tone={TONES.in_progress}>Étape en cours</Pill>}{list.length > 0 && <span className="text-xs font-normal text-ink-3 tabular-nums">{`${list.length - left} sur ${list.length}`}</span>}</h2>
            {list.length === 0 && <p className="text-xs text-ink-3">Aucun point.</p>}
            {list.map(k => (
              <div key={k.id} className="flex items-center gap-2 text-sm">
                <button type="button" disabled={!canEdit} aria-pressed={k.done} onClick={() => act(api.patch(`${url}/steps/${k.id}`, { done: !k.done }))} className="min-w-0 flex items-center gap-2 py-1 text-left text-ink-2">
                  {k.done ? <Check size={14} className="text-emerald-300 shrink-0" /> : <Circle size={14} className="shrink-0" />}<span className={k.done ? 'line-through text-ink-3' : ''} translate="no">{k.title}</span></button>
                {k.doneBy && <span className="text-xs text-ink-3" translate="no">{[k.doneBy, k.doneAt && fmtDate(k.doneAt)].filter(Boolean).join(' · ')}</span>}
                {canEdit && <button type="button" onClick={() => act(api.delete(`${url}/steps/${k.id}`))} aria-label={`Retirer « ${k.title} »`} title="Retirer" className="tap ml-auto text-ink-4 hover:text-red-400"><X size={13} /></button>}
              </div>
            ))}
          </section>
        );
      })}
      {canEdit && (
        <form className="flex flex-wrap gap-1.5" onSubmit={e => { e.preventDefault(); if (step.title.trim()) act(api.post(`${url}/steps`, step)).then(ok => ok && setStep(x => ({ ...x, title: '' }))); }}>
          <select value={step.stage} onChange={e => setStep(x => ({ ...x, stage: e.target.value }))} aria-label="Étape du point" className={`${INPUT} w-36!`}>{STAGES.map(s => <option key={s} value={s}>{RELEASE_STATUS[s]}</option>)}</select>
          <input value={step.title} onChange={e => setStep(x => ({ ...x, title: e.target.value }))} maxLength={200} placeholder="Sauvegarde vérifiée…" aria-label="Nouveau point à vérifier" className={`${INPUT} flex-1 min-w-40`} />
          <button type="submit" disabled={!step.title.trim()} aria-label="Ajouter le point" className={PRIMARY}><Plus size={13} /></button>
        </form>
      )}
    </>
  );
}

function Detail({ id, canEdit, canManage }) {
  const navigate = useNavigate();
  const staff = useStaff();
  const [r, setR] = useState(null);
  const [ending, setEnding] = useState(null); // « done » or « rolled_back », asked before its review is written
  const [review, setReview] = useState('');
  const [seen, setSeen] = useState(0);
  useEffect(() => { setR(null); api.get(`/releases/${id}`).then(x => setR(x.data)).catch(() => setR(false)); }, [id]);
  if (r === null) return <div className="p-6"><Loader2 size={16} className="animate-spin text-ink-4" /></div>;
  if (!r) return <div className="p-6 space-y-2"><p className="text-sm text-ink-3">Mise en production introuvable.</p><Link to="/mises-en-production" className="text-xs text-primary-light underline">Retour à la liste</Link></div>;
  const url = `/releases/${id}`;
  const act = async (call, ok) => { try { const x = await call; setR(x.data); setSeen(n => n + 1); if (ok) toast.success(ok); return x.data; } catch (err) { return failed(err); } };
  const set = k => v => act(api.patch(url, { [k]: v }), 'Enregistré');
  const edit = canEdit ? set : () => undefined;
  const move = s => act(api.post(`${url}/status`, { status: s }), RELEASE_STATUS[s]);
  // The server asks for the review to finish or roll back: it is written on the way
  const next = s => { if (['done', 'rolled_back'].includes(s) && !r.review.trim()) setEnding(s); else move(s); };
  const end = async () => { if (await act(api.patch(url, { review })) && await move(ending)) { setEnding(null); setReview(''); } };
  const del = async () => { if (!await ask(`Supprimer « ${r.title} » ?`)) return; try { await api.delete(url); navigate('/mises-en-production'); } catch (err) { failed(err); } };
  const open = ['preparation', 'test'].includes(r.status);
  // v19.5: the button of the next action is under the steps; what blocks it, said before one clicks
  const to = canEdit && ['release_move', 'release_review'].includes(r.next?.code) ? r.next.to : null, stuck = r.next?.blockers?.[0]?.changes?.[0]?.id;
  const nextActions = canEdit ? {
    ...(to ? { [r.next.code]: [ACTION[to], () => next(to)] } : {}),
    release_points: ['Voir les points', () => openField('points')], release_empty: ['Ajouter', () => openField('changements', 'mep-ajouter')],
    release_unapproved: ['Voir le changement', `/changements/${stuck}`], release_blackout: ['Voir le changement', `/changements/${stuck}`],
  } : {};
  const changes = (
    <section className={`${CARD} space-y-3`}>
      {canEdit && open && <div id="mep-ajouter" className="max-w-md"><ObjectPicker search={searchChanges(c => !['done', 'cancelled'].includes(c.status) && !r.changes.some(x => x.id === c.id))} label="Ajouter un changement" placeholder="Ajouter un changement : titre ou numéro" onPick={c => c && act(api.post(`${url}/changes`, { changeId: c.id }), 'Changement ajouté')} /></div>}
      {r.changes.length === 0 && <p className="text-sm text-ink-3">Aucun changement. Il en faut au moins un pour déployer.</p>}
      <ul className="divide-y divide-overlay/5">
        {r.changes.map(c => (
          <li key={c.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2 text-sm">
            <Link to={`/changements/${c.id}`} className="min-w-40 flex-1 text-ink-1 hover:text-primary-light wrap-anywhere" translate="no">{c.title}</Link>
            {c.risk && <Pill tone={TONES[c.risk]}>{RISK[c.risk]}</Pill>}<Pill tone={TONES[c.status]}>{CHANGE_STATUS[c.status] || c.status}</Pill>
            {canEdit && open && <button type="button" onClick={() => act(api.delete(`${url}/changes/${c.id}`), 'Changement retiré')} aria-label={`Retirer « ${c.title} »`} title="Retirer" className="tap text-ink-4 hover:text-red-400"><X size={13} /></button>}
          </li>
        ))}
      </ul>
    </section>
  );
  const plan = (
    <>
      <TextBlock title="Description" value={r.description} onSave={edit('description')} placeholder="Ce qui part en production." />
      <TextBlock title="Plan de retour arrière" value={r.rollbackPlan} onSave={edit('rollbackPlan')} placeholder="Comment revenir à l'état d'avant." />
      <TextBlock title="Bilan" hint="Requis pour terminer ou revenir en arrière." value={r.review} onSave={edit('review')} placeholder="Ce qui s'est bien passé, ou moins bien." />
      <SignaturesPanel type="release" id={Number(id)} />
    </>
  );
  return (
    <RecordPage list="/mises-en-production" listLabel="Mises en production" icon={Rocket} title={r.title} onTitle={edit('title')} badge={<Pill tone={TONES[r.status]}>{RELEASE_STATUS[r.status]}</Pill>}
      subtitle={`Mise en production #${r.id} · créée le ${fmtDate(r.createdAt)}`}
      actions={canEdit && <>
        {NEXT[r.status].filter(s => s !== to).map(s => <button key={s} type="button" onClick={() => next(s)} className={FORWARD.includes(s) ? PRIMARY : SECONDARY}>{ACTION[s]}</button>)}
        {!['deployment', 'verification'].includes(r.status) && <button type="button" onClick={del} aria-label="Supprimer la mise en production" title="Supprimer" className={`${SECONDARY} hover:text-red-400!`}><Trash2 size={13} aria-hidden="true" /></button>}
      </>}
      banner={<>
        <StageTrack steps={STEPS} current={r.status} done={r.status === 'done'} stopped={['rolled_back', 'cancelled'].includes(r.status) ? RELEASE_STATUS[r.status] : null} />
        {!ending && <NextStep next={r.next} actions={nextActions} />}
        {ending && (
          <section aria-label="Bilan à écrire" className="rounded-2xl border border-primary/30 bg-primary/5 p-4 space-y-2">
            <h2 className="text-sm font-semibold text-ink-1">{ending === 'done' ? 'Le bilan, avant de terminer' : 'Le bilan, avant de revenir en arrière'}</h2>
            <textarea autoFocus value={review} onChange={e => setReview(e.target.value)} rows={3} maxLength={5000} aria-label="Bilan de la mise en production" placeholder="Ce qui s'est bien passé, ou moins bien." className={INPUT} />
            <div className="flex gap-1.5"><button type="button" onClick={end} disabled={!review.trim()} className={PRIMARY}>{ACTION[ending]}</button><button type="button" onClick={() => setEnding(null)} className={SECONDARY}>Annuler</button></div>
          </section>
        )}
      </>}
      tabs={[
        { id: 'points', label: 'Points à vérifier', count: r.steps.filter(k => !k.done).length, content: <Checklist key={r.status} r={r} canEdit={canEdit} act={act} url={url} /> },
        { id: 'changements', label: 'Changements', count: r.changes.length, content: changes },
        { id: 'plan', label: 'Plan et bilan', content: plan },
        { id: 'activite', label: 'Activité', content: <HistoryTab type="release" id={id} seen={seen} /> },
      ]}
      side={<>
        <WindowField startsAt={r.startsAt} endsAt={r.endsAt} onSave={canEdit ? v => act(api.patch(url, v), 'Enregistré') : undefined} />
        <Property label="Responsable" value={r.assigneeId} options={staffOptions(staff, 'Non attribué')} onChange={canEdit ? v => set('assigneeId')(v || null) : undefined} />
        <Property label="Changements prêts">{`${r.changes.filter(c => ['approved', 'in_progress', 'done'].includes(c.status)).length} sur ${r.changes.length}`}</Property>
        {r.finishedAt && <Property label="Finie le">{fmtDate(r.finishedAt)}</Property>}
        <RecordLinks type="release" id={r.id} seen={seen} />
        {canManage && <KeepAsTemplate kind="release" id={id} name={r.title} />}
      </>} />
  );
}

function NewRelease({ from, onCreated }) {
  const [f, setF] = useState({ title: '', startsAt: '', endsAt: '' });
  const [start, setStart] = useState({});
  const [busy, setBusy] = useState(false);
  const pick = v => { setStart(v); setF(x => ({ ...x, title: v.title || x.title })); };
  const create = async e => { e.preventDefault(); setBusy(true); try { onCreated((await api.post('/releases', { ...start, title: f.title, ...from.body, ...windowBody(f) })).data.id); } catch (err) { failed(err); setBusy(false); } };
  return (
    <form onSubmit={create} className={`${CARD} space-y-3 max-w-3xl`}>
      <h2 className="text-sm font-semibold text-ink-1">Nouvelle mise en production</h2>
      {from.note && <p className="text-xs text-ink-2">{from.note}</p>}
      <TemplatePicker kind="release" onPick={pick} />
      <input autoFocus value={f.title} onChange={e => setF(x => ({ ...x, title: e.target.value }))} maxLength={200} placeholder="Version 4.2" aria-label="Titre de la nouvelle mise en production" className={INPUT} />
      <div className="grid gap-2 sm:grid-cols-2"><WindowInputs value={f} onChange={setF} /></div>
      <TemplateContent values={start} />
      <div className="flex gap-1.5"><button type="submit" disabled={busy || !f.title.trim()} className={PRIMARY}>Créer la mise en production</button><button type="button" onClick={from.stop} className={SECONDARY}>Annuler</button></div>
    </form>
  );
}

function List({ canEdit }) {
  const navigate = useNavigate();
  const staff = useStaff();
  const [rows, setRows] = useState(null);
  const [off, setOff] = useState(false);
  const from = useCreateFrom();
  const load = () => api.get('/releases').then(r => setRows(r.data.releases || [])).catch(err => { if (err.response?.status === 404) setOff(true); setRows([]); });
  useEffect(() => { load(); }, []);
  const columns = useMemo(() => [
    { id: 'title', label: 'Mise en production', text: r => r.title },
    { id: 'status', label: 'Étape', text: r => RELEASE_STATUS[r.status], sort: r => Object.keys(RELEASE_STATUS).indexOf(r.status), render: r => <Pill tone={TONES[r.status]}>{RELEASE_STATUS[r.status]}</Pill> },
    { id: 'changes', label: 'Changements', text: r => String(r.changes), sort: r => r.changes },
    { id: 'steps', label: 'Points cochés', text: r => (r.steps?.total ? `${r.steps.done} / ${r.steps.total}` : ''), sort: r => (r.steps?.total ? r.steps.done / r.steps.total : null) },
    { id: 'window', label: 'Créneau', text: r => windowText(r.startsAt, r.endsAt), sort: r => (r.startsAt ? new Date(r.startsAt).getTime() : null) },
    { id: 'assignee', label: 'Responsable', text: r => r.assigneeName || '' },
    { id: 'finished', label: 'Finie le', text: r => (r.finishedAt ? fmtDate(r.finishedAt) : ''), sort: r => (r.finishedAt ? new Date(r.finishedAt).getTime() : null), off: true },
    { id: 'number', label: 'Numéro', text: r => `#${r.id}`, sort: r => r.id, off: true },
  ], []);
  const filters = useMemo(() => [
    { id: 'statut', label: 'Étape', options: [{ value: 'actifs', label: 'Pas encore finies' }, ...options(RELEASE_STATUS)], match: (r, v) => (v === 'actifs' ? !ENDED.includes(r.status) : r.status === v) },
    { id: 'responsable', label: 'Responsable', options: [{ value: 'aucun', label: 'Non attribué' }, ...staff.map(s => ({ value: s.user_id, label: s.username }))], match: (r, v) => (v === 'aucun' ? !r.assigneeId : r.assigneeId === v) },
  ], [staff]);
  const actions = canEdit ? [{ id: 'assignee', label: 'Confier à', options: filters[1].options, run: async (list, v) => { await eachRow(list, r => api.patch(`/releases/${r.id}`, { assigneeId: v === 'aucun' ? null : v })); await load(); } }] : [];
  if (off) return (
    <div className="p-6 space-y-2 max-w-2xl">
      <h1 className="text-xl font-bold text-ink-1">Mises en production</h1>
      <p className="text-sm text-ink-3">Les mises en production regroupent des changements : active d'abord les changements (menu Changements).</p>
    </div>
  );
  return (
    <div className="p-4 sm:p-6 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-bold text-ink-1">Mises en production</h1>
        {canEdit && !from.adding && <button type="button" onClick={from.start} className={PRIMARY}><Plus size={13} aria-hidden="true" />Nouvelle mise en production</button>}
      </div>
      {canEdit && from.adding && <NewRelease from={from} onCreated={id => navigate(`/mises-en-production/${id}`)} />}
      <DataList id="releases" label="Mises en production" rows={rows} columns={columns} filters={filters} actions={actions} href={r => `/mises-en-production/${r.id}`} searchLabel="Chercher une mise en production" defaultSort="status:asc"
        empty="Aucune mise en production. Elle regroupe des changements validés et les mène ensemble, étape par étape." />
    </div>
  );
}

export default function Releases() {
  const { id } = useParams();
  const { user } = useAuth();
  const can = x => user?.role === 'fondateur' || !!user?.permissions?.includes(x), canEdit = can('reply_ticket');
  return id ? <Detail key={id} id={id} canEdit={canEdit} canManage={can('manage_settings')} /> : <List canEdit={canEdit} />;
}

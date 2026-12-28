import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ListChecks, ListPlus, Plus, Trash2, Check, Circle, Ban, Timer, Eye, Hourglass } from 'lucide-react';
import api from '../api';
import toast from 'react-hot-toast';
import { useSSE } from '../hooks/useSSE';
import { fmtDay } from '../utils/format';
import { ask } from '../utils/ask';
import TaskForm from './tasks/TaskForm';
import TemplatePreview from './tasks/TemplatePreview';

// Fiche ticket → Tâches (v5.4, utils/tasks.js): steps of work with a person, a duration, a date
// v23.4: a task may wait for another one; its line opens on its details, a template is seen before it is added
const INPUT = 'w-full bg-surface border border-overlay/8 text-ink-1 rounded-lg px-2 py-1 text-xs focus:outline-hidden focus:border-primary';
const fmtMin = s => { const m = Math.round(s / 60); return m >= 60 ? `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}` : `${m} min`; };

export default function TasksPanel({ ticketId, staff = [], canEdit, panelCard }) {
  const [data, setData] = useState(null);
  const [templates, setTemplates] = useState([]);
  const [title, setTitle] = useState('');
  const [assignee, setAssignee] = useState('');
  const [subFor, setSubFor] = useState(null);
  const [subTitle, setSubTitle] = useState('');
  const [teams, setTeams] = useState([]);
  const [editing, setEditing] = useState(null), [template, setTemplate] = useState(null); // one thing open at a time
  // A missing or odd answer (older server, demo) shows nothing rather than breaking the ticket view
  const ok = d => (Array.isArray(d?.tasks) ? { tasks: d.tasks, progress: d.progress || { total: 0, done: 0 } } : false);
  const turn = useRef(0);
  const load = useCallback(() => { const n = ++turn.current; return api.get(`/tickets/${ticketId}/tasks`).then(r => { const d = ok(r.data); if (n === turn.current) setData(d); return d ? d.tasks : null; }).catch(() => { setData(x => x || false); return null; }); }, [ticketId]);
  useSSE({ ticket: d => { if (Number(d.id) === Number(ticketId) && d.tasks) load(); } });
  const openTask = id => { setTemplate(null); setSubFor(null); setEditing(e => (e === id ? null : id)); };
  useEffect(() => { setEditing(null); setTemplate(null); load(); api.get('/teams').then(r => setTeams(Array.isArray(r.data) ? r.data : [])).catch(() => {}); api.get('/task-templates').then(r => setTemplates(Array.isArray(r.data?.templates) ? r.data.templates : [])).catch(() => {}); }, [ticketId]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!data) return null;
  const act = async p => { try { const d = ok((await p).data); if (d) { turn.current++; setData(d); } } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); } };
  const add = () => act(api.post(`/tickets/${ticketId}/tasks`, { title, assigneeId: assignee || null })).then(() => { setTitle(''); setAssignee(''); });
  const next = { todo: 'done', done: 'todo', na: 'todo' };
  if (!data.tasks.length && !canEdit) return null;
  // Sub-tasks (v7): one level, shown under their task
  const ids = new Set(data.tasks.map(t => t.id));
  const top = data.tasks.filter(t => !t.parentId || !ids.has(t.parentId));
  const childrenOf = id => data.tasks.filter(t => t.parentId === id);
  const addSub = parentId => act(api.post(`/tickets/${ticketId}/tasks`, { title: subTitle, parentId })).then(() => { setSubTitle(''); setSubFor(null); });
  const taskRow = (t, subs = null) => (
    <div className="flex items-start gap-1.5">
      <button type="button" disabled={!canEdit || t.blocked} onClick={() => act(api.patch(`/tickets/${ticketId}/tasks/${t.id}`, { state: next[t.state] }))}
        aria-label={t.state === 'done' ? `Rouvrir « ${t.title} »` : `Marquer « ${t.title} » comme faite`} title={t.blocked ? `Attend la fin de « ${t.afterTitle} »` : undefined} className="mt-0.5 text-ink-3 hover:text-ink-1 disabled:opacity-60">
        {t.state === 'done' ? <Check size={13} className="text-emerald-300" /> : t.state === 'na' ? <Ban size={13} /> : t.blocked ? <Hourglass size={13} className="text-amber-400" /> : <Circle size={13} />}
      </button>
      <div className="min-w-0 flex-1">
        {canEdit ? <button type="button" aria-expanded={editing === t.id} title="Modifier la tâche" onClick={() => openTask(t.id)} translate="no" className={`text-left wrap-anywhere hover:text-primary-light ${t.state !== 'todo' ? 'line-through text-ink-4' : 'text-ink-1'}`}>{t.title}</button>
          : <p translate="no" className={`wrap-anywhere ${t.state !== 'todo' ? 'line-through text-ink-4' : 'text-ink-1'}`}>{t.title}</p>}
        {t.afterId && t.state === 'todo' && <p className={`text-[11px] wrap-anywhere ${t.blocked ? 'text-amber-400' : 'text-ink-3'}`}>{t.blocked ? `Attend la fin de « ${t.afterTitle} »` : `« ${t.afterTitle} » est terminée : à faire`}{t.blocked && t.afterDays !== null && <span className="text-ink-3">{' · '}<span>{t.afterDays === 0 ? 'à faire le jour même' : `à faire ${t.afterDays} jour(s) après`}</span></span>}</p>}
        <p className="text-[11px] text-ink-4">
          {subs?.length > 0 && <span className="mr-1">{`${subs.filter(c => c.state !== 'todo').length}/${subs.length} sous-tâches`}</span>}
          {[t.assigneeName, t.dueAt && fmtDay(t.dueAt, { day: 'numeric', month: 'short' }),
            (t.plannedMinutes || t.spentSeconds) && `${fmtMin(t.spentSeconds)}${t.plannedMinutes ? ` / ${fmtMin(t.plannedMinutes * 60)}` : ''}`].filter(Boolean).join(' · ')}
          {t.visible && <Eye size={10} className="inline ml-1" aria-label="Visible du demandeur" />}
        </p>
      </div>
      {canEdit && subs && t.state === 'todo' && <button type="button" onClick={() => { setEditing(null); setTemplate(null); setSubFor(t.id); setSubTitle(''); }} aria-label={`Ajouter une sous-tâche à « ${t.title} »`} title="Sous-tâche" className="tap text-ink-4 hover:text-ink-1"><ListPlus size={12} /></button>}
      {canEdit && t.state === 'todo' && <button type="button" onClick={() => act(api.post(`/tickets/${ticketId}/time/start`, { taskId: t.id }).then(() => api.get(`/tickets/${ticketId}/tasks`)))} aria-label={`Chronométrer « ${t.title} »`} title="Chronométrer" className="tap text-ink-4 hover:text-ink-1"><Timer size={12} /></button>}
      {canEdit && t.state === 'todo' && <button type="button" onClick={() => act(api.patch(`/tickets/${ticketId}/tasks/${t.id}`, { state: 'na' }))} aria-label={`« ${t.title} » sans objet`} title="Sans objet" className="tap text-ink-4 hover:text-ink-1"><Ban size={12} /></button>}
      {canEdit && <button type="button" onClick={async () => await ask(`Supprimer la tâche « ${t.title} » ?`) && act(api.delete(`/tickets/${ticketId}/tasks/${t.id}`))} aria-label={`Supprimer « ${t.title} »`} className="tap text-ink-4 hover:text-red-400"><Trash2 size={12} /></button>}
    </div>
  );
  const edit = t => canEdit && editing === t.id && <TaskForm key={t.id} task={t} tasks={data.tasks} staff={staff} teams={teams} reload={load} onClose={() => setEditing(null)} onSave={d => act(Promise.resolve({ data: d }))} />;
  return (
    <div className={panelCard}>
      <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-4 mb-2 inline-flex items-center gap-1.5"><ListChecks size={12} aria-hidden="true" />
        {`Tâches${data.progress.total ? ` · ${data.progress.done}/${data.progress.total}` : ''}`}</p>
      <ul className="space-y-1.5">
        {top.map(t => {
          const subs = childrenOf(t.id);
          return (
            <li key={t.id} className="text-xs">
              {taskRow(t, subs)}{edit(t)}
              {(subs.length > 0 || subFor === t.id) && (
                <ul className="mt-1 ml-4 pl-2 border-l border-overlay/8 space-y-1" aria-label={`Sous-tâches de « ${t.title} »`}>
                  {subs.map(c => <li key={c.id}>{taskRow(c)}{edit(c)}</li>)}
                  {subFor === t.id && (
                    <li className="flex gap-1.5">
                      <input autoFocus value={subTitle} onChange={e => setSubTitle(e.target.value)} maxLength={200} placeholder="Nouvelle sous-tâche" aria-label={`Nouvelle sous-tâche de « ${t.title} »`}
                        onKeyDown={e => { if (e.key === 'Enter' && subTitle.trim()) addSub(t.id); if (e.key === 'Escape') setSubFor(null); }} className={INPUT} />
                      <button type="button" onClick={() => addSub(t.id)} disabled={!subTitle.trim()} aria-label="Ajouter la sous-tâche" className="px-2 rounded-lg bg-primary text-white disabled:opacity-50"><Plus size={12} /></button>
                    </li>
                  )}
                </ul>
              )}
            </li>
          );
        })}
      </ul>
      {canEdit && (
        <div className="mt-2 space-y-1.5">
          <div className="flex gap-1.5">
            <input value={title} onChange={e => setTitle(e.target.value)} maxLength={200} placeholder="Nouvelle tâche" aria-label="Nouvelle tâche" onKeyDown={e => e.key === 'Enter' && title.trim() && add()} className={INPUT} />
            <button type="button" onClick={add} disabled={!title.trim()} aria-label="Ajouter la tâche" className="px-2 rounded-lg bg-primary text-white disabled:opacity-50"><Plus size={12} /></button>
          </div>
          <select value={assignee} onChange={e => setAssignee(e.target.value)} aria-label="Personne de la nouvelle tâche" className={INPUT}>
            <option value="">Personne : aucune</option>{staff.map(s => <option key={s.user_id} value={s.user_id}>{`Personne : ${s.username}`}</option>)}
          </select>
          {templates.length > 0 && (
            <select value={template?.id || ''} onChange={e => { setEditing(null); setSubFor(null); setTemplate(templates.find(t => String(t.id) === e.target.value) || null); }} aria-label="Appliquer un modèle de tâches" className={INPUT}>
              <option value="">Appliquer un modèle…</option>{templates.map(t => <option key={t.id} value={t.id}>{`${t.name} (${t.tasks.length})`}</option>)}
            </select>
          )}
          {template && <TemplatePreview key={template.id} ticketId={ticketId} template={template} onClose={() => setTemplate(null)} onDone={d => act(Promise.resolve({ data: d }))} />}
        </div>
      )}
      <Link to="/taches" className="mt-3 inline-block text-[11px] text-primary-light hover:underline">Toutes mes tâches</Link>
    </div>
  );
}

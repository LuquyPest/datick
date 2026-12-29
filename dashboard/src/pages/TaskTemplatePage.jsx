import React, { useEffect, useState } from 'react';
import { ChevronDown, Loader2, Plus, Trash2 } from 'lucide-react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import api from '../api';
import EditorPage from '../components/EditorPage';
import { PRIMARY, SECONDARY } from '../components/RecordPage';
import SortableList, { moved } from '../components/SortableList';
import useEditor from '../hooks/useEditor';
import { ask } from '../utils/ask';
import { saveOver } from '../utils/conflict';
import { translateText } from '../i18n';
import { TASKS, templateOf } from '../components/catalog/templates';
import { TaskLines } from '../components/tasks/TemplatePreview';

// Catalogue → Modèles de tâches → one of them (v16.4), with what it adds to a ticket today
// v23.4: one task open at a time; each may name a person and wait for another one (kept by key here, by place on the server)
const LABEL = 'block space-y-1 text-xs text-ink-3 min-w-0';
const LIST = '/reglages/modeles-taches', CARD = 'rounded-2xl border border-overlay/6 bg-surface-card p-4';
const BOX = 'w-full bg-surface border border-overlay/8 text-ink-1 rounded-lg px-3 py-2 text-sm focus:outline-hidden focus:border-primary', SMALL = `${BOX} text-xs! py-1.5!`;
const task = (t = {}) => ({ title: '', description: '', teamId: null, assigneeId: null, plannedMinutes: null, dueInDays: null, afterDays: null, afterKey: null, visible: false, ...t, key: Math.random().toString(36).slice(2) });
const withKeys = t => {
  if (!t) return t;
  const tasks = t.tasks.map(task);
  return { ...t, tasks: tasks.map(({ after, ...k }) => ({ ...k, afterKey: Number.isInteger(after) ? tasks[after]?.key || null : null })) };
};
const written = f => f.tasks.filter(k => k.title.trim());
const bodyOf = t => ({ name: t.name.trim(), tasks: written(t).map((k, _, list) => {
  const after = k.afterKey ? list.findIndex(x => x.key === k.afterKey) : -1, waits = after >= 0;
  return { title: k.title.trim(), description: k.description || '', teamId: k.teamId || null, assigneeId: k.assigneeId || null, plannedMinutes: k.plannedMinutes || null, visible: !!k.visible,
    after: waits ? after : null, afterDays: waits ? k.afterDays ?? null : null, dueInDays: waits && (k.afterDays ?? null) !== null ? null : k.dueInDays ?? null };
}) });

function Preview({ form, teams, staff }) {
  const tasks = bodyOf(form).tasks.map(k => ({ ...k, dueAt: k.dueInDays === null ? null : new Date(Date.now() + k.dueInDays * 864e5), assigneeName: staff.find(s => String(s.user_id) === String(k.assigneeId))?.username, teamName: teams.find(t => t.id === k.teamId)?.name }));
  return <div className={`${CARD} space-y-3`}>{tasks.length === 0 ? <p className="text-sm text-ink-3">Aucune tâche pour l'instant.</p> : <TaskLines tasks={tasks} />}</div>;
}
// Closed, a task is one line: its name, and what is set on it
const summary = (k, staff, teams) => [staff.find(s => String(s.user_id) === String(k.assigneeId))?.username, teams.find(t => t.id === k.teamId)?.name].filter(Boolean).join(' · ');

export default function TaskTemplatePage() {
  const { templateId } = useParams(), navigate = useNavigate();
  const [teams, setTeams] = useState([]), [staff, setStaff] = useState([]), [shown, setShown] = useState(null);
  useEffect(() => { api.get('/tickets/staff').then(r => setStaff(Array.isArray(r.data) ? r.data : [])).catch(() => {}); api.get('/teams').then(r => setTeams(Array.isArray(r.data) ? r.data : [])).catch(() => {}); }, []);
  const [empty] = useState(() => ({ name: '', tasks: [task()] }));
  // v19.2: « modele » starts from one already written
  const [params] = useSearchParams();
  const [start] = useState(() => (templateId === 'nouveau' ? withKeys(templateOf(TASKS, params.get('modele'))?.make(translateText)) : null));
  const find = (data, id) => withKeys(data.templates.find(t => String(t.id) === String(id)));
  const { isNew, saved, form, failed, busy, dirty, open, act, set } = useEditor({ id: templateId, empty, start, bodyOf, missing: 'Modèle introuvable', read: () => api.get('/task-templates').then(r => find(r.data, templateId)) });
  if (failed) return <p role="alert" className="p-6 text-sm text-ink-3">{failed}</p>;
  if (!form) return <div className="p-10 flex justify-center"><Loader2 size={18} className="animate-spin text-ink-4" /></div>;
  const tasks = l => set({ tasks: l }), put = (i, patch) => tasks(form.tasks.map((k, j) => (j === i ? { ...k, ...patch } : k)));
  const number = v => (v === '' ? null : Math.max(0, parseInt(v) || 0));
  // The first one is open when the page opens
  const openKey = shown === null ? form.tasks[0]?.key : shown;
  const add = () => { const k = task(); tasks([...form.tasks, k]); setShown(k.key); };
  // What cannot be chosen: itself, and those that already wait for it
  const waitsFor = (k, target) => { for (let x = k, n = 0; x && n <= form.tasks.length; x = form.tasks.find(y => y.key === x.afterKey), n++) if (x.key === target) return true; return false; };
  const save = () => act(() => (isNew ? api.post('/task-templates', bodyOf(form)) : saveOver(v => api.put(`/task-templates/${form.id}`, { ...bodyOf(form), version: v }), form.version, () => api.get('/task-templates').then(r => r.data.templates.find(t => t.id === form.id)?.version), 'Ce modèle a été modifié entre-temps par quelqu\'un. Le remplacer par le tien ?')), isNew ? 'Modèle créé' : 'Modèle enregistré', d => { open(find(d, isNew ? d.id : form.id)); if (isNew) navigate(`/reglages/modeles-taches/${d.id}`, { replace: true }); });
  const remove = async () => await ask(`Supprimer le modèle « ${saved.name} » ?`) && act(() => api.delete(`/task-templates/${form.id}`), 'Modèle supprimé', () => { open(saved); navigate(LIST); });
  return (
    <EditorPage list={LIST} listLabel="Modèles de tâches" title={form.name || 'Nouveau modèle'} dirty={dirty} preview={<Preview form={form} teams={teams} staff={staff} />} previewLabel="Ajouté à un ticket aujourd'hui"
      actions={<>
        {!isNew && <button type="button" onClick={remove} disabled={busy} className={`${SECONDARY} hover:text-red-400`}><Trash2 size={12} aria-hidden="true" />Supprimer</button>}
        <button type="button" onClick={save} disabled={busy || !form.name.trim() || !form.tasks.some(k => k.title.trim()) || (!isNew && !dirty)} className={PRIMARY}>{busy && <Loader2 size={12} className="animate-spin" />}{isNew ? 'Créer le modèle' : 'Enregistrer'}</button>
      </>}>
      {saved.usedBy?.length > 0 && <p className="text-xs text-ink-3"><span>Utilisé par</span>{' '}{saved.usedBy.map((u, i) => <React.Fragment key={`${u.kind}${u.id}`}>{i > 0 && ', '}<Link to={u.kind === 'service' ? `/reglages/catalogue/${u.id}?etape=taches` : `/reglages/regles/${u.id}`} translate="no" className="text-primary-light hover:underline">{u.name}</Link></React.Fragment>)}</p>}
      <section className={CARD}>
        <label className="block space-y-1"><span className="block text-xs text-ink-3">Nom du modèle</span><input value={form.name} onChange={e => set({ name: e.target.value })} maxLength={80} placeholder="Arrivée d'un salarié" className={BOX} /></label>
      </section>
      <section className={`${CARD} space-y-3`}>
        <h2 className="text-sm font-semibold text-ink-1">{`Tâches (${form.tasks.length})`}</h2>
        <SortableList items={form.tasks} keyOf={k => k.key} nameOf={(k, i) => k.title || `Tâche ${i + 1}`} onMove={(a, b) => tasks(moved(form.tasks, a, b))} label="Tâches">
          {(k, i) => {
            const on = openKey === k.key, after = form.tasks.find(x => x.key === k.afterKey), name = k.title.trim() || `Tâche ${i + 1}`;
            return (
              <div role="group" aria-label={`Tâche ${i + 1}`} className="space-y-2 py-1.5">
                <div className="flex items-center gap-1.5">
                  <button type="button" aria-expanded={on} onClick={() => setShown(on ? '' : k.key)} className="flex-1 min-w-0 flex items-center gap-2 text-left rounded-lg px-1 py-1 hover:bg-overlay/4">
                    <span className="flex-1 min-w-0"><span translate={k.title.trim() ? 'no' : undefined} className="block text-sm text-ink-1 wrap-anywhere">{name}</span>
                      {!on && <span className="block text-xs text-ink-3 wrap-anywhere">{after && <span>{`attend « ${after.title.trim() || `Tâche ${form.tasks.indexOf(after) + 1}`} »`}</span>}{after && summary(k, staff, teams) && ' · '}<span translate="no">{summary(k, staff, teams)}</span></span>}</span>
                    <ChevronDown size={14} aria-hidden="true" className={`shrink-0 text-ink-3 ${on ? 'rotate-180' : ''}`} />
                  </button>
                  <button type="button" onClick={() => tasks(form.tasks.filter((_, j) => j !== i).map(x => (x.afterKey === k.key ? { ...x, afterKey: null, afterDays: null } : x)))} disabled={form.tasks.length === 1} aria-label={`Retirer la tâche ${i + 1}`} className="tap p-1.5 text-ink-3 hover:text-red-400 disabled:opacity-30"><Trash2 size={13} /></button>
                </div>
                {on && <>
                  <input value={k.title} onChange={e => put(i, { title: e.target.value })} maxLength={200} placeholder="Préparer le poste" aria-label="Intitulé" className={BOX} />
                  <input value={k.description} onChange={e => put(i, { description: e.target.value })} maxLength={1000} placeholder="Précisions (facultatif)" aria-label="Précisions" className={SMALL} />
                  <div className="grid gap-2 sm:grid-cols-2 items-end">
                    <label className={LABEL}><span className="block">Personne</span><select value={k.assigneeId || ''} onChange={e => put(i, { assigneeId: e.target.value || null })} className={SMALL}><option value="">Sans personne</option>
                      {k.assigneeId && !staff.some(s => String(s.user_id) === String(k.assigneeId)) && <option value={k.assigneeId}>Quelqu'un qui n'est plus dans l'équipe</option>}
                      {staff.map(s => <option key={s.user_id} value={s.user_id} translate="no">{s.username}</option>)}</select></label>
                    <label className={LABEL}><span className="block">Équipe</span><select value={k.teamId || ''} onChange={e => put(i, { teamId: e.target.value ? Number(e.target.value) : null })} className={SMALL}><option value="">Aucune</option>{teams.map(t => <option key={t.id} value={t.id} translate="no">{t.name}</option>)}</select></label>
                    <label className={LABEL}><span className="block">Attend la fin de</span><select value={after ? k.afterKey : ''} onChange={e => put(i, { afterKey: e.target.value || null, ...(e.target.value ? { dueInDays: null } : { afterDays: null }) })} className={SMALL}><option value="">Rien : elle peut commencer</option>
                      {form.tasks.map((x, j) => ({ x, j })).filter(({ x }) => !waitsFor(x, k.key)).map(({ x, j }) => <option key={x.key} value={x.key} translate={x.title.trim() ? 'no' : undefined}>{x.title.trim() || `Tâche ${j + 1}`}</option>)}</select></label>
                    {after ? <label className={LABEL}><span className="block">À faire sous (jours après cette fin)</span><input type="number" min={0} max={365} value={k.afterDays ?? ''} onChange={e => put(i, { afterDays: number(e.target.value) })} className={SMALL} /></label>
                      : <label className={LABEL}><span className="block">À faire sous (jours)</span><input type="number" min={0} max={365} value={k.dueInDays ?? ''} onChange={e => put(i, { dueInDays: number(e.target.value) })} className={SMALL} /></label>}
                    <label className={LABEL}><span className="block">Durée (minutes)</span><input type="number" min={1} value={k.plannedMinutes ?? ''} onChange={e => put(i, { plannedMinutes: number(e.target.value) || null })} className={SMALL} /></label>
                    <label className="inline-flex items-center gap-1.5 text-xs text-ink-2 py-1.5"><input type="checkbox" checked={!!k.visible} onChange={e => put(i, { visible: e.target.checked })} className="accent-primary" />Vue par le demandeur</label>
                  </div>
                </>}
              </div>
            );
          }}
        </SortableList>
        <button type="button" onClick={add} className="tap text-xs text-ink-2 hover:text-ink-1 inline-flex items-center gap-1 rounded-lg border border-dashed border-overlay/15 px-3 py-2"><Plus size={12} aria-hidden="true" />Ajouter une tâche</button>
      </section>
    </EditorPage>
  );
}

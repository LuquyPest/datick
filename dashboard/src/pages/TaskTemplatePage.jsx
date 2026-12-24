import React, { useEffect, useState } from 'react';
import { Eye, Loader2, Plus, Square, Trash2 } from 'lucide-react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import api from '../api';
import EditorPage from '../components/EditorPage';
import { PRIMARY, SECONDARY } from '../components/RecordPage';
import SortableList, { moved } from '../components/SortableList';
import useEditor from '../hooks/useEditor';
import { fmtDay } from '../utils/format';
import { ask } from '../utils/ask';
import { translateText } from '../i18n';
import { TASKS, templateOf } from '../components/catalog/templates';

// Catalogue → Modèles de tâches → one of them (v16.4), with what it adds to a ticket today
const LIST = '/reglages/modeles-taches', CARD = 'rounded-2xl border border-overlay/6 bg-surface-card p-4';
const BOX = 'w-full bg-surface border border-overlay/8 text-ink-1 rounded-lg px-3 py-2 text-sm focus:outline-hidden focus:border-primary', SMALL = `${BOX} text-xs! py-1.5!`;
const task = (t = {}) => ({ title: '', description: '', teamId: null, plannedMinutes: null, dueInDays: null, visible: false, ...t, key: Math.random().toString(36).slice(2) });
const withKeys = t => t && { ...t, tasks: t.tasks.map(task) };
const bodyOf = t => ({ name: t.name.trim(), tasks: t.tasks.filter(k => k.title.trim()).map(k => ({ title: k.title.trim(), description: k.description || '', teamId: k.teamId || null, plannedMinutes: k.plannedMinutes || null, dueInDays: k.dueInDays ?? null, visible: !!k.visible })) });

function Preview({ form, teams }) {
  const tasks = form.tasks.filter(k => k.title.trim());
  return (
    <div className={`${CARD} space-y-3`}>
      {tasks.length === 0 && <p className="text-sm text-ink-3">Aucune tâche pour l'instant.</p>}
      <ul className="space-y-2">
        {tasks.map(k => (
          <li key={k.key} className="flex items-start gap-2 text-sm text-ink-1">
            <Square size={14} className="shrink-0 mt-0.5 text-ink-4" aria-hidden="true" />
            <span className="min-w-0"><span translate="no" className="wrap-anywhere">{k.title}</span>
              <span className="flex flex-wrap gap-x-2 text-xs text-ink-3">
                {k.dueInDays !== null && k.dueInDays !== undefined && <span>{`pour le ${fmtDay(new Date(Date.now() + k.dueInDays * 864e5).toISOString().slice(0, 10))}`}</span>}
                {k.plannedMinutes > 0 && <span>{`${k.plannedMinutes} min`}</span>}
                {k.teamId && <span translate="no">{teams.find(t => t.id === k.teamId)?.name}</span>}
                {k.visible && <span className="inline-flex items-center gap-1"><Eye size={11} aria-hidden="true" /><span>vue par le demandeur</span></span>}
              </span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export default function TaskTemplatePage() {
  const { templateId } = useParams(), navigate = useNavigate();
  const [teams, setTeams] = useState([]);
  useEffect(() => { api.get('/teams').then(r => setTeams(Array.isArray(r.data) ? r.data : [])).catch(() => {}); }, []);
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
  const save = () => act(() => (isNew ? api.post('/task-templates', bodyOf(form)) : api.put(`/task-templates/${form.id}`, bodyOf(form))), isNew ? 'Modèle créé' : 'Modèle enregistré', d => { open(find(d, isNew ? d.id : form.id)); if (isNew) navigate(`/reglages/modeles-taches/${d.id}`, { replace: true }); });
  const remove = async () => await ask(`Supprimer le modèle « ${saved.name} » ?`) && act(() => api.delete(`/task-templates/${form.id}`), 'Modèle supprimé', () => { open(saved); navigate(LIST); });
  return (
    <EditorPage list={LIST} listLabel="Modèles de tâches" title={form.name || 'Nouveau modèle'} dirty={dirty} preview={<Preview form={form} teams={teams} />} previewLabel="Ajouté à un ticket aujourd'hui"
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
          {(k, i) => (
            <div role="group" aria-label={`Tâche ${i + 1}`} className="space-y-2 py-1.5">
              <div className="flex items-center gap-1.5">
                <input value={k.title} onChange={e => put(i, { title: e.target.value })} maxLength={200} placeholder="Préparer le poste" aria-label="Intitulé" className={BOX} />
                <button type="button" onClick={() => tasks(form.tasks.filter((_, j) => j !== i))} disabled={form.tasks.length === 1} aria-label={`Retirer la tâche ${i + 1}`} className="tap p-1.5 text-ink-3 hover:text-red-400 disabled:opacity-30"><Trash2 size={13} /></button>
              </div>
              <input value={k.description} onChange={e => put(i, { description: e.target.value })} maxLength={1000} placeholder="Précisions (facultatif)" aria-label="Précisions" className={SMALL} />
              <div className="grid gap-2 grid-cols-2 sm:grid-cols-4 items-end">
                <label className="block space-y-1 text-xs text-ink-3"><span className="block">Équipe</span><select value={k.teamId || ''} onChange={e => put(i, { teamId: e.target.value ? Number(e.target.value) : null })} className={SMALL}><option value="">Aucune</option>{teams.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}</select></label>
                <label className="block space-y-1 text-xs text-ink-3"><span className="block">Durée (minutes)</span><input type="number" min={1} value={k.plannedMinutes ?? ''} onChange={e => put(i, { plannedMinutes: number(e.target.value) || null })} className={SMALL} /></label>
                <label className="block space-y-1 text-xs text-ink-3"><span className="block">À faire sous (jours)</span><input type="number" min={0} max={365} value={k.dueInDays ?? ''} onChange={e => put(i, { dueInDays: number(e.target.value) })} className={SMALL} /></label>
                <label className="inline-flex items-center gap-1.5 text-xs text-ink-2 py-1.5"><input type="checkbox" checked={!!k.visible} onChange={e => put(i, { visible: e.target.checked })} className="accent-primary" />Vue par le demandeur</label>
              </div>
            </div>
          )}
        </SortableList>
        <button type="button" onClick={() => tasks([...form.tasks, task()])} className="tap text-xs text-ink-2 hover:text-ink-1 inline-flex items-center gap-1 rounded-lg border border-dashed border-overlay/15 px-3 py-2"><Plus size={12} aria-hidden="true" />Ajouter une tâche</button>
      </section>
    </EditorPage>
  );
}

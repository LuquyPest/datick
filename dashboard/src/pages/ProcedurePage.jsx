import React, { useEffect, useState } from 'react';
import { Loader2, Plus, Trash2 } from 'lucide-react';
import { useNavigate, useParams } from 'react-router-dom';
import api from '../api';
import EditorPage, { StateBadge } from '../components/EditorPage';
import { PRIMARY, SECONDARY } from '../components/RecordPage';
import SortableList, { moved } from '../components/SortableList';
import useEditor from '../hooks/useEditor';
import { ask } from '../utils/ask';

// Procédures → one procedure (v16.4): its steps, and the list to tick on the ticket page
const LIST = '/procedures', CARD = 'rounded-2xl border border-overlay/6 bg-surface-card p-4', MAX = 30;
const BOX = 'w-full bg-surface border border-overlay/8 text-ink-1 rounded-lg px-3 py-2 text-sm focus:outline-hidden focus:border-primary';
const step = () => ({ key: Math.random().toString(36).slice(2), text: '' });
const withKeys = p => ({ ...p, steps: p.steps.map(s => ({ ...s, key: s.id })) });
const bodyOf = p => ({ title: p.title.trim(), subject: p.subject?.trim() || null, active: !!p.active, steps: p.steps.filter(s => s.text.trim()).map(s => ({ id: s.id, text: s.text.trim() })) });

function Preview({ form }) {
  const [on, setOn] = useState({}), steps = form.steps.filter(s => s.text.trim()), done = steps.filter(s => on[s.key]).length;
  return (
    <div className={`${CARD} space-y-2`}>
      <p className="flex items-baseline gap-2"><span translate="no" className="flex-1 text-sm font-semibold text-ink-1">{form.title || '…'}</span><span className="text-xs text-ink-3 tabular-nums">{`${done}/${steps.length}`}</span></p>
      {steps.map(s => <label key={s.key} className="flex items-start gap-2 text-sm text-ink-2"><input type="checkbox" checked={!!on[s.key]} onChange={e => setOn(o => ({ ...o, [s.key]: e.target.checked }))} className="accent-primary mt-1" /><span translate="no" className={on[s.key] ? 'line-through text-ink-3' : ''}>{s.text}</span></label>)}
      <p className="text-xs text-ink-3">Sur un ticket, chaque case garde le nom de la personne qui l'a cochée et l'heure.</p>
    </div>
  );
}

export default function ProcedurePage() {
  const { procedureId } = useParams(), navigate = useNavigate();
  const [subjects, setSubjects] = useState([]);
  useEffect(() => { api.get('/config').then(r => setSubjects(Array.isArray(r.data?.ticketSubjects) ? r.data.ticketSubjects : [])).catch(() => {}); }, []);
  const [empty] = useState(() => ({ title: '', subject: null, active: true, steps: [step()] }));
  const { isNew, saved, form, failed, busy, dirty, open, act, set } = useEditor({ id: procedureId, empty, bodyOf, missing: 'Procédure introuvable', read: () => api.get('/procedures').then(r => { const p = r.data.find(x => String(x.id) === procedureId); return p && withKeys(p); }) });
  if (failed) return <p role="alert" className="p-6 text-sm text-ink-3">{failed}</p>;
  if (!form) return <div className="p-10 flex justify-center"><Loader2 size={18} className="animate-spin text-ink-4" /></div>;
  const steps = l => set({ steps: l }), ready = form.title.trim() && form.steps.some(s => s.text.trim());
  const save = () => act(() => (isNew ? api.post('/procedures', { ...bodyOf(form), position: 1000 }) : api.patch(`/procedures/${form.id}`, bodyOf(form))), isNew ? 'Procédure créée' : 'Procédure modifiée', p => { open(withKeys(p)); if (isNew) navigate(`${LIST}/${p.id}`, { replace: true }); });
  const remove = async () => await ask(`Supprimer la procédure « ${saved.title} » (et les cases déjà cochées sur les tickets) ?`) && act(() => api.delete(`/procedures/${form.id}`), 'Procédure supprimée', () => { open(saved); navigate(LIST); });
  return (
    <EditorPage list={LIST} listLabel="Procédures" title={form.title || 'Nouvelle procédure'} dirty={dirty} badge={!isNew && <StateBadge on={saved.active} yes="Active" no="Inactive" />} preview={<Preview form={form} />} previewLabel="Sur la fiche du ticket"
      actions={<>
        {!isNew && <button type="button" onClick={remove} disabled={busy} className={`${SECONDARY} hover:text-red-400`}><Trash2 size={12} aria-hidden="true" />Supprimer</button>}
        <button type="button" onClick={save} disabled={busy || !ready || (!isNew && !dirty)} className={PRIMARY}>{busy && <Loader2 size={12} className="animate-spin" />}{isNew ? 'Créer la procédure' : 'Enregistrer'}</button>
      </>}>
      <section className={`${CARD} space-y-3`}>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block space-y-1"><span className="block text-xs text-ink-3">Titre</span><input value={form.title} onChange={e => set({ title: e.target.value })} maxLength={100} placeholder="Vérification d'un paiement" className={BOX} /></label>
          <label className="block space-y-1"><span className="block text-xs text-ink-3">Sujet concerné</span>
            <input list="proc-sujets" value={form.subject || ''} onChange={e => set({ subject: e.target.value })} maxLength={100} placeholder="Vide = tous les tickets" className={BOX} />
            <datalist id="proc-sujets">{subjects.map(s => <option key={s} value={s} />)}</datalist>
          </label>
        </div>
        <label className="inline-flex items-center gap-2 text-sm text-ink-2"><input type="checkbox" checked={!!form.active} onChange={e => set({ active: e.target.checked })} className="accent-primary" />Procédure active</label>
      </section>
      <section className={`${CARD} space-y-3`}>
        <h2 className="text-sm font-semibold text-ink-1">{`Étapes (${form.steps.length}/${MAX})`}</h2>
        <SortableList items={form.steps} keyOf={s => s.key} nameOf={(s, i) => s.text || `Étape ${i + 1}`} onMove={(a, b) => steps(moved(form.steps, a, b))} label="Étapes">
          {(s, i) => (
            <div className="flex items-center gap-1.5">
              <span className="w-6 text-right text-xs text-ink-3 tabular-nums" aria-hidden="true">{`${i + 1}.`}</span>
              <input value={s.text} onChange={e => steps(form.steps.map((x, j) => (j === i ? { ...x, text: e.target.value } : x)))} maxLength={200} placeholder="Demander la capture du paiement" aria-label={`Étape ${i + 1}`} className={BOX} />
              <button type="button" onClick={() => steps(form.steps.filter((_, j) => j !== i))} disabled={form.steps.length === 1} aria-label={`Retirer l'étape ${i + 1}`} className="tap p-1.5 text-ink-3 hover:text-red-400 disabled:opacity-30"><Trash2 size={13} /></button>
            </div>
          )}
        </SortableList>
        {form.steps.length < MAX && <button type="button" onClick={() => steps([...form.steps, step()])} className="tap text-xs text-ink-2 hover:text-ink-1 inline-flex items-center gap-1 rounded-lg border border-dashed border-overlay/15 px-3 py-2"><Plus size={12} aria-hidden="true" />Ajouter une étape</button>}
      </section>
    </EditorPage>
  );
}

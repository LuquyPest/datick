import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ListTodo, Loader2, Plus } from 'lucide-react';
import api from '../api';
import DataList from './DataList';
import { PRIMARY } from './RecordPage';

// Réglages → Catalogue et formulaires → Modèles de tâches (v5.4): a set of tasks applied at once. v16.4: a list; each
// one has its page (pages/TaskTemplatePage.jsx)
const minutes = t => t.tasks.reduce((n, k) => n + (k.plannedMinutes || 0), 0);
const COLUMNS = [
  { id: 'name', label: 'Modèle', text: t => t.name },
  { id: 'tasks', label: 'Tâches', text: t => String(t.tasks.length), sort: t => t.tasks.length },
  { id: 'time', label: 'Durée prévue', text: t => (minutes(t) ? `${minutes(t)} min` : ''), sort: minutes, render: t => (minutes(t) ? `${minutes(t)} min` : '—') },
  { id: 'used', label: 'Utilisé par', text: t => (t.usedBy || []).map(u => u.name).join(', '), sort: t => (t.usedBy || []).length, render: t => (t.usedBy?.length ? <span className="flex flex-wrap gap-x-2">{t.usedBy.map(u => <Link key={`${u.kind}${u.id}`} to={u.kind === 'service' ? `/reglages/catalogue/${u.id}?etape=taches` : `/reglages/regles/${u.id}`} translate="no" className="text-primary-light hover:underline">{u.name}</Link>)}</span> : <span className="text-ink-3">—</span>) },
  { id: 'content', label: 'Contenu', text: t => t.tasks.map(k => k.title).join(', '), sort: false, render: t => <span translate="no" className="line-clamp-1">{t.tasks.map(k => k.title).join(', ')}</span> },
];

export default function TaskTemplatesEditor() {
  const [list, setList] = useState(null);
  useEffect(() => { api.get('/task-templates').then(r => setList(r.data.templates)).catch(() => setList(false)); }, []);
  if (list === false) return <p className="text-xs text-ink-4">Indisponible.</p>;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start gap-3">
        <p className="flex-1 min-w-60 text-sm text-ink-3 inline-flex items-start gap-2"><ListTodo size={16} className="shrink-0 mt-0.5 text-primary-light" aria-hidden="true" />
          <span>Un ensemble de tâches ajoutées d'un coup à un ticket, depuis sa fiche, par un service du catalogue ou par une règle (action « modèle de tâches »).</span>
        </p>
        <Link to="/reglages/modeles-taches/nouveau" className={PRIMARY}><Plus size={13} aria-hidden="true" />Nouveau modèle de tâches</Link>
      </div>
      {list === null ? <Loader2 size={16} className="animate-spin text-ink-4" /> : (
        <DataList id="tasktemplates" label="Modèles de tâches" rows={list} columns={COLUMNS} href={t => `/reglages/modeles-taches/${t.id}`} searchLabel="Chercher un modèle" empty="Aucun modèle de tâches pour l'instant." />
      )}
    </div>
  );
}

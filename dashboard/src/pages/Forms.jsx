import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Loader2, Plus } from 'lucide-react';
import api from '../api';
import DataList, { eachRow } from '../components/DataList';
import { StateBadge } from '../components/EditorPage';
import { PRIMARY } from '../components/RecordPage';

// Réglages → Formulaires (v16.2): what is asked when a ticket opens; each form has its page (FormPage.jsx)
const panels = f => [...new Set((f.usedBy || []).map(u => u.panel))];
const STATE = [{ value: 'on', label: 'Actif' }, { value: 'off', label: 'Inactif' }];
const COLUMNS = [
  { id: 'name', label: 'Formulaire', text: f => f.name },
  { id: 'subject', label: 'Sujet', text: f => f.subject || '', render: f => (f.subject ? <span translate="no">{f.subject}</span> : <span className="text-ink-3">Tous les autres</span>) },
  { id: 'fields', label: 'Questions', text: f => String(f.fields?.length || 0), sort: f => f.fields?.length || 0 },
  { id: 'panels', label: 'Panels', text: f => panels(f).join(', '), render: f => (panels(f).length ? <span translate="no">{panels(f).join(', ')}</span> : '—') },
  { id: 'state', label: 'État', text: f => (f.active ? 'Actif' : 'Inactif'), render: f => <StateBadge on={!!f.active} yes="Actif" no="Inactif" /> },
];

export default function Forms() {
  const [forms, setForms] = useState(null);
  const [off, setOff] = useState(false); // « Formulaires d'intake » switched off for the space
  const load = useCallback(() => api.get('/forms').then(r => setForms(Array.isArray(r.data) ? r.data : [])).catch(() => setForms(false)), []);
  useEffect(() => { load(); api.get('/config').then(r => setOff(!r.data?.intakeFormEnabled)).catch(() => {}); }, [load]);
  if (forms === false) return <p className="p-6 text-sm text-ink-3">Indisponible.</p>;
  const turn = active => async rows => { await eachRow(rows, f => api.patch(`/forms/${f.id}`, { active })); load(); };
  return (
    <div className="p-4 sm:p-6 space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <h1 className="text-xl font-bold text-ink-1">Formulaires</h1>
          <p className="text-sm text-ink-3 mt-0.5">Les questions posées à l'ouverture d'un ticket : par un bouton de panel, en message privé ou dans l'espace membre.</p>
        </div>
        <Link to="/reglages/formulaires/nouveau" className={PRIMARY}><Plus size={13} aria-hidden="true" />Nouveau formulaire</Link>
      </div>
      {off && (
        <p className="rounded-xl border border-amber-500/25 bg-amber-500/8 px-4 py-3 text-sm text-ink-2">
          <span>Les formulaires sont coupés pour cet espace : seuls ceux reliés à un bouton de panel sont posés.</span>{' '}
          <Link to="/reglages/fonctions?partie=ouverture" className="underline text-primary-light">Les activer dans « Fonctions facultatives »</Link>
        </p>
      )}
      {forms === null ? <Loader2 size={18} className="animate-spin text-ink-4" /> : (
        <DataList id="forms" label="Formulaires" rows={forms} columns={COLUMNS} href={f => `/reglages/formulaires/${f.id}`} searchLabel="Chercher un formulaire" empty="Aucun formulaire créé."
          filters={[{ id: 'etat', label: 'État', options: STATE, match: (f, v) => !!f.active === (v === 'on') }]}
          actions={[{ id: 'on', label: 'Activer', run: turn(true) }, { id: 'off', label: 'Désactiver', run: turn(false) }]} />
      )}
    </div>
  );
}

import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Loader2, Plus } from 'lucide-react';
import api from '../api';
import DataList from '../components/DataList';
import { PRIMARY } from '../components/RecordPage';

// Réglages → Panels (v16.2): the messages that open a ticket; each one has its page (PanelPage.jsx)
const TAG = 'px-2 py-0.5 rounded-full text-[11px] font-medium';
const stateOf = p => (!p.message_id ? 'none' : p.outdated ? 'old' : 'on');
const STATES = [{ value: 'on', label: 'Publié' }, { value: 'old', label: 'Modifié depuis la publication' }, { value: 'none', label: 'Non publié' }];
export function PanelState({ panel, channels = [] }) {
  const state = stateOf(panel), channel = channels.find(c => c.id === panel.channel_id)?.name;
  if (state === 'none') return <span className={`${TAG} bg-overlay/6 text-ink-3`}>Non publié</span>;
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      <span className={`${TAG} ${state === 'old' ? 'bg-amber-500/10 text-amber-400' : 'bg-emerald-500/10 text-emerald-400'}`}>{state === 'old' ? 'Modifié depuis la publication' : 'Publié'}</span>
      {channel && <span translate="no" className="text-xs text-ink-3">{`#${channel}`}</span>}
    </span>
  );
}

export default function Panels() {
  const [panels, setPanels] = useState(null), [ctx, setCtx] = useState({ forms: [], channels: [] });
  useEffect(() => {
    api.get('/panels').then(r => setPanels(Array.isArray(r.data) ? r.data : [])).catch(() => setPanels(false));
    Promise.all([api.get('/forms'), api.get('/discord/channels')].map(p => p.catch(() => ({ data: [] })))).then(([f, c]) => setCtx({ forms: Array.isArray(f.data) ? f.data : [], channels: Array.isArray(c.data) ? c.data : [] }));
  }, []);
  if (panels === false) return <p className="p-6 text-sm text-ink-3">Indisponible.</p>;
  const labels = p => (p.buttons || []).map(b => b.label).join(', ');
  const forms = p => [...new Set((p.buttons || []).map(b => ctx.forms.find(f => f.id === b.form_id)?.name).filter(Boolean))].join(', ');
  const columns = [
    { id: 'name', label: 'Panel', text: p => p.name },
    { id: 'title', label: 'Titre', text: p => p.title || '', render: p => <span translate="no">{p.title}</span> },
    { id: 'buttons', label: 'Boutons', text: labels, render: p => (labels(p) ? <span translate="no">{labels(p)}</span> : '—') },
    { id: 'forms', label: 'Formulaires', text: forms, render: p => (forms(p) ? <span translate="no">{forms(p)}</span> : '—') },
    { id: 'state', label: 'État', text: p => STATES.find(s => s.value === stateOf(p)).label, render: p => <PanelState panel={p} channels={ctx.channels} /> },
  ];
  return (
    <div className="p-4 sm:p-6 space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <h1 className="text-xl font-bold text-ink-1">Panels</h1>
          <p className="text-sm text-ink-3 mt-0.5">Les messages Discord dont les boutons, ou la liste, ouvrent un ticket.</p>
        </div>
        <Link to="/reglages/panels/nouveau" className={PRIMARY}><Plus size={13} aria-hidden="true" />Nouveau panel</Link>
      </div>
      {panels === null ? <Loader2 size={18} className="animate-spin text-ink-4" /> : (
        <DataList id="panels" label="Panels" rows={panels} columns={columns} href={p => `/reglages/panels/${p.id}`} searchLabel="Chercher un panel" empty="Aucun panel créé."
          filters={[{ id: 'etat', label: 'État', options: STATES, match: (p, v) => stateOf(p) === v }]} />
      )}
    </div>
  );
}

import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { LayoutGrid, Loader2, Plus } from 'lucide-react';
import api from '../api';
import { SILENT } from '../utils/serviceForm';
import DataList from './DataList';
import { StateBadge } from './EditorPage';
import { PRIMARY } from './RecordPage';

// Réglages → Catalogue (v5.3, utils/catalog.js): the services the requester can ask for. v16.2: a list;
// each one is written on its own page (pages/ServicePage.jsx)
const count = s => s.fields.filter(f => !SILENT.includes(f.type)).length;
const STATE = [{ value: 'on', label: 'Proposé' }, { value: 'off', label: 'Non proposé' }];
const COLUMNS = [
  { id: 'name', label: 'Service', text: s => s.name, render: s => <span translate="no">{s.icon && <span aria-hidden="true">{`${s.icon} `}</span>}{s.name}</span> },
  { id: 'category', label: 'Catégorie', text: s => s.category || '', render: s => (s.category ? <span translate="no">{s.category}</span> : '—') },
  { id: 'fields', label: 'Champs', text: s => String(count(s)), sort: count },
  { id: 'state', label: 'État', text: s => (s.active ? 'Proposé' : 'Non proposé'), render: s => <StateBadge on={s.active} yes="Proposé" no="Non proposé" /> },
  { id: 'address', label: 'Adresse', text: s => s.address || '', render: s => (s.address ? <span translate="no">{s.address}</span> : '—') },
];

export default function CatalogEditor() {
  const [list, setList] = useState(null);
  useEffect(() => { api.get('/catalog').then(r => setList(r.data.services)).catch(() => setList(false)); }, []);
  if (list === false) return <p className="text-xs text-ink-4">Indisponible.</p>;
  const categories = [...new Set((list || []).map(s => s.category).filter(Boolean))].sort();
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start gap-3">
        <p className="flex-1 min-w-60 text-sm text-ink-3 inline-flex items-start gap-2"><LayoutGrid size={16} className="shrink-0 mt-0.5 text-primary-light" aria-hidden="true" />
          <span>Ce que les demandeurs peuvent demander depuis l'espace membre, rangé par catégorie. Chaque service a son formulaire et décide de ce que devient le ticket. Les questions posées sur Discord se règlent dans « Formulaires ».</span>
        </p>
        <Link to="/reglages/catalogue/nouveau" className={PRIMARY}><Plus size={13} aria-hidden="true" />Nouveau service</Link>
      </div>
      {list === null ? <Loader2 size={16} className="animate-spin text-ink-4" /> : (
        <DataList id="services" label="Services" rows={list} columns={COLUMNS} href={s => `/reglages/catalogue/${s.id}`} searchLabel="Chercher un service" empty="Aucun service pour l'instant."
          filters={[{ id: 'etat', label: 'État', options: STATE, match: (s, v) => !!s.active === (v === 'on') }, ...(categories.length ? [{ id: 'categorie', label: 'Catégorie', options: categories.map(x => ({ value: x, label: x })), match: (s, v) => s.category === v }] : [])]} />
      )}
    </div>
  );
}

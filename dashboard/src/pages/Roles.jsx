import React, { useEffect, useState } from 'react';
import { Loader2, Plus } from 'lucide-react';
import { Link } from 'react-router-dom';
import api from '../api';
import DataList from '../components/DataList';
import { PRIMARY } from '../components/RecordPage';
import TagPill from '../components/TagPill';

// Réglages → Accès par tag: groups of people attached to tags. v20.2: a list that says what is wrong with
// each; a group is written on its page (RolePage.jsx), with who sees more or fewer tickets beside it
const stateOf = r => (!r.tags.length ? 'tags' : !r.members.length ? 'people' : 'ok');
const STATE = { ok: ['En service', 'text-emerald-400'], tags: ['Aucun tag : ne limite rien', 'text-ink-3'], people: ['Personne dedans : seuls les fondateurs voient ces tickets', 'text-amber-400'] };

export default function Roles() {
  const [roles, setRoles] = useState(null);
  useEffect(() => { api.get('/roles').then(r => setRoles(Array.isArray(r.data) ? r.data : [])).catch(() => setRoles(false)); }, []);
  if (roles === false) return <p className="p-6 text-sm text-ink-3">Indisponible.</p>;
  const names = list => list.map(x => x.username || x.name).join(', ');
  const columns = [
    { id: 'name', label: 'Groupe', text: r => r.name, render: r => <span className="inline-flex items-center gap-2"><span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: r.color }} aria-hidden="true" /><span translate="no">{r.name}</span></span> },
    { id: 'tags', label: 'Tags réservés', text: r => names(r.tags), sort: r => r.tags.length, render: r => (r.tags.length ? <span className="inline-flex flex-wrap gap-1">{r.tags.map(t => <TagPill key={t.id} name={t.name} color={t.color} />)}</span> : '—') },
    { id: 'people', label: 'Personnes', text: r => names(r.members), sort: r => r.members.length, render: r => (r.members.length ? <span translate="no">{names(r.members)}</span> : '—') },
    { id: 'state', label: 'État', text: r => STATE[stateOf(r)][0], render: r => <span className={STATE[stateOf(r)][1]}>{STATE[stateOf(r)][0]}</span> },
  ];
  return (
    <div className="p-4 sm:p-6 space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <h1 className="text-xl font-bold text-ink-1">Accès par tag</h1>
          <p className="text-sm text-ink-3 mt-0.5">Un ticket qui porte le tag d'un groupe n'est vu que des personnes du groupe et des fondateurs. Un ticket sans ces tags reste vu selon les grades.</p>
        </div>
        {roles?.length > 0 && <Link to="/reglages/roles/nouveau" className={PRIMARY}><Plus size={13} aria-hidden="true" />Nouveau groupe</Link>}
      </div>
      {roles === null ? <Loader2 size={18} className="animate-spin text-ink-4" aria-label="Chargement" /> : !roles.length ? (
        <section className="rounded-2xl border border-overlay/6 bg-surface-card p-5 space-y-3 max-w-3xl">
          <h2 className="text-sm font-semibold text-ink-1">Aucun groupe : chacun voit les tickets selon son grade</h2>
          <ol className="list-decimal pl-5 space-y-1 text-sm text-ink-2"><li>Choisis un tag, par exemple « Paie » ou « Litige ».</li><li>Choisis les personnes qui peuvent voir ses tickets.</li><li>Vérifie à côté qui ne les verra plus, puis enregistre.</li></ol>
          <Link to="/reglages/roles/nouveau" className={PRIMARY}><Plus size={13} aria-hidden="true" />Créer un premier groupe</Link>
        </section>
      ) : <DataList id="accessgroups" label="Groupes" rows={roles} columns={columns} href={r => `/reglages/roles/${r.id}`} searchLabel="Chercher un groupe" empty="Aucun groupe"
        filters={[{ id: 'etat', label: 'État', options: Object.entries(STATE).map(([value, [label]]) => ({ value, label })), match: (r, v) => stateOf(r) === v }]} />}
    </div>
  );
}

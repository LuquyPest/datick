import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Plus, Users } from 'lucide-react';
import api from '../../api';
import { useAuth } from '../../App';
import DataList from '../../components/DataList';
import { PRIMARY } from '../../components/RecordPage';
import { PILL, tz } from '../../components/planning/shared';

// Every shared planning I see (v22.3): who is in it, and what is to be settled in it
export default function SharedList() {
  const founder = useAuth().user?.role === 'fondateur';
  const [rows, setRows] = useState(null), [issues, setIssues] = useState(null);
  useEffect(() => {
    let live = true;
    api.get('/planning/shared').then(r => { if (live) setRows(Array.isArray(r.data?.plannings) ? r.data.plannings : []); }).catch(() => { if (live) setRows([]); });
    api.get('/planning/attention', { params: { tz: tz() } }).then(r => { if (live) setIssues(r.data?.byPlanning || {}); }).catch(() => { if (live) setIssues({}); });
    return () => { live = false; };
  }, []);
  const count = p => issues?.[p.id] || 0;
  const columns = [
    { id: 'name', label: 'Nom', text: p => `${p.name} ${p.description}`, render: p => <span className="block"><span translate="no">{p.name}</span>{p.description && <span className="block text-xs font-normal text-ink-3" translate="no">{p.description}</span>}</span> },
    { id: 'members', label: 'Membres', text: p => String(p.userIds.length + p.teamIds.length), sort: p => p.userIds.length + p.teamIds.length, render: p => <span>{`${p.userIds.length} personne(s) · ${p.teamIds.length} équipe(s)`}</span> },
    { id: 'issues', label: 'À régler', text: p => String(count(p)), sort: count, render: p => (count(p) ? <span className={`${PILL} bg-amber-500/10 text-amber-400`}>{`${count(p)} à régler`}</span> : issues && <span className="text-ink-3">Rien à régler</span>) },
  ];
  const filters = [{ id: 'etat', label: 'État', options: [{ value: 'regler', label: 'À régler' }], match: p => count(p) > 0 }];
  return (
    <div className="p-4 sm:p-6 space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="mr-auto flex items-center gap-2 text-xl font-bold text-ink-1"><Users size={20} className="text-primary-light" aria-hidden="true" /> Plannings communs</h1>
        <Link to="/planning" className="px-2 py-1.5 text-xs text-primary-light hover:underline">Retour au planning</Link>
        {founder && <Link to="/planning/communs/nouveau" className={PRIMARY}><Plus size={13} aria-hidden="true" />Nouveau planning commun</Link>}
      </div>
      <p className="max-w-3xl text-xs text-ink-3">Un planning partagé par des personnes et des équipes : astreinte, permanence, accueil… Ses membres y posent des créneaux ; chacun retrouve les siens dans son planning et son agenda iCal, et il est prévenu quand ils changent.</p>
      <DataList id="sharedplannings" label="Plannings communs" rows={rows} columns={columns} filters={filters} href={p => `/planning/communs/${p.id}`} defaultSort="name:asc" csv={false} searchLabel="Chercher un planning"
        empty={<><span>{founder ? 'Aucun planning commun pour le moment.' : 'Tu n\'es membre d\'aucun planning commun. Un fondateur peut t\'y ajouter.'}</span>{founder && <>{' '}<Link to="/planning/communs/nouveau" className="text-primary-light underline">En créer un</Link></>}</>} />
    </div>
  );
}

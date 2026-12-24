import React, { useCallback, useEffect, useState } from 'react';
import { Check, Loader2, Plus, Table2 } from 'lucide-react';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import api from '../api';
import { useAuth } from '../App';
import DataList from '../components/DataList';
import { PRIMARY, SECONDARY } from '../components/RecordPage';
import { DOMAINS, PERMISSIONS, STARTERS } from '../utils/permissions';

// Réglages → Grades et permissions (v16.3): a list; each grade is written on its page (GradePage.jsx)
const dot = g => <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: g.color }} aria-hidden="true" />;

// Every grade next to the others, permission by permission
function Compare({ grades }) {
  return (
    <div className="rounded-2xl border border-overlay/6 bg-surface-card overflow-x-auto" tabIndex={0} role="region" aria-label="Comparaison des grades">
      <table className="w-full text-xs">
        <thead><tr className="border-b border-overlay/8">
          <th scope="col" className="text-left px-4 py-3 font-semibold text-ink-2 min-w-52">Permission</th>
          {grades.map(g => <th key={g.id} scope="col" className="px-3 py-3 font-semibold text-ink-1"><Link to={`/reglages/grades/${g.id}`} translate="no" className="inline-flex items-center gap-1.5 hover:underline">{dot(g)}{g.name}</Link></th>)}
        </tr></thead>
        {DOMAINS.map(d => (
          <tbody key={d.id}>
            <tr><th scope="colgroup" colSpan={grades.length + 1} className="text-left px-4 pt-4 pb-1 font-semibold text-ink-3">{d.label}</th></tr>
            {d.items.map(p => (
              <tr key={p.id} className="border-t border-overlay/5">
                <th scope="row" className="text-left px-4 py-2 font-normal text-ink-1">{p.label}</th>
                {grades.map(g => <td key={g.id} className="px-3 py-2 text-center">{g.permissions.includes(p.id) ? <><Check size={14} className="inline text-emerald-400" aria-hidden="true" /><span className="sr-only">Oui</span></> : <><span className="text-ink-4" aria-hidden="true">—</span><span className="sr-only">Non</span></>}</td>)}
              </tr>
            ))}
          </tbody>
        ))}
      </table>
    </div>
  );
}

// v20.2: grades ready to use. Without any grade, those chosen are created together; later, each is a
// model that opens a new grade to read again before saving. Nobody receives one by itself.
function Ready({ grades, may, reload }) {
  const left = STARTERS.filter(s => !grades.some(g => g.name.trim().toLowerCase() === s.name.toLowerCase()));
  const [chosen, setChosen] = useState(['lecture', 'support', 'responsable']), [busy, setBusy] = useState(false);
  if (!left.length) return null;
  const create = async () => {
    setBusy(true);
    try { for (const s of left.filter(x => chosen.includes(x.id))) await api.post('/grades', { name: s.name, color: s.color, parent_id: null, permissions: s.permissions.filter(may) }); toast.success('Grades créés'); } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
    await reload(); setBusy(false);
  };
  const about = s => <span className="min-w-0 wrap-anywhere"><span className="flex items-center gap-2 text-sm font-medium text-ink-1">{dot(s)}{s.name}</span><span className="block text-xs text-ink-3">{s.help}</span><span className="block text-xs text-ink-3">{`${s.permissions.filter(may).length} permission(s) sur ${PERMISSIONS.length}`}</span></span>;
  const card = 'flex items-start gap-2.5 h-full rounded-xl border border-overlay/8 p-3';
  return (
    <section aria-labelledby="grades-prets" className="rounded-2xl border border-overlay/6 bg-surface-card p-4 space-y-3">
      <div><h2 id="grades-prets" className="text-sm font-semibold text-ink-1">{grades.length ? 'Modèles prêts' : 'Commencer avec des grades prêts'}</h2>
        <p className="text-xs text-ink-3">{grades.length ? 'Ouvre un modèle : tu le relis et le changes avant de l\'enregistrer.' : 'Coche ceux qu\'il te faut. Personne ne les reçoit tout seul : tu les donneras ensuite à chaque personne.'}</p></div>
      <ul className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">{left.map(s => <li key={s.id} className="min-w-0">{grades.length
        ? <Link to={`/reglages/grades/nouveau?modele=${s.id}`} className={`${card} hover:border-primary/50`}>{about(s)}</Link>
        : <label className={`${card} cursor-pointer`}><input type="checkbox" checked={chosen.includes(s.id)} onChange={() => setChosen(c => (c.includes(s.id) ? c.filter(x => x !== s.id) : [...c, s.id]))} className="accent-primary mt-0.5 shrink-0" />{about(s)}</label>}</li>)}</ul>
      {!grades.length && <button type="button" onClick={create} disabled={busy || !chosen.length} className={PRIMARY}>{busy && <Loader2 size={12} className="animate-spin" />}Créer ces grades</button>}
    </section>
  );
}

export default function Grades() {
  const { user } = useAuth();
  const [grades, setGrades] = useState(null), [comparing, setComparing] = useState(false);
  const canManage = user?.role === 'fondateur' || user?.permissions?.includes('manage_grades');
  const may = id => user?.role === 'fondateur' || !!user?.permissions?.includes(id);
  const load = useCallback(() => api.get('/grades').then(r => setGrades(Array.isArray(r.data) ? r.data : [])).catch(() => setGrades(false)), []);
  useEffect(() => { load(); }, [load]);
  if (grades === false) return <p className="p-6 text-sm text-ink-3">Indisponible.</p>;
  const parent = g => grades?.find(x => x.id === g.parent_id)?.name || '';
  const columns = [
    { id: 'name', label: 'Grade', text: g => g.name, render: g => <span className="inline-flex items-center gap-2">{dot(g)}<span translate="no">{g.name}</span>{!!g.is_default && <span className="px-1.5 py-0.5 rounded-sm text-[10px] font-semibold bg-amber-500/10 text-amber-400">Défaut</span>}</span> },
    { id: 'permissions', label: 'Permissions', text: g => `${g.permissions.length}/${PERMISSIONS.length}`, sort: g => g.permissions.length },
    { id: 'members', label: 'Personnes', text: g => String(g.user_count), sort: g => g.user_count },
    { id: 'parent', label: 'Sous le grade', text: parent, render: g => (parent(g) ? <span translate="no">{parent(g)}</span> : '—') },
  ];
  return (
    <div className="p-4 sm:p-6 space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <h1 className="text-xl font-bold text-ink-1">Gestion des grades</h1>
          <p className="text-sm text-ink-3 mt-0.5">Un grade donne des droits aux personnes qui le portent. Plusieurs grades s'additionnent ; un fondateur a tous les droits sans grade.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {grades?.length > 1 && <button type="button" aria-pressed={comparing} onClick={() => setComparing(c => !c)} className={SECONDARY}><Table2 size={13} aria-hidden="true" />Comparer</button>}
          {canManage && <Link to="/reglages/grades/nouveau" className={PRIMARY}><Plus size={13} aria-hidden="true" />Nouveau grade</Link>}
        </div>
      </div>
      {grades?.length === 0 && canManage && <Ready grades={grades} may={may} reload={load} />}
      {grades === null ? <Loader2 size={18} className="animate-spin text-ink-4" /> : comparing ? <Compare grades={grades} /> : (
        <DataList id="grades" label="Grades" rows={grades} columns={columns} href={g => `/reglages/grades/${g.id}`} searchLabel="Chercher un grade" empty="Aucun grade configuré"
          filters={[{ id: 'droit', label: 'Donne le droit', options: PERMISSIONS.map(p => ({ value: p.id, label: p.label })), match: (g, v) => g.permissions.includes(v) }]} />
      )}
      {grades?.length > 0 && canManage && !comparing && <Ready grades={grades} may={may} reload={load} />}
    </div>
  );
}

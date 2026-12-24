import React, { useEffect, useState } from 'react';
import { Copy, Loader2, Trash2 } from 'lucide-react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import api from '../api';
import toast from 'react-hot-toast';
import { useAuth } from '../App';
import EditorPage from '../components/EditorPage';
import { PRIMARY, SECONDARY } from '../components/RecordPage';
import useLeaveGuard from '../hooks/useLeaveGuard';
import { DOMAINS, PERMISSIONS, STARTERS, permLabel } from '../utils/permissions';
import { ask } from '../utils/ask';

// Réglages → Grades → one grade (v16.3): its permissions by domain on the left; on the right, before
// saving, who would gain and who would lose what (utils/teamInsight.js on the server)
const LIST = '/reglages/grades', CARD = 'rounded-2xl border border-overlay/6 bg-surface-card p-4 space-y-3';
const BOX = 'w-full bg-surface border border-overlay/8 text-ink-1 rounded-lg px-3 py-2 text-sm focus:outline-hidden focus:border-primary disabled:opacity-60';
const COLORS = ['#6366f1', '#8b5cf6', '#ec4899', '#ef4444', '#f97316', '#eab308', '#22c55e', '#14b8a6', '#3b82f6', '#64748b'];
const NEW = { name: '', color: '#6366f1', parent_id: null, is_default: 0, permissions: [], user_count: 0 };
const key = g => JSON.stringify([g.name.trim(), g.color, g.parent_id || null, !!g.is_default, [...g.permissions].sort()]);

function Line({ sign, tone, items, own = false }) {
  return items.length > 0 && <ul className="space-y-0.5">{items.map(x => <li key={x} className={`text-xs ${tone}`}><span aria-hidden="true">{`${sign} `}</span><span translate={own ? 'no' : undefined}>{x}</span></li>)}</ul>;
}

function Impact({ people, isNew }) {
  if (isNew) return <p className="text-sm text-ink-3">Personne ne porte encore ce grade : le créer ne change les droits de personne.</p>;
  if (people === null) return <p className="text-sm text-ink-3">Change une permission pour voir ici qui gagne et qui perd quoi, avant d'enregistrer.</p>;
  if (people === false) return <p className="text-sm text-ink-3">Indisponible.</p>;
  if (!people.length) return <p role="status" className="text-sm text-ink-2">Aucune personne ne gagne ni ne perd de droit.</p>;
  return (
    <div role="status" className="space-y-2">
      <p className="text-sm text-ink-2">{`${people.length} personne(s) concernée(s)`}</p>
      <ul className="space-y-2">
        {people.map(p => (
          <li key={p.userId} className="rounded-xl border border-overlay/8 p-3 space-y-1.5">
            <p className="text-sm font-medium text-ink-1" translate="no">{p.username}</p>
            {p.gains.length > 0 && <div><p className="text-[11px] text-ink-3">Gagne</p><Line sign="+" tone="text-emerald-400" items={p.gains.map(permLabel)} /></div>}
            {p.losses.length > 0 && <div><p className="text-[11px] text-ink-3">Perd</p><Line sign="−" tone="text-red-400" items={p.losses.map(permLabel)} /></div>}
            {p.seesMore.length > 0 && <div><p className="text-[11px] text-ink-3">Verra aussi les tickets réservés à</p><Line sign="+" tone="text-emerald-400" items={p.seesMore} own /></div>}
            {p.seesLess.length > 0 && <div><p className="text-[11px] text-ink-3">Ne verra plus les tickets réservés à</p><Line sign="−" tone="text-red-400" items={p.seesLess} own /></div>}
          </li>
        ))}
      </ul>
    </div>
  );
}

export default function GradePage() {
  const { gradeId } = useParams(), navigate = useNavigate(), given = useLocation().state?.copy, isNew = gradeId === 'nouveau';
  const [params] = useSearchParams(), model = STARTERS.find(s => s.id === params.get('modele'));
  const { user } = useAuth(), founder = user?.role === 'fondateur', holds = id => founder || user?.permissions?.includes(id);
  const [saved, setSaved] = useState(null), [g, setG] = useState(null), [grades, setGrades] = useState([]), [failed, setFailed] = useState(''), [busy, setBusy] = useState(false), [people, setPeople] = useState(null);
  useEffect(() => {
    setFailed(''); setG(null);
    api.get('/grades').then(r => {
      const list = Array.isArray(r.data) ? r.data : [], found = isNew ? NEW : list.find(x => String(x.id) === gradeId);
      setGrades(list);
      if (found) { setSaved(found); setG(isNew && given ? { ...NEW, ...given } : isNew && model ? { ...NEW, name: model.name, color: model.color, permissions: model.permissions.filter(holds) } : found); } else setFailed('Grade introuvable');
    }).catch(err => setFailed(err.response?.data?.error || 'Erreur'));
  }, [gradeId, isNew]);
  const dirty = !!g && key(g) !== key(saved);
  useLeaveGuard(dirty);
  const change = g && !isNew && (g.parent_id !== saved.parent_id || [...g.permissions].sort().join() !== [...saved.permissions].sort().join()) ? JSON.stringify({ permissions: g.permissions, parent_id: g.parent_id }) : '';
  useEffect(() => {
    if (!change) { setPeople(null); return undefined; }
    let on = true;
    const t = setTimeout(() => api.post(`/grades/${gradeId}/impact`, JSON.parse(change)).then(r => on && setPeople(r.data.people)).catch(() => on && setPeople(false)), 250);
    return () => { on = false; clearTimeout(t); };
  }, [change, gradeId]);
  if (failed) return <p role="alert" className="p-6 text-sm text-ink-3">{failed}</p>;
  if (!g) return <div className="p-10 flex justify-center"><Loader2 size={18} className="animate-spin text-ink-4" /></div>;

  const set = patch => setG(x => ({ ...x, ...patch }));
  const toggle = id => set({ permissions: g.permissions.includes(id) ? g.permissions.filter(x => x !== id) : [...g.permissions, id] });
  const mayChange = founder || saved.permissions.every(holds);
  const act = async fn => { setBusy(true); try { await fn(); } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); } setBusy(false); };
  const save = () => act(async () => {
    const name = g.name.trim();
    if (isNew) {
      const { data } = await api.post('/grades', { name, color: g.color, parent_id: g.parent_id, permissions: g.permissions });
      setSaved({ ...NEW, ...data }); setG({ ...NEW, ...data });
      toast.success('Grade créé'); navigate(`${LIST}/${data.id}`, { replace: true });
      return;
    }
    // The hierarchy is the founders' (the server refuses it to anyone else): sent only when it changes
    await api.patch(`/grades/${g.id}`, { name, color: g.color, ...(g.parent_id !== saved.parent_id ? { parent_id: g.parent_id } : {}), ...(!!g.is_default !== !!saved.is_default ? { is_default: g.is_default ? 1 : 0 } : {}) });
    if (change) await api.put(`/grades/${g.id}/permissions`, { permissions: g.permissions });
    setSaved({ ...g, name }); setG({ ...g, name }); setPeople(null);
    toast.success('Grade mis à jour');
  });
  const copy = () => navigate(`${LIST}/nouveau`, { state: { copy: { name: `${saved.name} (copie)`.slice(0, 80), color: saved.color, parent_id: founder ? saved.parent_id : null, permissions: saved.permissions } } });
  const remove = () => act(async () => {
    const list = (await api.post(`/grades/${g.id}/impact`, { remove: true })).data.people;
    const names = `${list.slice(0, 5).map(p => p.username).join(', ')}${list.length > 5 ? '…' : ''}`;
    if (!await ask(list.length ? `Supprimer le grade « ${saved.name} » ? Les tickets réservés à ce grade deviendront visibles de toute l'équipe, et ${list.length} personne(s) perdront des droits : ${names}` : `Supprimer le grade « ${saved.name} » ? Les tickets réservés à ce grade deviendront visibles de toute l'équipe.`)) return;
    await api.delete(`/grades/${g.id}`);
    toast.success('Grade supprimé'); setG(saved); navigate(LIST);
  });
  return (
    <EditorPage list={LIST} listLabel="Grades" title={g.name || 'Nouveau grade'} dirty={dirty} previewLabel="Qui est concerné" preview={<Impact people={people} isNew={isNew} />}
      badge={!isNew && <span className="text-xs text-ink-3">{`${saved.user_count} personne(s)`}</span>}
      actions={<>
        {!isNew && founder && <button type="button" onClick={remove} disabled={busy} className={`${SECONDARY} hover:text-red-400`}><Trash2 size={12} aria-hidden="true" />Supprimer</button>}
        {!isNew && <button type="button" onClick={copy} disabled={busy || dirty} className={SECONDARY}><Copy size={12} aria-hidden="true" />Copier</button>}
        <button type="button" onClick={save} disabled={busy || !g.name.trim() || (!isNew && !dirty)} className={PRIMARY}>{busy && <Loader2 size={12} className="animate-spin" />}{isNew ? 'Créer le grade' : 'Enregistrer'}</button>
      </>}>
      {isNew && (
        <section className={CARD}>
          <h2 className="text-sm font-semibold text-ink-1">Partir d'un modèle</h2>
          <div className="grid gap-2 sm:grid-cols-2">
            {STARTERS.map(s => <button key={s.id} type="button" onClick={() => set({ name: g.name.trim() && !STARTERS.some(x => x.name === g.name) ? g.name : s.name, color: s.color, permissions: s.permissions.filter(holds) })} className="text-left rounded-xl border border-overlay/8 p-3 hover:border-primary/50"><span className="block text-sm font-medium text-ink-1">{s.name}</span><span className="block text-xs text-ink-3">{s.help}</span></button>)}
          </div>
        </section>
      )}
      <section className={CARD}>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block space-y-1"><span className="block text-xs text-ink-3">Nom du grade</span><input value={g.name} onChange={e => set({ name: e.target.value })} maxLength={80} placeholder="Nom" className={BOX} /></label>
          <label className="block space-y-1"><span className="block text-xs text-ink-3">Sous le grade</span>
            <select value={g.parent_id || ''} disabled={!founder} onChange={e => set({ parent_id: e.target.value ? Number(e.target.value) : null })} className={BOX}>
              <option value="">Aucun</option>{grades.filter(x => x.id !== g.id).map(x => <option key={x.id} value={x.id}>{x.name}</option>)}
            </select>
          </label>
        </div>
        <p className="text-xs text-ink-3">{founder ? 'Un ticket réservé à un grade est vu des personnes de ce grade et des grades au-dessus.' : 'Seul un fondateur peut changer la hiérarchie des grades.'}</p>
        <div role="group" aria-label="Couleur" className="flex flex-wrap items-center gap-2">
          {COLORS.map(c => <button key={c} type="button" aria-label={`Couleur ${c}`} aria-pressed={g.color === c} onClick={() => set({ color: c })} className={`w-7 h-7 rounded-full border-2 ${g.color === c ? 'border-ink-1 scale-110' : 'border-transparent'}`} style={{ backgroundColor: c }} />)}
          <input type="color" value={g.color} onChange={e => set({ color: e.target.value })} aria-label="Couleur personnalisée" className="w-9 h-7 rounded-lg cursor-pointer bg-transparent border border-overlay/8" />
        </div>
        {!isNew && <label className="flex items-start gap-2 text-sm text-ink-2"><input type="checkbox" checked={!!g.is_default} onChange={e => set({ is_default: e.target.checked ? 1 : 0 })} className="accent-primary mt-0.5" />Grade par défaut : donné à chaque nouvelle personne de l'équipe</label>}
      </section>
      {!mayChange && <p className="text-sm text-ink-3">Ce grade donne des droits que tu n'as pas : ses permissions ne sont modifiables que par un fondateur.</p>}
      {DOMAINS.map(d => (
        <fieldset key={d.id} className={CARD}>
          <legend className="float-left w-full text-sm font-semibold text-ink-1">{d.label} <span className="font-normal text-xs text-ink-3">{`${d.items.filter(p => g.permissions.includes(p.id)).length}/${d.items.length}`}</span></legend>
          {d.sensitive && <p className="clear-both text-xs text-amber-400">Droits sensibles : ils changent le fonctionnement de l'espace ou les droits des autres.</p>}
          <div className="clear-both divide-y divide-overlay/5">
            {d.items.map(p => (
              <label key={p.id} className="flex items-start gap-3 py-2.5 cursor-pointer">
                <input type="checkbox" checked={g.permissions.includes(p.id)} disabled={!mayChange || !holds(p.id)} onChange={() => toggle(p.id)} aria-describedby={`aide-${p.id}`} className="accent-primary mt-0.5" />
                <span className="min-w-0"><span className="block text-sm text-ink-1">{p.label}</span><span id={`aide-${p.id}`} className="block text-xs text-ink-3">{p.help}</span></span>
              </label>
            ))}
          </div>
        </fieldset>
      ))}
      {!isNew && saved.user_count > 0 && <p className="text-sm"><Link to={`/reglages/equipe?grade=${g.id}`} className="text-primary-light hover:underline">Voir les personnes de ce grade</Link></p>}
      <p className="sr-only">{`${g.permissions.length} permission(s) sur ${PERMISSIONS.length}`}</p>
    </EditorPage>
  );
}

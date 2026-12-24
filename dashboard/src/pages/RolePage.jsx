import React, { useEffect, useState } from 'react';
import { Loader2, Trash2, TriangleAlert } from 'lucide-react';
import { useNavigate, useParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import api from '../api';
import EditorPage from '../components/EditorPage';
import { PRIMARY, SECONDARY } from '../components/RecordPage';
import { ColorChoice } from '../components/TagPill';
import useLeaveGuard from '../hooks/useLeaveGuard';
import { ask } from '../utils/ask';
import { PeopleEffect } from './team/Effect';

// Réglages → Accès par tag → one group (v20.2): its tags and its people on the left; on the right, before
// saving, who will see more tickets and who will see fewer (utils/teamCare.js on the server)
const LIST = '/reglages/roles', CARD = 'rounded-2xl border border-overlay/6 bg-surface-card p-4 space-y-3';
const NEW = { name: '', color: '#6366f1', members: [], tags: [] };
const key = g => JSON.stringify([g.name.trim(), g.color, [...g.members].sort(), [...g.tags].sort()]);

function Choices({ label, options, value, onChange, empty }) {
  if (!options.length) return <p className="text-sm text-ink-3">{empty}</p>;
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-1.5">{options.map(o => {
      const on = value.includes(o.id);
      return <button key={o.id} type="button" aria-pressed={on} onClick={() => onChange(on ? value.filter(x => x !== o.id) : [...value, o.id])} translate="no" className={`tap inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-sm ${on ? 'bg-primary/15 border-primary/40 text-ink-1' : 'border-overlay/8 text-ink-3 hover:text-ink-1'}`}>{o.color && <span className="w-2 h-2 rounded-full" style={{ backgroundColor: o.color }} aria-hidden="true" />}{o.name}</button>;
    })}</div>
  );
}

function Effect({ d, dirty }) {
  if (d === false) return <p className="text-sm text-ink-3">Indisponible.</p>;
  if (!d) return <Loader2 size={16} className="animate-spin text-ink-4" aria-label="Chargement" />;
  return (
    <div className="space-y-3">
      <p className="text-sm text-ink-2">{`${d.tickets} ticket(s) ouvert(s) portent un de ces tags.`}</p>
      {d.alone && <p className="flex items-start gap-2 rounded-xl border border-amber-500/25 bg-amber-500/8 p-3 text-sm text-ink-1"><TriangleAlert size={15} className="shrink-0 mt-0.5 text-amber-400" aria-hidden="true" />Personne de l'équipe n'est dans ce groupe : seuls les fondateurs verront ces tickets.</p>}
      {dirty ? <PeopleEffect list={d.people} /> : <p className="text-sm text-ink-3">Change un tag ou une personne pour voir ici qui verra plus ou moins de tickets, avant d'enregistrer.</p>}
    </div>
  );
}

export default function RolePage() {
  const { roleId } = useParams(), navigate = useNavigate(), isNew = roleId === 'nouveau';
  const [saved, setSaved] = useState(null), [g, setG] = useState(null), [ctx, setCtx] = useState({ staff: [], tags: [] }), [failed, setFailed] = useState(''), [busy, setBusy] = useState(false), [effect, setEffect] = useState(null);
  useEffect(() => {
    setG(null); setFailed('');
    Promise.all([api.get('/roles'), api.get('/users'), api.get('/tags')]).then(([r, u, t]) => {
      const found = isNew ? NEW : (Array.isArray(r.data) ? r.data : []).find(x => String(x.id) === roleId);
      if (!found) { setFailed('Groupe introuvable'); return; }
      const mine = isNew ? NEW : { id: found.id, name: found.name, color: found.color, members: found.members.map(m => m.user_id), tags: found.tags.map(x => x.id) };
      // Founders see everything: only those already in the group are shown
      setCtx({ staff: (u.data || []).filter(x => x.role === 'support' || (x.role === 'fondateur' && mine.members.includes(x.user_id))).map(x => ({ id: x.user_id, name: x.username })), tags: (t.data || []).map(x => ({ id: x.id, name: x.name, color: x.color })) });
      setSaved(mine); setG(mine);
    }).catch(err => setFailed(err.response?.data?.error || 'Erreur'));
  }, [roleId, isNew]);
  const dirty = !!g && key(g) !== key(saved);
  useLeaveGuard(dirty);
  const body = g ? JSON.stringify({ id: g.id, userIds: g.members, tagIds: g.tags }) : '';
  useEffect(() => {
    if (!body) return undefined;
    let on = true;
    const t = setTimeout(() => api.post('/team-care/groups/preview', JSON.parse(body)).then(r => on && setEffect(r.data)).catch(() => on && setEffect(false)), 250);
    return () => { on = false; clearTimeout(t); };
  }, [body]);
  if (failed) return <p role="alert" className="p-6 text-sm text-ink-3">{failed}</p>;
  if (!g) return <div className="p-10 flex justify-center"><Loader2 size={18} className="animate-spin text-ink-4" aria-label="Chargement" /></div>;
  const set = patch => setG(x => ({ ...x, ...patch }));
  const act = async fn => { setBusy(true); try { await fn(); } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); } setBusy(false); };
  const save = () => act(async () => {
    const name = g.name.trim(), same = (a, b) => [...a].sort().join() === [...b].sort().join();
    let id = g.id;
    if (isNew) id = (await api.post('/roles', { name, color: g.color })).data.id;
    else if (name !== saved.name || g.color !== saved.color) await api.patch(`/roles/${id}`, { name, color: g.color });
    // The people first: a tag then never hides its tickets from those who keep them
    if (!same(g.members, saved.members)) await api.put(`/roles/${id}/members`, { userIds: g.members });
    if (!same(g.tags, saved.tags)) await api.put(`/roles/${id}/tags`, { tagIds: g.tags });
    setSaved({ ...g, id, name }); setG({ ...g, id, name });
    toast.success(isNew ? 'Groupe créé' : 'Groupe enregistré');
    if (isNew) navigate(`${LIST}/${id}`, { replace: true });
  });
  const remove = () => act(async () => {
    const list = (await api.post('/team-care/groups/preview', { id: g.id, remove: true })).data.people.filter(p => p.ticketsMore > 0);
    const names = `${list.slice(0, 5).map(p => p.username).join(', ')}${list.length > 5 ? '…' : ''}`;
    if (!await ask(list.length ? `Supprimer le groupe « ${saved.name} » ? ${list.length} personne(s) verront des tickets qui leur étaient cachés : ${names}` : `Supprimer le groupe « ${saved.name} » ?`)) return;
    await api.delete(`/roles/${g.id}`);
    toast.success('Groupe supprimé'); setG(saved); navigate(LIST);
  });
  return (
    <EditorPage list={LIST} listLabel="Accès par tag" title={g.name || 'Nouveau groupe'} dirty={dirty} previewLabel="Qui verra quoi" preview={<Effect d={effect} dirty={dirty} />}
      actions={<>
        {!isNew && <button type="button" onClick={remove} disabled={busy} className={`${SECONDARY} hover:text-red-400`}><Trash2 size={12} aria-hidden="true" />Supprimer</button>}
        <button type="button" onClick={save} disabled={busy || !g.name.trim() || !dirty} className={PRIMARY}>{busy && <Loader2 size={12} className="animate-spin" />}{isNew ? 'Créer le groupe' : 'Enregistrer'}</button>
      </>}>
      <section className={CARD}>
        <label className="block space-y-1"><span className="block text-xs text-ink-3">Nom du groupe</span><input value={g.name} onChange={e => set({ name: e.target.value })} maxLength={80} className="w-full bg-surface border border-overlay/8 text-ink-1 rounded-lg px-3 py-2 text-sm focus:outline-hidden focus:border-primary" /></label>
        <div className="space-y-1.5"><p className="text-xs text-ink-3">Couleur</p><ColorChoice value={g.color} onChange={color => set({ color })} /></div>
      </section>
      <section className={CARD}>
        <h2 className="text-sm font-semibold text-ink-1">Les tickets qui portent ces tags</h2>
        <p className="text-xs text-ink-3">Un ticket qui porte les tags de deux groupes est vu des personnes de l'un ou de l'autre.</p>
        <Choices label="Tags" options={ctx.tags} value={g.tags} onChange={tags => set({ tags })} empty="Aucun tag dans l'espace : crée-les dans Réglages → Tags." />
      </section>
      <section className={CARD}>
        <h2 className="text-sm font-semibold text-ink-1">… ne sont vus que de ces personnes</h2>
        <p className="text-xs text-ink-3">Et des fondateurs, toujours. Il leur faut aussi le droit « Voir les tickets », donné par un grade.</p>
        <Choices label="Personnes" options={ctx.staff} value={g.members} onChange={members => set({ members })} empty="Personne d'autre que les fondateurs dans l'équipe." />
      </section>
    </EditorPage>
  );
}

import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Info, RefreshCw, WrenchIcon } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../api';
import DataList from '../../components/DataList';
import SpaceModeCard from '../../components/SpaceModeCard';
import { SPACE_SHORT } from '../../utils/spaceWaiting';
import { fmtDate, fmtDay } from '../../utils/format';
import { STATUS, SpaceIcon, StatusTag } from './space/Dialogs';

// A space without a Discord server (v4): tickets by e-mail, member space and dashboard only
function NewSpace({ onCreated, spaces = [] }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [templateId, setTemplateId] = useState('');
  const [busy, setBusy] = useState(false);
  const create = async e => {
    e.preventDefault();
    setBusy(true);
    try { await api.post('/instance/guilds', { name, templateId: templateId || undefined }); toast.success(templateId ? `Espace « ${name} » créé avec la configuration du modèle` : `Espace « ${name} » créé`); setName(''); setTemplateId(''); setOpen(false); onCreated(); }
    catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
    setBusy(false);
  };
  if (!open) return (
    <button onClick={() => setOpen(true)} className="flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold bg-primary text-white">
      Créer un espace
    </button>
  );
  return (
    <form onSubmit={create} className="flex flex-wrap items-center gap-2">
      <input value={name} onChange={e => setName(e.target.value)} maxLength={100} autoFocus required placeholder="Nom de l'espace" aria-label="Nom de l'espace"
        className="bg-surface border border-overlay/8 rounded-xl px-3 py-2 text-sm text-ink-1 w-56" />
      <select value={templateId} onChange={e => setTemplateId(e.target.value)} aria-label="Reprendre la configuration de" title="Statuts, sujets, champs, grades, tags, formulaires, SLA, règles, catalogue, modèles et base de connaissances ; jamais l'équipe, les tickets ni les salons Discord"
        className="bg-surface border border-overlay/8 rounded-xl px-3 py-2 text-sm text-ink-1 max-w-56">
        <option value="">Configuration vierge</option>
        {spaces.filter(g => g.status === 'active').map(g => <option key={g.id} value={g.id}>{`Comme « ${g.name || g.id} »`}</option>)}
      </select>
      <button type="submit" disabled={busy || !name.trim()} className="px-4 py-2 rounded-xl text-sm font-semibold bg-primary text-white disabled:opacity-50">Créer</button>
      <button type="button" onClick={() => setOpen(false)} className="px-3 py-2 rounded-xl text-sm text-ink-3 hover:text-ink-1">Annuler</button>
    </form>
  );
}

const RANK = { error: 0, warn: 1, info: 2 };
const rank = s => (s.waiting.length ? RANK[s.waiting[0].level] * 100 - s.waiting.length : 1000);
const waitText = w => `${SPACE_SHORT[w.id] || w.id}${w.n ? ` (${w.n}${w.id === 'storage' ? ' %' : ''})` : ''}`;
function WaitTags({ items }) {
  return (
    <span className="inline-flex flex-wrap gap-1 justify-end sm:justify-start">
      {items.map(w => {
        const Icon = w.level === 'info' ? Info : AlertTriangle, tone = { error: 'text-red-300 bg-red-500/10', warn: 'text-amber-300 bg-amber-500/10', info: 'text-ink-2 bg-overlay/5' }[w.level];
        return <span key={w.id} className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[11px] ${tone}`}><Icon size={11} aria-hidden="true" /><span>{waitText(w)}</span></span>;
      })}
    </span>
  );
}

// Instance → Espaces (v21.5): each space with what waits in it, worst first; the rest is on its page
export default function Guilds() {
  const [spaces, setSpaces] = useState(null), [mode, setMode] = useState(null), [busy, setBusy] = useState(false); // mode (v10): { mode, guildId, spaces }
  const load = () => {
    setBusy(true);
    api.get('/instance/spaces').then(r => setSpaces(r.data)).catch(() => { toast.error('Erreur chargement'); setSpaces(s => s || false); }).finally(() => setBusy(false));
    api.get('/instance/space-mode').then(r => setMode(r.data)).catch(() => {});
  };
  useEffect(() => { load(); }, []);

  const columns = useMemo(() => [
    { id: 'name', label: 'Espace', text: s => `${s.name} ${s.id}`, sort: s => s.name, render: s => <span className="inline-flex items-center gap-2.5"><SpaceIcon space={s} size="w-7 h-7" /><span translate="no">{s.name || s.id}</span></span> },
    { id: 'waiting', label: 'Ce qui attend', text: s => s.waiting.map(waitText).join(', '), sort: rank, render: s => (s.waiting.length ? <WaitTags items={s.waiting} /> : <span className="text-ink-4">Rien</span>) },
    { id: 'status', label: 'Statut', text: s => STATUS[s.status]?.label || s.status, render: s => <span className="inline-flex flex-wrap items-center gap-1.5"><StatusTag status={s.status} />{s.maintenance && <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-orange-300"><WrenchIcon size={11} aria-hidden="true" />Maintenance</span>}</span> },
    { id: 'open', label: 'Tickets ouverts', text: s => String(s.usage?.open ?? ''), sort: s => s.usage?.open ?? null },
    { id: 'staff', label: 'Équipe', text: s => String(s.usage?.staff ?? ''), sort: s => s.usage?.staff ?? null },
    { id: 'discord', label: 'Discord', text: s => (!s.discord.linked ? 'Sans Discord' : s.discord.present === false ? 'Relié, bot absent' : 'Relié') },
    { id: 'last', label: 'Dernière activité', text: s => (s.lastActivityAt ? fmtDate(s.lastActivityAt) : ''), sort: s => (s.lastActivityAt ? +new Date(s.lastActivityAt) : null) },
    { id: 'owner', label: 'Propriétaire', off: true, text: s => `${s.owner.name || ''} ${s.owner.id || ''}`.trim(), render: s => <span translate="no">{s.owner.name || s.owner.id}</span> },
    { id: 'members', label: 'Membres', off: true, text: s => String(s.memberCount ?? ''), sort: s => s.memberCount ?? null },
    { id: 'created', label: 'Créé le', off: true, text: s => (s.createdAt ? fmtDay(s.createdAt) : ''), sort: s => (s.createdAt ? +new Date(s.createdAt) : null) },
    { id: 'guid', label: 'Identifiant', off: true, text: s => s.id, render: s => <code translate="no">{s.id}</code> },
  ], []);
  const filters = useMemo(() => [
    { id: 'attente', label: 'Ce qui attend', options: [{ value: 'oui', label: 'À traiter' }, { value: 'non', label: 'Rien à faire' }], match: (s, v) => (v === 'oui') === s.waiting.some(w => w.level !== 'info') },
    { id: 'statut', label: 'Statut', options: [{ value: 'active', label: 'Actif' }, { value: 'suspended', label: 'Suspendu' }], match: (s, v) => s.status === v },
    { id: 'discord', label: 'Discord', options: [{ value: 'oui', label: 'Relié' }, { value: 'non', label: 'Sans Discord' }], match: (s, v) => (v === 'oui') === s.discord.linked },
  ], []);
  const waiting = (spaces || []).filter(s => s.waiting.some(w => w.level !== 'info')).length;

  return (
    <div className="p-6 space-y-5 max-w-6xl">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-lg font-bold text-ink-1">Espaces</h1>
          {spaces && <p className="text-sm text-ink-3"><span>{`${spaces.length} espace(s) enregistré(s)`}</span> · <span>{waiting ? `${waiting} à traiter` : 'rien n\'attend'}</span></p>}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {!(mode?.mode === 'single' && mode.guildId) && <NewSpace onCreated={load} spaces={spaces || []} />}
          <button type="button" onClick={load} disabled={busy} className="flex items-center gap-2 px-4 py-2 rounded-xl text-sm text-ink-3 hover:text-ink-1 hover:bg-overlay/5 transition-all border border-overlay/6">
            <RefreshCw size={14} className={busy ? 'animate-spin motion-reduce:animate-none' : ''} aria-hidden="true" />Actualiser
          </button>
        </div>
      </div>
      {spaces === false ? <p role="alert" className="text-sm text-ink-3">Indisponible.</p>
        : <DataList id="instanceSpaces" label="Espaces de l'instance" rows={spaces} columns={columns} filters={filters} href={s => `/instance/guilds/${s.id}`} defaultSort="waiting:asc" empty="Aucun espace pour le moment. Crée le premier, ou invite le bot sur un serveur Discord." searchLabel="Rechercher un espace" />}
      <SpaceModeCard key={`${mode?.mode}-${mode?.guildId}`} mode={mode} onChange={m => { setMode(m); load(); }} />
    </div>
  );
}

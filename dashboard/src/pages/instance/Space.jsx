import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { ArchiveRestore, Building2, Loader2, Pause, Play, Trash2, WrenchIcon } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../api';
import ChartData from '../../components/ChartData';
import RecordPage, { Property, SECONDARY } from '../../components/RecordPage';
import SpaceRestoreModal from '../../components/SpaceRestoreModal';
import Waiting from '../../components/Waiting';
import { sayDetails } from '../../utils/auditText';
import { fmtDate, fmtDay } from '../../utils/format';
import { spaceWaiting } from '../../utils/spaceWaiting';
import { ConfirmModal, SpaceIcon, StatusTag } from './space/Dialogs';
import Discord from './space/Discord';
import Founders from './space/Founders';
import { ACTION_LABELS } from './journalLabels';

const CARD = 'rounded-2xl border border-overlay/6 bg-surface-card';
const MB = b => (b && b < 1048576 ? '< 1' : Math.round(b / 1048576).toLocaleString());
const REASON = { admin: 'Par le propriétaire de l\'instance', bot_removed: 'Le bot a été retiré du serveur', single_space: 'L\'instance ne sert plus qu\'un espace' };

function Fact({ label, value, sub }) {
  return <div className={`${CARD} px-4 py-3`}><p className="text-xs text-ink-3">{label}</p><p className="mt-1 text-2xl font-bold text-ink-1 tabular-nums">{value ?? '—'}</p>{sub && <p className="text-xs text-ink-3">{sub}</p>}</div>;
}

function Now({ s }) {
  const daily = s.daily.map(d => ({ ...d, label: fmtDate(Date.now() - d.ago * 864e5, { day: '2-digit', month: '2-digit' }) }));
  return (
    <>
      <Waiting items={s.waiting} words={spaceWaiting(s.id)} calm="Rien n'attend dans cet espace." />
      {s.usage && (
        <div className="grid grid-cols-[repeat(auto-fit,minmax(9rem,1fr))] gap-3">
          <Fact label="Tickets ouverts" value={s.usage.open} sub={`${s.usage.tickets} au total`} />
          <Fact label="Ouverts sur 30 jours" value={s.usage.opened30d} sub={`${s.usage.closed30d} fermés`} />
          <Fact label="Équipe" value={s.usage.staff} sub={`${s.usage.founders} fondateur(s)`} />
        </div>
      )}
      {daily.length > 0 && (
        <section className={`${CARD} p-4`} aria-labelledby="usage">
          <h2 id="usage" className="mb-3 text-sm font-semibold text-ink-1">Tickets ouverts et fermés par jour (30 jours)</h2>
          <ResponsiveContainer width="100%" height={200}>
            <BarChart data={daily} margin={{ top: 4, right: 4, bottom: 0, left: -24 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
              <XAxis dataKey="label" tick={{ fill: 'var(--text-3)', fontSize: 11 }} axisLine={false} tickLine={false} interval="preserveStartEnd" />
              <YAxis allowDecimals={false} tick={{ fill: 'var(--text-3)', fontSize: 11 }} axisLine={false} tickLine={false} />
              <Tooltip cursor={{ fill: 'rgba(128,128,128,0.08)' }} contentStyle={{ background: 'var(--color-surface-elevated)', border: '1px solid var(--border)', borderRadius: 12, fontSize: 12 }} />
              <Legend formatter={v => <span className="text-xs text-ink-2">{v}</span>} iconSize={10} />
              <Bar dataKey="opened" name="Ouverts" fill="var(--viz-1)" radius={[3, 3, 0, 0]} maxBarSize={10} />
              <Bar dataKey="closed" name="Fermés" fill="var(--viz-2)" radius={[3, 3, 0, 0]} maxBarSize={10} />
            </BarChart>
          </ResponsiveContainer>
          <ChartData label="Tickets ouverts et fermés par jour (30 jours)" data={daily} x={['Jour', 'label']} series={[['Ouverts', 'opened'], ['Fermés', 'closed']]} />
        </section>
      )}
      <p className="text-xs text-ink-3">Cette fiche montre des nombres et des dates, jamais le contenu d'un ticket.</p>
    </>
  );
}

function Data({ s, onRestore }) {
  const max = s.storage.limitMb * 1048576, b = s.backup, late = s.schema.version !== s.schema.latest;
  const rows = [
    ['Base de données', !s.readable ? 'Illisible' : late ? `Version ${s.schema.version ?? '?'} : la dernière est ${s.schema.latest}` : `À jour (version ${s.schema.version})`, '/instance/health?partie=taches', 'État des bases'],
    ['Pièces jointes et images', max ? `${s.storage.files} fichier(s), ${MB(s.storage.bytes)} Mo sur ${MB(max)} Mo` : `${s.storage.files} fichier(s), ${MB(s.storage.bytes)} Mo, sans limite`, '/instance/health?partie=services', 'Régler la limite'],
    ['Sauvegarde de l\'espace', !b?.on ? 'Pas de sauvegarde planifiée par ses fondateurs' : b.lastAt ? b.lastOk ? `Dernière réussie : ${fmtDate(b.lastAt)}` : `Dernière échouée : ${fmtDate(b.lastAt)}` : 'Planifiée, pas encore passée', '/instance/health?partie=sauvegardes', 'Sauvegardes de l\'instance'],
  ];
  return (
    <>
      <ul className={`${CARD} divide-y divide-overlay/5`}>
        {rows.map(([title, text, to, action]) => (
          <li key={title} className="flex flex-wrap items-center gap-3 px-4 py-3"><div className="flex-1 min-w-48"><p className="text-sm font-medium text-ink-1">{title}</p><p className="text-xs text-ink-3">{text}</p></div><Link to={to} className={SECONDARY}>{action}</Link></li>
        ))}
      </ul>
      <section className={`${CARD} p-4 space-y-2`} aria-labelledby="restaurer">
        <h2 id="restaurer" className="text-sm font-semibold text-ink-1">Restaurer une sauvegarde</h2>
        <p className="text-xs text-ink-3">Le contenu de l'espace est remplacé par celui de l'archive. Une confirmation est demandée avant.</p>
        <button type="button" onClick={onRestore} className={SECONDARY}><ArchiveRestore size={13} aria-hidden="true" />Choisir une sauvegarde</button>
      </section>
    </>
  );
}

// What the owner of the instance did in this space (the journal of the space itself belongs to its founders)
function History({ id }) {
  const [d, setD] = useState(null);
  useEffect(() => { api.get('/instance/audit', { params: { guild_id: id } }).then(r => setD(r.data)).catch(() => setD(false)); }, [id]);
  if (d === null) return <Loader2 size={16} className="animate-spin text-ink-4" />;
  if (!d || !d.rows.length) return <p className="text-sm text-ink-3">{d ? 'Rien n\'a encore été changé dans cet espace depuis l\'instance.' : 'Indisponible.'}</p>;
  return (
    <>
      <ol className={`${CARD} divide-y divide-overlay/5`}>
        {d.rows.map(r => (
          <li key={r.id} className="px-4 py-3 text-xs text-ink-3">
            <p className="text-sm text-ink-1">{ACTION_LABELS[r.action] || r.action}</p>
            <p><span translate="no">{r.actor_name}</span> · <time>{fmtDate(r.created_at)}</time></p>
            {r.details && <p className="wrap-anywhere">{sayDetails(typeof r.details === 'string' ? JSON.parse(r.details) : r.details)}</p>}
          </li>
        ))}
      </ol>
      {d.total > d.rows.length && <Link to={`/instance/journal?espace=${id}`} className="text-sm text-primary-light underline">Voir tout le journal de cet espace</Link>}
    </>
  );
}

// Instance → Espaces → one space (v21.5, utils/instanceSpaces.js)
export default function Space() {
  const { guildId } = useParams(), navigate = useNavigate();
  const [s, setS] = useState(null), [confirm, setConfirm] = useState(null), [restore, setRestore] = useState(false), [busy, setBusy] = useState(false);
  const load = useCallback(() => api.get(`/instance/spaces/${guildId}`).then(r => setS(r.data)).catch(err => setS(old => old || { error: err.response?.data?.error || 'Indisponible.' })), [guildId]);
  useEffect(() => { setS(null); load(); }, [load]);
  if (!s) return <div className="p-6"><Loader2 size={18} className="animate-spin text-ink-4" /></div>;
  if (s.error) return <div className="p-6 space-y-3"><p role="alert" className="text-sm text-ink-2">{s.error}</p><Link to="/instance/guilds" className="text-sm text-primary-light underline">Retour aux espaces</Link></div>;

  const act = async action => {
    setConfirm(null); setBusy(true);
    try {
      if (action === 'suspend') { await api.patch(`/instance/guilds/${s.id}/suspend`); toast.success(`${s.name} suspendu`); }
      if (action === 'reactivate') { await api.patch(`/instance/guilds/${s.id}/reactivate`); toast.success(`${s.name} réactivé`); }
      if (action === 'maintenance') {
        await api.patch(`/instance/guilds/${s.id}/maintenance`, { enabled: !s.maintenance });
        toast.success(s.maintenance ? `Mode maintenance désactivé pour ${s.name}` : `Mode maintenance activé pour ${s.name}`);
      }
      if (action === 'delete') {
        const { data } = await api.delete(`/instance/guilds/${s.id}`);
        if (data.wasInDiscord && !data.leftDiscord) toast.error(`${s.name} supprimé, mais le bot n'a pas pu quitter le serveur Discord`);
        else toast.success(data.leftDiscord ? `${s.name} supprimé — le bot a quitté le serveur` : `${s.name} supprimé`);
        navigate('/instance/guilds', { replace: true });
        return;
      }
      await load();
    } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
    setBusy(false);
  };
  const tabs = [
    { id: 'maintenant', label: 'En ce moment', content: <Now s={s} /> },
    { id: 'fondateurs', label: 'Fondateurs', count: s.usage?.founders, content: <Founders space={s} onChange={load} /> },
    { id: 'discord', label: 'Discord', content: <Discord space={s} onChange={load} /> },
    { id: 'donnees', label: 'Données', content: <Data s={s} onRestore={() => setRestore(true)} /> },
    { id: 'journal', label: 'Journal', content: <History id={s.id} /> },
  ];
  return (
    <>
      {confirm && <ConfirmModal danger={confirm === 'delete'} onCancel={() => setConfirm(null)} onConfirm={() => act(confirm)}
        message={confirm === 'delete' ? `Supprimer définitivement ${s.name} et toute sa base de données ? Le bot quittera aussi le serveur Discord.` : confirm === 'suspend' ? `Suspendre l'espace ${s.name} ?` : `Réactiver l'espace ${s.name} ?`} />}
      {restore && <SpaceRestoreModal guild={{ guild_id: s.id, guild_name: s.name }} onClose={() => setRestore(false)} onDone={load} />}
      <RecordPage list="/instance/guilds" listLabel="Espaces" icon={Building2} title={s.name || s.id} tabs={tabs}
        badge={<span className="inline-flex flex-wrap items-center gap-1.5"><StatusTag status={s.status} />{s.maintenance && <span className="inline-flex items-center gap-1 text-xs font-semibold text-orange-300"><WrenchIcon size={12} aria-hidden="true" />Maintenance</span>}</span>}
        subtitle={s.testOf ? 'Espace d\'essai' : s.demo ? 'Espace de démonstration' : null}
        actions={<>
          <button type="button" disabled={busy} onClick={() => act('maintenance')} className={SECONDARY}><WrenchIcon size={13} aria-hidden="true" />{s.maintenance ? 'Désactiver maintenance' : 'Mode maintenance'}</button>
          {s.status === 'active' && <button type="button" disabled={busy} onClick={() => setConfirm('suspend')} className={SECONDARY}><Pause size={13} aria-hidden="true" />Suspendre</button>}
          {s.status === 'suspended' && <button type="button" disabled={busy} onClick={() => setConfirm('reactivate')} className={SECONDARY}><Play size={13} aria-hidden="true" />Réactiver</button>}
          <button type="button" disabled={busy} onClick={() => setConfirm('delete')} className={`${SECONDARY} text-red-400! hover:border-red-500/40!`}><Trash2 size={13} aria-hidden="true" />Supprimer</button>
        </>}
        side={<>
          {s.icon && <SpaceIcon space={s} size="w-10 h-10" />}
          {s.status === 'suspended' && REASON[s.reason] && <Property label="Suspendu">{REASON[s.reason]}</Property>}
          <Property label="Propriétaire"><span translate="no">{s.owner.name || s.owner.id || '—'}</span></Property>
          <Property label="Discord">{!s.discord.linked ? 'Sans Discord' : s.discord.present === false ? 'Relié, bot absent' : 'Relié'}</Property>
          <Property label="Membres Discord">{s.memberCount ?? '—'}</Property>
          <Property label="Dernière activité">{s.lastActivityAt ? fmtDate(s.lastActivityAt) : 'Aucune'}</Property>
          <Property label="Créé le">{s.createdAt ? fmtDay(s.createdAt) : '—'}</Property>
          <Property label="Identifiant"><code translate="no" className="wrap-anywhere">{s.id}</code></Property>
          {s.test && <Property label={s.testOf ? 'Espace réel' : 'Espace d\'essai'}><Link to={`/instance/guilds/${s.test.id}`} className="text-primary-light underline" translate="no">{s.test.name}</Link></Property>}
        </>} />
    </>
  );
}

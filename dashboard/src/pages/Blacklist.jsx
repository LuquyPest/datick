import React, { useCallback, useEffect, useState } from 'react';
import { Loader2, Plus } from 'lucide-react';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import api from '../api';
import BlockForm from '../components/BlockForm';
import DataList, { eachRow } from '../components/DataList';
import KindIcon, { KIND } from '../components/KindIcon';
import ObjectPicker from '../components/ObjectPicker';
import { PRIMARY, SECONDARY } from '../components/RecordPage';
import { confirmToast } from '../utils/confirmToast';
import { fmtDate } from '../utils/format';

// Réglages → Blacklist (v16.5): people chosen by name among the contacts, whatever they write from,
// with their last tickets in sight before deciding
const MAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/, DISCORD = /^\d{17,20}$/, SMALL = 'tap text-xs text-primary-light hover:underline';
const search = q => api.get('/profiles', { params: { q } }).then(r => {
  const found = (r.data?.members || []).slice(0, 8).map(m => ({ id: m.member_id, name: m.tag || m.member_id, detail: [m.email, `${m.tickets} ticket(s)`].filter(Boolean).join(' · ') }));
  // An address or an account that never wrote can be blocked too
  if (MAIL.test(q) && !found.some(m => m.detail.toLowerCase().includes(q.toLowerCase()))) found.push({ id: '', email: q, name: q });
  if (DISCORD.test(q) && !found.some(m => m.id === q)) found.push({ id: q, name: q });
  return found;
});

function LastTickets({ tickets }) {
  return (
    <section className="rounded-2xl border border-overlay/6 bg-surface-card p-4 max-w-2xl">
      <h2 className="text-sm font-semibold text-ink-1">Ses derniers tickets</h2>
      {!tickets.length && <p className="mt-2 text-sm text-ink-3">Aucun ticket.</p>}
      <ul className="mt-1 divide-y divide-overlay/5">
        {tickets.slice(0, 5).map(t => (
          <li key={t.id} className="flex items-center gap-3 py-2 text-sm">
            <Link to={`/tickets/${t.id}`} translate="no" className="min-w-0 flex-1 truncate text-ink-1 hover:text-primary-light">{`#${t.id} ${t.subject || ''}`}</Link>
            <span className="text-xs text-ink-3">{t.status === 'open' ? 'Ouvert' : 'Fermé'}</span>
            <time className="text-xs text-ink-3 whitespace-nowrap">{fmtDate(t.created_at, { dateStyle: 'short' })}</time>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Person({ person, onDone }) {
  const [p, setP] = useState(null);
  useEffect(() => {
    if (person.email) { setP({ tag: person.email, tickets: [] }); return undefined; }
    let live = true;
    api.get(`/profiles/${encodeURIComponent(person.id)}`).then(r => { if (live) setP(r.data); }).catch(err => { toast.error(err.response?.data?.error || 'Erreur'); onDone(false); });
    return () => { live = false; };
  }, [person]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!p) return <Loader2 size={16} className="animate-spin text-ink-4" />;
  return (
    <div className="space-y-3">
      <p className="text-sm font-semibold text-ink-1" translate="no">{p.tag || person.name}</p>
      <LastTickets tickets={p.tickets} />
      <BlockForm name={p.tag || person.name} email={person.email} identities={p.identities || []} blocked={p.blocked || []} reason={p.blacklist?.reason} until={p.blacklist?.expires_at} onDone={onDone} />
    </div>
  );
}

export default function Blacklist() {
  const [list, setList] = useState(null), [adding, setAdding] = useState(false), [person, setPerson] = useState(null);
  const load = useCallback(() => api.get('/blacklist').then(r => setList((Array.isArray(r.data) ? r.data : []).map(u => ({ ...u, id: u.user_id })))).catch(() => setList(false)), []);
  useEffect(() => { load(); }, [load]);
  if (list === false) return <p className="p-6 text-sm text-ink-3">Indisponible.</p>;
  const close = changed => { setAdding(false); setPerson(null); if (changed) load(); };
  const unblock = u => api.delete(`/blacklist/${encodeURIComponent(u.user_id)}`);
  const one = async u => {
    if (!await confirmToast(`Débloquer ${u.user_tag} ?`)) return;
    try { await unblock(u); toast.success('Contact débloqué'); load(); } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
  };
  const kinds = [...new Set((list || []).map(u => u.kind || 'discord'))];
  const columns = [
    { id: 'name', label: 'Personne', text: u => u.user_tag, render: u => <span translate="no">{u.user_tag}</span> },
    { id: 'kind', label: 'Écrit par', text: u => KIND[u.kind]?.label || 'Discord', render: u => <span className="inline-flex items-center gap-1.5"><KindIcon kind={u.kind} size={13} /><span>{KIND[u.kind]?.label || 'Discord'}</span></span> },
    { id: 'reason', label: 'Raison', text: u => u.reason || '', render: u => u.reason && <span translate="no" className="wrap-anywhere">{u.reason}</span> },
    { id: 'tickets', label: 'Tickets', text: u => String(u.tickets ?? 0), sort: u => u.tickets ?? 0 },
    { id: 'by', label: 'Bloquée par', text: u => u.added_by_tag, render: u => <span translate="no">{u.added_by_tag}</span> },
    { id: 'date', label: 'Depuis le', text: u => fmtDate(u.added_at, { dateStyle: 'short' }), sort: u => new Date(u.added_at).getTime() },
    { id: 'until', label: 'Jusqu\'au', text: u => (u.expires_at ? fmtDate(u.expires_at) : 'Permanent'), sort: u => (u.expires_at ? new Date(u.expires_at).getTime() : Infinity) },
    { id: 'do', label: 'Actions', text: () => '', sort: false, render: u => <span className="inline-flex gap-3"><button type="button" onClick={() => { setAdding(false); setPerson({ id: u.user_id, name: u.user_tag }); }} aria-label={`Modifier le blocage de ${u.user_tag}`} className={SMALL}>Modifier</button><button type="button" onClick={() => one(u)} aria-label={`Débloquer ${u.user_tag}`} className={SMALL}>Débloquer</button></span> },
  ];
  const filters = [
    { id: 'kind', label: 'Écrit par', options: kinds.map(k => ({ value: k, label: KIND[k]?.label || k })), match: (u, v) => (u.kind || 'discord') === v },
    { id: 'duree', label: 'Durée', options: [{ value: 'permanent', label: 'Permanent' }, { value: 'limite', label: 'Avec une fin' }], match: (u, v) => !u.expires_at === (v === 'permanent') },
  ];
  return (
    <div className="p-4 sm:p-6 space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <h1 className="text-xl font-bold text-ink-1">Blacklist</h1>
          <p className="text-sm text-ink-3 mt-0.5">Les personnes bloquées ne peuvent plus ouvrir de ticket, par la façon d'écrire indiquée.</p>
        </div>
        {!adding && !person && <button type="button" onClick={() => setAdding(true)} className={PRIMARY}><Plus size={13} aria-hidden="true" />Bloquer une personne</button>}
      </div>
      {adding && !person && (
        <section className="rounded-2xl border border-overlay/6 bg-surface-card p-4 space-y-2 max-w-2xl">
          <h2 className="text-sm font-semibold text-ink-1">Qui bloquer ?</h2>
          <ObjectPicker autoFocus search={search} onPick={setPerson} label="Personne à bloquer" placeholder="Nom, adresse e-mail ou identifiant Discord" />
          <button type="button" onClick={() => close(false)} className={SECONDARY}>Annuler</button>
        </section>
      )}
      {person && <Person key={person.id || person.email} person={person} onDone={close} />}
      <DataList id="blocages" label="Blacklist" rows={list} columns={columns} filters={filters} href={u => `/profils/${encodeURIComponent(u.user_id)}`} defaultSort="date:desc" searchLabel="Rechercher une personne"
        actions={[{ id: 'unblock', label: 'Débloquer', run: async rows => { await eachRow(rows, unblock); load(); } }]}
        empty={<p>Personne n'est bloqué.</p>} />
    </div>
  );
}

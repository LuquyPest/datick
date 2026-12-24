import React, { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Ban, Check, Copy, Loader2, Minus, RotateCw, UserPlus, X } from 'lucide-react';
import api from '../api';
import toast from 'react-hot-toast';
import DataList from '../components/DataList';
import ObjectPicker, { searchTickets } from '../components/ObjectPicker';
import { PRIMARY, SECONDARY } from '../components/RecordPage';
import { confirmToast } from '../utils/confirmToast';
import { fmtDate } from '../utils/format';

const input = 'w-full bg-surface border border-overlay/8 text-ink-1 placeholder-ink-4 rounded-xl px-3 py-2 text-sm focus:outline-hidden focus:border-primary/50';
const DURATIONS = [['1h', '1 heure', 36e5], ['24h', '24 heures', 864e5], ['7d', '7 jours', 6048e5], ['30d', '30 jours', 2592e6]];
const EMPTY = { label: '', tickets: [], includeNotes: false, duration: '7d' };
const STATE = { live: ['Actif', 'text-emerald-400'], expired: ['Expiré', 'text-ink-3'], revoked: ['Révoqué', 'text-red-400'] };
const stateOf = i => (i.revoked_at ? 'revoked' : i.live ? 'live' : 'expired');
const numbers = text => [...new Set((text || '').split(/[\s,;#]+/).map(Number).filter(n => Number.isInteger(n) && n > 0))];
// Several numbers typed or pasted at once are offered as one choice
const search = q => { const list = numbers(q); return /^[\d\s,;#]+$/.test(q) && list.length > 1 ? Promise.resolve([{ id: list.join(), list, name: list.map(n => `#${n}`).join(', ') }]) : searchTickets(q); };

const Sees = ({ on, children }) => <li className={`flex items-start gap-2 ${on ? 'text-ink-1' : 'text-ink-3'}`}>{on ? <Check size={15} className="shrink-0 mt-0.5 text-emerald-400" aria-hidden="true" /> : <Minus size={15} className="shrink-0 mt-0.5 text-ink-4" aria-hidden="true" />}<span className="sr-only">{on ? 'Oui :' : 'Non :'}</span><span>{children}</span></li>;

// Read-only access to chosen tickets for someone outside the space, expiring by itself. v20.2: the
// tickets are looked for, what the guest will see is said beside, an access can be made again
export default function GuestInvites() {
  const [params] = useSearchParams();
  const [list, setList] = useState(null);
  const [form, setForm] = useState({ ...EMPTY, tickets: numbers(params.get('ticket')).map(id => ({ id, name: `#${id}` })) });
  const [created, setCreated] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = patch => setForm(f => ({ ...f, ...patch }));
  const load = useCallback(() => api.get('/guest-invites').then(r => setList(Array.isArray(r.data) ? r.data : [])).catch(() => setList([])), []);
  useEffect(() => { load(); }, [load]);

  const add = t => { if (t) setForm(f => ({ ...f, tickets: [...f.tickets, ...(t.list ? t.list.map(id => ({ id, name: `#${id}` })) : [{ id: t.id, name: t.name }])].filter((x, i, all) => all.findIndex(y => y.id === x.id) === i) })); };
  const create = async e => {
    e.preventDefault();
    setBusy(true);
    try {
      const { data } = await api.post('/guest-invites', { label: form.label, ticketIds: form.tickets.map(t => t.id), includeNotes: form.includeNotes, duration: form.duration });
      setCreated({ ...data, label: form.label });
      setForm(EMPTY);
      load();
    } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
    setBusy(false);
  };
  const copy = () => navigator.clipboard?.writeText(created.link).then(() => toast.success('Lien copié')).catch(() => {});
  const revoke = async inv => {
    if (!await confirmToast(`Révoquer l'accès de « ${inv.label} » ? Le lien cessera de fonctionner immédiatement.`)) return;
    try { await api.delete(`/guest-invites/${inv.id}`); load(); } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
  };
  const again = inv => { setCreated(null); setForm({ ...EMPTY, label: inv.label, tickets: inv.ticket_ids.map(id => ({ id, name: `#${id}` })), includeNotes: !!inv.include_notes }); document.getElementById('acces-nouveau')?.scrollIntoView({ block: 'start' }); document.getElementById('acces-nom')?.focus(); };
  const until = new Date(Date.now() + DURATIONS.find(d => d[0] === form.duration)[2]);
  const columns = [
    { id: 'label', label: 'Invité', text: i => i.label, render: i => <span translate="no">{i.label}</span> },
    { id: 'state', label: 'État', text: i => STATE[stateOf(i)][0], render: i => <span className={`font-semibold ${STATE[stateOf(i)][1]}`}>{STATE[stateOf(i)][0]}</span> },
    { id: 'tickets', label: 'Tickets', text: i => i.ticket_ids.map(t => `#${t}`).join(', '), render: i => <span><span translate="no">{i.ticket_ids.map(t => `#${t}`).join(', ')}</span>{!!i.include_notes && <span className="block text-ink-3">avec les notes internes</span>}</span> },
    { id: 'until', label: 'Jusqu\'au', text: i => fmtDate(i.revoked_at || i.expires_at), sort: i => new Date(i.revoked_at || i.expires_at).getTime() },
    { id: 'used', label: 'Ouvertures', text: i => String(i.uses), sort: i => i.uses, render: i => (i.uses ? <span>{i.uses}{i.last_used_at && <span className="block text-ink-3">{`dernière le ${fmtDate(i.last_used_at)}`}</span>}</span> : <span className="text-ink-3">Jamais ouvert</span>) },
    { id: 'by', label: 'Créé par', text: i => i.created_by_tag, render: i => <span translate="no">{i.created_by_tag}</span> },
    { id: 'do', label: 'Actions', text: () => '', sort: false, render: i => (stateOf(i) === 'live' ? <button type="button" onClick={() => revoke(i)} className={`${SECONDARY} hover:text-red-400`}><Ban size={12} aria-hidden="true" />Révoquer</button> : <button type="button" onClick={() => again(i)} className={SECONDARY}><RotateCw size={12} aria-hidden="true" />Refaire un accès</button>) },
  ];

  return (
    <div className="p-4 sm:p-6 space-y-6 max-w-6xl">
      <div>
        <h1 className="text-xl font-bold text-ink-1">Accès invités</h1>
        <p className="text-sm text-ink-3 mt-0.5">Un lien pour lire quelques tickets, sans compte, qui cesse tout seul : un avocat, un prestataire, un auditeur.</p>
      </div>
      {created && (
        <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/8 p-4 space-y-2" role="status">
          <p className="text-sm text-ink-1">Lien pour <strong translate="no">{created.label}</strong> — il ne sera plus affiché : copie-le maintenant et transmets-le de façon sûre.</p>
          <div className="flex gap-2">
            <input readOnly value={created.link} aria-label="Lien d'accès invité" className={`${input} font-mono text-xs`} onFocus={e => e.target.select()} />
            <button type="button" onClick={copy} aria-label="Copier le lien" className="px-3 rounded-xl border border-overlay/8 text-ink-2 hover:text-ink-1"><Copy size={14} /></button>
          </div>
        </div>
      )}
      <form id="acces-nouveau" onSubmit={create} className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_22rem] items-start">
        <section className="bg-surface-card border border-overlay/6 rounded-2xl p-5 space-y-4">
          <h2 className="text-sm font-semibold text-ink-1">Nouvel accès</h2>
          <label className="block"><span className="text-xs text-ink-3">Nom de l'invité</span>
            <input id="acces-nom" value={form.label} onChange={e => set({ label: e.target.value })} maxLength={100} placeholder="Maître Dupont" className={`${input} mt-1`} />
          </label>
          <div className="space-y-2"><p className="text-xs text-ink-3">Tickets</p>
            {form.tickets.length > 0 && <ul className="flex flex-wrap gap-1.5">{form.tickets.map(t => <li key={t.id} className="inline-flex items-center gap-1.5 rounded-lg border border-overlay/10 px-2 py-1 text-xs text-ink-1"><span translate="no">{t.name}</span><button type="button" aria-label={`Retirer « ${t.name} »`} onClick={() => set({ tickets: form.tickets.filter(x => x.id !== t.id) })} className="tap text-ink-3 hover:text-red-400"><X size={12} /></button></li>)}</ul>}
            <ObjectPicker onPick={add} search={search} label="Chercher un ticket" placeholder="Titre, personne, ou numéros : 12, 45" />
          </div>
          <label className="block"><span className="text-xs text-ink-3">Durée</span>
            <select value={form.duration} onChange={e => set({ duration: e.target.value })} className={`${input} mt-1`}>{DURATIONS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
          </label>
          <label className="flex items-start gap-2 text-sm text-ink-2"><input type="checkbox" checked={form.includeNotes} onChange={e => set({ includeNotes: e.target.checked })} className="accent-primary mt-0.5 shrink-0" />Inclure les notes internes et le salon du staff</label>
        </section>
        <aside aria-labelledby="acces-voit" className="bg-surface-card border border-overlay/6 rounded-2xl p-5 space-y-3">
          <h2 id="acces-voit" className="text-sm font-semibold text-ink-1">Ce que verra cette personne</h2>
          <ul className="space-y-1.5 text-sm">
            <Sees on={form.tickets.length > 0}>{form.tickets.length ? `${form.tickets.length} ticket(s), et aucun autre` : 'Aucun ticket choisi'}</Sees>
            <Sees on>Les messages du client et les réponses de l'équipe</Sees>
            <Sees on={form.includeNotes}>Les notes internes de l'équipe</Sees>
            <Sees on={false}>Écrire ou changer quelque chose</Sees>
          </ul>
          <p className="text-xs text-ink-3">{`Le lien cessera le ${fmtDate(until)}. Tu peux l'arrêter avant.`}</p>
          <button type="submit" disabled={busy || !form.label.trim() || !form.tickets.length} className={PRIMARY}>{busy ? <Loader2 size={14} className="animate-spin" /> : <UserPlus size={14} aria-hidden="true" />}Créer le lien</button>
        </aside>
      </form>
      <DataList id="guests" label="Accès invités" rows={list} columns={columns} href={() => null} searchLabel="Chercher un accès" empty="Aucun accès invité pour l'instant."
        filters={[{ id: 'etat', label: 'État', options: Object.entries(STATE).map(([value, [label]]) => ({ value, label })), match: (i, v) => stateOf(i) === v }]} />
    </div>
  );
}

import React, { useEffect, useState } from 'react';
import { Download, FileCheck2, Loader2, UserSearch, UserX } from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import api from '../api';
import KindIcon, { KIND } from '../components/KindIcon';
import { PRIMARY, SECONDARY } from '../components/RecordPage';

const input = 'w-full bg-surface border border-overlay/8 text-ink-1 placeholder-ink-4 rounded-lg px-3 py-2 text-sm focus:outline-hidden focus:border-primary';
const ID = /^(\d{17,20}|(mail|web|wa|fb|ig|tg|sms|tel):[0-9a-f]{24})$/;

// GDPR: what the server holds about a person, export, erasure (founders only). v16.5: found by name
// too; the register of processing activities has its own page (GdprRegister.jsx)
export default function Members() {
  const [params, setParams] = useSearchParams();
  const [q, setQ] = useState(params.get('id') || '');
  const [people, setPeople] = useState(null); // found by name
  const [choices, setChoices] = useState([]); // identities of the person chosen
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(false), [deleting, setDeleting] = useState(false);
  const [confirm, setConfirm] = useState('');

  const show = async userId => {
    setLoading(true); setSummary(null); setConfirm('');
    try { setSummary((await api.get(`/members/${userId}`)).data); setParams({ id: userId }, { replace: true }); }
    catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
    setLoading(false);
  };
  const pick = p => { setPeople(null); setChoices(p.identities); show(p.identities[0].id); };
  const lookup = async (raw = q.trim()) => {
    if (!raw) return;
    setPeople(null); setChoices([]);
    if (ID.test(raw)) { show(raw); return; }
    setLoading(true); setSummary(null);
    try {
      // An address or a number gives the identities of that requester; anything else is a name
      if (/^[^\s@]+@[^\s@]+$/.test(raw) || /^(\+|00)\d[\d\s.-]{6,}$/.test(raw)) {
        const { data } = await api.get('/members/resolve', { params: { email: raw } });
        if (data.ids.length) { setChoices(data.ids); await show(data.ids[0].id); return; }
      }
      const found = (await api.get('/members/search', { params: { q: raw } })).data.people;
      if (found.length === 1) { pick(found[0]); return; }
      setPeople(found);
    } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
    setLoading(false);
  };
  useEffect(() => { if (params.get('id')) lookup(params.get('id')); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const erase = async () => {
    setDeleting(true);
    try {
      const { data } = await api.delete(`/members/${summary.userId}`, { data: { confirm } });
      toast.success(`${data.ticketsDeleted} ticket(s) et ${data.messagesElsewhere} message(s) supprimés`);
      setSummary(null); setConfirm(''); setQ(''); setChoices([]); setParams({});
    } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
    setDeleting(false);
  };

  return (
    <div className="p-4 sm:p-6 space-y-5 max-w-3xl">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1"><h1 className="text-xl font-bold text-ink-1">Données des membres</h1><p className="text-sm text-ink-3 mt-0.5">Ce que l'espace garde sur une personne : le lire, l'exporter ou l'effacer.</p></div>
        <Link to="/reglages/registre" className={SECONDARY}><FileCheck2 size={13} aria-hidden="true" />Registre des traitements</Link>
      </div>

      <form onSubmit={e => { e.preventDefault(); lookup(); }} className="flex gap-2">
        <input value={q} onChange={e => setQ(e.target.value)} placeholder="Nom, adresse e-mail, téléphone ou identifiant Discord" aria-label="Personne à retrouver" className={input} />
        <button type="submit" disabled={loading || !q.trim()} className={`${PRIMARY} shrink-0`}>{loading ? <Loader2 size={13} className="animate-spin" /> : <UserSearch size={13} aria-hidden="true" />}Rechercher</button>
      </form>

      {people && (people.length ? (
        <ul aria-label="Personnes trouvées" className="rounded-2xl border border-overlay/6 bg-surface-card divide-y divide-overlay/5">
          {people.map(p => (
            <li key={p.id}><button type="button" onClick={() => pick(p)} className="w-full flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 text-left hover:bg-overlay/4">
              <span className="text-sm font-medium text-ink-1" translate="no">{p.name}</span>{p.email && <span className="text-xs text-ink-3" translate="no">{p.email}</span>}
              <span className="ml-auto inline-flex items-center gap-2 text-xs text-ink-3">{p.identities.map(i => <KindIcon key={i.id} kind={i.kind} size={13} />)}<span>{`${p.identities.reduce((n, i) => n + i.tickets, 0)} ticket(s)`}</span></span>
            </button></li>
          ))}
        </ul>
      ) : <p role="status" className="text-sm text-ink-3">Personne ne correspond. Une personne qui n'a jamais écrit n'a pas de données ici.</p>)}

      {choices.length > 1 && (
        <div className="flex flex-wrap gap-2 text-xs" role="group" aria-label="Identités de ce demandeur">
          {choices.map(c => (
            <button key={c.id} type="button" aria-pressed={summary?.userId === c.id} onClick={() => show(c.id)}
              className={`px-2.5 py-1 rounded-lg border ${summary?.userId === c.id ? 'border-primary text-ink-1' : 'border-overlay/8 text-ink-3 hover:text-ink-1'}`}>
              {`${KIND[c.kind]?.label || 'Discord'} · ${c.tickets} ticket(s)`}
            </button>
          ))}
        </div>
      )}
      {summary && (
        <div className="space-y-4">
          <section className="rounded-2xl border border-overlay/6 bg-surface-card p-5">
            <h2 className="text-sm font-semibold text-ink-1 wrap-anywhere"><span translate="no">{summary.tag || 'Membre'}</span> <span className="text-[11px] font-mono font-normal text-ink-3" translate="no">{summary.userId}</span></h2>
            <dl className="grid grid-cols-2 sm:grid-cols-3 gap-3 mt-4">
              {[['Tickets', `${summary.tickets}${summary.openTickets ? ` (${summary.openTickets} ouvert·s)` : ''}`], ['Messages', summary.messages],
                ['Transcripts', summary.transcripts], ['Notes de satisfaction', summary.ratings], ['Participations', summary.participations],
                ['Entrées du journal', summary.journalEntries]].map(([label, value]) => (
                <div key={label}><dt className="text-xs text-ink-3">{label}</dt><dd className="text-lg font-bold text-ink-1 tabular-nums">{value}</dd></div>
              ))}
            </dl>
            {summary.blacklisted && <p className="text-xs text-amber-400 mt-3">Ce membre est dans la blacklist de l'espace.</p>}
            <div className="flex flex-wrap gap-2 mt-4">
              <a href={`/api/members/${summary.userId}/export`} className={SECONDARY}><Download size={13} aria-hidden="true" />Exporter (JSON)</a>
              <Link to={`/profils/${encodeURIComponent(summary.userId)}`} className={SECONDARY}>Voir sa fiche</Link>
            </div>
            {choices.length > 1 && <p className="text-xs text-ink-3 mt-3">L'export réunit toutes ses identités. L'effacement se fait pour chacune.</p>}
          </section>

          <section className="rounded-2xl border border-red-500/25 bg-red-500/5 p-5 space-y-3">
            <h2 className="text-sm font-semibold text-red-400 flex items-center gap-2"><UserX size={15} aria-hidden="true" /> Supprimer les données de ce membre</h2>
            <p className="text-xs text-ink-3">
              Suppression définitive de ses tickets, messages et transcripts.
            </p>
            <label className="block space-y-1">
              <span className="text-xs text-ink-3">Pour confirmer, saisis l'ID du membre</span>
              <input value={confirm} onChange={e => setConfirm(e.target.value)} className={`${input} font-mono`} />
            </label>
            <button type="button" onClick={erase} disabled={confirm !== summary.userId || deleting}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold text-white bg-red-600 hover:bg-red-700 disabled:opacity-40">
              {deleting ? <Loader2 size={13} className="animate-spin" /> : <UserX size={13} aria-hidden="true" />} Supprimer définitivement
            </button>
          </section>
        </div>
      )}
    </div>
  );
}

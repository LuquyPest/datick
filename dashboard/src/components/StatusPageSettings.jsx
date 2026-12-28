import React, { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Activity, AlertTriangle, CalendarClock, ExternalLink, Eye, History, Mail } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../api';
import { toLocal } from '../utils/changeLabels';
import { fmtDate } from '../utils/format';
import Folds from './Fold';
import { INPUT } from './ObjectPicker';
import { PRIMARY, SECONDARY } from './RecordPage';
import Switch from './Switch';
import Maintenances from './status/Maintenances';
import PageHistory from './status/PageHistory';
import PagePreview from './status/PagePreview';
import Sent from './status/Sent';
import Services from './status/Services';
import { STATUS_LABELS, failed, when } from './status/words';

// Incidents → Page de statut (v7, utils/statusPage.js): the public page of the space, its components
// and their state; the incidents marked « public » appear on it.
// v23.3: what waits first, then one part open at a time (?partie=)
const PARTS = ['services', 'maintenances', 'page', 'abonnes', 'historique'];

// What waits for someone: why, and the one place that settles it
function Todo({ a, go }) {
  const t = <span className="font-medium text-ink-1" translate="no">{a.title}</span>, to = (part, extra) => () => go(part, extra);
  const [text, label, run] = {
    mail_off: () => [`${a.count} abonné(s) attendent des nouvelles, mais l'e-mail de l'instance n'est pas configuré.`],
    mail_failed: () => [`${a.count} e-mail(s) refusé(s) depuis hier.`, 'Voir les envois', to('abonnes')],
    maintenance_ending: () => [<>{t} <span>{`finit à : ${fmtDate(a.at, when)}. Prolonge-la si elle n'est pas terminée.`}</span></>, 'Prolonger', to('maintenances', { id: a.id, what: 'edit' })],
    draft_soon: () => [<>{t} <span>commence bientôt et n'est pas encore annoncée.</span></>, 'Reprendre', to('maintenances', { id: a.id, what: 'edit' })],
    draft_past: () => [<>{t} <span>est restée en brouillon, son créneau est passé.</span></>, 'Reprendre', to('maintenances', { id: a.id, what: 'edit' })],
    change_moved: () => [<>{t} <span>ne suit plus le créneau de son changement.</span></>, 'Modifier', to('maintenances', { id: a.id, what: 'edit' })],
    change_dropped: () => [<>{t} <span>est annoncée, mais son changement est annulé ou refusé.</span></>, 'Annuler', to('maintenances', { id: a.id, what: 'cancel' })],
    page_off: () => ['Une maintenance est prévue, mais la page est coupée : personne ne la voit.'],
    incident_silent: () => [<><span>L'incident publié</span> {t} <span>touche des services encore marqués « Opérationnel ».</span></>, 'Donner leur état', `/incidents/${a.id}?onglet=annonce`],
    state_left: () => [<>{t} <span>{`est marqué « ${STATUS_LABELS[a.status]} » depuis le ${fmtDate(a.at, when)}, sans incident qui l'explique.`}</span></>, 'Vérifier son état', to('services')],
  }[a.code]?.() || [];
  if (!text) return null;
  const name = a.title ? <span><span>{label}</span> <span className="sr-only" translate="no">{a.title}</span></span> : label;
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-1.5 py-2 text-xs text-ink-2">
      <AlertTriangle size={14} aria-hidden="true" className="shrink-0 text-amber-300" /><p className="min-w-40 flex-1 wrap-anywhere">{text}</p>
      {label && (typeof run === 'string' ? <Link to={run} className={SECONDARY}>{name}</Link> : <button type="button" onClick={run} className={SECONDARY}>{name}</button>)}
    </li>
  );
}

function Title({ s, act, busy, canManage, seen }) {
  const [title, setTitle] = useState(s.title);
  return (
    <div className="space-y-3">
      <form onSubmit={e => { e.preventDefault(); act(api.put('/status-page', { enabled: s.enabled, title, expected: { title: s.title } }), 'Enregistré'); }} className="flex flex-wrap items-end gap-2">
        <label className="min-w-48 flex-1 text-xs text-ink-3">Titre de la page<input value={title} disabled={!canManage} onChange={e => setTitle(e.target.value)} maxLength={120} placeholder="Par défaut : le nom de l'espace" className={`${INPUT} mt-1`} /></label>
        {canManage && <button type="submit" disabled={busy || title.trim() === s.title} className={PRIMARY}>Enregistrer</button>}
      </form>
      {canManage && <PagePreview title={title} seen={seen} />}
    </div>
  );
}

export default function StatusPageSettings({ canManage }) {
  const [s, setS] = useState(null), [busy, setBusy] = useState(false), [seen, setSeen] = useState(0);
  const [params, setParams] = useSearchParams();
  const change = params.get('changement'), [plan, setPlan] = useState(null), [first, setFirst] = useState(null);
  const load = () => api.get('/status-page').then(r => setS(Array.isArray(r.data?.components) ? { attention: [], maintenances: [], sent: [], ...r.data, components: r.data.components.map(c => ({ held: [], base: c.status, group: '', ...c })) } : false)).catch(() => setS(x => x || false));
  useEffect(() => { load(); }, []);
  // From the page of a change: the maintenance starts with its title and its window
  useEffect(() => {
    if (!change || !canManage) return;
    api.get(`/changes/${change}`).then(r => { const c = r.data; setFirst({ title: c.title.slice(0, 120), change: { id: c.id, name: `#${c.id} ${c.title}` }, ...(c.startsAt ? { startsAt: toLocal(c.startsAt), endsAt: toLocal(c.endsAt) } : {}) }); setPlan({ what: 'new' }); }).catch(failed);
  }, [change, canManage]);
  if (s === false) return <p className="text-sm text-ink-3">La page de statut ne se charge pas. Réessaie dans un instant.</p>;
  if (!s) return <div className="h-72" role="status" aria-label="Chargement" />;
  const asked = params.get('partie'), part = change ? 'maintenances' : PARTS.includes(asked) ? asked : asked === 'aucune' ? null : 'services';
  const show = id => setParams(p => { const n = new URLSearchParams(p); n.delete('changement'); n.set('partie', id || 'aucune'); return n; }, { replace: true });
  // A saved change answers with the whole page; someone else's makes it read again
  const act = async (call, ok) => {
    setBusy(true);
    try { const r = await call; if (Array.isArray(r.data?.components)) setS(x => ({ ...x, ...r.data })); setSeen(n => n + 1); const word = typeof ok === 'function' ? ok(r.data || {}) : ok; if (word) toast.success(word); return true; }
    catch (err) { if (err.response?.status === 409) await load(); return failed(err); } finally { setBusy(false); }
  };
  const go = (p, open) => { show(p); setPlan(open || null); };
  const openPlan = x => { setPlan(x); if (!x) { setFirst(null); if (change) show('maintenances'); } };
  const count = k => s.maintenances.filter(m => m.status === k).length, down = s.components.filter(c => c.status !== 'operational').length, next = s.maintenances.filter(m => m.status === 'planned').sort((a, b) => new Date(a.startsAt) - new Date(b.startsAt))[0];
  const shared = { s, act, busy, canManage };
  return (
    <div className="space-y-4">
      <section className="bg-surface-card border border-overlay/6 rounded-2xl p-4 space-y-2">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="text-sm font-semibold text-ink-1 inline-flex items-center gap-1.5 mr-auto"><Activity size={14} aria-hidden="true" />Page de statut publique</h2>
          <span className="inline-flex items-center gap-2 text-xs text-ink-2"><span>{s.enabled ? 'En ligne' : 'Coupée'}</span>
            {canManage && <Switch aria-label="Publier la page" checked={s.enabled} onChange={on => act(api.put('/status-page', { enabled: on, title: s.title, expected: { enabled: s.enabled } }), on ? 'Page publiée' : 'Page retirée')} />}</span>
        </div>
        <p className="text-xs text-ink-3">Une page publique montre l'état de tes services, les incidents publiés et leur disponibilité sur 90 jours ; on peut s'y abonner par e-mail.</p>
        <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
          {s.enabled ? <a href={s.url} target="_blank" rel="noopener noreferrer" className="min-w-0 text-primary-light hover:underline inline-flex items-center gap-1 wrap-anywhere">{s.url} <ExternalLink size={11} aria-hidden="true" className="shrink-0" /></a> : canManage && <button type="button" onClick={() => go('page')} className="text-primary-light underline">Voir l'aperçu avant de publier</button>}
          <span className="text-ink-3">{`${s.subscribers.confirmed} abonné(s)`}</span>
        </p>
      </section>
      {canManage && s.attention.length > 0 && <section aria-label="À faire" className="rounded-2xl border border-amber-500/30 bg-surface-card px-4 py-2"><h2 className="pt-1 text-sm font-semibold text-ink-1">À faire</h2><ul className="divide-y divide-overlay/6">{s.attention.map((a, i) => <Todo key={`${a.code}${a.id || i}`} a={a} go={go} />)}</ul></section>}
      <Folds open={part} onOpen={id => { show(part === id ? null : id); setPlan(null); setFirst(null); }} items={[
        { id: 'services', title: 'Services', icon: Activity, summary: !s.components.length ? 'Rien à montrer pour l\'instant' : down ? `${down} sur ${s.components.length} ne sont pas « Opérationnel »` : 'Tout fonctionne', content: <Services {...shared} /> },
        { id: 'maintenances', title: 'Maintenances', icon: CalendarClock, summary: count('running') ? `${count('running')} en cours` : next ? `Prochaine : ${fmtDate(next.startsAt, when)}` : 'Aucune prévue', content: <Maintenances {...shared} open={plan} setOpen={openPlan} first={first} /> },
        { id: 'page', title: 'Titre et aperçu', icon: Eye, summary: s.title ? <span translate="no">{s.title}</span> : 'Le nom de l\'espace', content: <Title key={s.title} {...shared} seen={seen} /> },
        { id: 'abonnes', title: 'Abonnés et envois', icon: Mail, summary: `${s.subscribers.confirmed} abonné(s)`, content: <Sent {...shared} /> },
        { id: 'historique', title: 'Historique', icon: History, summary: 'États, maintenances et envois', content: <PageHistory seen={seen} /> },
      ]} />
    </div>
  );
}

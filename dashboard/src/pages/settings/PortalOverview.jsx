import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, CircleCheckBig, ExternalLink, Info, Loader2 } from 'lucide-react';
import api from '../../api';
import { useAuth } from '../../App';
import { fmtDate } from '../../utils/format';
import PortalPreview from '../../components/PortalPreview';
import { SECONDARY } from '../../components/RecordPage';
import { CopyButton } from '../../components/ApiRights';

// Réglages → Espace client → Vue d'ensemble (v20.1, utils/portalView.js): is it open, how one signs
// in, what is missing, and what each organisation set for its own people
const PILL = 'inline-flex px-2 py-0.5 rounded-md text-xs font-medium whitespace-nowrap';
const VISIBILITY = { none: 'Chacun ne voit que les siens', manager: 'Ses responsables', all: 'Tous ses membres' };

export default function PortalOverview() {
  const { user } = useAuth();
  const founder = user?.role === 'fondateur';
  const [d, setD] = useState(null);
  useEffect(() => { api.get('/portal-home/overview').then(r => setD(Array.isArray(r.data?.organizations) ? r.data : false)).catch(() => setD(false)); }, []);
  if (d === null) return <Loader2 size={18} className="animate-spin text-ink-4" aria-label="Chargement" />;
  if (d === false) return <p role="alert" className="text-sm text-ink-3">Indisponible.</p>;
  const blind = d.organizations.filter(o => o.visibility === 'manager' && !o.managers);
  const look = founder ? { to: '/reglages/apparence-clients', label: 'Accès et apparence' } : null;
  const watch = [
    !d.enabled && { id: 'off', bad: true, title: 'L\'espace client est fermé', text: 'Personne ne peut y entrer : les clients n\'ont que Discord ou l\'e-mail pour suivre leurs tickets.', ...look },
    d.enabled && !d.discord && !d.mail && { id: 'nobody', bad: true, title: 'Personne ne peut se connecter', text: 'Ni la connexion Discord ni l\'envoi d\'e-mails ne sont réglés sur cette instance.' },
    d.enabled && d.emailOpen && !d.mail && { id: 'mail', bad: true, title: 'Le lien par e-mail ne partira pas', text: 'L\'espace est ouvert à tous par e-mail, mais cette instance n\'envoie pas d\'e-mails.' },
    d.home && !d.home.online && { id: 'draft', title: 'La page d\'accueil est un brouillon', text: 'Les clients arrivent sur la liste de leurs tickets tant qu\'elle n\'est pas en ligne.', to: '/reglages/accueil-clients', label: 'Relire et mettre en ligne' },
    !d.home && { id: 'home', tip: true, title: 'Aucune page d\'accueil', text: 'Les clients arrivent sur la liste de leurs tickets. Un modèle de page est prêt.', to: '/reglages/accueil-clients', label: 'Partir d\'un modèle' },
    !d.legal && { id: 'legal', tip: true, title: 'Ni conditions ni politique de confidentialité', text: 'Un lien ou un texte peut s\'afficher au pied de chaque page.', ...look },
    ...blind.map(o => ({ id: `o${o.id}`, title: <span translate="no">{o.name}</span>, text: 'Ses responsables voient les tickets de l\'organisation, mais personne n\'est désigné.', to: `/organisations/${o.id}?onglet=contacts`, label: 'Désigner une personne' })),
  ].filter(Boolean);
  const ways = [d.discord && 'Compte Discord', d.mail && 'Lien reçu par e-mail'].filter(Boolean);
  const facts = [
    ['État', <span key="state" className={`${PILL} ${d.enabled ? 'bg-emerald-500/10 text-emerald-400' : 'bg-red-500/10 text-red-400'}`}>{d.enabled ? 'Ouvert' : 'Fermé'}</span>],
    ['Connexion', ways.length ? ways.map((w, i) => <React.Fragment key={w}>{i > 0 && ', '}<span>{w}</span></React.Fragment>) : 'Aucune'],
    ['Qui peut ouvrir un ticket', d.emailOpen ? 'Toute personne qui se connecte' : 'Les membres du serveur et les contacts invités'],
    ['Page d\'accueil', d.home ? <><span>{d.home.online ? 'En ligne' : 'Brouillon'}</span>{d.home.at && <span className="text-ink-3"> · {fmtDate(d.home.at, { dateStyle: 'short' })}</span>}</> : 'La liste des tickets'],
  ];
  return (
    <div className="grid gap-6 grid-cols-[minmax(0,1fr)] xl:grid-cols-[minmax(0,1fr)_26rem] items-start">
      <div className="min-w-0 space-y-5">
        <section aria-label="État de l'espace client" className="rounded-2xl border border-overlay/8 bg-surface-card p-4 space-y-3">
          {d.url && <div className="flex flex-wrap items-center gap-2"><a href={d.url} target="_blank" rel="noopener noreferrer" translate="no" className="inline-flex items-center gap-1.5 text-sm font-medium text-primary-light underline wrap-anywhere">{d.url}<ExternalLink size={12} aria-hidden="true" /></a><CopyButton text={d.url} /></div>}
          <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">{facts.map(([k, v]) => <div key={k}><dt className="text-xs text-ink-3">{k}</dt><dd className="text-sm text-ink-1 mt-0.5">{v}</dd></div>)}</dl>
        </section>
        <section aria-labelledby="portail-regarder" className="space-y-2">
          <h2 id="portail-regarder" className="text-sm font-semibold text-ink-1">À regarder</h2>
          {!watch.length && <p className="flex items-center gap-2 text-sm text-ink-2"><CircleCheckBig size={16} className="text-emerald-400" aria-hidden="true" />Tout est en place.</p>}
          <ul className="space-y-2">{watch.map(w => (
            <li key={w.id} className="flex flex-wrap items-center gap-3 rounded-2xl border border-overlay/6 bg-surface-card px-4 py-3">
              {w.tip ? <Info size={18} className="shrink-0 text-sky-400" aria-hidden="true" /> : <AlertTriangle size={18} className={`shrink-0 ${w.bad ? 'text-red-400' : 'text-amber-400'}`} aria-hidden="true" />}
              <div className="flex-1 min-w-48 text-xs text-ink-3"><p className="text-sm font-semibold text-ink-1">{w.title}</p><p>{w.text}</p></div>
              {w.to && <Link to={w.to} className={SECONDARY}>{w.label}</Link>}
            </li>))}</ul>
        </section>
        <section aria-labelledby="portail-orgs" className="space-y-2">
          <h2 id="portail-orgs" className="text-sm font-semibold text-ink-1">Réglé pour une organisation</h2>
          {!d.organizations.length ? <p className="text-sm text-ink-3">Aucune : tous les clients voient la même chose, et chacun ses seuls tickets.</p> : (
            <ul className="rounded-2xl border border-overlay/6 bg-surface-card divide-y divide-overlay/6">{d.organizations.map(o => (
              <li key={o.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3">
                <div className="flex-1 min-w-48"><Link to={`/organisations/${o.id}?onglet=portail`} translate="no" className="text-sm font-medium text-ink-1 hover:text-primary-light hover:underline">{o.name}</Link>
                  <p className="text-xs text-ink-3"><span>Tickets de l'organisation :</span> <span>{VISIBILITY[o.visibility]}</span>{o.visibility === 'manager' && <span>{` (${o.managers})`}</span>}</p></div>
                {o.admins > 0 && <span className={`${PILL} bg-overlay/6 text-ink-2`}>{`${o.admins} administrateur(s)`}</span>}
                {o.branded && <span className={`${PILL} bg-overlay/6 text-ink-2`}>Son apparence</span>}
                {o.home && <Link to={`/reglages/accueil-clients?org=${o.id}`} className={`${PILL} ${o.home.online ? 'bg-emerald-500/10 text-emerald-400' : 'bg-amber-500/10 text-amber-400'} underline`}>{o.home.online ? 'Sa page d\'accueil' : 'Sa page, en brouillon'}</Link>}
              </li>))}</ul>
          )}
        </section>
      </div>
      <PortalPreview value={{}} under={d.brand} />
    </div>
  );
}

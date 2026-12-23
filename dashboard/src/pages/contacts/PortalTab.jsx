import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CircleCheckBig, CircleX, Info, Loader2 } from 'lucide-react';
import api from '../../api';
import KindIcon from '../../components/KindIcon';

// v20.1 (utils/portalView.js): how this person enters the member space, what they find there and why.
// Answered by the functions of the member space itself; numbers only.
const CARD = 'rounded-2xl border border-overlay/6 bg-surface-card p-4';
const SIGN = { discordOff: 'La connexion Discord n\'est pas réglée sur cette instance.', mailOff: 'Cette instance n\'envoie pas d\'e-mails : le lien de connexion ne partirait pas.', sso: 'Par le compte de son organisation.' };
const OPENS = { onServer: 'Oui, s\'il est membre du serveur', emailOpen: 'Oui, l\'espace est ouvert à tous par e-mail', invited: 'Oui, invité par son organisation' };
const HOME = { list: 'La liste de ses tickets', space: 'La page d\'accueil de l\'espace', organization: 'La page d\'accueil de son organisation', parent: 'La page d\'accueil de l\'organisation parente' };

export default function PortalTab({ memberId }) {
  const [d, setD] = useState(null);
  useEffect(() => { api.get(`/profiles/${encodeURIComponent(memberId)}/portal`).then(r => setD(Array.isArray(r.data?.ways) ? r.data : false)).catch(() => setD(false)); }, [memberId]);
  if (d === null) return <Loader2 size={16} className="animate-spin text-ink-4" aria-label="Chargement" />;
  if (d === false) return <p className="text-sm text-ink-3">Indisponible.</p>;
  const org = d.organization, others = w => (w.readsOrg ? `Oui : ${w.orgTickets} ticket(s) d'autres personnes` : !org ? 'Non : aucune organisation' : org.visibility === 'none' ? 'Non : chacun ne voit que les siens' : 'Non : réservé aux responsables désignés');
  const no = !d.portal ? 'L\'espace client est fermé : personne n\'y entre.' : d.blocked ? 'Ce contact est bloqué : il ne peut pas ouvrir de ticket.' : null;
  return (
    <>
      {no && <p className="flex items-center gap-2 rounded-2xl border border-amber-500/25 bg-amber-500/5 px-4 py-3 text-sm text-amber-400"><Info size={15} className="shrink-0" aria-hidden="true" />{no}</p>}
      {!d.ways.length && <p className={`${CARD} text-sm text-ink-3`}>Aucun moyen de se connecter : ajoute une adresse e-mail à la fiche.</p>}
      {d.ways.map(w => {
        const ok = d.portal && (!w.signIn || w.signIn === 'sso');
        const facts = [['Arrive sur', HOME[w.home]], ['Ses tickets', w.tickets ? `${w.open} ouvert(s) sur ${w.tickets}` : 'Aucun'], ['Peut en ouvrir', d.blocked ? 'Non : bloqué' : OPENS[w.opens] || 'Non : l\'espace n\'est pas ouvert à tous par e-mail'],
          ['Voit ceux de l\'organisation', others(w)], ['Gère les contacts de l\'organisation', w.admin ? 'Oui, administrateur délégué' : 'Non']];
        return (
          <section key={`${w.way}${w.label}`} className={`${CARD} space-y-3`} aria-label={w.label}>
            <h2 className="flex flex-wrap items-center gap-2 text-sm font-semibold text-ink-1"><KindIcon kind={w.way} size={14} /><span>{w.way === 'discord' ? 'Avec son compte Discord' : 'Avec son adresse e-mail'}</span><span className="font-normal text-ink-3 wrap-anywhere" translate="no">{w.label}</span></h2>
            <p className={`flex items-center gap-2 text-xs ${ok ? 'text-emerald-400' : 'text-amber-400'}`}>{ok ? <CircleCheckBig size={14} aria-hidden="true" /> : <CircleX size={14} aria-hidden="true" />}<span>{ok ? 'Peut se connecter.' : 'Ne peut pas se connecter.'}</span>{w.signIn && <span className="text-ink-2">{SIGN[w.signIn]}</span>}</p>
            {(w.reply > 0 || w.confirm > 0) && <p className="text-xs text-ink-2">{w.reply > 0 && <span className="mr-3">{`${w.reply} ticket(s) attendent sa réponse`}</span>}{w.confirm > 0 && <span>{`${w.confirm} solution(s) à confirmer`}</span>}</p>}
            <dl className="grid gap-x-6 gap-y-2.5 sm:grid-cols-2 text-sm">{facts.map(([k, v]) => <div key={k}><dt className="text-xs text-ink-3">{k}</dt><dd className="text-ink-1">{v}</dd></div>)}</dl>
          </section>
        );
      })}
      {org && <p className="text-xs text-ink-3">Ce que ses membres voient se règle sur <Link to={`/organisations/${org.id}`} className="text-primary-light underline">la fiche de l'organisation</Link>.</p>}
    </>
  );
}

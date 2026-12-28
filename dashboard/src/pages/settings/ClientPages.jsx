import React, { Suspense, lazy, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowLeft, BadgeCheck, CheckCircle2, ClipboardList, Eye, KeyRound, Loader2, Lock, Monitor, PenLine, RotateCcw, Route, Smartphone, Star, UserPlus } from 'lucide-react';
import api from '../../api';
import { useAuth } from '../../App';
import { ClientSample } from '../../components/ClientPage';
import { SECONDARY } from '../../components/RecordPage';
import { wordsIn } from '../../i18n';
import { PAGE_LANG } from '../../i18n/clientPages';

// Réglages → Espace client → Pages vues par les clients (v22.5): the very pages a link opens, with an
// example in place of the server. The gestures work, nothing is sent, no link is created.
const PAGES = {
  approval: lazy(() => import('../Approval')), signature: lazy(() => import('../Signature')), solution: lazy(() => import('../Solution')),
  follow: lazy(() => import('../FollowTicket')), survey: lazy(() => import('../Survey')), secret: lazy(() => import('../SecretLink')),
  guest: lazy(() => import('../GuestView')), invitation: lazy(() => import('../Invitation')), form: lazy(() => import('../PublicForm')), password: lazy(() => import('../ResetPassword')),
};
const EXPIRED = ['expired', 'Lien expiré'], USED = ['used', 'Déjà utilisé'], REVOKED = ['revoked', 'Annulé'], PAGE = ['page', 'La page'];
// when: what makes it leave · life: how long the link works · to: where it is set or sent from
const LIST = [
  { id: 'approval', icon: BadgeCheck, label: 'Validation', when: 'Quand un agent demande l\'accord d\'une personne extérieure, depuis un ticket.', life: '14 jours, une seule réponse.', states: [PAGE, EXPIRED, USED, REVOKED, ['replaced', 'Remplacé']] },
  { id: 'signature', icon: PenLine, label: 'Signature', when: 'Quand un agent fait signer une livraison, un changement ou une mise en production.', life: '14 jours, une seule réponse.', states: [PAGE, EXPIRED, USED] },
  { id: 'solution', icon: CheckCircle2, label: 'Solution proposée', when: 'Quand un ticket est résolu, si la confirmation par le demandeur est activée.', life: 'Jusqu\'à la fermeture du ticket.', states: [PAGE, EXPIRED, USED, REVOKED], to: ['/reglages/cloture', 'Fermeture et satisfaction'] },
  { id: 'follow', icon: Route, label: 'Suivi par lien', when: 'Dans les e-mails d\'une demande ouverte par un formulaire public qui offre le suivi.', life: '30 jours après la fermeture, ou jusqu\'à son remplacement.', states: [PAGE, ['unknown', 'Lien arrêté']], to: ['/reglages/catalogue', 'Catalogue de services'] },
  { id: 'survey', icon: Star, label: 'Enquête', when: 'Après la fermeture d\'un ticket.', life: 'Une seule réponse, jusqu\'à la date limite de l\'enquête.', states: [PAGE, EXPIRED, USED], to: ['/satisfaction/enquete', 'Régler l\'enquête'] },
  { id: 'secret', icon: KeyRound, label: 'Secret à usage unique', when: 'Quand un agent partage un secret, ou en demande un.', life: 'De 1 heure à 7 jours, au choix de l\'agent. Une seule ouverture.', states: [['page', 'Secret à lire'], ['request', 'Secret demandé'], EXPIRED, USED, REVOKED] },
  { id: 'guest', icon: Lock, label: 'Accès invité', when: 'Quand un fondateur partage des tickets choisis, en lecture seule.', life: 'De 1 heure à 30 jours, au choix du fondateur.', states: [PAGE, EXPIRED, REVOKED], to: ['/reglages/invites', 'Accès invités'] },
  { id: 'invitation', icon: UserPlus, label: 'Invitation dans l\'équipe', when: 'Quand quelqu\'un est invité dans l\'équipe par e-mail.', life: '7 jours, une seule fois.', states: [['page', 'Nouveau compte'], ['login', 'Compte existant'], EXPIRED, USED, REVOKED], to: ['/reglages/equipe', 'Équipe'] },
  { id: 'form', icon: ClipboardList, label: 'Formulaire public', when: 'À l\'adresse d\'un service du catalogue ouvert à tous.', life: 'Tant que l\'adresse est ouverte.', states: [PAGE, ['unknown', 'Formulaire retiré']], to: ['/reglages/catalogue', 'Catalogue de services'] },
  { id: 'password', icon: KeyRound, label: 'Mot de passe oublié', when: 'Quand une personne de l\'équipe a oublié son mot de passe. Aux couleurs de Datick : ce compte n\'est lié à aucun espace.', life: '30 minutes, une seule fois.', states: [['page', 'Demander le lien'], ['choose', 'Choisir le mot de passe'], EXPIRED] },
];

// The answers of the server, made up, in the language of the page shown (x: its words)
const later = days => new Date(Date.now() + days * 864e5).toISOString();
function answers(x, brand, state) {
  const space = brand.name;
  return {
    '/approvals/link': { space, brand, ticketId: 128, subject: x('Remplacement d\'un écran'), open: true, reason: x('Achat d\'un écran de 27 pouces, 240 €, pour remplacer celui qui est tombé en panne.'), by: 'Camille', approver: 'Alex', expiresAt: later(14) },
    '/signature/link': { space, brand, title: x('Livraison — ticket #128'), document: [x('Ce qui a été fait'), x('Le nouvel écran est installé et réglé. L\'ancien a été repris.'), '', x('Précisions'), x('Garantie de deux ans.')].join('\n'), hash: '0123456789abcdef'.repeat(4), signer: 'Alex', requestedBy: 'Camille', expiresAt: later(14) },
    '/resolution/link': { space, brand, ticketId: 128, subject: x('Remplacement d\'un écran'), solution: x('Le nouvel écran est installé. Débranche-le puis rebranche-le s\'il reste noir au premier démarrage.'), by: 'Camille' },
    '/member/follow': { brand },
    '/survey/link': { space, brand, ticketId: 128, subject: x('Remplacement d\'un écran'), questions: [{ id: 'q1', label: x('La solution a-t-elle tenu ?'), type: 'yesno' }, { id: 'q2', label: x('Que pouvons-nous améliorer ?'), type: 'text' }] },
    '/secrets/link': { space, brand, kind: state === 'request' ? 'request' : 'share', label: x('Code de l\'armoire réseau'), expiresAt: later(1) },
    '/secrets/open': { value: x('exemple-de-secret') },
    '/guest/me': { label: 'Alex', brand, guildName: space, includeNotes: false, expiresAt: later(7) },
    '/guest/tickets': [{ id: 128, subject: x('Remplacement d\'un écran'), status: 'open' }, { id: 117, subject: x('Imprimante en panne'), status: 'closed' }],
    '/auth/invitation': { space, brand, email: 'alex@example.com', role: 'support', invitedBy: 'Camille', signedIn: null, needsLogin: state === 'login', expiresAt: later(7) },
    '/form/0/exemple': { space: { ...brand, id: '0' }, t: '', upload: { enabled: false }, service: { id: 0, name: x('Demander du matériel'), icon: '💻', description: x('Un poste, un écran, un casque…'), askMessage: true, followLink: true, fields: [{ key: 'kind', label: x('Matériel'), type: 'select', required: true, choices: [x('Écran'), x('Casque'), x('Clavier')] }] } },
  };
}
const GUEST = (x, id) => ({ ticket: { id, subject: id === 128 ? x('Remplacement d\'un écran') : x('Imprimante en panne'), status: id === 128 ? 'open' : 'closed', owner_tag: 'Dominique', created_at: later(-3), closed_at: id === 128 ? null : later(-1) },
  messages: [{ id: 1, author_tag: 'Dominique', source: 'user', content: x('Bonjour, mon écran reste noir depuis ce matin.'), created_at: later(-3) }, { id: 2, author_tag: 'Camille', source: 'reply', content: x('Bonjour, un écran neuf arrive demain.'), created_at: later(-2) }] });
function sampleOf(x, brand, state) {
  const made = answers(x, brand, state), gone = ['expired', 'used', 'revoked', 'replaced', 'unknown'].includes(state);
  const say = async url => {
    if (gone) return Promise.reject({ response: { status: 410, data: state === 'unknown' ? {} : { reason: state } } });
    const guest = /^\/guest\/tickets\/(\d+)$/.exec(url);
    return { data: guest ? GUEST(x, Number(guest[1])) : made[url] || { ok: true } };
  };
  return { sample: true, heading: 'h3', api: { get: say, post: say }, token: 'exemple', params: { guildId: '0', ticketId: '128', address: 'exemple' } };
}

export default function ClientPages() {
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const page = LIST.find(p => p.id === params.get('page')) || LIST[0], chosen = !!params.get('page');
  const state = (page.states.find(([s]) => s === params.get('etat')) || page.states[0])[0];
  const [phone, setPhone] = useState(false);
  const [turn, setTurn] = useState(0); // starts the example again
  const [brand, setBrand] = useState(null);
  const [words, setWords] = useState(null);
  useEffect(() => { wordsIn(PAGE_LANG).catch(() => s => s).then(w => setWords(() => w)); }, []);
  useEffect(() => { api.get('/portal-home/overview').then(r => setBrand(r.data?.brand || {})).catch(() => setBrand({})); }, []);
  const go = (id, s) => setParams(s && s !== 'page' ? { page: id, etat: s } : { page: id }, { replace: chosen });
  const look = brand && words && { name: brand.name || brand.spaceName || 'Datick', logo: brand.logo || null, icon: brand.icon || null, color: /^#[0-9a-f]{6}$/i.test(brand.color || '') ? brand.color : null };
  const Page = PAGES[page.id];
  const sample = look && { ...sampleOf(words, look, state), ...(page.id === 'password' ? { token: state === 'page' ? '' : state === 'expired' ? 'expired' : 'exemple' } : {}) };
  return (
    <div className="grid gap-6 grid-cols-[minmax(0,1fr)] lg:grid-cols-[17rem_minmax(0,1fr)] items-start">
      <nav aria-label="Pages vues par les clients" className={`${chosen ? 'hidden lg:block' : ''} rounded-2xl border border-overlay/8 bg-surface-card p-2`}>
        <ul className="space-y-0.5">{LIST.map(p => (
          <li key={p.id}><button type="button" onClick={() => go(p.id)} aria-current={p.id === page.id ? 'true' : undefined}
            className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-left text-sm ${p.id === page.id ? 'lg:bg-primary/15 lg:text-primary-light text-ink-1' : 'text-ink-2 hover:text-ink-1 hover:bg-overlay/4'}`}><p.icon size={16} className="shrink-0" aria-hidden="true" /><span className="min-w-0 wrap-anywhere">{p.label}</span></button></li>))}</ul>
      </nav>
      <div className={`${chosen ? '' : 'hidden lg:block'} min-w-0 space-y-4`}>
        <button type="button" onClick={() => setParams({}, { replace: true })} className={`${SECONDARY} lg:hidden`}><ArrowLeft size={14} aria-hidden="true" />Toutes les pages</button>
        <section aria-labelledby="page-cliente" className="rounded-2xl border border-overlay/8 bg-surface-card p-4 space-y-3">
          <h2 id="page-cliente" className="text-base font-semibold text-ink-1">{page.label}</h2>
          <dl className="grid gap-3 sm:grid-cols-2">
            <div><dt className="text-xs text-ink-3">Quand elle part</dt><dd className="text-sm text-ink-1">{page.when}</dd></div>
            <div><dt className="text-xs text-ink-3">Durée du lien</dt><dd className="text-sm text-ink-1">{page.life}</dd></div>
          </dl>
          <div className="flex flex-wrap gap-2">
            {page.to && <Link to={page.to[0]} className={SECONDARY}>{page.to[1]}</Link>}
            {user?.role === 'fondateur' && page.id !== 'password' && <Link to="/reglages/apparence-clients" className={SECONDARY}>Changer le nom, le logo ou la couleur</Link>}
          </div>
        </section>
        <section aria-label="Aperçu" className="space-y-2">
          <div className="flex flex-wrap items-center gap-1">
            <div role="group" aria-label="Situation" className="flex flex-wrap gap-1 mr-auto">{page.states.map(([s, label]) => (
              <button key={s} type="button" aria-pressed={s === state} onClick={() => go(page.id, s)} className={`tap px-2.5 py-1.5 rounded-lg text-xs ${s === state ? 'bg-primary/15 text-primary-light' : 'text-ink-3 hover:text-ink-1'}`}>{label}</button>))}</div>
            <button type="button" onClick={() => setTurn(n => n + 1)} className="tap inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs text-ink-3 hover:text-ink-1"><RotateCcw size={13} aria-hidden="true" /><span>Recommencer</span></button>
            {[[false, 'Ordinateur', Monitor], [true, 'Téléphone', Smartphone]].map(([v, label, Icon]) => (
              <button key={label} type="button" onClick={() => setPhone(v)} aria-pressed={phone === v} className={`tap inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs ${phone === v ? 'bg-primary/15 text-primary-light' : 'text-ink-3 hover:text-ink-1'}`}><Icon size={13} aria-hidden="true" /><span>{label}</span></button>))}
          </div>
          <p className="flex items-center gap-1.5 text-xs text-ink-3"><Eye size={13} className="shrink-0" aria-hidden="true" /><span>C'est un exemple : les boutons répondent, mais rien n'est envoyé et aucun lien n'est créé.</span></p>
          {/* A link of the page would leave the settings */}
          <div onClickCapture={e => { if (e.target.closest('a')) e.preventDefault(); }} className={`mx-auto min-h-96 rounded-2xl border border-overlay/12 overflow-hidden ${phone ? 'max-w-96' : ''}`}>
            {sample ? <Suspense fallback={<div className="flex justify-center py-16"><Loader2 className="animate-spin text-ink-4" aria-label="Chargement" /></div>}>
              <Example key={`${page.id}${state}${turn}`} value={sample}><Page /></Example></Suspense> : <div className="flex justify-center py-16"><Loader2 className="animate-spin text-ink-4" aria-label="Chargement" /></div>}
          </div>
        </section>
      </div>
    </div>
  );
}
// The same example from one render to the next: what is typed in it stays
function Example({ value, children }) {
  const [kept] = useState(value);
  return <ClientSample value={kept}>{children}</ClientSample>;
}

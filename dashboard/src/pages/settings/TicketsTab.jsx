import React from 'react';
import { Link } from 'react-router-dom';
import { Archive, Clock3, FolderTree, Hash, Hourglass, KeySquare, MousePointerClick, RotateCcw, Siren, Smile, Workflow } from 'lucide-react';
import { useStages } from '../../hooks/useStages';
import { SECONDARY } from '../../components/RecordPage';
import { StatusName } from '../../components/workflow/StatusPanel';
import SurveySummary from '../../components/SurveySummary';
import AiSettings from '../../components/AiSettings';
import MeaningSettings from '../../components/MeaningSettings';
import TicketButtonsPicker, { ButtonsSummary } from '../../components/TicketButtonsPicker';
import { TICKET_MODE_HINT, Section, Field, NumberInput, ChannelPicker, CategoryPicker } from './shared';
import { MODE_WORDS, SECRET_WORDS, value } from '../../settings/words';

const SECRET_HINT = {
  warn: 'Le message est signalé dans la fiche, avec un bouton pour le masquer. Avant d\'envoyer un secret, l\'équipe choisit entre un lien à usage unique et l\'envoi tel quel.',
  mask: 'En plus, le secret est retiré du message reçu avant le salon, les notifications et les règles. Il reste lisible d\'un clic dans la fiche, jusqu\'à 30 jours après la fermeture.',
  off: 'Aucun message n\'est signalé ni masqué. Le partage par lien à usage unique reste disponible.',
};

// Réglages → page « tickets » (v11: split out of pages/Settings.jsx; the state stays in Settings)
export default function TicketsTab(props) {
  const show = part => !props.parts || props.parts.includes(part);
  const { user, cfg, channels, categories, discordLoading, discord, panel, set, ctx } = props;
  const places = ['ticketCategoryId', 'waitingCategoryId', 'inProgressCategoryId'], placed = places.filter(k => cfg[k]).length;
  const stages = useStages();
  return (
    <div {...panel('tickets')} className="space-y-5">
  {show('enquete') && <Section id="enquete" icon={Smile} title="Enquête de satisfaction" summary="Quand elle part, et ses questions" description="Ce que le demandeur reçoit quand son ticket est fermé : quand, et quelles questions.">
    <SurveySummary />
  </Section>}
  {show('secrets') && <Section id="secrets" icon={KeySquare} title="Secrets dans les messages" fields={['secretMode']} summary={SECRET_WORDS[cfg.secretMode || 'warn']} description="Mots de passe, clés, jetons et numéros de carte écrits dans un ticket.">
    <Field label="Quand un message contient un secret" hint={SECRET_HINT[cfg.secretMode || 'warn']}>
      <select value={cfg.secretMode || 'warn'} onChange={e => set('secretMode', e.target.value)}
        className="w-full bg-surface border border-overlay/8 text-ink-1 rounded-lg px-3 py-2 text-sm focus:outline-hidden focus:border-primary">
        <option value="warn">Prévenir l'équipe (par défaut)</option>
        <option value="mask">Masquer dès la réception</option>
        <option value="off">Ne rien faire</option>
      </select>
    </Field>
  </Section>}
  {show('ia') && <AiSettings cfg={cfg} set={set} />}
  {show('ia') && <MeaningSettings cfg={cfg} set={set} />}
  {user?.role === 'fondateur' && show('retention') && (
    <p className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-2xl border border-overlay/8 bg-surface-card px-4 py-3 text-sm text-ink-3"><Archive size={16} className="shrink-0" aria-hidden="true" /><span>Combien de temps garder les tickets fermés :</span><Link to="/reglages/donnees-personnelles?partie=conservation" className="text-primary-light underline">Données personnelles, Conservation</Link></p>
  )}
  {discord && show('discord') && <><Section id="forme" icon={Hash} title="Tickets sur Discord" fields={['ticketMode', 'threadParentChannelId']} summary={<><span>{MODE_WORDS[cfg.ticketMode || 'auto']}</span>{cfg.threadParentChannelId && !['channel', 'database'].includes(cfg.ticketMode) && !discordLoading && <>{' · '}<span>{value('threadParentChannelId', cfg.threadParentChannelId, ctx)}</span></>}</>} description="Sous quelle forme les tickets sont créés sur le serveur Discord.">
    <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
      <Field label="Format des tickets sur Discord" hint={TICKET_MODE_HINT[cfg.ticketMode || 'auto']}>
        <select value={cfg.ticketMode || 'auto'} onChange={e => set('ticketMode', e.target.value)}
          className="w-full bg-surface border border-overlay/8 text-ink-1 rounded-lg px-3 py-2 text-sm focus:outline-hidden focus:border-primary">
          <option value="auto">Salons, puis fils privés quand il n'y a plus de place (recommandé)</option>
          <option value="channel">Salons uniquement</option>
          <option value="thread">Fils privés uniquement</option>
          <option value="database">Aucun salon : tout dans le dashboard</option>
        </select>
      </Field>
      {!['channel', 'database'].includes(cfg.ticketMode || 'auto') && (
        <Field label={cfg.ticketMode === 'thread' ? 'Salon des fils de tickets' : 'Salon des fils (quand il n\'y a plus de place)'}
          hint="Les fils privés y sont créés. Ne donne pas « Gérer les fils » aux rôles support sur ce salon : ils verraient aussi les tickets confidentiels.">
          <ChannelPicker value={cfg.threadParentChannelId} onChange={v => set('threadParentChannelId', v)} channels={channels} loading={discordLoading} />
        </Field>
      )}
    </div>
  </Section>
  <Section id="boutons" icon={MousePointerClick} title="Boutons du ticket" fields={['ticketButtons']} summary={cfg.ticketMode === 'database' ? 'Sans effet : aucun salon n\'est créé' : <ButtonsSummary value={cfg.ticketButtons} />} description="Ce que l'équipe peut faire depuis le salon ou le fil du ticket, sous le message d'ouverture. Chacun n'y fait que ce que son grade permet.">
    <TicketButtonsPicker value={cfg.ticketButtons} onChange={v => set('ticketButtons', v)} notes={cfg.internalNotesEnabled === undefined || !!cfg.internalNotesEnabled} />
  </Section>
  <Section id="categories" icon={FolderTree} title="Catégories des salons de tickets" fields={places} summary={cfg.ticketMode === 'database' ? 'Sans effet : aucun salon n\'est créé' : `${placed} catégorie(s) sur 3 choisie(s)`} description="Où le salon d'un ticket se range quand il s'ouvre, attend ou avance.">
    <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
      {[
        ['ticketCategoryId', 'Catégorie « Ouvert »', cfg.ticketMode === 'thread' ? 'Utilisée par les salons vocaux des tickets' : 'Les nouveaux tickets y sont créés (une catégorie « 2 », « 3 »… est ajoutée quand elle est pleine)'],
        ['waitingCategoryId', 'Catégorie « En attente »', 'Ticket en attente (réponse du membre, info externe…)'],
        ['inProgressCategoryId', 'Catégorie « En cours »', 'Ticket en cours de traitement'],
      ].map(([key, label, hint]) => (
        <Field key={key} label={label} hint={hint}>
          <CategoryPicker value={cfg[key]} onChange={v => set(key, v)}
            categories={categories} loading={discordLoading} />
        </Field>
      ))}
    </div>
  </Section></>}
  {user?.role === 'fondateur' && show('statuts') && (
    <Section id="statuts" icon={Workflow} title="Statuts" summary={`${stages.length} statut(s), réglés dans « Statuts et workflow »`} description="Le nom de chaque statut, le temps permis, l'escalade et les changements permis se règlent ensemble, sur une seule page.">
      <ul className="flex flex-wrap gap-2" aria-label="Statuts">
        {stages.map(s => <li key={s.key}><Link to={`/reglages/workflow?statut=${s.key}`} className="inline-flex items-center gap-2 rounded-lg border border-overlay/8 px-2.5 py-1.5 text-xs text-ink-3 hover:border-primary/40"><StatusName s={s} /><span>{s.slaHours ? `Délai ${s.slaHours} h` : 'Sans délai'}</span></Link></li>)}
      </ul>
      <Link to="/reglages/workflow" className={SECONDARY}>Ouvrir « Statuts et workflow »</Link>
    </Section>
  )}
  {show('limites') && <>
  <Section id="limites" icon={Clock3} title="Limites" fields={['maxTicketsPerDay', 'replyRateLimitSeconds']} summary={`${cfg.maxTicketsPerDay ?? 3} ticket(s) par jour et par personne`}>
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
      <Field label="Tickets max / jour" hint="Par utilisateur"><NumberInput min={1} max={100} value={cfg.maxTicketsPerDay ?? 3} onChange={v => set('maxTicketsPerDay', v)} /></Field>
      <Field label="Rate limit /reply (sec)" hint="Délai min entre deux réponses staff"><NumberInput min={0} max={300} value={cfg.replyRateLimitSeconds ?? 3} onChange={v => set('replyRateLimitSeconds', v)} /></Field>
    </div>
  </Section>
  <Section id="apres" icon={RotateCcw} title="Après la fermeture" fields={['memberReopenDays', 'lowRatingThreshold']} summary={<><span>{(cfg.memberReopenDays ?? 7) ? `Réouverture possible pendant ${cfg.memberReopenDays ?? 7} jour(s)` : 'Pas de réouverture par le membre'}</span>{' · '}<span>{(cfg.lowRatingThreshold ?? 2) ? `Alerte à ${cfg.lowRatingThreshold ?? 2} étoile(s) ou moins` : 'Pas d\'alerte de note basse'}</span></>}>
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
      <Field label="Réouverture par le membre (jours)" hint="Bouton « Rouvrir mon ticket » dans le MP de fermeture — 0 = désactivé"><NumberInput min={0} max={90} value={cfg.memberReopenDays ?? 7} onChange={v => set('memberReopenDays', v)} /></Field>
      <Field label="Alerte note basse (étoiles)" hint="Une note inférieure ou égale prévient les fondateurs et chefs support — 0 = désactivé"><NumberInput min={0} max={4} value={cfg.lowRatingThreshold ?? 2} onChange={v => set('lowRatingThreshold', v)} /></Field>
    </div>
  </Section>
  <Section id="inactivite" icon={Hourglass} title="Inactivité" fields={['inactiveWarningHours', 'inactiveHours']} summary={cfg.timersInRules ? 'Réglée par des règles' : `Avertit après ${cfg.inactiveWarningHours ?? 48} h, ferme après ${cfg.inactiveHours ?? 72} h`}>
    {cfg.timersInRules ? (
      <p className="text-sm text-ink-3"><span>L'inactivité (avertissement puis fermeture) et l'escalade des tickets urgents sont des règles « quand le temps passe ». Leurs délais et leurs textes se changent là.</span>{' '}<Link to="/reglages/regles" className="text-primary-light underline">Ouvrir les règles</Link></p>
    ) : (
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Avertissement inactivité (h)"><NumberInput min={1} max={720} value={cfg.inactiveWarningHours ?? 48} onChange={v => set('inactiveWarningHours', v)} /></Field>
        <Field label="Fermeture auto inactivité (h)"><NumberInput min={1} max={720} value={cfg.inactiveHours ?? 72} onChange={v => set('inactiveHours', v)} /></Field>
      </div>
    )}
    <p className="text-xs text-ink-3"><span>Un demandeur qui ne répond plus à l'équipe se règle à part.</span>{' '}<Link to="/reglages/fonctions?partie=relances" className="text-primary-light underline">Rappels et relances</Link></p>
  </Section></>}

  {/* Escalation (before v6; then a rule) */}
  {!cfg.timersInRules && show('escalade') && <Section id="escalade" icon={Siren} title="Escalade automatique" fields={['escalationAlertHours', 'escalationCloseHours']} summary={`Alerte après ${cfg.escalationAlertHours ?? 24} h, ferme après ${cfg.escalationCloseHours ?? 72} h`}
    description="Un ticket urgent sans réponse staff déclenche une alerte puis une fermeture.">
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
      <Field label="Délai d'alerte (h)" hint="Sans réponse avant alerte Discord"><NumberInput min={1} max={48} value={cfg.escalationAlertHours ?? 24} onChange={v => set('escalationAlertHours', v)} /></Field>
      <Field label="Délai de fermeture (h)" hint="Sans réponse avant fermeture auto"><NumberInput min={1} max={168} value={cfg.escalationCloseHours ?? 72} onChange={v => set('escalationCloseHours', v)} /></Field>
    </div>
  </Section>}

    </div>
  );
}

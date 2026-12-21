import React from 'react';
import StagesEditor from '../../components/StagesEditor';
import SurveySettings from '../../components/SurveySettings';
import RetentionSettings from '../../components/RetentionSettings';
import AiSettings from '../../components/AiSettings';
import MeaningSettings from '../../components/MeaningSettings';
import { TICKET_MODE_HINT, Section, Field, NUM_INPUT, ChannelPicker, CategoryPicker } from './shared';

const SECRET_HINT = {
  warn: 'Le message est signalé dans la fiche, avec un bouton pour le masquer. Avant d\'envoyer un secret, l\'équipe choisit entre un lien à usage unique et l\'envoi tel quel.',
  mask: 'En plus, le secret est retiré du message reçu avant le salon, les notifications et les règles. Il reste lisible d\'un clic dans la fiche, jusqu\'à 30 jours après la fermeture.',
  off: 'Aucun message n\'est signalé ni masqué. Le partage par lien à usage unique reste disponible.',
};

// Réglages → page « tickets » (v11: split out of pages/Settings.jsx; the state stays in Settings)
export default function TicketsTab(props) {
  const show = part => !props.parts || props.parts.includes(part);
  const { user, cfg, channels, categories, discordLoading, discord, panel, set } = props;
  return (
    <div {...panel('tickets')} className="space-y-5">
  {show('enquete') && <Section title="Enquête de satisfaction" description="Ce que le demandeur reçoit quand son ticket est fermé : quand, et quelles questions.">
    <SurveySettings />
  </Section>}
  {show('secrets') && <Section title="Secrets dans les messages" description="Mots de passe, clés, jetons et numéros de carte écrits dans un ticket.">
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
    <Section title="Rétention et archives" description="Combien de temps garder les tickets clos, et quand les sortir de la liste.">
      <RetentionSettings />
    </Section>
  )}
  {discord && show('discord') && <Section title="Tickets sur Discord" description="Où et sous quelle forme les tickets sont créés sur le serveur Discord.">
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
  </Section>}
  {show('delais') && <Section title="Délais par étape" description="Combien de temps chaque étape d'un ticket peut durer.">
    <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
      {[
        ['slaOpenHours', 'Délai « Ouvert » (heures)'],
        ['slaWaitingHours', 'Délai « En attente » (heures)'],
        ['slaInProgressHours', 'Délai « En cours » (heures)'],
      ].map(([key, label]) => (
        <Field key={key} label={label} hint="Temps maximal dans l'étape avant d'être signalé hors délai — 0 = aucun">
          <input type="number" min={0} max={720} value={cfg[key] ?? 0}
            onChange={e => set(key, Math.max(0, Math.min(720, parseInt(e.target.value) || 0)))} className={NUM_INPUT} />
        </Field>
      ))}
    </div>
  </Section>}
  {user?.role === 'fondateur' && show('statuts') && (
    <Section title="Statuts" description="Des statuts propres à l'espace, en plus de Ouvert, En attente et En cours. Enregistrés à part.">
      <StagesEditor discord={discord} categories={categories} />
    </Section>
  )}
  {show('limites') && <Section title="Limites et délais">
    <div className="grid grid-cols-2 gap-4">
      <Field label="Alerte note basse (étoiles)" hint="Une note inférieure ou égale prévient les fondateurs et chefs support — 0 = désactivé">
        <input type="number" min={0} max={4} value={cfg.lowRatingThreshold ?? 2}
          onChange={e => set('lowRatingThreshold', Math.max(0, Math.min(4, parseInt(e.target.value) || 0)))} className={NUM_INPUT} />
      </Field>
      <Field label="Réouverture par le membre (jours)" hint="Bouton « Rouvrir mon ticket » dans le MP de fermeture — 0 = désactivé">
        <input type="number" min={0} max={90} value={cfg.memberReopenDays ?? 7}
          onChange={e => set('memberReopenDays', Math.max(0, Math.min(90, parseInt(e.target.value) || 0)))} className={NUM_INPUT} />
      </Field>
      <Field label="Tickets max / jour" hint="Par utilisateur">
        <input type="number" min={1} max={100} value={cfg.maxTicketsPerDay ?? 3}
          onChange={e => set('maxTicketsPerDay', parseInt(e.target.value))} className={NUM_INPUT} />
      </Field>
      <Field label="Rate limit /reply (sec)" hint="Délai min entre deux réponses staff">
        <input type="number" min={0} max={300} value={cfg.replyRateLimitSeconds ?? 3}
          onChange={e => set('replyRateLimitSeconds', parseInt(e.target.value))} className={NUM_INPUT} />
      </Field>
      {!cfg.timersInRules && <>
      <Field label="Avertissement inactivité (h)">
        <input type="number" min={1} max={720} value={cfg.inactiveWarningHours ?? 24}
          onChange={e => set('inactiveWarningHours', parseInt(e.target.value))} className={NUM_INPUT} />
      </Field>
      <Field label="Fermeture auto inactivité (h)">
        <input type="number" min={1} max={720} value={cfg.inactiveHours ?? 48}
          onChange={e => set('inactiveHours', parseInt(e.target.value))} className={NUM_INPUT} />
      </Field>
      </>}
    </div>
    {cfg.timersInRules && (
      <p className="text-xs text-ink-3 mt-3">L'inactivité (avertissement puis fermeture) et l'escalade des tickets urgents sont des <a href="/settings?tab=regles" className="text-primary-light underline">règles « quand le temps passe »</a> : « Inactivité : avertissement », « Inactivité : fermeture », « Escalade : alerte », « Escalade : fermeture ». Change leurs délais, leurs textes ou désactive-les là.</p>
    )}
  </Section>}

  {/* Escalation (before v6; then a rule) */}
  {!cfg.timersInRules && show('escalade') && <Section title="Escalade automatique"
    description="Un ticket urgent sans réponse staff déclenche une alerte puis une fermeture.">
    <div className="grid grid-cols-2 gap-4">
      <Field label="Délai d'alerte (h)" hint="Sans réponse avant alerte Discord">
        <input type="number" min={1} max={48} value={cfg.escalationAlertHours ?? 2}
          onChange={e => set('escalationAlertHours', parseInt(e.target.value))} className={NUM_INPUT} />
      </Field>
      <Field label="Délai de fermeture (h)" hint="Sans réponse avant fermeture auto">
        <input type="number" min={1} max={168} value={cfg.escalationCloseHours ?? 4}
          onChange={e => set('escalationCloseHours', parseInt(e.target.value))} className={NUM_INPUT} />
      </Field>
    </div>
  </Section>}

    </div>
  );
}

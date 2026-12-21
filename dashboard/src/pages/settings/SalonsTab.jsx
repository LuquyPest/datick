import React from 'react';
import PublicStats from '../../components/PublicStats';
import { Section, Field, NUM_INPUT, ChannelPicker } from './shared';

// Réglages → page « salons » (v11: split out of pages/Settings.jsx; the state stays in Settings)
export default function SalonsTab(props) {
  const show = part => !props.parts || props.parts.includes(part);
  const { cfg, channels, discordLoading, panel, savedJson, set, dirty } = props;
  return (
    <div {...panel('salons')} className="space-y-5">
  {/* Log channels */}
  {show('journaux') && (<Section title="Salons de logs">
    <div className="space-y-3">
      {[
        ['closeLogChannelId',      'Fermeture de ticket'],
        ['claimLogChannelId',      'Claim'],
        ['moveLogChannelId',       'Déplacement'],
        ['addUserLogChannelId',    "Ajout d'utilisateur"],
        ['removeUserLogChannelId', "Retrait d'utilisateur"],
      ].map(([key, label]) => (
        <Field key={key} label={label}>
          <ChannelPicker value={cfg[key]} onChange={v => set(key, v)}
            channels={channels} loading={discordLoading} />
        </Field>
      ))}
    </div>
  </Section>)}

  {/* Automation channels */}
  {show('automatisation') && (<Section title="Salons d'automatisation">
    <div className="space-y-3">
      <Field label="Rapport hebdomadaire" hint="Envoyé chaque lundi à 9h — leaderboard staff de la semaine">
        <ChannelPicker value={cfg.weeklyReportChannelId} onChange={v => set('weeklyReportChannelId', v)}
          channels={channels} loading={discordLoading} />
      </Field>
      <Field label="Rapport mensuel (PDF)" hint="Envoyé le 1er de chaque mois à 9h — volume, délais, satisfaction, classement du staff">
        <ChannelPicker value={cfg.monthlyReportChannelId} onChange={v => set('monthlyReportChannelId', v)}
          channels={channels} loading={discordLoading} />
      </Field>
      <Field label="Alertes anti-spam" hint="Notifié quand un utilisateur dépasse la limite quotidienne">
        <ChannelPicker value={cfg.spamAlertChannelId} onChange={v => set('spamAlertChannelId', v)}
          channels={channels} loading={discordLoading} />
      </Field>
      <Field label="Alertes d'escalade" hint="Notifié quand un ticket urgent reste sans réponse staff">
        <ChannelPicker value={cfg.escalationAlertChannelId} onChange={v => set('escalationAlertChannelId', v)}
          channels={channels} loading={discordLoading} />
      </Field>
    </div>
  </Section>)}

  {show('stats') && (<Section title="Statistiques publiques" description="Un message dans un salon de ton choix, mis à jour toutes les heures : tickets résolus, temps de réponse et satisfaction sur 30 jours. Uniquement des chiffres : aucun nom ni sujet.">
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
      <Field label="Salon" hint="Laisse vide pour ne rien publier">
        <ChannelPicker value={cfg.publicStatsChannelId} onChange={v => set('publicStatsChannelId', v)}
          channels={channels} loading={discordLoading} />
      </Field>
      <Field label="Objectif de première réponse (heures)" hint="Le message indique la part des tickets ayant reçu une première réponse dans ce délai">
        <input type="number" min={1} max={168} value={cfg.publicStatsTargetHours ?? 2}
          onChange={e => set('publicStatsTargetHours', Math.max(1, Math.min(168, parseInt(e.target.value) || 1)))} className={NUM_INPUT} />
      </Field>
    </div>
    <PublicStats channelId={cfg.publicStatsChannelId || null} savedChannelId={savedJson ? JSON.parse(savedJson).publicStatsChannelId || null : null} dirty={dirty} />
  </Section>)}
    </div>
  );
}

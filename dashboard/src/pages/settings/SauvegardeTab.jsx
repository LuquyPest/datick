import React from 'react';
import ConfigTransfer from '../../components/ConfigTransfer';
import SpaceBackupCard from '../../components/SpaceBackupCard';
import ScheduledBackupCard from '../../components/ScheduledBackupCard';
import ConfigHistory from '../../components/ConfigHistory';
import TestSpace from '../../components/TestSpace';
import BotImport from '../../components/BotImport';
import HelpdeskImport from '../../components/HelpdeskImport';
import { Section } from './shared';

// Réglages → page « sauvegarde » (v11: split out of pages/Settings.jsx; the state stays in Settings)
export default function SauvegardeTab(props) {
  const show = part => !props.parts || props.parts.includes(part);
  const { user, channels, categories, roles, grades, historyKey, discord, panel, load } = props;
  return (
    <div {...panel('sauvegarde')} className="space-y-5">
  {user?.role === 'fondateur' && show('import') && (
    <Section title="Importer depuis un autre outil" description="Zendesk, Freshdesk, GLPI, osTicket, Zammad, ou un CSV / JSON aux mêmes colonnes.">
      <HelpdeskImport />
    </Section>
  )}
  {user?.role === 'fondateur' && show('essai') && (
    <Section title="Essayer des réglages sans risque" description="Une copie de l'espace, pour tester avant d'appliquer.">
      <TestSpace channels={channels} categories={categories} roles={roles} grades={grades} onApplied={load} />
    </Section>
  )}
  {user?.role === 'fondateur' && show('complete') && (
    <Section title="Sauvegarde complète de l'espace" description="Une archive chiffrée de toutes les données et fichiers de l'espace, à garder hors du serveur.">
      <SpaceBackupCard />
    </Section>
  )}
  {user?.role === 'fondateur' && show('planifiee') && (
    <Section title="Sauvegarde planifiée" description="La même archive, envoyée toute seule chaque jour ou chaque semaine vers S3 ou SFTP.">
      <ScheduledBackupCard />
    </Section>
  )}
  {show('transfert') && (<Section title="Sauvegarde et transfert">
    <ConfigTransfer />
  </Section>)}

  {discord && show('bot') && (
  <Section title="Importer depuis un autre bot" description="Reprend les tickets ouverts d'un autre bot de tickets : chaque salon de la catégorie choisie devient un ticket de ce bot.">
    <BotImport categories={categories} />
  </Section>
  )}

  {show('historique') && (<Section title="Historique des modifications" description="Qui a changé quel réglage, avec l'ancienne et la nouvelle valeur. « Revenir à l'état d'avant » annule ce changement et tous les suivants.">
    <ConfigHistory key={historyKey} channels={channels} categories={categories} roles={roles} grades={grades} onRestored={load} />
  </Section>)}

    </div>
  );
}

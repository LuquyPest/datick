import React from 'react';
import { ArchiveRestore, Clock3, KeyRound, ShieldCheck, WifiOff } from 'lucide-react';
import BackupKey from '../../components/BackupKey';
import { Section, Field, BASE, RoleMultiPicker } from './shared';
import { TWO_FA_WORDS, minutesText } from '../../settings/words';

// Réglages → page « acces » (v11: split out of pages/Settings.jsx; the state stays in Settings)
export default function AccesTab(props) {
  const show = part => !props.parts || props.parts.includes(part);
  const { user, cfg, roles, grades, discordLoading, discord, panel, set } = props;
  return (
    <div {...panel('acces')} className="space-y-5">
  {/* Access roles + category */}
  {discord && show('roles') && (
  <Section id="roles" icon={KeyRound} title="Rôles d'accès" fields={['supportRoleIds', 'chiefRoleIds', 'supportGradeId', 'chiefGradeId']} summary={(cfg.supportRoleIds?.length || cfg.chiefRoleIds?.length) ? `${cfg.supportRoleIds?.length || 0} rôle(s) support, ${cfg.chiefRoleIds?.length || 0} rôle(s) chef` : 'Aucun rôle Discord'} description="Rôles Discord ayant accès au bot et au dashboard. Leurs membres obtiennent automatiquement un compte dashboard avec le grade associé (retiré s'ils perdent le rôle).">
    <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
      <Field label="Rôles support" hint="Accès standard aux tickets">
        <RoleMultiPicker value={cfg.supportRoleIds} onChange={v => set('supportRoleIds', v)}
          roles={roles} loading={discordLoading} />
      </Field>
      <Field label="Rôles chef support" hint="Accès étendu : blacklist, transcripts, stats">
        <RoleMultiPicker value={cfg.chiefRoleIds} onChange={v => set('chiefRoleIds', v)}
          roles={roles} loading={discordLoading} />
      </Field>
    </div>
    <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
      {[['supportGradeId', 'Grade des rôles support'], ['chiefGradeId', 'Grade des rôles chef support']].map(([key, label]) => (
        <Field key={key} label={label} hint="Créé automatiquement à la première connexion si aucun n'est choisi">
          <select value={cfg[key] || ''} onChange={e => set(key, e.target.value ? parseInt(e.target.value) : null)}
            className="w-full bg-surface border border-overlay/8 text-ink-1 rounded-lg px-3 py-2 text-sm focus:outline-hidden focus:border-primary">
            <option value="">Automatique</option>
            {grades.map(g => <option key={g.id} value={g.id} translate="no">{g.name}</option>)}
          </select>
        </Field>
      ))}
    </div>
  </Section>
  )}

  {show('securite') && (<>
  <Section id="double" icon={ShieldCheck} title="Double authentification" fields={['require2fa']} summary={TWO_FA_WORDS[cfg.require2fa || 'none']}>
    <Field label="Double authentification obligatoire" hint="Les comptes concernés sans 2FA ne peuvent plus accéder au dashboard tant qu'ils ne l'ont pas activée (depuis leur profil). Active d'abord la tienne.">
      <select value={cfg.require2fa || 'none'} onChange={e => set('require2fa', e.target.value)} className={BASE}>
        <option value="none">Non imposée</option>
        <option value="founders">Imposée aux fondateurs</option>
        <option value="staff">Imposée à tout le staff</option>
      </select>
    </Field>
  </Section>
  <Section id="deconnexion" icon={Clock3} title="Déconnexion après inactivité" fields={['idleTimeoutMinutes', 'idleTimeoutFounderMinutes']} summary={<><span>{cfg.idleTimeoutMinutes ? minutesText(cfg.idleTimeoutMinutes) : 'Jamais'}</span>{cfg.idleTimeoutFounderMinutes > 0 && <>{' · '}<span>Fondateurs :</span> <span>{minutesText(cfg.idleTimeoutFounderMinutes)}</span></>}</>}>
    <Field label="Pour tout le staff" hint="Sans clic, frappe ni défilement pendant cette durée, le compte est déconnecté (un avertissement s'affiche une minute avant). S'applique à tout le staff, fondateurs compris (sauf durée propre ci-dessous).">
      <select value={cfg.idleTimeoutMinutes ?? 0} onChange={e => set('idleTimeoutMinutes', Number(e.target.value))} className={BASE}>
        <option value={0}>Jamais</option>
        {[15, 30, 60, 120, 240, 480].map(m => <option key={m} value={m}>{minutesText(m)}</option>)}
      </select>
    </Field>
    <Field label="Pour les fondateurs" hint="Une durée propre aux fondateurs, qui ont plus de droits : elle remplace pour eux celle du dessus.">
      <select value={cfg.idleTimeoutFounderMinutes ?? 0} onChange={e => set('idleTimeoutFounderMinutes', Number(e.target.value))} className={BASE}>
        <option value={0}>Comme tout le staff</option>
        {[5, 15, 30, 60, 120, 240].map(m => <option key={m} value={m}>{minutesText(m)}</option>)}
      </select>
    </Field>
  </Section>
  <Section id="hors-ligne" icon={WifiOff} title="Lecture hors ligne" fields={['offlineReadingEnabled']} summary={cfg.offlineReadingEnabled ? 'Permise à qui l\'active sur son appareil' : 'Interdite'}>
    <Field label="Garder des tickets sur l'appareil" hint="Chacun choisit ensuite, dans son profil et pour chaque appareil, de garder le texte des 30 derniers tickets ouverts, 7 jours au plus. Jamais les fichiers, ni les tickets confidentiels ou réservés à un grade. Tout est effacé à la déconnexion.">
      <select value={cfg.offlineReadingEnabled ? 1 : 0} onChange={e => set('offlineReadingEnabled', e.target.value === '1')} className={BASE}>
        <option value={0}>Interdite</option>
        <option value={1}>Permise à qui l'active sur son appareil</option>
      </select>
    </Field>
  </Section>
  {user?.isOwner && (
    <Section id="cle-sauvegardes" icon={ArchiveRestore} title="Clé des sauvegardes" summary="Sans elle, une sauvegarde de l'instance ne s'ouvre pas">
      <Field label="Clé des sauvegardes" hint="Déchiffre les sauvegardes nocturnes de l'instance (tous les espaces). Réservée au propriétaire de l'instance ; chaque affichage est inscrit au journal de l'instance. Garde-la hors du serveur : sans elle, une sauvegarde est perdue.">
        <BackupKey />
      </Field>
    </Section>
  )}
  </>)}

    </div>
  );
}

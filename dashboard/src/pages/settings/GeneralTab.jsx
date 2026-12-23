import React from 'react';
import { Check, Loader2, Upload, Bot } from 'lucide-react';
import SubjectRules from '../../components/SubjectRules';
import SubjectTreeEditor from '../../components/SubjectTreeEditor';
import { LEVEL_LABELS, URGENCY_LABELS, IMPACT_LABELS } from '../../utils/priorityLevels';
import { Section, Field, BASE } from './shared';
import MessageColorsPicker from '../../components/MessageColorsPicker';
import { DEFAULT_MESSAGE_COLORS } from '../../utils/messageColors';

// Réglages → page « general » (v11: split out of pages/Settings.jsx; the state stays in Settings)
export default function GeneralTab(props) {
  const show = part => !props.parts || props.parts.includes(part);
  const { cfg, setCfg, discord, panel, botIdentity, botNickname, setBotNickname, avatarPreview, savingIdentity, avatarInputRef, set, handleAvatarFile, saveIdentity } = props;
  return (
    <div {...panel('general')} className="space-y-5">
  {/* Bot Discord identity (per-guild) */}
  {discord && show('bot') && (
  <Section
    title="Apparence du bot sur ce serveur"
    description="Pseudo et photo de profil visibles uniquement sur ce serveur Discord"
  >
    <div className="flex items-start gap-5">
      {/* Avatar */}
      <div className="flex flex-col items-center gap-2 shrink-0">
        <div className="relative group">
          <div className="w-20 h-20 rounded-full overflow-hidden ring-2 ring-overlay/10 bg-surface">
            {avatarPreview
              ? <img src={avatarPreview} alt="avatar" className="w-full h-full object-cover" />
              : <div className="w-full h-full flex items-center justify-center">
                  <Bot size={28} className="text-ink-4" />
                </div>
            }
          </div>
          <button
            onClick={() => avatarInputRef.current?.click()}
            className="absolute inset-0 rounded-full bg-black/50 opacity-0 group-hover:opacity-100
                       flex items-center justify-center transition-opacity cursor-pointer"
            title="Changer l'avatar"
          >
            <Upload size={18} className="text-white" />
          </button>
        </div>
        <button
          onClick={() => avatarInputRef.current?.click()}
          className="text-xs text-ink-4 hover:text-ink-2 transition-colors"
        >
          Changer
        </button>
        <input
          ref={avatarInputRef}
          type="file"
          accept="image/png,image/jpeg,image/gif,image/webp"
          className="hidden"
          onChange={handleAvatarFile}
        />
      </div>

      {/* Nickname */}
      <div className="flex-1 space-y-3">
        <Field label="Pseudo sur ce serveur" hint="Laisse vide pour utiliser le nom par défaut du bot (max 32 caractères)">
          <input
            type="text"
            value={botNickname}
            onChange={e => setBotNickname(e.target.value)}
            maxLength={32}
            placeholder={botIdentity?.username || 'Pseudo du bot'}
            className={BASE}
          />
        </Field>
        {botIdentity && (
          <p className="text-xs text-ink-4">
            Nom actuel : <span className="text-ink-3 font-medium">{botIdentity.displayName}</span>
            {botIdentity.nickname && <span className="ml-1 text-ink-4">(pseudo) · global : {botIdentity.username}</span>}
          </p>
        )}
        <button
          onClick={saveIdentity}
          disabled={savingIdentity}
          className="flex items-center gap-2 px-4 py-2 rounded-lg bg-primary hover:bg-primary-light
                     text-white text-sm font-medium transition-colors disabled:opacity-50"
        >
          {savingIdentity ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />}
          {savingIdentity ? 'Mise à jour…' : 'Appliquer'}
        </button>
      </div>
    </div>
  </Section>
  )}

  {/* Language of the bot's messages to members */}
  {show('langue') && (<Section title="Langue du bot">
    <div className="grid grid-cols-2 gap-4">
      <Field label="Langue des messages aux membres" hint="MP du bot : bienvenue, questions, notifications, boutons. En automatique : la langue Discord du membre parmi celles-ci, l'anglais sinon. Les textes personnalisés restent tels quels.">
        <select value={cfg.botLanguage || 'fr'} onChange={e => set('botLanguage', e.target.value)} className={BASE}>
          <option value="fr">Français</option>
          <option value="en">English</option>
          <option value="es">Español</option>
          <option value="de">Deutsch</option>
          <option value="it">Italiano</option>
          <option value="pt">Português (Brasil)</option>
          <option value="auto">Automatique (langue Discord du membre)</option>
        </select>
      </Field>
      <Field label="Langue du bot pour le staff" hint="Réponses aux commandes et aux boutons, messages du bot dans les salons de tickets et les salons de journal. En automatique : la langue Discord de chacun pour ce que lui seul voit, la langue du serveur pour ce que tout le monde voit. Le dashboard a son propre choix de langue.">
        <select value={cfg.staffLanguage || 'fr'} onChange={e => set('staffLanguage', e.target.value)} className={BASE}>
          <option value="fr">Français</option>
          <option value="en">English</option>
          <option value="es">Español</option>
          <option value="de">Deutsch</option>
          <option value="it">Italiano</option>
          <option value="pt">Português (Brasil)</option>
          <option value="auto">Automatique (langue Discord de chacun)</option>
        </select>
      </Field>
    </div>
  </Section>)}

  {/* General */}
  {show('messages') && (<Section title="Général">
    <Field label="Préfixe des tickets" hint="Nom des salons créés (ex: ticket → #ticket-0001)">
      <input type="text" value={cfg.ticketPrefix || ''} onChange={e => set('ticketPrefix', e.target.value)}
        className={BASE} />
    </Field>
    <Field label="Message de bienvenue DM" hint="Envoyé à l'utilisateur lors de la création du ticket">
      <textarea value={cfg.welcomeMessage || ''} onChange={e => set('welcomeMessage', e.target.value)} rows={3}
        className={BASE + " resize-none"} />
    </Field>
    <Field label="Message de fermeture DM" hint="Envoyé à l'utilisateur quand son ticket est fermé (facultatif)">
      <textarea value={cfg.closeMessage || ''} onChange={e => set('closeMessage', e.target.value)} rows={2}
        className={BASE + " resize-none"} />
    </Field>
  </Section>)}

  {/* v12.1: colours of the messages of a ticket, imposed on the whole team (otherwise each person chooses) */}
  {show('couleurs') && (<Section title="Couleurs des messages" description="Dans la conversation d'un ticket. Sans couleurs imposées, chacun choisit les siennes dans son profil (Affichage).">
    <label className="flex items-center gap-2.5 text-sm text-ink-1 cursor-pointer">
      <input type="checkbox" checked={!!cfg.messageColors} onChange={e => set('messageColors', e.target.checked ? { ...DEFAULT_MESSAGE_COLORS } : null)} />
      Imposer ces couleurs à toute l'équipe
    </label>
    {cfg.messageColors && <MessageColorsPicker value={cfg.messageColors} onChange={v => set('messageColors', v)} />}
  </Section>)}

  {/* Subjects */}
  {show('sujets') && (<Section title="Sujets de ticket">
    <Field label="Catégories et sous-catégories" hint="Proposées avant la création du ticket (sur Discord : la catégorie, puis la sous-catégorie). Une sous-catégorie hérite des règles, champs, formulaire, procédures, équipe et délai de sa catégorie. Le délai remplace celui de chaque statut qui en a un. Laisse vide pour ne rien proposer.">
      <SubjectTreeEditor subjects={cfg.ticketSubjects || []} sla={cfg.subjectSla || {}}
        onChange={(list, slaMap) => setCfg(c => ({ ...c, ticketSubjects: list, subjectSla: slaMap }))} />
    </Field>
    <SubjectRules subjects={cfg.ticketSubjects || []} />
  </Section>)}

  {/* Resolution and closing (v5.1) */}
  {show('cloture') && (<Section title="Résolution et clôture">
    <label className="flex items-center gap-2 text-sm text-ink-1">
      <input type="checkbox" checked={!!cfg.resolutionEnabled} onChange={e => set('resolutionEnabled', e.target.checked)} className="accent-primary" />
      Résoudre avant de fermer : le demandeur confirme la solution (le ticket se ferme) ou répond (il reprend)
    </label>
    {cfg.resolutionEnabled && (
      <Field label="Fermer tout seul un ticket résolu sans réponse au bout de (jours, 0 = jamais)">
        <input type="number" min={0} max={90} value={cfg.resolutionAutocloseDays ?? 7} onChange={e => set('resolutionAutocloseDays', Math.max(0, Math.min(90, parseInt(e.target.value) || 0)))} className={BASE + ' w-28'} />
      </Field>
    )}
    <label className="flex items-center gap-2 text-sm text-ink-1">
      <input type="checkbox" checked={!!cfg.closeChildrenWithParent} onChange={e => set('closeChildrenWithParent', e.target.checked)} className="accent-primary" />
      Fermer les tickets enfants encore ouverts quand leur ticket parent est fermé
    </label>
  </Section>)}

  {/* Priority matrix (v5.1) */}
  {show('priorite') && (<Section title="Priorité : urgence × impact">
    <label className="flex items-center gap-2 text-sm text-ink-1">
      <input type="checkbox" checked={!!cfg.priorityMatrixEnabled} onChange={e => set('priorityMatrixEnabled', e.target.checked)} className="accent-primary" />
      Calculer la priorité à partir de l'urgence et de l'impact (6 niveaux, de « Très basse » à « Majeure »)
    </label>
    {cfg.priorityMatrixEnabled && (
      <Field label="Matrice" hint="Ligne : urgence. Colonne : impact. « Majeure » se choisit aussi à la main sur la fiche. Les 3 priorités d'avant suivent : Très basse et Basse = basse, Moyenne = normale, Haute et au-delà = urgente.">
        <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Matrice de priorité">
          <table className="text-xs">
            <thead><tr><th scope="col" className="p-1 text-left text-ink-4 font-medium">Urgence \ Impact</th>{[1, 2, 3, 4, 5].map(i => <th key={i} scope="col" className="p-1 text-ink-3 font-medium">{IMPACT_LABELS[i]}</th>)}</tr></thead>
            <tbody>
              {[5, 4, 3, 2, 1].map(u => (
                <tr key={u}>
                  <th scope="row" className="p-1 pr-2 text-left text-ink-3 font-medium whitespace-nowrap">{URGENCY_LABELS[u]}</th>
                  {[1, 2, 3, 4, 5].map(i => {
                    const m = Array.isArray(cfg.priorityMatrix) && cfg.priorityMatrix.length === 5 ? cfg.priorityMatrix : [[1, 1, 1, 1, 2], [1, 1, 2, 2, 3], [2, 2, 3, 4, 4], [2, 3, 4, 5, 5], [3, 4, 5, 5, 5]];
                    return (
                      <td key={i} className="p-1">
                        <select value={m[u - 1][i - 1]} aria-label={`Urgence ${URGENCY_LABELS[u]}, impact ${IMPACT_LABELS[i]}`}
                          onChange={e => set('priorityMatrix', m.map((row, ri) => row.map((v, ci) => (ri === u - 1 && ci === i - 1 ? Number(e.target.value) : v))))}
                          className="bg-surface border border-overlay/8 rounded-md px-1 py-1 text-[11px] text-ink-1">
                          {Object.entries(LEVEL_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                        </select>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Field>
    )}
  </Section>)}

  {/* Types of tickets (v5.1) */}
  {show('types') && (<Section title="Types de tickets">
    <label className="flex items-center gap-2 text-sm text-ink-1">
      <input type="checkbox" checked={!!cfg.ticketTypesEnabled} onChange={e => set('ticketTypesEnabled', e.target.checked)} className="accent-primary" />
      Distinguer les incidents (quelque chose ne marche plus) des demandes (on demande quelque chose)
    </label>
    {cfg.ticketTypesEnabled && (
      <>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Nom des incidents">
            <input value={cfg.ticketTypeLabels?.incident ?? 'Incident'} maxLength={30} onChange={e => set('ticketTypeLabels', { ...cfg.ticketTypeLabels, incident: e.target.value })} className={BASE} />
          </Field>
          <Field label="Nom des demandes">
            <input value={cfg.ticketTypeLabels?.request ?? 'Demande'} maxLength={30} onChange={e => set('ticketTypeLabels', { ...cfg.ticketTypeLabels, request: e.target.value })} className={BASE} />
          </Field>
        </div>
        {(cfg.ticketSubjects || []).length > 0 && (
          <Field label="Type des nouveaux tickets, par sujet" hint="Une sous-catégorie prend le type de sa catégorie si elle n'a pas le sien. Sans réglage : demande. Le staff change le type depuis la fiche.">
            <ul className="space-y-1.5">
              {(cfg.ticketSubjects || []).map(sub => (
                <li key={sub} className="flex items-center gap-2 text-sm">
                  <span className="flex-1 min-w-0 truncate text-ink-2">{sub}</span>
                  <select value={cfg.subjectTypes?.[sub] || ''} aria-label={`Type des tickets « ${sub} »`} onChange={e => set('subjectTypes', { ...cfg.subjectTypes, [sub]: e.target.value || undefined })} className={BASE + ' w-40'}>
                    <option value="">{sub.includes(' › ') ? 'Comme la catégorie' : (cfg.ticketTypeLabels?.request || 'Demande')}</option>
                    <option value="incident">{cfg.ticketTypeLabels?.incident || 'Incident'}</option>
                    {sub.includes(' › ') && <option value="request">{cfg.ticketTypeLabels?.request || 'Demande'}</option>}
                  </select>
                </li>
              ))}
            </ul>
          </Field>
        )}
      </>
    )}
  </Section>)}

    </div>
  );
}

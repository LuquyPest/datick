import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../../api';
import { getLang } from '../../i18n';
import { Bot, Check, CircleCheckBig, Hash, Languages, Layers, ListTree, Loader2, MessageSquareText, Palette, Pencil, Upload, Wand2, Zap } from 'lucide-react';
import SubjectRules from '../../components/SubjectRules';
import SubjectTreeEditor from '../../components/SubjectTreeEditor';
import { LEVEL_LABELS, URGENCY_LABELS, IMPACT_LABELS } from '../../utils/priorityLevels';
import { Section, Field, NumberInput, BASE } from './shared';
import { LANG_WORDS } from '../../settings/words';
import MessageColorsPicker from '../../components/MessageColorsPicker';
import { DEFAULT_MESSAGE_COLORS } from '../../utils/messageColors';

// The two messages everybody changes, as they are now; they are written on their own page (v22.1)
function TwoMessages() {
  const [list, setList] = useState(null);
  useEffect(() => { api.get('/outgoing', { params: { lang: getLang() } }).then(r => setList(r.data.messages)).catch(() => setList([])); }, []);
  return (
    <ul className="divide-y divide-overlay/6 text-sm">
      {[['welcome', 'Bienvenue', 'Dès que le ticket est ouvert.'], ['closed', 'Ticket fermé', 'À la fermeture.']].map(([id, name, when]) => {
        const m = list?.find(x => x.id === id);
        return (
          <li key={id} className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0">
            <div className="min-w-0 flex-1 basis-56"><p className="font-medium text-ink-1">{name}</p><p className="text-xs text-ink-3"><span>{when}</span>{m && <>{' '}<span>{m.custom ? 'Personnalisé' : 'Texte de Datick'}</span></>}</p><p translate="no" className="mt-1 min-h-4 line-clamp-2 text-xs text-ink-2 wrap-anywhere">{m?.text.replace(/\*\*/g, '')}</p></div>
            <Link to={`/reglages/messages-envoyes/${id}`} aria-label={`Modifier : ${name}`} className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-overlay/8 px-3 py-1.5 text-xs text-ink-2 hover:text-ink-1"><Pencil size={12} aria-hidden="true" />Modifier</Link>
          </li>
        );
      })}
    </ul>
  );
}

// Réglages → page « general » (v11: split out of pages/Settings.jsx; the state stays in Settings)
export default function GeneralTab(props) {
  const show = part => !props.parts || props.parts.includes(part);
  const { cfg, setCfg, discord, panel, botIdentity, botNickname, setBotNickname, avatarPreview, savingIdentity, avatarInputRef, set, handleAvatarFile, saveIdentity } = props;
  const subjects = cfg.ticketSubjects || [], custom = Object.keys(cfg.subjectSla || {}).length, incidents = Object.values(cfg.subjectTypes || {}).filter(t => t === 'incident').length;
  return (
    <div {...panel('general')} className="space-y-5">
  {/* Bot Discord identity (per-guild) */}
  {discord && show('bot') && (
  <Section
    id="bot" icon={Bot} title="Apparence du bot sur ce serveur" summary={botIdentity ? <><span>Nom actuel :</span> <span translate="no">{botIdentity.displayName}</span></> : 'Le bot ne répond pas pour l\'instant'}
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
  {show('langue') && (<Section id="langue" icon={Languages} title="Langue du bot" fields={['botLanguage', 'staffLanguage']} summary={<><span>Membres :</span> <span>{LANG_WORDS[cfg.botLanguage || 'fr']}</span>{' · '}<span>Staff :</span> <span>{LANG_WORDS[cfg.staffLanguage || 'fr']}</span></>}>
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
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
  {show('messages') && (<Section id="prefixe" icon={Hash} title="Préfixe des tickets" fields={['ticketPrefix']} summary={<span translate="no">{`#${cfg.ticketPrefix || 'ticket'}-0001`}</span>}>
    <Field label="Préfixe des tickets" hint="Nom des salons créés (ex: ticket → #ticket-0001)">
      <input type="text" value={cfg.ticketPrefix || ''} onChange={e => set('ticketPrefix', e.target.value)}
        maxLength={50} className={BASE} />
    </Field>
  </Section>)}
  {show('messages') && (<Section id="messages" icon={MessageSquareText} title="Messages de bienvenue et de fermeture" fields={['welcomeMessage', 'closeMessage']} summary="Leurs textes sont dans « Messages envoyés »">
    <TwoMessages />
    <Link to="/reglages/messages-envoyes" className="inline-block text-xs text-primary-light underline">Tous les messages envoyés</Link>
  </Section>)}

  {/* v12.1: colours of the messages of a ticket, imposed on the whole team (otherwise each person chooses) */}
  {show('couleurs') && (<Section id="couleurs" icon={Palette} title="Couleurs des messages" fields={['messageColors']} summary={cfg.messageColors ? 'Imposées à toute l\'équipe' : 'Au choix de chacun'} description="Dans la conversation d'un ticket. Sans couleurs imposées, chacun choisit les siennes dans son profil (Affichage).">
    <label className="flex items-center gap-2.5 text-sm text-ink-1 cursor-pointer">
      <input type="checkbox" checked={!!cfg.messageColors} onChange={e => set('messageColors', e.target.checked ? { ...DEFAULT_MESSAGE_COLORS } : null)} />
      Imposer ces couleurs à toute l'équipe
    </label>
    {cfg.messageColors && <MessageColorsPicker value={cfg.messageColors} onChange={v => set('messageColors', v)} />}
  </Section>)}

  {/* Subjects */}
  {show('sujets') && (<><Section id="sujets" icon={ListTree} title="Sujets de ticket" fields={['ticketSubjects', 'subjectSla']} summary={subjects.length ? <><span>{`${subjects.length} sujet(s)`}</span>{custom > 0 && <>{' · '}<span>{`${custom} avec un délai à part`}</span></>}</> : 'Aucun sujet proposé'}>
    <Field label="Catégories et sous-catégories" hint="Proposées avant la création du ticket (sur Discord : la catégorie, puis la sous-catégorie). Une sous-catégorie hérite des règles, champs, formulaire, procédures, équipe et délai de sa catégorie. Le délai remplace celui de chaque statut qui en a un. Laisse vide pour ne rien proposer.">
      <SubjectTreeEditor subjects={cfg.ticketSubjects || []} sla={cfg.subjectSla || {}}
        onChange={(list, slaMap) => setCfg(c => ({ ...c, ticketSubjects: list, subjectSla: slaMap }))} />
    </Field>
  </Section>
  <Section id="classement" icon={Zap} title="Classement automatique" description="Un tag, une priorité ou un grade donnés dès l'ouverture, d'après le sujet ou les mots du message. Enregistré tout de suite." summary="Selon le sujet ou les mots du premier message">
    <SubjectRules subjects={cfg.ticketSubjects || []} />
  </Section></>)}

  {/* Resolution and closing (v5.1) */}
  {show('cloture') && (<Section id="cloture" icon={CircleCheckBig} title="Résolution et clôture" fields={['resolutionEnabled', 'resolutionAutocloseDays', 'closeChildrenWithParent']} summary={!cfg.resolutionEnabled ? 'Un ticket se ferme directement' : cfg.resolutionAutocloseDays === 0 ? 'Résolu d\'abord, jamais fermé tout seul' : `Résolu d'abord, fermé après ${cfg.resolutionAutocloseDays ?? 7} jour(s) sans réponse`}>
    <label className="flex items-center gap-2 text-sm text-ink-1">
      <input type="checkbox" checked={!!cfg.resolutionEnabled} onChange={e => set('resolutionEnabled', e.target.checked)} className="accent-primary" />
      Résoudre avant de fermer : le demandeur confirme la solution (le ticket se ferme) ou répond (il reprend)
    </label>
    {cfg.resolutionEnabled && (
      <Field label="Fermer tout seul un ticket résolu sans réponse au bout de (jours, 0 = jamais)">
        <NumberInput min={0} max={90} value={cfg.resolutionAutocloseDays ?? 7} onChange={v => set('resolutionAutocloseDays', v)} className={BASE + ' max-w-28'} />
      </Field>
    )}
    <label className="flex items-center gap-2 text-sm text-ink-1">
      <input type="checkbox" checked={!!cfg.closeChildrenWithParent} onChange={e => set('closeChildrenWithParent', e.target.checked)} className="accent-primary" />
      Fermer les tickets enfants encore ouverts quand leur ticket parent est fermé
    </label>
  </Section>)}

  {/* Priority matrix (v5.1) */}
  {show('priorite') && (<Section id="priorite" icon={Wand2} title="Priorité : urgence × impact" fields={['priorityMatrixEnabled', 'priorityMatrix']} summary={cfg.priorityMatrixEnabled ? 'Calculée à partir de l\'urgence et de l\'impact' : 'Choisie à la main'}>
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
  {show('types') && (<Section id="types" icon={Layers} title="Types de tickets" fields={['ticketTypesEnabled', 'ticketTypeLabels', 'subjectTypes']} summary={cfg.ticketTypesEnabled ? `${incidents} sujet(s) ouvrent un incident, les autres une demande` : 'Tous les tickets sont du même type'}>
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
                  <span translate="no" className="flex-1 min-w-0 wrap-anywhere text-ink-2">{sub}</span>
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

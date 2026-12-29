import React from 'react';
import { Link } from 'react-router-dom';
import { FileCheck2, FileText, X, GitMerge, AlarmClock, Scissors, Ellipsis } from 'lucide-react';
import SignaturesPanel from '../../components/SignaturesPanel';
import TicketSecrets from '../../components/TicketSecrets';
import { fmtDate } from '../../utils/format';
import SplitTicketModal from '../../components/SplitTicketModal';
import { SectionTitle, SideGroup } from './parts';

// Right column: more actions
export default function ActionsGroup({
  waiting, relations, more, navigate, user, can, ticket, closedGroups, toggleGroup, notes, insertFromExtension, panelCard,
}) {
  const { reminders, reminderNote, setReminderNote, addReminder, removeReminder } = waiting;
  const { splitOpen, setSplitOpen, mergeCandidates, mergeTarget, setMergeTarget, merging, loadMergeCandidates, mergeInto } = relations;
  const { spamBlock, setSpamBlock, markSpam, unmarkSpam, moveToTrash } = more;

  return (
    <SideGroup id="actions" icon={Ellipsis} title="Plus d'actions" open={!closedGroups.includes('actions')} onToggle={() => toggleGroup('actions')}>
      {/* RAPPELS */}
      <div className={panelCard}>
        <SectionTitle>Me le rappeler</SectionTitle>
        <input value={reminderNote} onChange={e => setReminderNote(e.target.value)} maxLength={200} placeholder="Note (optionnel)"
          aria-label="Note du rappel"
          className="w-full bg-surface border border-overlay/[0.07] text-ink-1 placeholder-ink-4 rounded-xl px-2.5 py-2 text-xs focus:outline-hidden focus:border-primary/50 mb-2" />
        <div className="grid grid-cols-3 gap-1.5">
          {[['1h', 'Dans 1 h'], ['4h', 'Dans 4 h'], ['1d', 'Demain'], ['2d', 'Dans 2 j'], ['1w', 'Dans 1 sem.']].map(([v, label]) => (
            <button key={v} onClick={() => addReminder(v)}
              className="py-1.5 rounded-lg text-[11px] text-ink-3 border border-overlay/[0.07] hover:text-ink-1 hover:bg-overlay/4">{label}</button>
          ))}
        </div>
        {reminders.filter(r => !r.sent_at).length > 0 && (
          <ul className="mt-2.5 space-y-1">
            {reminders.filter(r => !r.sent_at).map(r => (
              <li key={r.id} className="flex items-center gap-1.5 text-[11px] text-ink-2">
                <AlarmClock size={11} className="text-primary-light shrink-0" />
                <span className="flex-1 truncate">{fmtDate(r.remind_at, { dateStyle: 'short', timeStyle: 'short' })}{r.note ? ` · ${r.note}` : ''}</span>
                <button onClick={() => removeReminder(r.id)} aria-label="Supprimer le rappel" className="text-ink-4 hover:text-red-400"><X size={11} /></button>
              </li>
            ))}
          </ul>
        )}
      </div>
      {ticket.status === 'open' && can('close_ticket') && can('reply_ticket') && (
        <div className={panelCard}>
          <SectionTitle>Fusionner</SectionTitle>
          {mergeCandidates === null ? (
            <button onClick={loadMergeCandidates}
              className="w-full flex items-center justify-center gap-1.5 py-2 text-xs rounded-xl border border-overlay/[0.07] text-ink-3 hover:text-ink-1 hover:bg-overlay/4">
              <GitMerge size={12} /> Fusionner avec un autre ticket du membre
            </button>
          ) : mergeCandidates.length === 0 ? (
            <p className="text-[11px] text-ink-4">Ce membre n'a pas d'autre ticket ouvert.</p>
          ) : (
            <div className="space-y-2">
              <select value={mergeTarget} onChange={e => setMergeTarget(e.target.value)} aria-label="Ticket cible"
                className="w-full bg-surface border border-overlay/[0.07] text-ink-1 rounded-xl px-2.5 py-2 text-xs focus:outline-hidden focus:border-primary/50">
                {mergeCandidates.map(c => (
                  <option key={c.id} value={c.id}>#{c.id} — {c.subject || 'Sans sujet'}</option>
                ))}
              </select>
              <button onClick={mergeInto} disabled={merging || !mergeTarget}
                className="w-full flex items-center justify-center gap-1.5 py-2 text-xs rounded-xl font-semibold border bg-primary/10 text-primary-light border-primary/20 hover:bg-primary/20 disabled:opacity-50">
                <GitMerge size={12} /> {merging ? 'Fusion…' : 'Fusionner ce ticket dans la cible'}
              </button>
            </div>
          )}
        </div>
      )}
      {ticket.status === 'open' && ticket.visibility_grade_id !== -1 && can('close_ticket') && can('reply_ticket') && (
        <div className={panelCard}>
          <SectionTitle>Découper</SectionTitle>
          <button onClick={() => setSplitOpen(true)}
            className="w-full flex items-center justify-center gap-1.5 py-2 text-xs rounded-xl border border-overlay/[0.07] text-ink-3 hover:text-ink-1 hover:bg-overlay/4">
            <Scissors size={12} /> Faire un nouveau ticket de certains messages
          </button>
          {splitOpen && <SplitTicketModal ticket={ticket} notes={notes} onClose={() => setSplitOpen(false)}
            onDone={newId => { setSplitOpen(false); navigate(`/tickets/${newId}`); }} />}
        </div>
      )}
      {/* SECRETS (v12) */}
      {can('reply_ticket') && <div className={panelCard}><TicketSecrets ticketId={ticket.id} onInsert={ticket.status === 'open' ? insertFromExtension : null} /></div>}
      {/* SIGNATURE (v8) */}
      {can('reply_ticket') && <div className={panelCard}><SignaturesPanel type="ticket" id={ticket.id} compact /></div>}
      {/* DONNÉES PERSONNELLES (v23.5) */}
      {user?.role === 'fondateur' && (
        <div className={panelCard}>
          <SectionTitle>Données personnelles</SectionTitle>
          <Link to={`/reglages/donnees-personnelles/demandes/nouvelle?ticket=${ticket.id}`} className="w-full flex items-center justify-center gap-1.5 py-2 text-xs text-center rounded-xl border border-overlay/[0.07] text-ink-3 hover:text-ink-1 hover:bg-overlay/4">
            <FileCheck2 size={12} aria-hidden="true" /> Suivre une demande sur ses données
          </Link>
        </div>
      )}
      {/* SPAM (v12) */}
      {can('close_ticket') && (ticket.spam_at || ticket.status === 'open') && (
        <div className={panelCard}>
          <SectionTitle>Spam</SectionTitle>
          {ticket.spam_at ? (
            <div className="flex items-center gap-2 text-xs text-ink-2">
              <span className="flex-1">{`Marqué comme spam le ${fmtDate(ticket.spam_at, { dateStyle: 'medium', timeStyle: 'short' })}`}</span>
              <button onClick={unmarkSpam} className="px-2.5 py-1 rounded-lg text-[11px] text-ink-3 border border-overlay/[0.07] hover:text-ink-1 hover:bg-overlay/4">Pas un spam</button>
            </div>
          ) : (
            <>
              <p className="text-[11px] text-ink-4 mb-2">Fermé sans message ni enquête au demandeur, hors des statistiques de clôture.</p>
              {user?.role === 'fondateur' && (
                <label className="flex items-center gap-2 text-xs text-ink-2 mb-2">
                  <input type="checkbox" checked={spamBlock} onChange={e => setSpamBlock(e.target.checked)} className="accent-primary" />
                  Bloquer aussi le demandeur (blacklist)
                </label>
              )}
              <button onClick={markSpam} className="w-full py-1.5 rounded-lg text-xs text-red-300 border border-red-400/30 hover:bg-red-500/10">Marquer comme spam</button>
            </>
          )}
        </div>
      )}
      {/* CORBEILLE (v12) */}
      {can('close_ticket') && ticket.status === 'closed' && (
        <div className={panelCard}>
          <SectionTitle>Corbeille</SectionTitle>
          <p className="text-[11px] text-ink-4 mb-2">Masqué partout, restaurable 30 jours depuis la liste des tickets, puis anonymisé.</p>
          <button onClick={moveToTrash} className="w-full py-1.5 rounded-lg text-xs text-ink-2 border border-overlay/[0.07] hover:text-ink-1 hover:bg-overlay/4">Mettre à la corbeille</button>
        </div>
      )}
      {/* TRANSCRIPT */}
      {ticket.transcript && can('view_transcripts') && (
        <div className={panelCard}>
          <SectionTitle>Transcript</SectionTitle>
          <p className="text-[10px] text-ink-4 mb-3">
            {ticket.transcript.message_count} messages · {ticket.transcript.created_by_tag}
          </p>
          <div className="flex flex-col gap-1.5">
            <a href={`/api/transcripts/${ticket.transcript.id}/html`} target="_blank" rel="noreferrer"
              className="flex items-center gap-2 py-2 px-3 text-xs rounded-xl bg-primary/10 text-primary-light
                         border border-primary/20 hover:bg-primary/20 transition-colors font-semibold">
              <FileText size={12} /> Voir HTML
            </a>
            <a href={`/api/transcripts/${ticket.transcript.id}/txt`}
              className="flex items-center gap-2 py-2 px-3 text-xs rounded-xl bg-surface text-ink-2
                         border border-overlay/[0.07] hover:bg-surface-hover hover:border-overlay/12
                         transition-colors font-semibold">
              Télécharger .txt
            </a>
          </div>
        </div>
      )}
    </SideGroup>
  );
}

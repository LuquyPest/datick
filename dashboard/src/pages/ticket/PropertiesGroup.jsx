import React from 'react';
import { FieldInput, FieldText } from '../../components/TicketField';
import { X, UserPlus, Users, SlidersHorizontal } from 'lucide-react';
import api from '../../api';
import { LEVEL_LABELS, URGENCY_LABELS, IMPACT_LABELS, LEVEL_CLS } from '../../utils/priorityLevels';
import Select from '../../components/Select';
import toast from 'react-hot-toast';
import { availabilityLabel } from '../../utils/availability';
import { PRIORITY_LABELS, PRIORITY_ACTIVE, SectionTitle, SideGroup, PropRow } from './parts';

// Right column: properties
export default function PropertiesGroup({
  properties, people, user, can, ticket, setTicket, closedGroups, toggleGroup, grades, assignees, amAssigned, canAssign, assignable, panelCard,
}) {
  const {
    teamList, saving, savingVisibility, ticketTags, allTags, changePriority, fieldEdits, setFieldEdits, saveFields, allSkills, saveSkills, escalating,
    setEscalating, keepOnEscalate, setKeepOnEscalate, escalate, changeTeam, addTagToTicket, removeTagFromTicket, changeVisibility,
  } = properties;
  const { claimLoading, assigneeToAdd, setAssigneeToAdd, addAssignee, removeAssignee } = people;

  return (
    <SideGroup id="proprietes" icon={SlidersHorizontal} title="Propriétés" open={!closedGroups.includes('proprietes')} onToggle={() => toggleGroup('proprietes')}>
      {/* PRIORITÉ — urgency × impact when the space uses the matrix (v5.1) */}
      {ticket.priorityMatrix?.enabled ? (
        <div className={panelCard}>
          <SectionTitle>Priorité</SectionTitle>
          <p className={`text-sm font-semibold mb-2 ${LEVEL_CLS[ticket.priority_level] || 'text-ink-1'}`}>{LEVEL_LABELS[ticket.priority_level] || '—'}{ticket.priority_forced ? ' (forcée)' : ''}</p>
          <div className="grid grid-cols-2 gap-1.5">
            {[['urgency', 'Urgence', URGENCY_LABELS], ['impact', 'Impact', IMPACT_LABELS]].map(([key, label, labels]) => (
              <label key={key} className="text-[11px] text-ink-3">{label}
                <select value={ticket[key] || ''} disabled={saving || ticket.status !== 'open' || !can('reply_ticket')} aria-label={label}
                  onChange={async e => {
                    try { const r = await api.patch(`/tickets/${ticket.id}/priority-matrix`, { [key]: e.target.value ? Number(e.target.value) : null, level: null }); setTicket(x => ({ ...x, ...r.data, priority_forced: 0 })); }
                    catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
                  }}
                  className="mt-0.5 w-full bg-surface border border-overlay/8 rounded-lg px-2 py-1.5 text-xs text-ink-1">
                  <option value="">—</option>
                  {Object.entries(labels).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                </select>
              </label>
            ))}
          </div>
          <label className="block text-[11px] text-ink-3 mt-1.5">Forcer la priorité
            <select value={ticket.priority_forced ? String(ticket.priority_level) : ''} disabled={saving || ticket.status !== 'open' || !can('reply_ticket')} aria-label="Forcer la priorité"
              onChange={async e => {
                try { const r = await api.patch(`/tickets/${ticket.id}/priority-matrix`, { level: e.target.value ? Number(e.target.value) : null }); setTicket(x => ({ ...x, ...r.data, priority_forced: e.target.value ? 1 : 0 })); }
                catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
              }}
              className="mt-0.5 w-full bg-surface border border-overlay/8 rounded-lg px-2 py-1.5 text-xs text-ink-1">
              <option value="">Non : urgence × impact</option>
              {Object.entries(LEVEL_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </label>
        </div>
      ) : (
      <PropRow label="Priorité">
        <div className="flex flex-wrap gap-1">
          {['low', 'normal', 'urgent'].map(p => (
            <button key={p} onClick={() => changePriority(p)}
              disabled={saving || ticket.priority === p || ticket.status !== 'open' || !can('reply_ticket')}
              className={`flex-1 py-1.5 px-1.5 text-[11px] rounded-lg font-semibold transition-all
                          disabled:cursor-not-allowed border ${ticket.priority === p
                            ? PRIORITY_ACTIVE[p]
                            : 'bg-surface text-ink-3 border-overlay/6 hover:bg-surface-hover hover:text-ink-1 hover:border-overlay/10'}`}>
              {PRIORITY_LABELS[p]}
            </button>
          ))}
        </div>
      </PropRow>
      )}
      {/* ÉQUIPE (v4.2) */}
      {ticket.status === 'open' && teamList.length > 0 && (
        <PropRow label="Équipe">
          <select value={ticket.team_id || ''} onChange={e => changeTeam(e.target.value)} disabled={!can('claim_ticket')} aria-label="Équipe du ticket"
            className="w-full bg-surface border border-overlay/8 text-ink-1 rounded-lg px-2.5 py-1.5 text-xs disabled:opacity-60">
            <option value="">Aucune équipe</option>
            {teamList.map(t => <option key={t.id} value={t.id}>{t.name}{t.level ? ` · niveau ${t.level}` : ''}{t.assignMode !== 'none' ? ' · attribution auto' : ''}</option>)}
          </select>
          {/* Support levels (v7): to the team of the next level, with a reason */}
          {ticket.nextLevel && can('claim_ticket') && (escalating === null ? (
            <button onClick={() => setEscalating('')} className="mt-2 w-full py-1.5 px-3 text-xs rounded-lg font-medium border border-overlay/8 text-ink-2 hover:text-ink-1 hover:bg-overlay/4">
              {`Escalader au niveau ${ticket.nextLevel.level} (${ticket.nextLevel.name})`}
            </button>
          ) : (
            <div className="mt-2 space-y-1.5">
              <textarea value={escalating} onChange={e => setEscalating(e.target.value)} rows={2} maxLength={500} placeholder="Motif de l'escalade (noté au journal)" aria-label="Motif de l'escalade"
                className="w-full bg-surface border border-overlay/8 text-ink-1 rounded-lg px-2.5 py-1.5 text-xs" />
              <label className="flex items-center gap-1.5 text-[11px] text-ink-3"><input type="checkbox" checked={keepOnEscalate} onChange={e => setKeepOnEscalate(e.target.checked)} className="accent-primary" />Garder les personnes attribuées</label>
              <div className="flex gap-1.5">
                <button onClick={escalate} disabled={!escalating.trim()} className="flex-1 py-1.5 text-xs rounded-lg bg-primary text-white disabled:opacity-50">Escalader</button>
                <button onClick={() => setEscalating(null)} className="px-3 py-1.5 text-xs rounded-lg border border-overlay/8 text-ink-3">Annuler</button>
              </div>
            </div>
          ))}
        </PropRow>
      )}
      {/* ATTRIBUÉ À */}
      <PropRow label="Attribué à">
        {assignees.length === 0 ? (
          <p className="text-xs text-ink-4 italic pt-1.5 mb-2">Personne — ticket libre</p>
        ) : (
          <ul className="space-y-1.5 mb-2">
            {assignees.map(a => (
              <li key={a.user_id} className="flex items-center gap-2 rounded-lg bg-overlay/3 border border-overlay/6 px-2.5 py-1.5">
                {a.avatar
                  ? <img src={`https://cdn.discordapp.com/avatars/${a.user_id}/${a.avatar}.webp?size=32`} alt="" className="w-5 h-5 rounded-full shrink-0" />
                  : <Users size={13} className="text-ink-3 shrink-0" />}
                <span className="text-xs text-ink-1 truncate flex-1">{a.username}{a.user_id === user?.id && <span className="text-ink-4"> (toi)</span>}</span>
                {ticket.status === 'open' && canAssign && (
                  <button onClick={() => removeAssignee(a.user_id)} disabled={claimLoading} title="Retirer"
                    className="text-ink-4 hover:text-red-400 disabled:opacity-50 shrink-0"><X size={12} /></button>
                )}
              </li>
            ))}
          </ul>
        )}
        {ticket.status === 'open' && canAssign && (
          <div className="space-y-1.5">
            {!amAssigned && (
              <button onClick={() => addAssignee(user.id)} disabled={claimLoading}
                className="w-full py-2 px-3 text-xs rounded-xl font-semibold border bg-emerald-500/10 text-emerald-400
                           border-emerald-500/20 hover:bg-emerald-500/20 transition-all disabled:opacity-50">
                M'attribuer le ticket
              </button>
            )}
            {assignable.length > 0 && (
              <div className="flex gap-1.5">
                <Select className="flex-1 min-w-0" value={assigneeToAdd} onChange={setAssigneeToAdd}
                  placeholder="Attribuer à…"
                  options={[{ value: '', label: 'Attribuer à…' }, ...assignable.map(s => ({ value: s.user_id, label: `${s.username} · ${availabilityLabel(s)}` }))]} />
                <button onClick={() => addAssignee(assigneeToAdd)} disabled={!assigneeToAdd || claimLoading} title="Attribuer" aria-label="Attribuer"
                  className="p-2 rounded-xl bg-surface border border-overlay/[0.07] text-ink-3 hover:text-ink-1
                             hover:bg-surface-hover transition-all disabled:opacity-50 shrink-0">
                  <UserPlus size={14} />
                </button>
              </div>
            )}
          </div>
        )}
      </PropRow>
      {/* TAGS */}
      <PropRow label="Tags">
        <div className="flex flex-wrap gap-1.5 mb-2 pt-1">
          {ticketTags.map(tag => (
            <span key={tag.id}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[11px] font-semibold border"
              style={{ backgroundColor: `${tag.color}18`, color: tag.color, borderColor: `${tag.color}35` }}>
              {tag.name}
              {can('reply_ticket') && (
                <button aria-label={`Retirer le tag « ${tag.name} »`} onClick={() => removeTagFromTicket(tag.id)}
                  className="ml-0.5 hover:opacity-70 transition-opacity">
                  <X size={9} />
                </button>
              )}
            </span>
          ))}
          {ticketTags.length === 0 && <span className="text-xs text-ink-4 italic">Aucun tag</span>}
        </div>
        {can('reply_ticket') && allTags.filter(t => !ticketTags.find(tt => tt.id === t.id)).length > 0 && (
          <select defaultValue="" aria-label="Ajouter un tag"
            onChange={e => { if (e.target.value) { addTagToTicket(parseInt(e.target.value)); e.target.value = ''; } }}
            className="w-full bg-surface border border-overlay/[0.07] text-ink-1 rounded-xl px-2.5 py-1.5
                       text-xs focus:outline-hidden focus:border-primary/50 transition-all">
            <option value="">+ Ajouter un tag...</option>
            {allTags.filter(t => !ticketTags.find(tt => tt.id === t.id)).map(t => (
              <option key={t.id} value={t.id}>{t.name}</option>
            ))}
          </select>
        )}
      </PropRow>
      {/* CHAMPS PERSONNALISÉS */}
      {ticket.fields?.length > 0 && (
        <div className={panelCard}>
          <SectionTitle>Informations</SectionTitle>
          <div className="space-y-2">
            {ticket.fields.map(f => (
              <div key={f.id}>
                <span className="block text-[10px] text-ink-4" translate="no">{f.label}</span>
                {can('reply_ticket') && f.editable !== false ? (
                  <FieldInput field={f} value={fieldEdits[f.id] ?? f.value ?? ''} onChange={x => setFieldEdits(v => ({ ...v, [f.id]: x }))}
                    className="w-full bg-surface border border-overlay/[0.07] text-ink-1 rounded-lg px-2.5 py-1.5 text-xs focus:outline-hidden focus:border-primary/50" />
                ) : (
                  <p className="text-xs text-ink-2"><FieldText field={f} value={f.value} /></p>
                )}
              </div>
            ))}
            {Object.keys(fieldEdits).length > 0 && (
              <button onClick={saveFields} className="w-full py-1.5 text-xs rounded-lg font-semibold bg-primary/10 text-primary-light border border-primary/20 hover:bg-primary/20">
                Enregistrer
              </button>
            )}
          </div>
        </div>
      )}
      {/* COMPÉTENCES DEMANDÉES (v7): read by the automatic assignment of the teams */}
      {(ticket.skills?.length > 0 || (can('reply_ticket') && allSkills.length > 0)) && (
        <div className={panelCard}>
          <SectionTitle>Compétences demandées</SectionTitle>
          <div className="flex flex-wrap gap-1">
            {(ticket.skills || []).map(s => (
              <span key={s.id} className="inline-flex items-center gap-1 rounded-md bg-overlay/5 px-1.5 py-0.5 text-[11px] text-ink-2" title={s.from === 'subject' ? 'Demandée par le sujet' : undefined}>
                {s.name}{s.from === 'subject' ? <span className="text-ink-4">{' · sujet'}</span> : can('reply_ticket') && (
                  <button onClick={() => saveSkills((ticket.skills || []).filter(x => x.from === 'ticket' && x.id !== s.id).map(x => x.id))} aria-label={`Retirer la compétence « ${s.name} »`} className="text-ink-4 hover:text-red-400"><X size={10} /></button>
                )}
              </span>
            ))}
          </div>
          {can('reply_ticket') && allSkills.some(k => !(ticket.skills || []).some(s => s.id === k.id)) && (
            <select value="" onChange={e => e.target.value && saveSkills([...(ticket.skills || []).filter(x => x.from === 'ticket').map(x => x.id), Number(e.target.value)])} aria-label="Demander une compétence"
              className="mt-2 w-full bg-surface border border-overlay/[0.07] text-ink-1 rounded-xl px-2 py-1.5 text-xs">
              <option value="">Demander une compétence…</option>
              {allSkills.filter(k => !(ticket.skills || []).some(s => s.id === k.id)).map(k => <option key={k.id} value={k.id}>{k.name}</option>)}
            </select>
          )}
        </div>
      )}
      {/* VISIBILITÉ */}
      {(grades.length > 0 || user?.role === 'fondateur') && can('manage_grades') && (
        <PropRow label="Visibilité">
          <select value={ticket.visibility_grade_id || ''} onChange={e => changeVisibility(e.target.value || null)} aria-label="Visibilité du ticket"
            disabled={savingVisibility}
            className="w-full bg-surface border border-overlay/[0.07] text-ink-1 rounded-xl px-2.5 py-2
                       text-xs focus:outline-hidden focus:border-primary/50 transition-all disabled:opacity-50">
            <option value="">Tous les membres du staff</option>
            {grades.map(g => (
              <option key={g.id} value={g.id}>{g.name} et supérieurs</option>
            ))}
            {user?.role === 'fondateur' && <option value="-1">🔒 Confidentiel (fondateurs uniquement)</option>}
          </select>
          {ticket.visibility_grade_id > 0 && (
            <p className="text-[10px] text-amber-400 mt-2">
              Ticket restreint — visible uniquement par certains grades, sur le dashboard comme sur Discord.
            </p>
          )}
        </PropRow>
      )}
    </SideGroup>
  );
}

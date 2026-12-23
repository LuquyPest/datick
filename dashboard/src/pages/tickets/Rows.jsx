import React, { useRef } from 'react';
import { Link } from 'react-router-dom';
import { CheckSquare, ChevronDown, Inbox, Lock, PanelRight, PenLine, Square } from 'lucide-react';
import Badge from '../../components/Badge';
import CorrectedNotice from '../../components/CorrectedNotice';
import { LEVEL_LABELS } from '../../utils/priorityLevels';
import ListHeader from '../../components/ListHeader';
import { SkeletonTableRows } from '../../components/Skeleton';
import SlaBadge from '../../components/SlaBadge';
import api from '../../api';
import NextStep from '../../components/NextStep';
import { fmtDate } from '../../utils/format';
import { hasDraft } from '../../hooks/useDraft';
import { isUnread } from '../../utils/ticketSeen';
import { PRIORITY_DOT, PRIORITY_LABELS, STAGE_CLS, STAGE_LABELS, assigneeNames } from './shared';

// The tickets of the list: cards on phones, table elsewhere (pages/Tickets.jsx)
// v15.1: a value of the row that opens as a list, without opening the ticket
function RowSelect({ label, value, options, onChange, children }) {
  return (
    <span className="relative inline-flex items-center rounded-md hover:bg-overlay/6 focus-within:ring-2 focus-within:ring-primary/60" onClick={e => e.stopPropagation()}>
      {children}<ChevronDown size={10} className="ml-0.5 text-ink-4" aria-hidden="true" />
      <select value={value} onChange={e => onChange(e.target.value)} aria-label={label} className="absolute inset-0 w-full opacity-0 cursor-pointer">
        {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
    </span>
  );
}

export default function Rows({ allSelected, canBulk, canReply, colCount, data, editRow, filters, focusedRow, head, loading, navigate, on, openId, openTicket, orgList, peek, selected, serverDrafts, setFocusedRow, setQuickView, shownCols, tableRef, tableWidth, teamList, toggleAll, toggleOne, user, viewersMark, widths }) {
  const hoverTimer   = useRef(null);
  const mousePosRef  = useRef({ x: 0, y: 0 });
  return (
    <>
      {/* Cards on phones */}
      <div className="md:hidden space-y-2">
        {loading && !data.tickets.length ? (
          <div className="h-24 rounded-2xl bg-surface-card border border-overlay/6 animate-pulse" />
        ) : !data.tickets.length ? (
          <p className="text-sm text-ink-3 text-center py-10">Aucun ticket trouvé</p>
        ) : data.tickets.map(t => {
          const unread = t.status === 'open' && isUnread(t.id, t.last_message_at);
          return (
            <button key={t.id} onClick={() => navigate(`/tickets/${t.id}`)}
              className={`w-full text-left bg-surface-card border border-overlay/6 rounded-2xl p-3.5 shadow-card
                          active:bg-overlay/2.5 ${t.priority === 'urgent' ? 'border-l-2 border-l-red-500/50' : ''}`}>
              <div className="flex items-center gap-2 text-xs">
                {unread && <span className="w-1.5 h-1.5 rounded-full bg-primary-light shrink-0" title="Nouveau message" />}
                <span className="font-mono text-ink-4 tabular-nums">#{t.id}</span>
                {t.visibility_grade_id === -1 && <Lock size={11} className="text-red-400 shrink-0" aria-label="Confidentiel" />}
                {(hasDraft(`${user?.id}:${user?.guildId}:${t.id}:`) || serverDrafts.has(t.id)) && <PenLine size={11} className="text-amber-400 shrink-0" aria-label="Brouillon" />}
                {viewersMark(t.id)}
                <span className="text-ink-1 font-medium truncate">{t.owner_tag}</span>
                <span className="ml-auto shrink-0"><Badge label={t.status} variant={t.status} /></span>
              </div>
              <p translate="no" className="text-sm text-ink-2 mt-1.5 truncate">{t.subject || <span className="italic text-ink-4">—</span>}</p>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-2 text-[11px] text-ink-3">
                <span className="inline-flex items-center gap-1.5">
                  <span className={`w-2 h-2 rounded-full ${PRIORITY_DOT[t.priority] || 'bg-ink-4'}`} />
                  {data?.priorityMatrix ? LEVEL_LABELS[t.priority_level] || PRIORITY_LABELS[t.priority] : PRIORITY_LABELS[t.priority] || t.priority}
                </span>
                {data?.types?.enabled && <span className={t.ticket_type === 'incident' ? 'text-red-300 font-medium' : ''}>{data.types.labels[t.ticket_type] || data.types.labels.request}</span>}
                {t.status === 'open' && t.resolved_at && <span className="text-emerald-300 font-medium">Résolu, en attente du demandeur</span>}
                {t.status === 'open' && ['tto', 'nrt', 'ttr', 'ola'].some(k => t.objectives?.[k]?.state === 'breached') && <span className="text-red-300 font-medium">{t.objectives.tto?.state === 'breached' ? 'Prise en charge dépassée' : t.objectives.nrt?.state === 'breached' ? 'Prochaine réponse dépassée' : t.objectives.ttr?.state === 'breached' ? 'Résolution dépassée' : 'Délai interne dépassé'}</span>}
                {t.status === 'open' && t.stage && t.stage !== 'open' && (
                  <span className={`font-medium ${STAGE_CLS[t.stage]}`}>{STAGE_LABELS[t.stage]}</span>
                )}
                <span className={t.assignees?.length ? 'text-emerald-400' : 'italic'}>{t.assignees?.length ? assigneeNames(t) : 'Non attribué'}</span>
                <NextStep next={t.next} />
                <span className="ml-auto tabular-nums">{fmtDate(t.created_at, { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}</span>
              </div>
              <SlaBadge sla={t.sla} />
            </button>
          );
        })}
      </div>

      {data.corrected && <CorrectedNotice typed={filters.subject} used={data.corrected} />}
      {/* Table */}
      <div
        ref={tableRef}
        className="hidden md:block bg-surface-card border border-overlay/6 rounded-2xl overflow-x-auto overflow-y-hidden shadow-card"
      >
        <table className={`w-full text-sm ${widths ? 'table-fixed [&_td]:overflow-hidden' : ''}`} style={widths ? { minWidth: tableWidth } : undefined}>
          {widths && (
            <colgroup>
              {canBulk && <col style={{ width: 40 }} />}
              <col style={{ width: 28 }} />
              {shownCols.map(c => <col key={c} style={{ width: widths[c] || 140 }} />)}
            </colgroup>
          )}
          <thead>
            <tr className="border-b border-overlay/6">
              {canBulk && (
                <th className="px-3.5 py-3.5 w-10 text-left">
                  <button onClick={toggleAll} aria-label="Tout sélectionner" className="text-ink-4 hover:text-ink-2 transition-colors">
                    {allSelected
                      ? <CheckSquare size={14} className="text-primary-light" />
                      : <Square size={14} />}
                  </button>
                </th>
              )}
              <th className="px-3 py-3.5 w-5" />
              <ListHeader col="id" label="ID" {...head} />
              {on('user') && <ListHeader col="user" label="Utilisateur" {...head} />}
              <ListHeader col="subject" label="Sujet" {...head} />
              {on('type') && <ListHeader col="type" label="Type" {...head} />}
              {on('status') && <ListHeader col="status" label="Statut" {...head} />}
              {on('priority') && <ListHeader col="priority" label="Priorité" {...head} />}
              {on('assignee') && <ListHeader col="assignee" label="Attribué à" {...head} />}
              {on('team') && <ListHeader col="team" label="Équipe" {...head} />}
              {on('organization') && <ListHeader col="organization" label="Organisation" {...head} />}
              {on('created') && <ListHeader col="created" label="Créé le" {...head} />}
              {on('last') && <ListHeader col="last" label="Dernier message" {...head} />}
              {on('closedBy') && <ListHeader col="closedBy" label="Fermé par" {...head} />}
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <SkeletonTableRows rows={8} cols={colCount} />
            ) : !data.tickets.length ? (
              <tr>
                <td colSpan={colCount}>
                  <div className="flex flex-col items-center justify-center py-16 gap-3">
                    <div className="w-12 h-12 rounded-2xl bg-surface flex items-center justify-center
                                    border border-overlay/6">
                      <Inbox size={20} className="text-ink-4" />
                    </div>
                    <p className="text-sm text-ink-3 font-medium">Aucun ticket trouvé</p>
                  </div>
                </td>
              </tr>
            ) : data.tickets.map((t, rowIdx) => {
              const unread    = t.status === 'open' && isUnread(t.id, t.last_message_at);
              const isSelected = selected.has(t.id);
              const isFocused  = focusedRow === rowIdx;

              return (
                <tr
                  key={t.id}
                  onClick={() => openTicket(t.id)}
                  onMouseEnter={e => {
                    setFocusedRow(rowIdx);
                    mousePosRef.current = { x: e.clientX, y: e.clientY };
                    hoverTimer.current = setTimeout(async () => {
                      const pos = { x: mousePosRef.current.x, y: mousePosRef.current.y };
                      setQuickView({ ticket: t, x: pos.x, y: pos.y, messages: null });
                      try {
                        const { data: notes } = await api.get(`/tickets/${t.id}/notes`);
                        setQuickView(qv =>
                          qv?.ticket.id === t.id ? { ...qv, messages: notes.slice(-2) } : qv
                        );
                      } catch {
                        setQuickView(qv =>
                          qv?.ticket.id === t.id ? { ...qv, messages: [] } : qv
                        );
                      }
                    }, 1500);
                  }}
                  onMouseMove={e => { mousePosRef.current = { x: e.clientX, y: e.clientY }; }}
                  onMouseLeave={() => { clearTimeout(hoverTimer.current); setQuickView(null); }}
                  className={`
                    border-b border-overlay/4 last:border-0 cursor-pointer transition-colors
                    ${t.priority === 'urgent' ? 'border-l-2 border-l-red-500/50' : ''}
                    ${isSelected || openId === t.id ? 'bg-primary/5' : ''}
                    ${isFocused && !isSelected ? 'bg-overlay/2.5' : ''}
                    ${!isFocused && !isSelected ? 'hover:bg-overlay/1.5' : ''}
                  `}
                >
                  {canBulk && (
                    <td className="px-3.5 py-3.5" onClick={e => toggleOne(t.id, e)}>
                      <button aria-label={`Sélectionner le ticket #${t.id}`} aria-pressed={isSelected} className="text-ink-4 hover:text-primary-light transition-colors">
                        {isSelected
                          ? <CheckSquare size={13} className="text-primary-light" />
                          : <Square size={13} />}
                      </button>
                    </td>
                  )}
                  <td className="px-3 py-3.5">
                    {unread && (
                      <span className="w-1.5 h-1.5 rounded-full bg-primary-light block mx-auto
                                       shadow-[0_0_6px_rgba(167,139,250,0.8)]" title="Nouveau message" />
                    )}
                  </td>
                  <td className="px-4 py-3.5 text-ink-4 font-mono text-xs tabular-nums">
                    <span className="inline-flex items-center gap-1">#{t.id}
                      {t.visibility_grade_id === -1 && <Lock size={11} className="text-red-400" role="img" aria-label="Ticket confidentiel" />}
                      {(hasDraft(`${user?.id}:${user?.guildId}:${t.id}:`) || serverDrafts.has(t.id)) && <PenLine size={11} className="text-amber-400" aria-label="Brouillon non envoyé" />}
                      {viewersMark(t.id)}
                    </span>
                  </td>
                  {on('user') && <td translate="no" className="px-4 py-3.5 text-ink-1 font-medium">{t.owner_tag}</td>}
                  <td className="px-4 py-3.5 text-ink-2 max-w-xs">
                    {/* v20: a real link (another tab, screen readers), and the ticket beside the list */}
                    <div className="flex items-center gap-1">
                      <Link to={`/tickets/${t.id}`} translate="no" aria-label={t.subject ? undefined : `#${t.id}`} className="min-w-0 truncate hover:underline"
                        onClick={e => { e.stopPropagation(); if (e.ctrlKey || e.metaKey || e.shiftKey) return; e.preventDefault(); openTicket(t.id); }}>{t.subject || '—'}</Link>
                      <button type="button" onClick={e => { e.stopPropagation(); peek(t.id); }} aria-pressed={openId === t.id} aria-label={`Aperçu du ticket #${t.id}`} title="Aperçu à côté de la liste (p)"
                        className={`tap ml-auto shrink-0 p-1.5 rounded-md hover:bg-overlay/6 hover:text-primary-light ${openId === t.id ? 'text-primary-light' : 'text-ink-4'}`}><PanelRight size={13} aria-hidden="true" /></button>
                    </div>
                    {/* Tags */}
                    {t.tags && t.tags.length > 0 && (
                      <div className="flex items-center gap-1 flex-wrap mt-1">
                        {t.tags.slice(0, 3).map(tag => (
                          <span
                            key={tag.id}
                            onClick={e => e.stopPropagation()}
                            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-semibold border"
                            style={{ backgroundColor: `${tag.color}18`, color: tag.color, borderColor: `${tag.color}35` }}
                          >
                            <span className="w-1 h-1 rounded-full shrink-0" style={{ backgroundColor: tag.color }} />
                            {tag.name}
                          </span>
                        ))}
                        {t.tags.length > 3 && (
                          <span className="text-[10px] text-ink-4">+{t.tags.length - 3}</span>
                        )}
                      </div>
                    )}
                    {/* v20: who is expected to write next */}
                    {t.next && <div className="mt-0.5"><NextStep next={t.next} /></div>}
                  </td>
                  {on('type') && <td className="px-4 py-3.5 text-xs text-ink-2">{t.ticket_type === 'incident' ? (data?.types?.labels?.incident || 'Incident') : (data?.types?.labels?.request || 'Demande')}</td>}
                  {on('status') && <td className="px-4 py-3.5">
                    <div className="flex items-center gap-1.5">
                      <Badge label={t.status} variant={t.status} />
                      {t.status === 'open' && (canReply ? (
                        <RowSelect label={`Statut du ticket #${t.id}`} value={t.stage || 'open'} options={Object.entries(STAGE_LABELS)} onChange={v => editRow(t, 'stage', v)}>
                          <span className={`text-[10px] font-medium ${t.stage && t.stage !== 'open' ? STAGE_CLS[t.stage] : 'text-ink-4'}`}>{t.stage && t.stage !== 'open' ? STAGE_LABELS[t.stage] : 'Statut'}</span>
                        </RowSelect>
                      ) : t.stage && t.stage !== 'open' && (
                        <span className={`text-[10px] font-medium ${STAGE_CLS[t.stage]}`}>{STAGE_LABELS[t.stage]}</span>
                      ))}
                    </div>
                    <SlaBadge sla={t.sla} />
                  </td>}
                  {on('priority') && <td className="px-4 py-3.5">
                    {(shown => (canReply && t.status === 'open' && !data?.priorityMatrix
                      ? <RowSelect label={`Priorité du ticket #${t.id}`} value={t.priority} options={Object.entries(PRIORITY_LABELS)} onChange={v => editRow(t, 'priority', v)}>{shown}</RowSelect> : shown))(
                      <span className="inline-flex items-center gap-1.5 text-xs text-ink-2">
                        <span className={`w-2 h-2 rounded-full shrink-0 ${PRIORITY_DOT[t.priority] || 'bg-ink-4'}`} />
                        {PRIORITY_LABELS[t.priority] || t.priority}
                      </span>)}
                  </td>}
                  {on('assignee') && <td className="px-4 py-3.5 text-xs truncate max-w-[120px]">
                    {t.assignees?.length
                      ? <span className="text-emerald-400 font-medium" title={assigneeNames(t)}>{assigneeNames(t)}</span>
                      : <span className="text-ink-4 italic">—</span>}
                  </td>}
                  {on('team') && <td className="px-4 py-3.5 text-xs text-ink-2 truncate max-w-[120px]">{teamList.find(x => x.id === t.team_id)?.name || '—'}</td>}
                  {on('organization') && <td className="px-4 py-3.5 text-xs text-ink-2 truncate max-w-[140px]">{orgList.find(x => x.id === t.organization_id)?.name || '—'}</td>}
                  {on('created') && <td className="px-4 py-3.5 text-ink-3 text-xs whitespace-nowrap tabular-nums">
                    {fmtDate(t.created_at, { day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' })}
                  </td>}
                  {on('last') && <td className="px-4 py-3.5 text-ink-3 text-xs whitespace-nowrap tabular-nums">{t.last_message_at ? fmtDate(t.last_message_at, { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '—'}</td>}
                  {on('closedBy') && <td className="px-4 py-3.5 text-ink-3 text-xs truncate max-w-xs">{t.closed_by_tag || '—'}</td>}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

    </>
  );
}

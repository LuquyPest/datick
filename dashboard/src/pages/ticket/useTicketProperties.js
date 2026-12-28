import { useEffect, useState } from 'react';
import api from '../../api';
import toast from 'react-hot-toast';
import { confirmToast } from '../../utils/confirmToast';

// Properties of the ticket: priority, stage, team, tags, skills, visibility, fields, title
export default function useTicketProperties({ id, ticket, setTicket, loadTicket, fieldConflict }) {
  // v21: tags and skills go with those shown (« expected »); changed meanwhile, they are read again at once
  const listConflict = (err, set) => {
    if (!fieldConflict(err)) return false;
    const { current } = err.response.data.conflict;
    if (Array.isArray(current)) set(current);
    return true;
  };
  // Teams of the space (v4.2): the ticket's team, changed here
  const [teamList, setTeamList] = useState([]);
  useEffect(() => { api.get('/teams').then(r => setTeamList(Array.isArray(r.data) ? r.data : [])).catch(() => {}); }, []);
  const [saving, setSaving] = useState(false);
  const [movingTicket, setMovingTicket] = useState(false);
  const [savingVisibility, setSavingVisibility] = useState(false);
  const [ticketTags, setTicketTags] = useState([]);
  const [allTags, setAllTags] = useState([]);
  const [editingTitle, setEditingTitle] = useState(false);
  const [subjectInput, setSubjectInput] = useState('');
  const [savingSubject, setSavingSubject] = useState(false);

  const changePriority = async (priority) => {
    setSaving(true);
    try {
      await api.patch(`/tickets/${id}/priority`, { priority, expected: ticket.priority ?? null });
      setTicket(t => ({ ...t, priority }));
      toast.success('Priorité mise à jour');
    } catch (err) { if (!fieldConflict(err)) toast.error('Erreur lors de la mise à jour'); }
    finally { setSaving(false); }
  };

  // Urgency × impact, or a forced level: sent with the four values shown (v21.5.1)
  const changeMatrix = async change => {
    setSaving(true);
    try {
      const { data } = await api.patch(`/tickets/${id}/priority-matrix`, { ...change, expected: { urgency: ticket.urgency ?? null, impact: ticket.impact ?? null, level: ticket.priority_level ?? null, forced: !!ticket.priority_forced } });
      setTicket(t => ({ ...t, ...data, priority_forced: data.forced ? 1 : 0 }));
    } catch (err) { if (!fieldConflict(err)) toast.error(err.response?.data?.error || 'Erreur'); }
    finally { setSaving(false); }
  };

  // Custom fields (editable by the staff)
  const [fieldEdits, setFieldEdits] = useState({});
  // v12.3: a field someone else changed meanwhile is shown before it is replaced
  const saveFields = async () => {
    const put = expected => api.put(`/tickets/${id}/fields`, { values: fieldEdits, ...(expected ? { expected } : {}) });
    try {
      const shown = Object.fromEntries(Object.keys(fieldEdits).map(k => [k, (ticket.fields || []).find(f => String(f.id) === k)?.value ?? '']));
      const { data } = await put(shown).catch(async err => {
        const c = err.response?.status === 409 && err.response.data?.conflict;
        if (!c?.items?.length) throw err;
        const list = c.items.map(i => `${i.label} : « ${i.current || '—'} »`).join(', ');
        if (await confirmToast(`${c.by || 'Quelqu\'un'} a modifié entre-temps ${list}. Remplacer par ta saisie ?`)) return put(null);
        throw Object.assign(err, { kept: true });
      });
      setTicket(t => ({ ...t, fields: data.fields }));
      setFieldEdits({});
      toast.success('Informations enregistrées');
    } catch (err) { if (err.kept) loadTicket(); else toast.error(err.response?.data?.error || 'Erreur'); }
  };

  // Skills the ticket asks for (v7)
  const [allSkills, setAllSkills] = useState([]);
  useEffect(() => { api.get('/skills').then(r => setAllSkills(Array.isArray(r.data?.skills) ? r.data.skills : [])).catch(() => {}); }, []);
  const saveSkills = async skillIds => {
    try { const { data } = await api.put(`/tickets/${id}/skills`, { skillIds, expected: (ticket.skills || []).filter(s => s.from === 'ticket').map(s => s.id) }); setTicket(t => ({ ...t, skills: data.skills })); }
    catch (err) { if (!fieldConflict(err)) toast.error(err.response?.data?.error || 'Erreur'); }
  };

  const moveTicket = async (stage) => {
    if (stage === ticket.stage) return;
    setMovingTicket(true);
    try {
      const { data } = await api.patch(`/tickets/${id}/move`, { stage, expected: ticket.stage ?? null });
      setTicket(t => ({ ...t, stage: data.stage }));
      loadTicket(); // SLA restarts in the new stage
      toast.success(`Ticket passé en « ${data.label} »`);
    } catch (err) { if (!fieldConflict(err)) toast.error(err.response?.data?.error || 'Erreur'); }
    finally { setMovingTicket(false); }
  };

  const [escalating, setEscalating] = useState(null); // null: closed; string: the reason being written
  const [keepOnEscalate, setKeepOnEscalate] = useState(false);
  const escalate = async () => {
    try {
      const { data } = await api.post(`/tickets/${id}/escalate`, { reason: escalating, keepAssignees: keepOnEscalate, expected: ticket.team_id ?? null });
      setEscalating(null); setKeepOnEscalate(false);
      loadTicket();
      toast.success(`Escaladé au niveau ${data.team.level} : ${data.team.name}`);
    } catch (err) { if (!fieldConflict(err)) toast.error(err.response?.data?.error || 'Erreur'); }
  };

  const changeTeam = async teamId => {
    try {
      const { data } = await api.patch(`/tickets/${id}/team`, { teamId: teamId ? Number(teamId) : null, expected: ticket.team_id ?? null });
      setTicket(t => ({ ...t, team_id: data.teamId }));
      loadTicket();
      const team = teamList.find(x => x.id === data.teamId);
      toast.success(!team ? 'Ticket retiré de son équipe' : data.assignee ? `Équipe ${team.name} : attribué automatiquement` : `Ticket confié à l'équipe ${team.name}`);
    } catch (err) { if (!fieldConflict(err)) toast.error(err.response?.data?.error || 'Erreur'); }
  };

  const saveSubject = async () => {
    setSavingSubject(true);
    try {
      const { data } = await api.patch(`/tickets/${id}/subject`, { subject: subjectInput.trim() || null, expected: ticket.subject ?? null });
      setTicket(t => ({ ...t, subject: data.subject }));
      toast.success(data.channelName ? `Titre mis à jour — salon Discord : ${data.channelName}` : 'Titre mis à jour');
      return true;
    } catch (err) { if (!fieldConflict(err)) toast.error(err.response?.data?.error || 'Erreur'); return false; }
    finally { setSavingSubject(false); }
  };

  const addTagToTicket = async (tagId) => {
    try {
      await api.post(`/tags/ticket/${id}`, { tag_id: tagId, expected: ticketTags.map(t => t.id) });
      const tag = allTags.find(t => t.id === tagId);
      if (tag && !ticketTags.find(t => t.id === tagId)) setTicketTags(prev => [...prev, tag]);
    } catch (err) { if (!listConflict(err, setTicketTags)) toast.error(err.response?.data?.error || 'Erreur'); }
  };

  const removeTagFromTicket = async (tagId) => {
    try {
      await api.delete(`/tags/ticket/${id}/${tagId}`, { data: { expected: ticketTags.map(t => t.id) } });
      setTicketTags(prev => prev.filter(t => t.id !== tagId));
    } catch (err) { if (!listConflict(err, setTicketTags)) toast.error('Erreur'); }
  };

  const changeVisibility = async (gradeId) => {
    setSavingVisibility(true);
    try {
      const { data } = await api.patch(`/tickets/${id}/visibility`, { visibility_grade_id: gradeId ? parseInt(gradeId) : null, expected: ticket.visibility_grade_id ?? null });
      setTicket(t => ({ ...t, visibility_grade_id: gradeId ? parseInt(gradeId) : null }));
      if (data.channelSync === 'missing_permissions') {
        toast.error('Visibilité mise à jour sur le dashboard, mais le salon Discord n\'a pas pu être modifié : le bot n\'a pas la permission « Gérer les rôles ».', { duration: 8000 });
      } else {
        toast.success('Visibilité mise à jour');
      }
    } catch (err) { if (!fieldConflict(err)) toast.error(err.response?.data?.error || 'Erreur'); }
    finally { setSavingVisibility(false); }
  };

  return {
    teamList, saving, movingTicket, savingVisibility, ticketTags, setTicketTags, allTags, setAllTags, editingTitle, setEditingTitle, subjectInput,
    setSubjectInput, savingSubject, changePriority, changeMatrix, fieldEdits, setFieldEdits, saveFields, allSkills, saveSkills, moveTicket, escalating,
    setEscalating, keepOnEscalate, setKeepOnEscalate, escalate, changeTeam, saveSubject, addTagToTicket, removeTagFromTicket, changeVisibility,
  };
}

import { useEffect, useState, useRef } from 'react';
import api from '../../api';
import toast from 'react-hot-toast';
import { confirmToast } from '../../utils/confirmToast';
import { availabilityLabel } from '../../utils/availability';

// People of the ticket: assignees and participants
export default function useTicketPeople({ id, user, ticket, setTicket, wantsClaim, staff }) {
  const [claimLoading, setClaimLoading] = useState(false);
  const [newParticipantId, setNewParticipantId] = useState('');
  const [addingParticipant, setAddingParticipant] = useState(false);
  const [assigneeToAdd, setAssigneeToAdd] = useState('');

  const addAssignee = async (userId) => {
    if (!userId) return;
    const target = staff.find(s => s.user_id === userId);
    if (target && userId !== user?.id && (target.vacation_mode || target.availability === 'away')
        && !await confirmToast(`${target.username} est ${availabilityLabel(target).toLowerCase()}. L'attribuer quand même ?`)) return;
    setClaimLoading(true);
    try {
      const { data } = await api.post(`/tickets/${id}/assignees`, { user_id: userId });
      setTicket(t => ({ ...t, assignees: data.assignees }));
      setAssigneeToAdd('');
      toast.success(userId === user?.id ? 'Tu es assigné au ticket' : 'Membre assigné');
    } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
    finally { setClaimLoading(false); }
  };

  // Opened from the « Prendre » button of a Teams card: asked once
  const claimAsked = useRef(false);
  useEffect(() => {
    if (!wantsClaim || claimAsked.current || !ticket || !user?.id || ticket.status !== 'open') return;
    claimAsked.current = true;
    if ((ticket.assignees || []).some(a => a.user_id === user.id)) return;
    confirmToast(`Prendre le ticket #${ticket.id} ?`).then(ok => ok && addAssignee(user.id));
  }, [wantsClaim, ticket, user?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const removeAssignee = async (userId) => {
    setClaimLoading(true);
    try {
      const { data } = await api.delete(`/tickets/${id}/assignees/${userId}`);
      setTicket(t => ({ ...t, assignees: data.assignees }));
      toast.success(userId === user?.id ? 'Tu t\'es retiré du ticket' : 'Membre retiré');
    } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
    finally { setClaimLoading(false); }
  };

  const addParticipant = async () => {
    if (!newParticipantId.trim()) return;
    setAddingParticipant(true);
    try {
      const { data } = await api.post(`/tickets/${id}/participants`, { discord_id: newParticipantId.trim() });
      setTicket(t => ({ ...t, participants: [...(t.participants || []), data] }));
      setNewParticipantId('');
      toast.success(`${data.tag} ajouté`);
    } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
    finally { setAddingParticipant(false); }
  };

  const removeParticipant = async (userId) => {
    try {
      await api.delete(`/tickets/${id}/participants/${userId}`);
      setTicket(t => ({ ...t, participants: t.participants.filter(p => p.id !== userId) }));
      toast.success('Participant retiré');
    } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
  };

  return {
    claimLoading, newParticipantId, setNewParticipantId, addingParticipant, assigneeToAdd, setAssigneeToAdd, addAssignee, removeAssignee,
    addParticipant, removeParticipant,
  };
}

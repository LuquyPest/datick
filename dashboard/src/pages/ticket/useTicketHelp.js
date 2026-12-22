import { useEffect, useState } from 'react';
import api from '../../api';
import toast from 'react-hot-toast';

// Help to handle the ticket: summary of the member, procedures, similar tickets
export default function useTicketHelp({ id, ticket, notes, setReplyText, setComposeMode }) {
  // What the team knows about this member (profile: labels, pinned posts)
  const [memberSummary, setMemberSummary] = useState(null);
  useEffect(() => {
    if (!ticket?.owner_id) return;
    api.get(`/profiles/${ticket.owner_id}/summary`).then(r => setMemberSummary(Array.isArray(r.data?.pinned) ? r.data : null)).catch(() => setMemberSummary(null));
  }, [ticket?.owner_id]);

  // Procedures of the ticket's subject (checklists), kept in sync live
  const [procedures, setProcedures] = useState([]);
  useEffect(() => {
    if (!ticket) return;
    api.get(`/tickets/${id}/procedures`).then(r => setProcedures(r.data)).catch(() => setProcedures([]));
  }, [id, ticket?.subject]); // eslint-disable-line react-hooks/exhaustive-deps
  const toggleStep = async (proc, step) => {
    setProcedures(list => list.map(p => (p.id !== proc.id ? p : { ...p, steps: p.steps.map(s => (s.id === step.id ? { ...s, checked: !s.checked } : s)) })));
    try {
      const { data } = await api.put(`/tickets/${id}/procedures/${proc.id}/steps/${step.id}`, { checked: !step.checked });
      setProcedures(data);
    } catch (err) {
      toast.error(err.response?.data?.error || 'Erreur');
      api.get(`/tickets/${id}/procedures`).then(r => setProcedures(r.data)).catch(() => {});
    }
  };

  // Closed tickets about the same problem (open tickets only, refreshed when the member writes)
  const [similar, setSimilar] = useState(null);
  const memberMsgCount = notes.filter(n => n.source === 'user').length;
  useEffect(() => {
    if (!ticket || ticket.status !== 'open') { setSimilar(null); return; }
    api.get(`/tickets/${id}/similar`).then(r => setSimilar(r.data)).catch(() => setSimilar(null));
  }, [id, ticket?.status, ticket?.subject, Math.min(memberMsgCount, 5)]); // eslint-disable-line react-hooks/exhaustive-deps
  const reuseReply = text => { setComposeMode('reply'); setReplyText(text); toast.success('Réponse reprise dans la zone de saisie : adapte-la avant d\'envoyer'); };

  return { memberSummary, procedures, setProcedures, toggleStep, similar, reuseReply };
}

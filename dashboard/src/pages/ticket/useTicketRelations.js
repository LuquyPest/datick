import { useEffect, useState } from 'react';
import api from '../../api';
import toast from 'react-hot-toast';
import { confirmToast } from '../../utils/confirmToast';

// Other tickets: links, possible duplicates, merging, splitting
export default function useTicketRelations({ id, navigate, setTicket }) {
  // Linked tickets
  const [linkInput, setLinkInput] = useState('');
  const [linkRelation, setLinkRelation] = useState('related');
  const addLink = async () => {
    const other = parseInt(linkInput.replace('#', ''));
    if (!other) return toast.error('Numéro de ticket invalide');
    try {
      const { data } = await api.post(`/tickets/${id}/links`, { ticketId: other, relation: linkRelation });
      setTicket(t => ({ ...t, links: data.links, children: data.children }));
      setLinkInput('');
    } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
  };
  const removeLink = async (otherId) => {
    try {
      const { data } = await api.delete(`/tickets/${id}/links/${otherId}`);
      setTicket(t => ({ ...t, links: data.links, children: data.children }));
    } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
  };

  // Possible open duplicates (v7)
  const [duplicates, setDuplicates] = useState([]);
  useEffect(() => { api.get(`/tickets/${id}/duplicates`).then(r => setDuplicates(Array.isArray(r.data?.duplicates) ? r.data.duplicates : [])).catch(() => setDuplicates([])); }, [id]);
  const markDuplicate = async d => {
    try {
      const { data } = await api.post(`/tickets/${id}/links`, { ticketId: d.id, relation: 'duplicate_of' });
      setTicket(t => ({ ...t, links: data.links, children: data.children }));
      setDuplicates(list => list.filter(x => x.id !== d.id));
    } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
  };
  const mergeDuplicate = async d => {
    if (!await confirmToast(`Fusionner ce ticket dans #${d.id}${d.subject ? ` « ${d.subject} »` : ''} ? L'historique, les participants, les attributions et les tags y seront déplacés, puis ce ticket sera fermé.`)) return;
    try {
      await api.post(`/tickets/${id}/merge`, { into: d.id });
      toast.success(`Ticket fusionné dans #${d.id}`);
      navigate(`/tickets/${d.id}`);
    } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
  };
  const dismissDuplicates = () => api.post(`/tickets/${id}/duplicates/dismiss`).then(() => setDuplicates([])).catch(err => toast.error(err.response?.data?.error || 'Erreur'));

  // Split (v9): some messages become a new ticket of the same requester
  const [splitOpen, setSplitOpen] = useState(false);
  // Merge: other open tickets of the same member
  const [mergeCandidates, setMergeCandidates] = useState(null);
  const [mergeTarget, setMergeTarget] = useState('');
  const [merging, setMerging] = useState(false);
  const loadMergeCandidates = () => api.get(`/tickets/${id}/merge-candidates`)
    .then(r => { setMergeCandidates(r.data); setMergeTarget(r.data[0] ? String(r.data[0].id) : ''); })
    .catch(err => toast.error(err.response?.data?.error || 'Erreur'));
  const mergeInto = async () => {
    const target = mergeCandidates?.find(c => String(c.id) === mergeTarget);
    if (!target) return;
    if (!await confirmToast(`Fusionner ce ticket dans #${target.id}${target.subject ? ` « ${target.subject} »` : ''} ? L'historique, les participants, les attributions et les tags y seront déplacés, puis ce ticket sera fermé et son salon supprimé.`)) return;
    setMerging(true);
    try {
      await api.post(`/tickets/${id}/merge`, { into: target.id });
      toast.success(`Ticket fusionné dans #${target.id}`);
      navigate(`/tickets/${target.id}`);
    } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
    finally { setMerging(false); }
  };

  return {
    linkInput, setLinkInput, linkRelation, setLinkRelation, addLink, removeLink, duplicates, markDuplicate, mergeDuplicate, dismissDuplicates,
    splitOpen, setSplitOpen, mergeCandidates, mergeTarget, setMergeTarget, merging, loadMergeCandidates, mergeInto,
  };
}

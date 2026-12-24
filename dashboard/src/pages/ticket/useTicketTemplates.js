import { useEffect, useState, useRef } from 'react';
import api from '../../api';
import toast from 'react-hot-toast';
import { ask } from '../../utils/ask';
import { resolveVars } from './parts';

// Reply templates of the ticket: list, saving, applying
export default function useTicketTemplates({ user, ticket, composeMode, replyRef, setMacroTpl, composeText, setComposeText }) {
  const [templates, setTemplates] = useState([]);
  const [showTemplates, setShowTemplates] = useState(false);
  const [newTemplateName, setNewTemplateName] = useState('');
  const [newTemplateScope, setNewTemplateScope] = useState('personal');
  const [newTemplateActions, setNewTemplateActions] = useState({});
  const [linkTemplateSubject, setLinkTemplateSubject] = useState(true);
  const [linkTemplateOrg, setLinkTemplateOrg] = useState(false); // v11: for this ticket's organisation only
  const [savingTemplate, setSavingTemplate] = useState(false);

  const templatesRef = useRef(null);

  // Templates matching the ticket subject come back first, flagged `suggested`
  const ticketLoaded = !!ticket;
  useEffect(() => {
    if (!ticketLoaded) return;
    api.get('/templates', { params: { ...(ticket?.subject ? { subject: ticket.subject } : {}), ...(ticket?.organization_id ? { organizationId: ticket.organization_id } : {}) } }).then(r => setTemplates(r.data)).catch(() => {});
  }, [ticketLoaded, ticket?.subject]);

  useEffect(() => {
    if (!showTemplates) return;
    function handleClick(e) {
      if (templatesRef.current && !templatesRef.current.contains(e.target)) setShowTemplates(false);
    }
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, [showTemplates]);

  const saveTemplate = async () => {
    if (!composeText.trim() || !newTemplateName.trim()) return;
    setSavingTemplate(true);
    try {
      const linked = linkTemplateSubject && ticket?.subject;
      const { data } = await api.post('/templates', {
        name: newTemplateName.trim(), content: composeText.trim(),
        subject: linked ? ticket.subject : null, scope: newTemplateScope,
        organizationId: linkTemplateOrg && ticket?.organization_id ? ticket.organization_id : null,
        actions: Object.values(newTemplateActions).some(Boolean) ? newTemplateActions : null,
      });
      setNewTemplateActions({});
      setTemplates(t => [...t, { ...data, suggested: !!linked }]);
      setNewTemplateName('');
      toast.success(newTemplateScope === 'instance' ? 'Modèle partagé avec tous les espaces' : newTemplateScope === 'shared' ? 'Modèle partagé avec le staff' : 'Modèle enregistré pour toi');
    } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
    finally { setSavingTemplate(false); }
  };

  const applyTemplate = (tpl) => {
    setComposeText(resolveVars(tpl.content, ticket, user?.username));
    setShowTemplates(false);
    replyRef.current?.focus();
    // Macro: its actions run when the reply is sent (the use is counted then)
    if (tpl.actions && composeMode === 'reply') setMacroTpl(tpl);
    else api.post(`/templates/${tpl.id}/use`).catch(() => {});
  };

  // v15.2: chosen after « :: » — only the signs typed are replaced, the rest of the text stays
  const insertTemplate = (tpl, insert) => {
    if (!insert(resolveVars(tpl.content, ticket, user?.username))) return;
    if (tpl.actions && composeMode === 'reply') setMacroTpl(tpl);
    else api.post(`/templates/${tpl.id}/use`).catch(() => {});
  };

  const deleteTemplate = async tpl => {
    if (!await ask(`Supprimer le modèle « ${tpl.name} » ?`)) return;
    try {
      await api.delete(`/templates/${tpl.id}`);
      setTemplates(t => t.filter(x => x.id !== tpl.id));
    } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
  };

  return {
    templates, showTemplates, setShowTemplates, newTemplateName, setNewTemplateName, newTemplateScope, setNewTemplateScope, newTemplateActions,
    setNewTemplateActions, linkTemplateSubject, setLinkTemplateSubject, linkTemplateOrg, setLinkTemplateOrg, savingTemplate, templatesRef,
    saveTemplate, applyTemplate, insertTemplate, deleteTemplate,
  };
}

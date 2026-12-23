import React, { useEffect, useState } from 'react';
import { Copy, Loader2, Plus, Trash2 } from 'lucide-react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import api from '../api';
import toast from 'react-hot-toast';
import EditorPage, { StateBadge } from '../components/EditorPage';
import { PRIMARY, SECONDARY } from '../components/RecordPage';
import FormFields, { Conditions, INPUT, SMALL, tidy } from '../components/forms/FormFields';
import SitePreview from '../components/forms/SitePreview';
import useLeaveGuard from '../hooks/useLeaveGuard';
import { SILENT } from '../utils/serviceForm';
import { ask } from '../utils/ask';

// Réglages → Catalogue → one service (v16.2): its form and what the ticket becomes on the left, what the
// requester sees on the right
const LIST = '/reglages/catalogue';
const NEW = { name: '', icon: '', category: '', description: '', active: true, fields: [], organizationIds: [], orgApproval: false, askMessage: true, extraTickets: [], address: '', addressOpen: false, followLink: false, template: { subject: null, type: null, priority: null, teamId: null } };
const bodyOf = s => ({ ...s, fields: s.fields.map(f => ({ ...f, choices: (f.choices || []).map(c => c.trim()).filter(Boolean) })) });

// v14: the tickets a request opens besides its own, children of it
function ExtraTickets({ list, fields, teams, blocked, onChange }) {
  const set = (i, v) => onChange(list.map((x, j) => (j === i ? { ...x, ...v } : x)));
  return (
    <div className="space-y-1.5">
      <p className="text-[11px] font-semibold text-ink-3">Autres tickets ouverts par la même demande</p>
      {list.map((x, i) => (
        <div key={i} role="group" aria-label={`Ticket supplémentaire ${i + 1}`} className="rounded-lg bg-overlay/2.5 p-2 space-y-1.5">
          <div className="grid gap-1.5 sm:grid-cols-[1.6fr_1fr_1fr_1fr_auto]">
            <input value={x.title} onChange={e => set(i, { title: e.target.value })} maxLength={100} placeholder="Créer les comptes" aria-label="Sujet du ticket" className={INPUT} />
            <select value={x.type || ''} onChange={e => set(i, { type: e.target.value || null })} aria-label="Type du ticket" className={INPUT}><option value="">Type : selon le sujet</option><option value="incident">Type : incident</option><option value="request">Type : demande</option></select>
            <select value={x.priority || ''} onChange={e => set(i, { priority: e.target.value || null })} aria-label="Priorité du ticket" className={INPUT}><option value="">Priorité : normale</option><option value="low">Priorité : basse</option><option value="urgent">Priorité : urgente</option></select>
            <select value={x.teamId || ''} onChange={e => set(i, { teamId: e.target.value ? Number(e.target.value) : null })} aria-label="Équipe du ticket" className={INPUT}><option value="">Équipe : selon les règles</option>{teams.map(t => <option key={t.id} value={t.id}>{`Équipe : ${t.name}`}</option>)}</select>
            <button type="button" onClick={() => onChange(list.filter((_, j) => j !== i))} aria-label="Retirer le ticket" className={`${SMALL} hover:text-red-400`}><Trash2 size={12} /></button>
          </div>
          <input value={x.note || ''} onChange={e => set(i, { note: e.target.value })} maxLength={1000} placeholder="Consigne pour l'équipe (note interne, facultative)" aria-label="Consigne pour l'équipe" className={INPUT} />
          <Conditions f={x} before={fields.filter(b => !SILENT.includes(b.type))} onChange={v => set(i, { showIf: v })} texts={['Ouvrir seulement si', 'Ouvrir sous condition']} />
        </div>
      ))}
      {blocked ? list.length > 0 && <p role="alert" className="text-[11px] text-amber-400">Avec l'accord du responsable de l'organisation, une demande n'ouvre qu'un seul ticket : retire ces tickets ou décoche l'accord.</p>
        : <>
          {list.length > 0 && <p className="text-[11px] text-ink-3">Chacun reçoit la demande entière et devient un ticket enfant du premier. Le client les suit dans son espace.</p>}
          {list.length < 5 && <button type="button" onClick={() => onChange([...list, { title: '', type: null, priority: null, teamId: null, note: '', showIf: null }])} className="tap text-[11px] text-ink-3 hover:text-ink-1 inline-flex items-center gap-1"><Plus size={11} aria-hidden="true" /><span>Ajouter un ticket</span></button>}
        </>}
    </div>
  );
}

// v14: the form's own address, with or without signing in
function FormAddress({ s, saved, forms, set }) {
  const open = !!s.addressOpen;
  const prefill = (s.fields || []).find(f => f.key && !['step', 'info', 'file'].includes(f.type));
  const copy = () => navigator.clipboard.writeText(`${forms.base}${saved.address}`).then(() => toast.success('Adresse copiée')).catch(() => toast.error('Copie impossible'));
  return (
    <fieldset className="space-y-1.5">
      <legend className="text-[11px] font-semibold text-ink-3 mb-1">Adresse du formulaire</legend>
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-[11px] text-ink-3 break-all" translate="no">{forms.base}</span>
        <input value={s.address || ''} onChange={e => set('address', e.target.value)} maxLength={50} placeholder="arrivee-salarie" aria-label="Fin de l'adresse" className={`${INPUT} w-48!`} />
        {saved.address && saved.address === s.address && <button type="button" onClick={copy} className="tap inline-flex items-center gap-1 text-[11px] text-ink-3 hover:text-ink-1"><Copy size={11} aria-hidden="true" /><span>Copier l'adresse</span></button>}
      </div>
      {s.address && <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-2">
        <label className="inline-flex items-center gap-1.5"><input type="radio" name={`open-${s.id || 'new'}`} checked={!open} onChange={() => set('addressOpen', false)} className="accent-primary" />Le client se connecte d'abord</label>
        <label className="inline-flex items-center gap-1.5"><input type="radio" name={`open-${s.id || 'new'}`} checked={open} onChange={() => set('addressOpen', true)} className="accent-primary" />Ouvert à tous, sans connexion</label>
      </div>}
      {s.address && open && <p className="text-[11px] text-ink-3">Toute personne qui a l'adresse peut envoyer une demande en donnant son e-mail. Le nombre d'envois est limité. Les champs « matériel » et « collègue » sont écrits à la main : rien de ton parc ni de tes contacts n'est montré.</p>}
      {s.address && open && <div>
        <label className="inline-flex items-start gap-1.5 text-xs text-ink-2"><input type="checkbox" checked={!!s.followLink} onChange={e => set('followLink', e.target.checked)} className="accent-primary mt-0.5" />Suivre la demande sans se connecter, par un lien envoyé par e-mail</label>
        <p className="text-[11px] text-ink-3">Le lien ouvre ce ticket seulement : lire, répondre, joindre un fichier. Il s'arrête 30 jours après la fermeture, ou tout de suite si tu décoches cette case.</p>
      </div>}
      {s.address && open && prefill && <p className="text-[11px] text-ink-3"><span>Une réponse peut être remplie d'avance dans l'adresse :</span> <code className="break-all" translate="no">{`${forms.base}${s.address}?${prefill.key}=…`}</code> <span translate="no">{`(${prefill.label})`}</span></p>}
      {s.address && open && !forms.mail && <p role="alert" className="text-[11px] text-amber-400">L'envoi d'e-mails de l'instance n'est pas configuré : la page restera fermée, faute de pouvoir répondre.</p>}
    </fieldset>
  );
}

export default function ServicePage() {
  const { serviceId } = useParams(), navigate = useNavigate(), given = useLocation().state?.copy;
  const isNew = serviceId === 'nouveau';
  const [initial, setInitial] = useState(null), [s, setS] = useState(null), [failed, setFailed] = useState(''), [busy, setBusy] = useState(false);
  const [ctx, setCtx] = useState({ subjects: [], teams: [], orgs: [], forms: { base: '', mail: true } });
  const open = x => { setInitial(x); setS(x); };
  useEffect(() => {
    setFailed(''); setS(null);
    api.get('/catalog').then(r => {
      if (r.data.forms) setCtx(c => ({ ...c, forms: r.data.forms }));
      const found = isNew ? { ...NEW, ...(given || {}) } : (r.data.services || []).find(x => String(x.id) === serviceId);
      if (found) { open(found); if (isNew && given) setInitial(NEW); } else setFailed('Service introuvable');
    }).catch(err => setFailed(err.response?.data?.error || 'Erreur'));
  }, [serviceId, isNew]);
  useEffect(() => {
    Promise.all([api.get('/teams/options'), api.get('/teams'), api.get('/organizations')].map(p => p.catch(() => ({ data: null }))))
      .then(([o, t, g]) => setCtx(c => ({ ...c, subjects: o.data?.subjects || [], teams: Array.isArray(t.data) ? t.data : [], orgs: Array.isArray(g.data) ? g.data : Array.isArray(g.data?.organizations) ? g.data.organizations : [] })));
  }, []);
  const dirty = !!s && JSON.stringify(s) !== JSON.stringify(initial);
  useLeaveGuard(dirty);
  if (failed) return <p role="alert" className="p-6 text-sm text-ink-3">{failed}</p>;
  if (!s) return <div className="p-10 flex justify-center"><Loader2 size={18} className="animate-spin text-ink-4" /></div>;
  const set = (k, v) => setS(x => ({ ...x, [k]: v }));
  const setT = (k, v) => setS(x => ({ ...x, template: { ...x.template, [k]: v } }));
  // The conditions of the other tickets follow what happens to the fields
  const setFields = fields => setS(x => ({ ...x, fields, extraTickets: tidy([...fields, ...(x.extraTickets || [])]).slice(fields.length) }));
  const save = async () => {
    setBusy(true);
    try {
      const { data } = isNew ? await api.post('/catalog', bodyOf(s)) : await api.put(`/catalog/${s.id}`, bodyOf(s));
      const now = (data.services || []).find(x => x.id === (data.id || s.id));
      toast.success(isNew ? 'Service créé' : 'Service enregistré');
      if (now) open(now);
      if (isNew && data.id) navigate(`${LIST}/${data.id}`, { replace: true });
    } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
    setBusy(false);
  };
  const remove = async () => {
    if (!await ask(`Supprimer le service « ${initial.name} » ?`)) return;
    setBusy(true);
    try { await api.delete(`/catalog/${s.id}`); toast.success('Service supprimé'); setS(initial); navigate(LIST); } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); setBusy(false); }
  };
  const { id, ...rest } = s;
  const copy = () => navigate(`${LIST}/nouveau`, { state: { copy: { ...rest, name: `${s.name} (copie)`.slice(0, 80), address: '', addressOpen: false, followLink: false, active: false } } });
  const fields = (
    <div className="bg-surface-card border border-overlay/6 rounded-2xl p-4 space-y-3">
      <div className="grid gap-2 sm:grid-cols-[4rem_1.5fr_1fr]">
        <input value={s.icon} onChange={e => set('icon', e.target.value)} maxLength={4} placeholder="💻" aria-label="Icône (emoji)" className={`${INPUT} text-center`} />
        <input value={s.name} onChange={e => set('name', e.target.value)} maxLength={80} placeholder="Demander du matériel" aria-label="Nom du service" className={INPUT} />
        <input value={s.category} onChange={e => set('category', e.target.value)} maxLength={60} placeholder="Matériel" aria-label="Catégorie du catalogue" className={INPUT} />
      </div>
      <input value={s.description} onChange={e => set('description', e.target.value)} maxLength={300} placeholder="Un poste, un écran, un casque…" aria-label="Description" className={INPUT} />
      <div className="space-y-1.5">
        <p className="text-[11px] font-semibold text-ink-3">Formulaire</p>
        <FormFields fields={s.fields} onChange={setFields} />
        <label className="flex items-center gap-1.5 text-xs text-ink-2"><input type="checkbox" checked={s.askMessage !== false} onChange={e => set('askMessage', e.target.checked)} className="accent-primary" />Demander aussi un message libre</label>
      </div>
      <div className="space-y-1">
        <p className="text-[11px] font-semibold text-ink-3">Le ticket devient</p>
        <div className="grid gap-2 sm:grid-cols-4">
          <select value={s.template.subject || ''} onChange={e => setT('subject', e.target.value || null)} aria-label="Sujet du ticket" className={INPUT}><option value="">Sujet : le nom du service</option>{ctx.subjects.map(x => <option key={x} value={x}>{`Sujet : ${x}`}</option>)}</select>
          <select value={s.template.type || ''} onChange={e => setT('type', e.target.value || null)} aria-label="Type du ticket" className={INPUT}><option value="">Type : selon le sujet</option><option value="incident">Type : incident</option><option value="request">Type : demande</option></select>
          <select value={s.template.priority || ''} onChange={e => setT('priority', e.target.value || null)} aria-label="Priorité du ticket" className={INPUT}><option value="">Priorité : normale</option><option value="low">Priorité : basse</option><option value="urgent">Priorité : urgente</option></select>
          <select value={s.template.teamId || ''} onChange={e => setT('teamId', e.target.value ? Number(e.target.value) : null)} aria-label="Équipe du ticket" className={INPUT}><option value="">Équipe : selon les règles</option>{ctx.teams.map(t => <option key={t.id} value={t.id}>{`Équipe : ${t.name}`}</option>)}</select>
        </div>
      </div>
      <ExtraTickets list={s.extraTickets || []} fields={s.fields} teams={ctx.teams} blocked={!!s.orgApproval} onChange={v => set('extraTickets', v)} />
      <FormAddress s={s} saved={initial} forms={ctx.forms} set={set} />
      {ctx.orgs?.length > 0 && (
        <fieldset className="text-xs text-ink-2">
          <legend className="text-[11px] text-ink-3 mb-1">Réservé à ces organisations (aucune cochée : tout le monde)</legend>
          <div className="flex flex-wrap gap-x-3 gap-y-1 max-h-28 overflow-y-auto">
            {ctx.orgs.map(o => (
              <label key={o.id} className="inline-flex items-center gap-1"><input type="checkbox" checked={(s.organizationIds || []).includes(o.id)}
                onChange={e => set('organizationIds', e.target.checked ? [...(s.organizationIds || []), o.id] : (s.organizationIds || []).filter(x => x !== o.id))} className="accent-primary" /><span translate="no">{o.name}</span></label>
            ))}
          </div>
        </fieldset>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <label className="inline-flex items-center gap-1 text-xs text-ink-2"><input type="checkbox" checked={s.active} onChange={e => set('active', e.target.checked)} className="accent-primary" />Proposé</label>
        <label className="inline-flex items-center gap-1 text-xs text-ink-2" title="Le responsable de l'organisation du demandeur (coché sur sa fiche contact) reçoit un e-mail ; la demande reste en attente jusqu'à son accord, et se ferme s'il refuse."><input type="checkbox" checked={!!s.orgApproval} onChange={e => set('orgApproval', e.target.checked)} className="accent-primary" />Accord du responsable de l'organisation d'abord</label>
      </div>
    </div>
  );
  return (
    <EditorPage list={LIST} listLabel="Catalogue de services" title={s.name || 'Nouveau service'} dirty={dirty} badge={!isNew && <StateBadge on={initial.active} yes="Proposé" no="Non proposé" />}
      previewLabel="Ce que voit le client" preview={<SitePreview key={s.fields.map(f => `${f.key}${f.type}`).join()} service={s} />}
      actions={<>
        {!isNew && <button type="button" onClick={remove} disabled={busy} className={`${SECONDARY} hover:text-red-400`}><Trash2 size={12} aria-hidden="true" />Supprimer</button>}
        {!isNew && <button type="button" onClick={copy} disabled={busy || dirty} className={SECONDARY}><Copy size={12} aria-hidden="true" />Copier</button>}
        <button type="button" onClick={save} disabled={busy || !s.name.trim() || (!isNew && !dirty)} className={PRIMARY}>{busy && <Loader2 size={12} className="animate-spin" />}{isNew ? 'Créer le service' : 'Enregistrer'}</button>
      </>}>
      {fields}
    </EditorPage>
  );
}

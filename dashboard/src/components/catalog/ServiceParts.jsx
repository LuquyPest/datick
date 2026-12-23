import React from 'react';
import { Link } from 'react-router-dom';
import { ChevronDown, Copy, Plus, Trash2 } from 'lucide-react';
import toast from 'react-hot-toast';
import FormFields, { Conditions, INPUT, Labelled, SMALL, TODO } from '../forms/FormFields';
import { SILENT } from '../../utils/serviceForm';
import { PARTS } from './service';

// The parts of a service of the catalogue (v19.2, pages/ServicePage.jsx): one line each, which says what is
// set, and one opened at a time
const NOTE = 'text-xs text-ink-3', WARN = 'text-xs text-amber-400';
const Choice = ({ name, checked, onChange, label, hint }) => (
  <label className="flex items-start gap-2 text-sm text-ink-1"><input type="radio" name={name} checked={checked} onChange={onChange} className="accent-primary mt-1" /><span><span className="block">{label}</span>{hint && <span className={`block ${NOTE}`}>{hint}</span>}</span></label>
);
const TYPE = { incident: 'Incident', request: 'Demande' }, PRIORITY = { low: 'Basse', normal: 'Normale', urgent: 'Urgente' };

function Card({ s, set, categories }) {
  return (<>
    <div className="grid gap-3 sm:grid-cols-[1fr_5rem]">
      <Labelled label="Nom du service"><input value={s.name} onChange={e => set({ name: e.target.value })} maxLength={80} placeholder="Demander du matériel" className={INPUT} /></Labelled>
      <Labelled label="Icône (emoji)"><input value={s.icon} onChange={e => set({ icon: e.target.value })} maxLength={4} placeholder="💻" className={`${INPUT} sm:text-center`} /></Labelled>
    </div>
    <Labelled label="Description"><input value={s.description} onChange={e => set({ description: e.target.value })} maxLength={300} placeholder="Un poste, un écran, un casque…" className={INPUT} /></Labelled>
    <Labelled label="Catégorie du catalogue"><input value={s.category} onChange={e => set({ category: e.target.value })} maxLength={60} placeholder="Matériel" list="categories-catalogue" className={INPUT} /></Labelled>
    <datalist id="categories-catalogue">{categories.map(c => <option key={c} value={c} />)}</datalist>
  </>);
}

// v14: the form's own address, with or without signing in
function FormAddress({ s, saved, forms, set }) {
  const open = !!s.addressOpen;
  const prefill = s.fields.find(f => f.key && !['step', 'info', 'file'].includes(f.type));
  const copy = () => navigator.clipboard.writeText(`${forms.base}${saved.address}`).then(() => toast.success('Adresse copiée')).catch(() => toast.error('Copie impossible'));
  return (
    <fieldset className="space-y-2">
      <legend className="text-xs text-ink-3 mb-1">Adresse du formulaire (facultative)</legend>
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-xs text-ink-3 break-all" translate="no">{forms.base}</span>
        <input value={s.address || ''} onChange={e => set({ address: e.target.value })} maxLength={50} placeholder="arrivee-salarie" aria-label="Fin de l'adresse" className={`${INPUT} w-48!`} />
        {saved?.address && saved.address === s.address && <button type="button" onClick={copy} className="tap inline-flex items-center gap-1 text-xs text-ink-3 hover:text-ink-1"><Copy size={12} aria-hidden="true" /><span>Copier l'adresse</span></button>}
      </div>
      {s.address && <>
        <Choice name="ouvert" checked={!open} onChange={() => set({ addressOpen: false })} label="Le client se connecte d'abord" />
        <Choice name="ouvert" checked={open} onChange={() => set({ addressOpen: true })} label="Ouvert à tous, sans connexion" />
      </>}
      {s.address && open && <>
        <p className={NOTE}>Toute personne qui a l'adresse peut envoyer une demande en donnant son e-mail. Le nombre d'envois est limité. Les champs « matériel » et « collègue » sont écrits à la main : rien de ton parc ni de tes contacts n'est montré.</p>
        <label className="flex items-start gap-2 text-sm text-ink-1"><input type="checkbox" checked={!!s.followLink} onChange={e => set({ followLink: e.target.checked })} className="accent-primary mt-1" /><span><span className="block">Suivre la demande sans se connecter, par un lien envoyé par e-mail</span>
          <span className={`block ${NOTE}`}>Le lien ouvre ce ticket seulement : lire, répondre, joindre un fichier. Il s'arrête 30 jours après la fermeture, ou tout de suite si tu décoches cette case.</span></span></label>
        {prefill && <p className={NOTE}><span>Une réponse peut être remplie d'avance dans l'adresse :</span> <code className="break-all" translate="no">{`${forms.base}${s.address}?${prefill.key}=…`}</code> <span translate="no">{`(${prefill.label})`}</span></p>}
        {!forms.mail && <p role="alert" className={WARN}>L'envoi d'e-mails de l'instance n'est pas configuré : la page restera fermée, faute de pouvoir répondre.</p>}
        {(s.organizationIds.length > 0 || s.orgApproval) && <p role="alert" className={WARN}>Un formulaire réservé à des organisations, ou qui demande l'accord de leur responsable, a besoin d'une connexion.</p>}
      </>}
    </fieldset>
  );
}

function Access({ s, set, saved, ctx }) {
  const some = s.organizationIds;
  return (<>
    {ctx.orgs.length > 0 ? (
      <fieldset className="space-y-2">
        <legend className="text-xs text-ink-3 mb-1">Réservé à ces organisations (aucune cochée : tout le monde)</legend>
        <div className="flex flex-wrap gap-x-4 gap-y-1.5 max-h-40 overflow-y-auto">
          {ctx.orgs.map(o => (
            <label key={o.id} className="inline-flex items-center gap-1.5 text-sm text-ink-1"><input type="checkbox" checked={some.includes(o.id)} onChange={e => set({ organizationIds: e.target.checked ? [...some, o.id] : some.filter(x => x !== o.id) })} className="accent-primary" /><span translate="no">{o.name}</span></label>
          ))}
        </div>
      </fieldset>
    ) : <p className={NOTE}>Tout le monde le voit. Pour le réserver à certains clients, crée d'abord des organisations.</p>}
    <FormAddress s={s} saved={saved} forms={ctx.forms} set={set} />
  </>);
}

function Questions({ s, setFields, set, ctx }) {
  return (<>
    <FormFields fields={s.fields} onChange={setFields} copies={ctx.fields} />
    <label className="flex items-center gap-2 text-sm text-ink-1"><input type="checkbox" checked={s.askMessage !== false} onChange={e => set({ askMessage: e.target.checked })} className="accent-primary" />Demander aussi un message libre</label>
  </>);
}

function Agreement({ s, set, ctx }) {
  const person = !!(s.approverId || s.needsPerson), known = ctx.staff.some(u => String(u.user_id) === String(s.approverId));
  return (
    <fieldset className="space-y-3">
      <legend className="sr-only">Qui donne son accord</legend>
      <Choice name="accord" checked={!s.orgApproval && !person} onChange={() => set({ orgApproval: false, approverId: null, needsPerson: false })} label="Personne : la demande arrive tout de suite à l'équipe" />
      <Choice name="accord" checked={!!s.orgApproval} onChange={() => set({ orgApproval: true, approverId: null, needsPerson: false })} label="Accord du responsable de l'organisation d'abord" hint="Le responsable de l'organisation du demandeur (coché sur sa fiche contact) reçoit un e-mail ; la demande reste en attente jusqu'à son accord, et se ferme s'il refuse." />
      <Choice name="accord" checked={person} onChange={() => set({ orgApproval: false, needsPerson: true })} label="Une personne de l'équipe" hint="Elle répond depuis le ticket. La demande reste en attente jusqu'à son accord, et se ferme si elle refuse." />
      {person && <div className="ml-6"><Labelled label="Qui donne son accord"><select value={s.approverId || ''} onChange={e => set({ approverId: e.target.value || null, needsPerson: true })} className={INPUT}>
        <option value="">À choisir</option>{s.approverId && !known && <option value={s.approverId}>Personne qui n'est plus dans l'équipe</option>}{ctx.staff.map(u => <option key={u.user_id} value={u.user_id}>{u.username}</option>)}
      </select></Labelled></div>}
    </fieldset>
  );
}

// The same four choices for the ticket and for the others it opens
const Team = ({ value, onChange, teams, label }) => <Labelled label={label}><select value={value || ''} onChange={e => onChange(e.target.value ? Number(e.target.value) : null)} className={INPUT}><option value="">Selon les règles</option>{teams.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}</select></Labelled>;
const Type = ({ value, onChange }) => <Labelled label="Type du ticket"><select value={value || ''} onChange={e => onChange(e.target.value || null)} className={INPUT}><option value="">Selon le sujet</option><option value="incident">Incident</option><option value="request">Demande</option></select></Labelled>;
const Priority = ({ value, onChange }) => <Labelled label="Priorité du ticket"><select value={value === 'normal' ? '' : value || ''} onChange={e => onChange(e.target.value || null)} className={INPUT}><option value="">Normale</option><option value="low">Basse</option><option value="urgent">Urgente</option></select></Labelled>;
const Tasks = ({ value, onChange, list, label }) => <Labelled label={label}><select value={value || ''} onChange={e => onChange(e.target.value ? Number(e.target.value) : null)} className={INPUT}><option value="">Aucune</option>{value && !list.some(t => t.id === value) && <option value={value}>Modèle supprimé</option>}{list.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}</select></Labelled>;

// v14: the tickets a request opens besides its own, children of it
function ExtraTickets({ list, fields, ctx, blocked, onChange }) {
  const set = (i, v) => onChange(list.map((x, j) => (j === i ? { ...x, ...v } : x)));
  return (
    <div className="space-y-2">
      <h4 className="text-xs font-semibold text-ink-2">Autres tickets ouverts par la même demande</h4>
      {list.map((x, i) => (
        <div key={i} role="group" aria-label={`Ticket supplémentaire ${i + 1}`} className="rounded-xl border border-overlay/8 p-3 space-y-3">
          <div className="flex items-end gap-2">
            <Labelled label="Sujet du ticket" className="flex-1"><input value={x.title} onChange={e => set(i, { title: e.target.value })} maxLength={100} placeholder="Créer les comptes" className={INPUT} /></Labelled>
            <button type="button" onClick={() => onChange(list.filter((_, j) => j !== i))} aria-label={`Retirer le ticket ${i + 1}`} className={`${SMALL} mb-1.5 hover:text-red-400`}><Trash2 size={13} /></button>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Team label="Équipe du ticket" value={x.teamId} teams={ctx.teams} onChange={teamId => set(i, { teamId })} />
            <Tasks label="Tâches à ajouter" value={x.taskTemplateId} list={ctx.tasks} onChange={taskTemplateId => set(i, { taskTemplateId })} />
            <Type value={x.type} onChange={type => set(i, { type })} />
            <Priority value={x.priority} onChange={priority => set(i, { priority })} />
          </div>
          <Labelled label="Consigne pour l'équipe"><input value={x.note || ''} onChange={e => set(i, { note: e.target.value })} maxLength={1000} placeholder="Note interne, facultative" className={INPUT} /></Labelled>
          <Conditions f={x} before={fields.filter(b => !SILENT.includes(b.type))} onChange={v => set(i, { showIf: v })} texts={['Ouvrir seulement si', 'Ouvrir sous condition']} />
        </div>
      ))}
      {blocked ? <p className={list.length ? WARN : NOTE}>{list.length ? 'Avec un accord à donner, une demande n\'ouvre qu\'un seul ticket : retire ces tickets ou l\'accord.' : 'Avec un accord à donner, une demande n\'ouvre qu\'un seul ticket.'}</p> : <>
        {list.length > 0 && <p className={NOTE}>Chacun reçoit la demande entière et devient un ticket enfant du premier. Le client les suit dans son espace.</p>}
        {list.length < 5 && <button type="button" onClick={() => onChange([...list, { title: '', type: null, priority: null, teamId: null, note: '', showIf: null }])} className="tap text-xs text-ink-2 hover:text-ink-1 inline-flex items-center gap-1 rounded-lg border border-dashed border-overlay/15 px-3 py-2"><Plus size={12} aria-hidden="true" /><span>Ajouter un ticket</span></button>}
      </>}
    </div>
  );
}

function Ticket({ s, set, ctx }) {
  const t = s.template, put = v => set({ template: { ...t, ...v } });
  return (<>
    <div className="grid gap-3 sm:grid-cols-2">
      <Labelled label="Sujet du ticket"><select value={t.subject || ''} onChange={e => put({ subject: e.target.value || null })} className={INPUT}><option value="">Le nom du service</option>{t.subject && !ctx.subjects.includes(t.subject) && <option value={t.subject}>{t.subject}</option>}{ctx.subjects.map(x => <option key={x} value={x}>{x}</option>)}</select></Labelled>
      <Team label="Équipe du ticket" value={t.teamId} teams={ctx.teams} onChange={teamId => put({ teamId })} />
      <Type value={t.type} onChange={type => put({ type })} />
      <Priority value={t.priority} onChange={priority => put({ priority })} />
    </div>
    <ExtraTickets list={s.extraTickets} fields={s.fields} ctx={ctx} blocked={!!(s.orgApproval || s.approverId || s.needsPerson)} onChange={extraTickets => set({ extraTickets })} />
  </>);
}

function Work({ s, set, ctx }) {
  const picked = ctx.tasks.find(t => t.id === s.taskTemplateId);
  return (<>
    <Tasks label="Modèle de tâches" value={s.taskTemplateId} list={ctx.tasks} onChange={taskTemplateId => set({ taskTemplateId })} />
    {picked && <ol className="list-decimal pl-5 space-y-0.5 text-sm text-ink-2" translate="no">{picked.tasks.map((k, i) => <li key={i}>{k.title}</li>)}</ol>}
    <p className={NOTE}><span>{s.orgApproval || s.approverId || s.needsPerson ? 'Elles s\'ajoutent au ticket une fois l\'accord donné.' : 'Elles s\'ajoutent au ticket dès l\'ouverture.'}</span>{' '}<Link to={picked ? `/reglages/modeles-taches/${picked.id}` : '/reglages/modeles-taches'} className="text-primary-light underline">{picked ? 'Modifier ce modèle' : 'Voir les modèles de tâches'}</Link></p>
  </>);
}

function Delay({ s, set, ctx }) {
  return (<>
    <Labelled label="Délai annoncé au demandeur (jours ouvrés)"><input type="number" min={1} max={90} value={s.delayDays ?? ''} onChange={e => set({ delayDays: e.target.value === '' ? null : Number(e.target.value) })} placeholder="Aucun" className={`${INPUT} sm:w-40!`} /></Labelled>
    <p className={NOTE}>Écrit avant le formulaire et sur sa demande. C'est une indication : ce délai ne déclenche rien.</p>
    <Labelled label="Objectif SLA suivi par l'équipe"><select value={s.slaPolicyId || ''} onChange={e => set({ slaPolicyId: e.target.value ? Number(e.target.value) : null })} className={INPUT}><option value="">Selon les conditions des objectifs</option>{s.slaPolicyId && !ctx.sla.some(p => p.id === s.slaPolicyId) && <option value={s.slaPolicyId}>Objectif supprimé</option>}{ctx.sla.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Labelled>
  </>);
}

// What a part holds, in a few words: texts of Datick, and names typed by someone (« own »)
const own = text => ({ own: text });
function summary(id, s, ctx) {
  const name = (list, v) => { const x = list.find(y => y.id === v); return x ? own(x.name) : null; };
  switch (id) {
    case 'carte': return [s.name ? own(`${s.icon ? `${s.icon} ` : ''}${s.name}`) : 'Sans nom', s.category && own(s.category)];
    case 'acces': return [s.organizationIds.length ? `${s.organizationIds.length} organisation(s)` : 'Tout le monde', s.address && (s.addressOpen ? 'aussi par son adresse, sans connexion' : 'aussi par son adresse')];
    case 'questions': { const c = s.fields.filter(f => !SILENT.includes(f.type)).length; return [c ? `${c} champ(s)` : 'Aucun champ', s.askMessage !== false && 'un message libre']; }
    case 'accord': return [s.orgApproval ? 'Le responsable de l\'organisation' : s.approverId || s.needsPerson ? own(ctx.staff.find(u => String(u.user_id) === String(s.approverId))?.username || '…') : 'Aucun accord'];
    case 'ticket': return [name(ctx.teams, s.template.teamId) || 'Équipe selon les règles', TYPE[s.template.type], s.template.priority && s.template.priority !== 'normal' && PRIORITY[s.template.priority], s.extraTickets.length > 0 && `${s.extraTickets.length} autre(s) ticket(s)`];
    case 'taches': return [name(ctx.tasks, s.taskTemplateId) || 'Aucune'];
    default: return [s.delayDays ? `${s.delayDays} jour(s) ouvré(s) annoncés` : 'Aucun délai annoncé', name(ctx.sla, s.slaPolicyId)];
  }
}
const Said = ({ parts }) => parts.filter(Boolean).map((x, i) => <React.Fragment key={i}>{i > 0 && ' · '}{x.own ? <span translate="no">{x.own}</span> : <span>{x}</span>}</React.Fragment>);

const FORMS = { carte: Card, acces: Access, questions: Questions, accord: Agreement, ticket: Ticket, taches: Work, delai: Delay };
export default function ServiceParts({ s, saved, ctx, open, onOpen, todo, look, set, setFields, categories }) {
  const part = ([id, , title], i) => {
    const Form = FORMS[id], isOpen = open === id;
    return (
      <li key={id} className="border-t border-overlay/6 first:border-t-0">
        <h3><button type="button" aria-expanded={isOpen} aria-controls={isOpen ? `partie-${id}` : undefined} onClick={() => onOpen(isOpen ? null : id)} className="w-full flex items-center gap-3 px-4 py-3 text-left hover:bg-overlay/3">
          <span aria-hidden="true" className={`shrink-0 w-6 h-6 rounded-full inline-flex items-center justify-center text-xs font-semibold ${isOpen ? 'bg-primary text-white' : 'bg-overlay/6 text-ink-2'}`}>{i + 1}</span>
          <span className="flex-1 min-w-0"><span className="block text-sm font-semibold text-ink-1">{title}</span>{' '}<span className="block text-xs text-ink-3 wrap-anywhere"><Said parts={summary(id, s, ctx)} /></span></span>
          {todo[id] ? <span className={TODO}>À compléter</span> : look.has(id) && <span className={TODO}>À relire</span>}
          <ChevronDown size={15} aria-hidden="true" className={`shrink-0 text-ink-4 ${isOpen ? 'rotate-180' : ''}`} />
        </button></h3>
        {isOpen && <div id={`partie-${id}`} className="px-4 pb-4 pt-1 space-y-3 sm:pl-13">{todo[id] && <p role="alert" className={WARN}>{todo[id]}</p>}<Form s={s} saved={saved} ctx={ctx} set={set} setFields={setFields} categories={categories} /></div>}
      </li>
    );
  };
  return [['client', 'Côté demandeur'], ['equipe', 'Côté équipe']].map(([side, title]) => (
    <section key={side} aria-label={title} className="space-y-2">
      <h2 className="text-sm font-semibold text-ink-1">{title}</h2>
      <ol className="rounded-2xl border border-overlay/6 bg-surface-card overflow-hidden">{PARTS.map((p, i) => (p[1] === side ? part(p, i) : null))}</ol>
    </section>
  ));
}

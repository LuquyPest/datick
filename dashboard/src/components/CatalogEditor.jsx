import React, { useEffect, useState } from 'react';
import { ArrowDown, ArrowUp, ChevronDown, Copy, Eye, LayoutGrid, Loader2, Plus, Trash2, X } from 'lucide-react';
import api from '../api';
import toast from 'react-hot-toast';
import RequestForm, { useScreens } from './ServiceForm';
import { SILENT, defaultsOf, rulesOf } from '../utils/serviceForm';
import { MEMBER_LANG, STR } from '../i18n/member';

// Paramètres → Catalogue (v5.3, utils/catalog.js): the services the requester can ask for, their
// form (fields with display conditions) and what the ticket becomes
const INPUT = 'w-full bg-surface border border-overlay/8 text-ink-1 rounded-lg px-2 py-1.5 text-xs focus:outline-hidden focus:border-primary';
const TYPES = [['Réponses', [['text', 'Texte court'], ['textarea', 'Texte long'], ['number', 'Nombre'], ['date', 'Date'], ['email', 'Adresse e-mail'], ['phone', 'Téléphone'], ['checkbox', 'Case à cocher']]],
  ['Choix', [['select', 'Liste'], ['radio', 'Boutons, un seul choix'], ['multi', 'Cases, plusieurs choix'], ['asset', 'Un de ses matériels'], ['person', 'Un de ses collègues']]],
  ['Autres', [['file', 'Fichier'], ['step', 'Nouvelle étape'], ['info', 'Texte d\'explication']]]];
const CHOICES = ['select', 'radio', 'multi'];
const OPS = { is: 'est', not: 'n\'est pas', contains: 'contient', gt: 'est plus grand que', lt: 'est plus petit que', filled: 'est rempli', empty: 'est vide' };
// What a condition can test on each kind of field (same list as opsOf in utils/catalog.js)
const opsOf = type => (type === 'checkbox' ? ['is'] : CHOICES.includes(type) ? ['is', 'not', 'filled', 'empty'] : type === 'number' ? ['is', 'not', 'gt', 'lt', 'filled', 'empty']
  : ['file', 'asset', 'person', 'date'].includes(type) ? ['filled', 'empty'] : ['is', 'not', 'contains', 'filled', 'empty']);
const firstRule = b => ({ key: b.key, op: opsOf(b.type)[0], value: b.type === 'checkbox' ? 'oui' : '' });
const SMALL = 'tap p-1 rounded text-ink-3 hover:text-ink-1 disabled:opacity-30';

function Conditions({ f, before, onChange, texts = ['Afficher seulement si', 'Afficher sous condition'] }) {
  const rules = rulesOf(f.showIf);
  const put = (list, match = f.showIf?.match || 'all') => onChange(list.length ? { match, rules: list } : null);
  const setRule = (i, v) => put(rules.map((r, j) => (j === i ? { ...r, ...v } : r)));
  return (
    <div className="space-y-1.5 text-[11px] text-ink-3">
      {rules.length > 0 && <p className="flex flex-wrap items-center gap-1.5"><span>{texts[0]}</span>
        {rules.length > 1 && <select value={f.showIf.match || 'all'} onChange={e => put(rules, e.target.value)} aria-label="Combien de conditions" className={`${INPUT} w-auto!`}><option value="all">toutes sont vraies</option><option value="any">au moins une est vraie</option></select>}</p>}
      {rules.map((r, i) => {
        const target = before.find(b => b.key === r.key), value = v => setRule(i, { value: v });
        return (
          <div key={i} className="flex flex-wrap items-center gap-1.5">
            <select value={r.key} onChange={e => setRule(i, firstRule(before.find(b => b.key === e.target.value)))} aria-label="Champ de la condition" className={`${INPUT} w-auto! max-w-48`}>{before.map(b => <option key={b.key} value={b.key}>{b.label || b.key}</option>)}</select>
            {target?.type !== 'checkbox' && <select value={r.op || 'is'} onChange={e => setRule(i, { op: e.target.value })} aria-label="Condition" className={`${INPUT} w-auto!`}>{opsOf(target?.type).map(o => <option key={o} value={o}>{OPS[o]}</option>)}</select>}
            {target?.type === 'checkbox' ? <select value={r.value} onChange={e => value(e.target.value)} aria-label="Valeur de la condition" className={`${INPUT} w-auto!`}><option value="oui">coché</option><option value="non">non coché</option></select>
              : ['filled', 'empty'].includes(r.op) ? null
                : CHOICES.includes(target?.type) ? <select value={r.value} onChange={e => value(e.target.value)} aria-label="Valeur de la condition" className={`${INPUT} w-auto! max-w-48`}><option value="">—</option>{(target.choices || []).filter(Boolean).map(c => <option key={c} value={c}>{c}</option>)}</select>
                  : <input value={r.value} onChange={e => value(e.target.value)} aria-label="Valeur de la condition" className={`${INPUT} w-32!`} />}
            <button type="button" onClick={() => put(rules.filter((_, j) => j !== i))} aria-label="Retirer la condition" className={SMALL}><X size={12} /></button>
          </div>
        );
      })}
      {rules.length < 5 && before.length > 0 && <button type="button" onClick={() => put([...rules, firstRule(before.at(-1))])} className="tap inline-flex items-center gap-1 text-ink-3 hover:text-ink-1"><Plus size={11} aria-hidden="true" /><span>{rules.length ? 'Ajouter une condition' : texts[1]}</span></button>}
    </div>
  );
}

function FieldRow({ f, i, count, before, onChange, onRemove, onMove }) {
  const set = (k, v) => onChange({ ...f, [k]: v });
  const silent = SILENT.includes(f.type), choices = CHOICES.includes(f.type);
  const start = ['text', 'textarea', 'number', 'email', 'phone'].includes(f.type);
  return (
    <div className={`rounded-lg p-2 space-y-1.5 ${f.type === 'step' ? 'border-l-2 border-primary bg-primary/5' : 'bg-overlay/2.5'}`} role="group" aria-label={`Champ ${i + 1}`}>
      <div className="flex flex-wrap items-center gap-1.5">
        <input value={f.label} onChange={e => set('label', e.target.value)} maxLength={100} placeholder={f.type === 'step' ? 'Ton matériel' : 'Modèle souhaité'} aria-label="Libellé du champ" className={`${INPUT} flex-1 min-w-40`} />
        <select value={f.type} onChange={e => onChange({ ...f, type: e.target.value, default: '' })} aria-label="Type du champ" className={`${INPUT} w-44!`}>{TYPES.map(([g, l]) => <optgroup key={g} label={g}>{l.map(([v, n]) => <option key={v} value={v}>{n}</option>)}</optgroup>)}</select>
        {!silent && <label className="inline-flex items-center gap-1 text-xs text-ink-2"><input type="checkbox" checked={!!f.required} onChange={e => set('required', e.target.checked)} className="accent-primary" />Obligatoire</label>}
        <span className="ml-auto inline-flex">
          <button type="button" onClick={() => onMove(-1)} disabled={i === 0} aria-label="Monter" className={SMALL}><ArrowUp size={12} /></button>
          <button type="button" onClick={() => onMove(1)} disabled={i === count - 1} aria-label="Descendre" className={SMALL}><ArrowDown size={12} /></button>
          <button type="button" onClick={onRemove} aria-label="Retirer le champ" className={`${SMALL} hover:text-red-400`}><Trash2 size={12} /></button>
        </span>
      </div>
      {f.type === 'person' && <p className="text-[11px] text-ink-3">Le client verra les noms des autres contacts de son organisation, sans leur adresse.</p>}
      {f.type === 'file' && <p className="text-[11px] text-ink-3">Suit les règles des pièces jointes de l'espace ; le champ est caché si elles sont désactivées.</p>}
      {choices && <textarea value={(f.choices || []).join('\n')} onChange={e => set('choices', e.target.value.split('\n'))} rows={Math.min(8, Math.max(2, (f.choices || []).length))} placeholder={'Portable\nÉcran'} aria-label="Choix (un par ligne)" className={INPUT} />}
      <div className="flex flex-wrap gap-1.5">
        {silent ? <textarea value={f.help || ''} onChange={e => set('help', e.target.value)} rows={2} maxLength={1000} placeholder="Texte affiché" aria-label="Texte affiché" className={INPUT} />
          : <input value={f.help || ''} onChange={e => set('help', e.target.value)} maxLength={300} placeholder="Aide sous le libellé (facultative)" aria-label="Aide du champ" className={`${INPUT} flex-1 min-w-40`} />}
        {start && <input value={f.default || ''} onChange={e => set('default', e.target.value)} maxLength={200} placeholder="Valeur de départ" aria-label="Valeur de départ" className={`${INPUT} w-40!`} />}
        {['select', 'radio'].includes(f.type) && <select value={f.default || ''} onChange={e => set('default', e.target.value)} aria-label="Valeur de départ" className={`${INPUT} w-40!`}><option value="">Aucun choix au départ</option>{(f.choices || []).filter(Boolean).map(c => <option key={c} value={c}>{c}</option>)}</select>}
      </div>
      <Conditions f={f} before={before.filter(b => !SILENT.includes(b.type))} onChange={v => set('showIf', v)} />
    </div>
  );
}

// A condition may only look at a field placed before: what a move or a removal breaks is taken away
function tidy(fields) {
  return fields.map((f, i) => {
    const rules = rulesOf(f.showIf), kept = rules.filter(r => fields.slice(0, i).some(b => b.key === r.key && !SILENT.includes(b.type) && opsOf(b.type).includes(r.op || 'is')));
    return kept.length === rules.length ? f : { ...f, showIf: kept.length ? { match: f.showIf.match || 'all', rules: kept } : null };
  });
}

// The form as the requester sees it, with invented elements and colleagues
function Preview({ service }) {
  const fields = service.fields.map(f => ({ ...f, label: f.label || '…', choices: (f.choices || []).filter(Boolean) }));
  const [answers, setAnswers] = useState(() => defaultsOf(fields));
  const [files, setFiles] = useState({});
  const [screen, setScreen] = useState(0);
  const { screens, at, last, screenReady } = useScreens({ fields }, answers, screen);
  const btn = 'px-3 py-1.5 rounded-lg border border-overlay/10 text-xs text-ink-2 disabled:opacity-50';
  return (
    <div data-no-translate lang={MEMBER_LANG} className="rounded-xl border border-overlay/8 bg-base p-4 space-y-4 max-w-xl">
      <RequestForm screens={screens} at={at} answers={answers} setAnswers={setAnswers} idPrefix={`preview-${service.id || 'new'}`} ctx={{ assets: [{ id: 1, name: 'PC-042', typeName: 'PC', typeIcon: '💻' }], people: [{ id: 1, name: 'Camille' }, { id: 2, name: 'Sacha' }], files, setFiles, rules: null }} />
      {last && service.askMessage !== false && <div aria-hidden="true" className="rounded-xl border border-dashed border-overlay/15 p-3 text-sm text-ink-3">{STR.message}</div>}
      <div className="flex gap-2">
        {at > 0 && <button type="button" onClick={() => setScreen(at - 1)} className={btn}>{STR.formSteps.back}</button>}
        {!last && <button type="button" onClick={() => setScreen(at + 1)} disabled={!screenReady} className={btn}>{STR.formSteps.next}</button>}
      </div>
    </div>
  );
}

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

function ServiceForm({ initial, ctx, busy, onSave, onDelete }) {
  const [s, setS] = useState(initial);
  const [preview, setPreview] = useState(false);
  const set = (k, v) => setS(x => ({ ...x, [k]: v }));
  const setT = (k, v) => setS(x => ({ ...x, template: { ...x.template, [k]: v } }));
  // The conditions of the other tickets follow what happens to the fields
  const setFields = l => setS(x => { const fields = tidy(l); return { ...x, fields, extraTickets: tidy([...fields, ...(x.extraTickets || [])]).slice(fields.length) }; });
  const setField = (i, v) => setFields(s.fields.map((f, j) => (j === i ? v : f)));
  const move = (i, d) => { const l = [...s.fields]; [l[i], l[i + d]] = [l[i + d], l[i]]; setFields(l); };
  return (
    <div className="bg-surface-card border border-overlay/6 rounded-2xl p-4 space-y-2.5">
      <div className="grid gap-2 sm:grid-cols-[4rem_1.5fr_1fr]">
        <input value={s.icon} onChange={e => set('icon', e.target.value)} maxLength={4} placeholder="💻" aria-label="Icône (emoji)" className={`${INPUT} text-center`} />
        <input value={s.name} onChange={e => set('name', e.target.value)} maxLength={80} placeholder="Demander du matériel" aria-label="Nom du service" className={INPUT} />
        <input value={s.category} onChange={e => set('category', e.target.value)} maxLength={60} placeholder="Matériel" aria-label="Catégorie du catalogue" className={INPUT} />
      </div>
      <input value={s.description} onChange={e => set('description', e.target.value)} maxLength={300} placeholder="Un poste, un écran, un casque…" aria-label="Description" className={INPUT} />
      <div className="space-y-1.5">
        <p className="text-[11px] font-semibold text-ink-3">Formulaire</p>
        {s.fields.map((f, i) => <FieldRow key={f.key} f={f} i={i} count={s.fields.length} before={s.fields.slice(0, i)} onChange={v => setField(i, v)} onMove={d => move(i, d)} onRemove={() => setFields(s.fields.filter((_, j) => j !== i))} />)}
        <div className="flex flex-wrap items-center gap-4">{s.fields.length < 60 && <button type="button" onClick={() => set('fields', [...s.fields, { key: `f${Date.now().toString(36).slice(-6)}`, label: '', type: 'text', required: false, choices: [], showIf: null }])}
          className="text-[11px] text-ink-3 hover:text-ink-1 inline-flex items-center gap-1"><Plus size={11} /> Ajouter un champ</button>}
        {s.fields.length > 0 && <button type="button" onClick={() => setPreview(v => !v)} aria-expanded={preview} className="tap text-[11px] text-ink-3 hover:text-ink-1 inline-flex items-center gap-1"><Eye size={11} aria-hidden="true" /><span>{preview ? 'Masquer l\'aperçu' : 'Voir comme le client'}</span></button>}</div>
        <label className="flex items-center gap-1.5 text-xs text-ink-2"><input type="checkbox" checked={s.askMessage !== false} onChange={e => set('askMessage', e.target.checked)} className="accent-primary" />Demander aussi un message libre</label>
        {preview && <Preview key={s.fields.map(f => `${f.key}${f.type}`).join()} service={s} />}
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
        <button onClick={() => onSave({ ...s, fields: s.fields.map(f => ({ ...f, choices: (f.choices || []).map(c => c.trim()).filter(Boolean) })) })} disabled={busy || !s.name.trim()} className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-primary text-white disabled:opacity-50 inline-flex items-center gap-1.5">
          {busy && <Loader2 size={12} className="animate-spin" />}{initial.id ? 'Enregistrer' : 'Créer le service'}
        </button>
        {onDelete && <button onClick={onDelete} disabled={busy} className="px-3 py-1.5 rounded-lg text-xs text-ink-3 hover:text-red-400 border border-overlay/8 inline-flex items-center gap-1.5"><Trash2 size={12} /> Supprimer</button>}
      </div>
    </div>
  );
}

const NEW = { name: '', icon: '', category: '', description: '', active: true, fields: [], organizationIds: [], orgApproval: false, askMessage: true, extraTickets: [], address: '', addressOpen: false, followLink: false, template: { subject: null, type: null, priority: null, teamId: null } };

export default function CatalogEditor() {
  const [list, setList] = useState(null);
  const [ctx, setCtx] = useState({ subjects: [], teams: [], orgs: [] });
  const [busy, setBusy] = useState(false);
  const [adding, setAdding] = useState(false);
  const [open, setOpen] = useState(null);
  const [key, setKey] = useState(0);
  const [forms, setForms] = useState({ base: '', mail: true });
  useEffect(() => {
    api.get('/catalog').then(r => { setList(r.data.services); if (r.data.forms) setForms(r.data.forms); }).catch(() => setList(false));
    Promise.all([api.get('/teams/options'), api.get('/teams'), api.get('/organizations')].map(p => p.catch(() => ({ data: null }))))
      .then(([o, t, g]) => setCtx({ subjects: o.data?.subjects || [], teams: Array.isArray(t.data) ? t.data : [], orgs: Array.isArray(g.data) ? g.data : Array.isArray(g.data?.organizations) ? g.data.organizations : [] }));
  }, []);
  if (list === null) return <Loader2 size={16} className="animate-spin text-ink-4" />;
  if (list === false) return <p className="text-xs text-ink-4">Indisponible.</p>;
  const run = async (fn, ok) => {
    setBusy(true);
    try { const r = await fn(); setList(r.data.services); toast.success(ok); setAdding(false); setKey(k => k + 1); } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
    setBusy(false);
  };
  return (
    <div className="space-y-4 max-w-4xl">
      <p className="text-sm text-ink-3 inline-flex items-start gap-2"><LayoutGrid size={16} className="shrink-0 mt-0.5 text-primary-light" aria-hidden="true" />
        Ce que les demandeurs peuvent demander depuis l'espace membre, rangé par catégorie. Chaque service a son formulaire (un champ peut n'apparaître que selon une réponse précédente) et décide de ce que devient le ticket. Les formulaires d'ouverture d'avant ont été repris ici ; ils restent utilisés sur Discord.
      </p>
      {list.map(s => (
        <div key={s.id} className="space-y-2">
          <button type="button" onClick={() => setOpen(o => (o === s.id ? null : s.id))} aria-expanded={open === s.id} className="w-full flex items-center gap-3 text-left rounded-xl border border-overlay/6 bg-surface-card px-4 py-3 hover:border-overlay/15">
            {s.icon && <span className="text-lg" aria-hidden="true">{s.icon}</span>}
            <span className="min-w-0 flex-1"><span className="block text-sm font-semibold text-ink-1 truncate" translate="no">{s.name}</span><span className="block text-[11px] text-ink-3">{`${s.fields.filter(f => !SILENT.includes(f.type)).length} champ(s)`}{s.category && <span translate="no">{` · ${s.category}`}</span>}{!s.active && <>{' · '}<span>Non proposé</span></>}</span></span>
            <ChevronDown size={15} aria-hidden="true" className={`text-ink-3 transition-transform ${open === s.id ? 'rotate-180' : ''}`} />
          </button>
          {open === s.id && <ServiceForm key={`${s.id}-${key}`} initial={s} ctx={{ ...ctx, forms }} busy={busy} onSave={b => run(() => api.put(`/catalog/${s.id}`, b), 'Service enregistré')}
          onDelete={() => window.confirm(`Supprimer le service « ${s.name} » ?`) && run(() => api.delete(`/catalog/${s.id}`), 'Service supprimé')} />}
        </div>
      ))}
      {adding ? <ServiceForm key={`new-${key}`} initial={NEW} ctx={{ ...ctx, forms }} busy={busy} onSave={b => run(() => api.post('/catalog', b), 'Service créé')} onDelete={() => setAdding(false)} />
        : <button onClick={() => setAdding(true)} className="px-3 py-2 rounded-lg text-xs font-semibold border border-overlay/8 text-ink-2 hover:text-ink-1 inline-flex items-center gap-1.5"><Plus size={13} /> Nouveau service</button>}
    </div>
  );
}

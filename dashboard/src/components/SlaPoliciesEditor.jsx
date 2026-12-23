import React, { useEffect, useState } from 'react';
import { Timer, Loader2, Plus, Trash2, ArrowUp, ArrowDown, Pencil, BellRing } from 'lucide-react';
import api from '../api';
import toast from 'react-hot-toast';
import EscalationLevels from './EscalationLevels';
import { translateText } from '../i18n';
import { ask } from '../utils/ask';

// Paramètres → Horaires → Objectifs SLA (v5.1): time to first response and to resolution, in
// business hours of the ticket's calendar; the most precise objective wins (utils/slaPolicies.js).
// v16.0: the objectives that only depend on the priority are a table; the others stay a list.
const INPUT = 'bg-surface border border-overlay/8 text-ink-1 rounded-lg px-2 py-1.5 text-xs focus:outline-hidden focus:border-primary';
const PRIO = [['low', 'Basse'], ['normal', 'Normale'], ['urgent', 'Urgente']];
const TYPES = [['incident', 'Incident'], ['request', 'Demande']];
const CHANNELS = [['discord', 'Discord'], ['email', 'E-mail'], ['web', 'Web'], ['whatsapp', 'WhatsApp'], ['messenger', 'Messenger'], ['instagram', 'Instagram'], ['telegram', 'Telegram'], ['sms', 'SMS'], ['phone', 'Téléphone']];

function Duration({ value, onChange, label, of = '', hideLabel = false }) {
  const h = value ? Math.floor(value / 60) : '', m = value ? value % 60 : '';
  const set = (hh, mm) => { const total = (parseInt(hh) || 0) * 60 + (parseInt(mm) || 0); onChange(total > 0 ? total : null); };
  return (
    <span className="inline-flex items-center gap-1 text-xs text-ink-3">{!hideLabel && <span>{label}</span>}
      <input type="number" min={0} max={8760} value={h} onChange={e => set(e.target.value, m)} aria-label={of ? `${of} — ${label} : heures` : `${label} : heures`} className={`${INPUT} ${hideLabel ? 'w-14' : 'w-16'}`} /> h
      <input type="number" min={0} max={59} value={m} onChange={e => set(h, e.target.value)} aria-label={of ? `${of} — ${label} : minutes` : `${label} : minutes`} className={`${INPUT} w-14`} /> min
    </span>
  );
}
function Chips({ label, options, value, onChange }) {
  return (
    <div className="flex flex-wrap items-center gap-1" role="group" aria-label={label}>
      <span className="text-[11px] text-ink-4 w-20">{label}</span>
      {options.map(([v, l]) => (
        <button key={v} type="button" aria-pressed={value.includes(v)} onClick={() => onChange(value.includes(v) ? value.filter(x => x !== v) : [...value, v])}
          className={`px-2 py-0.5 rounded-md text-[11px] border ${value.includes(v) ? 'bg-primary/15 text-primary-light border-primary/40' : 'border-overlay/8 text-ink-3 hover:text-ink-1'}`}>{l}</button>
      ))}
      {!value.length && <span className="text-[11px] text-ink-4">tous</span>}
    </div>
  );
}

const EMPTY_C = { priorities: [], types: [], subjects: [], channels: [], organizations: [] };
const ALL = 'all';
// The name an objective gets when the table creates it: saved, so written in the language of the interface
const NAMES = { urgent: 'Priorité urgente', normal: 'Priorité normale', low: 'Priorité basse', [ALL]: 'Toutes priorités' };
// The row of the table an objective belongs to: one priority or none, and no other criterion
const rowOf = p => {
  const c = { ...EMPTY_C, ...p.conditions };
  if (c.types.length || c.subjects.length || c.channels.length || c.organizations.length || c.priorities.length > 1) return null;
  return c.priorities[0] || ALL;
};
const short = min => { const h = Math.floor(min / 60), m = min % 60; return [h ? `${h} h` : '', m ? `${m} min` : ''].filter(Boolean).join(' '); };

// One line per priority, the three delays side by side; saved in one go
const ROWS = [['urgent', 'Urgente'], ['normal', 'Normale'], ['low', 'Basse'], [ALL, 'Toutes les autres']];
const TIMES = [['ttoMinutes', 'Prise en charge'], ['nrtMinutes', 'Prochaine réponse'], ['ttrMinutes', 'Résolution']];
function PriorityTable({ byRow, busy, onSave, onEdit, openId, children }) {
  const start = () => Object.fromEntries(ROWS.map(([k]) => { const p = byRow[k]; return [k, { ttoMinutes: p?.ttoMinutes || null, nrtMinutes: p?.nrtMinutes || null, ttrMinutes: p?.ttrMinutes || null, businessHours: p ? p.businessHours : true }]; }));
  const [v, setV] = useState(start);
  const [was] = useState(start);
  const set = (k, f, x) => setV(o => ({ ...o, [k]: { ...o[k], [f]: x } }));
  const changed = ROWS.map(([k]) => k).filter(k => JSON.stringify(v[k]) !== JSON.stringify(was[k]));
  // An objective needs a first response or a resolution (server rule); an emptied line removes it
  const wrong = changed.filter(k => !v[k].ttoMinutes && !v[k].ttrMinutes && v[k].nrtMinutes);
  return (
    <section className="bg-surface-card border border-overlay/6 rounded-2xl p-4" aria-label="Délais par priorité">
      <div className="@container space-y-2">
      <h3 className="text-sm font-semibold text-ink-1">Délais par priorité</h3>
      <div className="hidden @min-[50rem]:grid grid-cols-[6.5rem_1fr_1fr_1fr_4.5rem_7.5rem] gap-3 text-[11px] font-semibold text-ink-3" aria-hidden="true">
        <span>Priorité</span>{TIMES.map(([f, l]) => <span key={f}>{l}</span>)}<span>Décompte</span><span />
      </div>
      <ul className="divide-y divide-overlay/6">
        {ROWS.map(([k, label]) => {
          const p = byRow[k];
          return (
            <li key={k} className="py-2.5 space-y-2">
              <div className="grid gap-x-3 gap-y-2 @min-[50rem]:grid-cols-[6.5rem_1fr_1fr_1fr_4.5rem_7.5rem] @min-[50rem]:items-center">
                <span className="text-xs font-semibold text-ink-1 flex flex-wrap items-center gap-1.5"><span>{label}</span>{p && !p.active && <span className="text-[11px] font-normal text-ink-3">(inactif)</span>}</span>
                {TIMES.map(([f, l]) => (
                  <div key={f} className="flex flex-wrap items-center justify-between @min-[50rem]:justify-start gap-1">
                    <span className="@min-[50rem]:hidden text-xs text-ink-3" aria-hidden="true">{l}</span>
                    <Duration label={l} of={label} hideLabel value={v[k][f]} onChange={x => set(k, f, x)} />
                  </div>
                ))}
                <label className="flex items-center gap-1.5 text-xs text-ink-2"><input type="checkbox" checked={v[k].businessHours} onChange={e => set(k, 'businessHours', e.target.checked)} className="accent-primary" /><span>Ouvré</span><span className="sr-only">{label}</span></label>
                {p ? (
                  <button type="button" onClick={() => onEdit(openId === p.id ? null : p.id)} aria-expanded={openId === p.id} className="justify-self-start inline-flex items-center gap-1 text-xs text-ink-2 hover:text-ink-1 underline underline-offset-2">
                    <span>Escalade</span><span>{(p.escalations || []).length}</span><span className="sr-only">{label}</span>
                  </button>
                ) : <span className="text-[11px] text-ink-3">{k === ALL ? 'Aucun objectif' : 'Comme les autres'}</span>}
              </div>
              {p && openId === p.id && children(p)}
            </li>
          );
        })}
      </ul>
      {wrong.length > 0 && <p role="alert" className="text-xs text-red-400">Donne aussi un délai de prise en charge ou de résolution : la prochaine réponse ne suffit pas seule.</p>}
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" disabled={busy || !changed.length || wrong.length > 0} onClick={() => onSave(changed.map(k => [k, v[k]]))} className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-primary text-white disabled:opacity-50">Enregistrer le tableau</button>
        {changed.length > 0 && <button type="button" onClick={() => setV(was)} className="px-3 py-1.5 rounded-lg text-xs border border-overlay/8 text-ink-3 hover:text-ink-1">Annuler</button>}
        <p className="text-[11px] text-ink-3">Une ligne vide suit « Toutes les autres ». Ouvré : le temps ne compte que pendant les heures d'ouverture.</p>
      </div>
      </div>
    </section>
  );
}

// An objective with criteria, read at a glance
function PolicyLine({ p, orgs, onEdit, onMove }) {
  const c = { ...EMPTY_C, ...p.conditions };
  const names = (options, ids) => ids.map(x => options.find(o => o[0] === x)?.[1] || x);
  const parts = [['Priorités', names(PRIO, c.priorities)], ['Types', names(TYPES, c.types)], ['Canaux', names(CHANNELS, c.channels)]].filter(x => x[1].length);
  const own = [['Organisations', c.organizations.map(id => orgs.find(o => o.id === id)?.name || `#${id}`)], ['Sujets', c.subjects]].filter(x => x[1].length);
  return (
    <div className="flex flex-wrap items-start gap-3">
      <div className="min-w-0 flex-1 space-y-1.5">
        <p className="text-sm font-semibold text-ink-1 flex flex-wrap items-center gap-2"><span translate="no">{p.name}</span>{!p.active && <span className="text-[11px] font-normal text-ink-3">(inactif)</span>}</p>
        <p className="flex flex-wrap gap-1.5 text-[11px] text-ink-2">
          {parts.map(([l, vs]) => <span key={l} className="rounded-md bg-overlay/6 px-1.5 py-0.5"><span>{l}</span>{' : '}{vs.map((x, i) => <React.Fragment key={x}>{i > 0 && ', '}<span>{x}</span></React.Fragment>)}</span>)}
          {own.map(([l, vs]) => <span key={l} className="rounded-md bg-overlay/6 px-1.5 py-0.5"><span>{l}</span>{' : '}<span translate="no">{vs.join(', ')}</span></span>)}
        </p>
        <p className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-3">
          {TIMES.filter(([f]) => p[f]).map(([f, l]) => <span key={f}><span>{l}</span>{' '}<strong className="text-ink-1 font-semibold">{short(p[f])}</strong></span>)}
          <span>{p.businessHours ? 'En heures ouvrées' : 'En continu'}</span>
          {(p.escalations || []).length > 0 && <span className="inline-flex items-center gap-1"><BellRing size={12} aria-hidden="true" /><span>Escalade</span><span>{p.escalations.length}</span></span>}
        </p>
      </div>
      <div className="flex items-center gap-1">
        {onMove && <><button type="button" onClick={() => onMove(-1)} aria-label="Monter" className="tap p-1.5 text-ink-3 hover:text-ink-1"><ArrowUp size={13} /></button><button type="button" onClick={() => onMove(1)} aria-label="Descendre" className="tap p-1.5 text-ink-3 hover:text-ink-1"><ArrowDown size={13} /></button></>}
        <button type="button" onClick={onEdit} className="px-2.5 py-1.5 rounded-lg text-xs border border-overlay/8 text-ink-2 hover:text-ink-1 inline-flex items-center gap-1.5"><Pencil size={12} aria-hidden="true" /><span>Modifier</span><span className="sr-only" translate="no">{p.name}</span></button>
      </div>
    </div>
  );
}

function PolicyForm({ initial, subjects, teams, staff, orgs = [], onSave, onDelete, onClose, busy }) {
  const [p, setP] = useState(() => ({ ...initial, conditions: { ...EMPTY_C, ...initial.conditions } }));
  const set = (k, v) => setP(x => ({ ...x, [k]: v }));
  const setC = (k, v) => setP(x => ({ ...x, conditions: { ...x.conditions, [k]: v } }));
  return (
    <div className="bg-surface-card border border-overlay/6 rounded-2xl p-4 space-y-2.5">
      <div className="flex flex-wrap items-center gap-2">
        <input value={p.name} onChange={e => set('name', e.target.value)} maxLength={60} placeholder="Clients urgents" aria-label="Nom de l'objectif" className={`${INPUT} flex-1 min-w-40`} />
        <label className="flex items-center gap-1.5 text-xs text-ink-2"><input type="checkbox" checked={p.active} onChange={e => set('active', e.target.checked)} className="accent-primary" />Actif</label>
      </div>
      <div className="flex flex-wrap gap-4">
        <Duration label="Prise en charge" value={p.ttoMinutes} onChange={v => set('ttoMinutes', v)} />
        <Duration label="Résolution" value={p.ttrMinutes} onChange={v => set('ttrMinutes', v)} />
        <Duration label="Prochaine réponse" value={p.nrtMinutes} onChange={v => set('nrtMinutes', v)} />
      </div>
      <label className="flex items-center gap-1.5 text-xs text-ink-2"><input type="checkbox" checked={p.businessHours} onChange={e => set('businessHours', e.target.checked)} className="accent-primary" />En heures ouvrées (calendrier de l'équipe du ticket, sinon de l'espace)</label>
      <Chips label="Priorités" options={PRIO} value={p.conditions.priorities} onChange={v => setC('priorities', v)} />
      <Chips label="Types" options={TYPES} value={p.conditions.types} onChange={v => setC('types', v)} />
      <Chips label="Canaux" options={CHANNELS} value={p.conditions.channels} onChange={v => setC('channels', v)} />
      {orgs.length > 0 && <Chips label="Organisations" options={orgs.map(o => [o.id, o.name])} value={p.conditions.organizations || []} onChange={v => setC('organizations', v)} />}
      {subjects.length > 0 && <Chips label="Sujets" options={subjects.filter(s => !s.includes(' › ')).map(s => [s, s])} value={p.conditions.subjects} onChange={v => setC('subjects', v)} />}
      <EscalationLevels value={p.escalations || []} onChange={v => set('escalations', v)} objectives={['tto', 'nrt', 'ttr']} teams={teams} staff={staff} />
      <div className="flex gap-2">
        <button onClick={() => onSave(p)} disabled={busy || !p.name.trim() || !(p.ttoMinutes || p.ttrMinutes)} className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-primary text-white disabled:opacity-50 inline-flex items-center gap-1.5">
          {busy && <Loader2 size={12} className="animate-spin" />}{initial.id ? 'Enregistrer' : 'Créer l\'objectif'}
        </button>
        {onClose && <button type="button" onClick={onClose} className="px-3 py-1.5 rounded-lg text-xs border border-overlay/8 text-ink-3 hover:text-ink-1">Fermer</button>}
        {onDelete && <button onClick={onDelete} disabled={busy} className="px-3 py-1.5 rounded-lg text-xs text-ink-3 hover:text-red-400 border border-overlay/8 inline-flex items-center gap-1.5"><Trash2 size={12} /> Supprimer</button>}
      </div>
    </div>
  );
}

const NEW = { name: '', ttoMinutes: 240, ttrMinutes: 1440, nrtMinutes: null, businessHours: true, active: true, conditions: { priorities: [], types: [], subjects: [], channels: [], organizations: [] }, escalations: [] };

export default function SlaPoliciesEditor() {
  const [list, setList] = useState(null);
  const [subjects, setSubjects] = useState([]);
  const [teams, setTeams] = useState([]);
  const [staff, setStaff] = useState([]);
  const [orgs, setOrgs] = useState([]);
  const [busy, setBusy] = useState(false);
  const [adding, setAdding] = useState(false);
  const [openId, setOpenId] = useState(null);
  const [key, setKey] = useState(0);
  useEffect(() => {
    api.get('/sla-policies').then(r => setList(r.data.policies)).catch(() => setList(false));
    api.get('/teams/options').then(r => setSubjects(r.data?.subjects || [])).catch(() => {});
    api.get('/teams').then(r => setTeams(r.data || [])).catch(() => {});
    api.get('/tickets/staff').then(r => setStaff(r.data || [])).catch(() => {});
    api.get('/organizations').then(r => setOrgs(Array.isArray(r.data) ? r.data : [])).catch(() => {});
  }, []);
  if (list === null) return <Loader2 size={16} className="animate-spin text-ink-4" />;
  if (list === false) return <p className="text-xs text-ink-4">Indisponible.</p>;
  const run = async (fn, ok) => {
    setBusy(true);
    try { const r = await fn(); setList(r.data.policies); toast.success(ok); setAdding(false); setOpenId(null); setKey(k => k + 1); } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
    setBusy(false);
  };
  const body = p => ({ name: p.name, ttoMinutes: p.ttoMinutes, ttrMinutes: p.ttrMinutes, nrtMinutes: p.nrtMinutes ?? null, businessHours: p.businessHours, active: p.active, conditions: p.conditions, escalations: p.escalations || [] });
  // The table takes the first objective of each line, active ones first; anything else is in the list
  const byRow = {};
  for (const p of [...list].sort((a, b) => Number(b.active) - Number(a.active))) { const k = rowOf(p); if (k && !byRow[k]) byRow[k] = p; }
  const inTable = new Set(Object.values(byRow).map(p => p.id));
  const others = list.filter(p => !inTable.has(p.id));
  const move = (p, d) => {
    const ids = list.map(x => x.id), next = others[others.indexOf(p) + d];
    if (!next) return;
    const i = ids.indexOf(p.id), j = ids.indexOf(next.id);
    [ids[i], ids[j]] = [ids[j], ids[i]];
    run(() => api.put('/sla-policies/order', { ids }), 'Ordre enregistré');
  };
  const saveTable = async rows => {
    const gone = rows.filter(([k, v]) => byRow[k] && !v.ttoMinutes && !v.ttrMinutes).map(([k]) => byRow[k]);
    if (gone.length && !await ask(`Supprimer l'objectif « ${gone.map(p => p.name).join(', ')} » ?`)) return;
    await run(async () => {
      let r = { data: { policies: list } };
      for (const [k, v] of rows) {
        const p = byRow[k], empty = !v.ttoMinutes && !v.ttrMinutes;
        if (p) r = empty ? await api.delete(`/sla-policies/${p.id}`) : await api.put(`/sla-policies/${p.id}`, body({ ...p, ...v }));
        else if (!empty) r = await api.post('/sla-policies', body({ ...NEW, ...v, name: translateText(NAMES[k]), conditions: { ...EMPTY_C, priorities: k === ALL ? [] : [k] } }));
      }
      return r;
    }, 'Tableau enregistré');
  };
  const editor = p => (
    <PolicyForm key={`${p.id}-${key}`} initial={p} subjects={subjects} teams={teams} staff={staff} orgs={orgs} busy={busy} onClose={() => setOpenId(null)}
      onSave={v => run(() => api.put(`/sla-policies/${p.id}`, body(v)), 'Objectif enregistré')}
      onDelete={async () => await ask(`Supprimer l'objectif « ${p.name} » ?`) && run(() => api.delete(`/sla-policies/${p.id}`), 'Objectif supprimé')} />
  );
  return (
    <div className="space-y-4 max-w-4xl">
      <p className="text-sm text-ink-3 flex items-start gap-2"><Timer size={16} className="shrink-0 mt-0.5 text-primary-light" aria-hidden="true" />
        <span>Le temps que tu te donnes pour répondre et pour résoudre. La résolution est en pause quand le ticket attend le demandeur. Le délai de chaque statut (Statuts et workflow) reste à part.</span>
      </p>
      <p className="text-xs text-ink-3">Prochaine réponse (facultative) : une fois la première réponse donnée, le délai pour répondre à chaque nouveau message du demandeur, compté depuis son plus ancien message sans réponse.</p>
      <PriorityTable key={`t-${key}`} byRow={byRow} busy={busy} onSave={saveTable} openId={openId} onEdit={setOpenId}>{editor}</PriorityTable>
      <section className="space-y-2" aria-label="Objectifs à critères">
        <h3 className="text-sm font-semibold text-ink-1">Objectifs à critères</h3>
        <p className="text-xs text-ink-3">Pour un type, un canal, un sujet ou une organisation. Le plus précis l'emporte sur le tableau, puis le premier de la liste.</p>
        {others.length > 0 && (
          <ul className="space-y-2">
            {others.map(p => <li key={p.id} className={openId === p.id ? '' : 'bg-surface-card border border-overlay/6 rounded-2xl p-4'}>{openId === p.id ? editor(p) : <PolicyLine p={p} orgs={orgs} onEdit={() => setOpenId(p.id)} onMove={others.length > 1 ? d => move(p, d) : null} />}</li>)}
          </ul>
        )}
        {adding ? <PolicyForm key={`new-${key}`} initial={NEW} subjects={subjects} teams={teams} staff={staff} orgs={orgs} busy={busy} onSave={v => run(() => api.post('/sla-policies', body(v)), 'Objectif créé')} onClose={() => setAdding(false)} />
          : <button onClick={() => setAdding(true)} className="px-3 py-2 rounded-lg text-xs font-semibold border border-overlay/8 text-ink-2 hover:text-ink-1 inline-flex items-center gap-1.5"><Plus size={13} /> Nouvel objectif SLA</button>}
      </section>
    </div>
  );
}

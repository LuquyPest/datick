import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Plus, Trash2, Loader2, AlertTriangle, History, FlaskConical } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../api';
import { fmtDate } from '../../utils/format';
import { useSearchParams } from 'react-router-dom';
import { useAuth } from '../../App';
import useLeaveGuard from '../../hooks/useLeaveGuard';
import { setStagesCache } from '../../hooks/useStages';
import StatusPanel, { EMPTY_STATUS, KINDS, StatusName, escalationsOf, valuesOf } from '../../components/workflow/StatusPanel';
import { ask } from '../../utils/ask';
import ObjectPicker, { searchTickets } from '../../components/ObjectPicker';

// Workflow of the space (v12, ROADMAP 2.1 and 2.2): the status changes allowed, and their conditions.
// Off: every change is allowed (as before). Automatic moves (rules, snooze, approvals) are never held.
// 2.2: a diagram (click a status, then another, to add a transition), scope of a transition (types,
// subjects, services, teams, organisations), draft kept on the server, versions, simulation on a ticket.
// v16.4: the transition picked, on the diagram or in the list, is changed in a panel beside them; the
// ticket of a simulation is found by its number, its subject or its requester.
// v18.4: the statuses are here too (they were in « Statuts et délais »): the status picked opens beside
// the list, with its time limit, its escalations and its transitions (components/workflow/StatusPanel.jsx).
const PERM_LABELS = {
  view_tickets: 'Voir les tickets', claim_ticket: 'Prendre en charge', reply_ticket: 'Répondre', create_ticket: 'Créer des tickets',
  close_ticket: 'Fermer', manage_participants: 'Gérer les participants', view_transcripts: 'Voir les transcripts', manage_users: 'Gérer les membres',
  manage_grades: 'Gérer les grades', manage_settings: 'Paramètres', view_audit: 'Voir le journal', manage_rules: 'Gérer les règles', manage_costs: 'Gérer les coûts', approve_kb: 'Valider les articles',
};
const TYPE_LABELS = { incident: 'Incident', request: 'Demande' };
const field = 'bg-surface border border-overlay/8 text-ink-1 rounded-lg px-2 py-1.5 text-xs focus:outline-hidden focus:border-primary/50';
const btn = 'px-3 py-1.5 rounded-lg text-xs font-semibold border border-overlay/8 text-ink-2 hover:text-ink-1 inline-flex items-center gap-1.5 disabled:opacity-50';
const EMPTY_SCOPE = { types: [], subjects: [], services: [], teams: [], orgs: [] };
const scopeCount = sc => Object.values(sc || {}).filter(l => Array.isArray(l) && l.length).length;
const fmt = d => (d ? fmtDate(d) : '');

// Statuses on a circle, « any status » in the middle; an arrow per transition
function Diagram({ stages, rows, label, onAdd, onPick, onStatus, picked }) {
  const [from, setFrom] = useState(null);
  const W = 520, H = 320, cx = W / 2, cy = H / 2, R = Math.min(W, H) / 2 - 46;
  const pos = useMemo(() => {
    const p = { '*': { x: cx, y: cy } };
    stages.forEach((s, i) => {
      const a = -Math.PI / 2 + (2 * Math.PI * i) / Math.max(stages.length, 1);
      p[s.key] = { x: cx + R * Math.cos(a) * 1.35, y: cy + R * Math.sin(a) };
    });
    return p;
  }, [stages, cx, cy, R]);
  const click = key => {
    if (from === null) { setFrom(key); if (key !== '*') onStatus(key); return; }
    if (key !== from && key !== '*') onAdd(from, key);
    setFrom(null);
  };
  const nodes = [{ key: '*', label: label('*') }, ...stages.map(s => ({ key: s.key, label: s.label }))];
  return (
    <div className="bg-surface-card border border-overlay/6 rounded-xl p-3">
      <p className="text-xs text-ink-3 mb-2" role="status">
        {from === null ? 'Clique un statut pour ouvrir sa fiche, puis un autre pour ajouter une transition.' : `Depuis « ${label(from)} » : clique le statut d'arrivée (ou le même pour annuler).`}
      </p>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto" role="group" aria-label="Schéma du workflow">
        <defs>
          <marker id="wf-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
            <path d="M 0 0 L 10 5 L 0 10 z" className="fill-ink-3" />
          </marker>
        </defs>
        {rows.map((r, i) => {
          const a = pos[r.from], b = pos[r.to];
          if (!a || !b) return null;
          const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy) || 1;
          // A little bend, so A → B and B → A do not overlap
          const mx = (a.x + b.x) / 2 - (dy / len) * 18, my = (a.y + b.y) / 2 + (dx / len) * 18;
          const ex = b.x - (dx / len) * 34, ey = b.y - (dy / len) * 16;
          return (
            <path key={r.key} d={`M ${a.x} ${a.y} Q ${mx} ${my} ${ex} ${ey}`} fill="none" markerEnd="url(#wf-arrow)"
              className={`cursor-pointer ${picked === r.key ? 'stroke-primary' : 'stroke-ink-3'}`} strokeWidth={picked === r.key ? 2.5 : 1.5}
              strokeDasharray={scopeCount(r.scope) ? '5 3' : undefined} onClick={() => onPick(r.key)}>
              <title>{`Transition ${i + 1} : ${label(r.from)} → ${label(r.to)}`}</title>
            </path>
          );
        })}
        {nodes.map(n => {
          const p = pos[n.key];
          const on = from === n.key;
          return (
            <g key={n.key} role="button" tabIndex={0} aria-pressed={on} aria-label={n.key === '*' ? label('*') : `Statut ${n.label}`}
              onClick={() => click(n.key)} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); click(n.key); } }}
              className="cursor-pointer focus:outline-hidden">
              <rect x={p.x - 58} y={p.y - 14} width={116} height={28} rx={14}
                className={on ? 'fill-primary stroke-primary' : n.key === '*' ? 'fill-surface stroke-overlay/20' : 'fill-surface-card stroke-overlay/20'} strokeWidth={1.5}
                strokeDasharray={n.key === '*' ? '4 3' : undefined} />
              {/* a long name is squeezed to fit, not cut: the visible text stays part of the button's name (WCAG 2.5.3) */}
              <text x={p.x} y={p.y + 4} textAnchor="middle" className={on ? 'fill-white text-[11px] font-semibold' : 'fill-ink-1 text-[11px]'}
                {...(n.label.length > 16 ? { textLength: 104, lengthAdjust: 'spacingAndGlyphs' } : {})}>
                {n.label}
              </text>
            </g>
          );
        })}
      </svg>
      <p className="text-xs text-ink-3 mt-1">Une flèche en pointillés est rattachée à certains tickets. Clique une flèche, ou une ligne de la liste, pour régler la transition.</p>
    </div>
  );
}

function Checks({ title, items, value, onChange }) {
  if (!items.length) return null;
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-2">
      <span className="text-ink-3">{title}</span>
      {items.map(it => (
        <label key={it.value} className="flex items-center gap-1">
          <input type="checkbox" className="accent-primary" checked={value.includes(it.value)}
            onChange={e => onChange(e.target.checked ? [...value, it.value] : value.filter(x => x !== it.value))} />
          <span translate={it.raw ? 'no' : undefined}>{it.label}</span>
        </label>
      ))}
    </div>
  );
}

export default function Workflow() {
  const { user } = useAuth();
  const founder = user?.role === 'fondateur', discord = user?.discord !== false;
  const [params] = useSearchParams();
  const [data, setData] = useState(null);
  const [start, setStart] = useState(null);
  const [edits, setEdits] = useState({}); // statuses changed and not saved, by key (« new »: the one added)
  const [rules, setRules] = useState(null);
  const [categories, setCategories] = useState([]);
  const [enabled, setEnabled] = useState(false);
  const [all, setRows] = useState([]);
  const [busy, setBusy] = useState(false);
  const [picked, setPicked] = useState(() => (params.get('statut') ? `s:${params.get('statut')}` : null)); // a transition, or « s:<status> »
  const [versions, setVersions] = useState(null);
  const panel = useRef(null);
  const [sim, setSim] = useState({ ticket: null, as: 'me', result: null, busy: false });

  const load = (d, { fromDraft = true } = {}) => {
    setData(d);
    const src = fromDraft && d.draft ? d.draft : d;
    setEnabled(!!src.enabled);
    const list = (Array.isArray(src.transitions) ? src.transitions : []).map((t, i) => ({ ...t, scope: { ...EMPTY_SCOPE, ...(t.scope || {}) }, key: `${Date.now()}-${i}` }));
    setRows(list);
    setStart({ enabled: !!src.enabled, rows: list });
    setPicked(p => (p?.startsWith('s:') ? p : null));
  };
  const stages = Array.isArray(data?.stages) ? data.stages : [];
  // A transition of a status since deleted leads nowhere: it goes with it
  const known = k => stages.some(s => s.key === k);
  const alive = l => l.filter(t => (t.from === '*' || known(t.from)) && known(t.to));
  const rows = alive(all);
  const strip = l => l.map(({ key, ...t }) => t);
  const moved = !!start && (enabled !== start.enabled || JSON.stringify(strip(rows)) !== JSON.stringify(strip(alive(start.rows))));
  const differs = key => { const e = edits[key]; return !!e && JSON.stringify(e) !== JSON.stringify(key === 'new' ? EMPTY_STATUS : valuesOf(stages.find(s => s.key === key) || EMPTY_STATUS)); };
  useLeaveGuard(moved || Object.keys(edits).some(k => (k === 'new' || known(k)) && differs(k)));
  useEffect(() => {
    api.get('/workflow').then(r => load(r.data)).catch(err => { toast.error(err.response?.data?.error || 'Erreur chargement'); setData(false); });
  }, []);
  // What only a founder sees and changes: the rules held to a status, the Discord category of a status
  useEffect(() => {
    if (!founder) return;
    api.get('/rules').then(r => setRules(Array.isArray(r.data?.rules) ? r.data.rules : [])).catch(() => {});
    if (discord) api.get('/discord/categories').then(r => setCategories(Array.isArray(r.data) ? r.data : [])).catch(() => {});
  }, [founder, discord]);

  // Opened on one status by its address: its details come first, under the list on a phone
  const ready = !!data, asked = params.get('statut');
  useEffect(() => { if (ready && asked) { panel.current?.scrollIntoView({ block: 'nearest' }); panel.current?.focus({ preventScroll: true }); } }, [ready, asked]);

  if (data === null) return <div className="p-6"><Loader2 size={16} className="animate-spin text-ink-4" aria-label="Chargement" /></div>;
  if (data === false) return <p className="p-6 text-sm text-ink-3">Indisponible.</p>;
  const fields = Array.isArray(data.fields) ? data.fields : [];
  const perms = Array.isArray(data.permissions) ? data.permissions : [];
  const scopes = data.scopes || { types: [], subjects: [], services: [], teams: [], orgs: [] };
  const grades = Array.isArray(data.grades) ? data.grades : [];
  const draft = data.draft || null;
  const label = k => (k === '*' ? 'N\'importe quel statut' : stages.find(s => s.key === k)?.label || k);
  const set = (key, patch) => setRows(l => l.map(r => (r.key === key ? { ...r, ...patch } : r)));
  const setScope = (key, k, v) => setRows(l => l.map(r => (r.key === key ? { ...r, scope: { ...r.scope, [k]: v } } : r)));
  const current = rows.find(r => r.key === picked) || null;
  // Below the diagram on a phone: the panel comes to the person who picked
  const show = () => requestAnimationFrame(() => { panel.current?.scrollIntoView({ block: 'nearest' }); panel.current?.focus({ preventScroll: true }); });
  const pick = key => { setPicked(key); show(); };
  const statusKey = picked?.startsWith('s:') ? picked.slice(2) : null;
  const status = stages.find(s => s.key === statusKey) || null;
  const custom = stages.filter(s => !s.builtin);
  const drop = key => setEdits(e => { const x = { ...e }; delete x[key]; return x; });
  // A status is saved at once, apart from the transitions; fn answers with the list of statuses
  const change = async (fn, ok) => {
    setBusy(true);
    try { const { data: list } = await fn(); if (Array.isArray(list)) { setStagesCache(list); setData(d => ({ ...d, stages: list })); } toast.success(ok); return list; }
    catch (err) {
      toast.error(err.response?.data?.error || 'Erreur');
      // Changed by someone else meanwhile: the page shows the statuses as they are now
      if (err.response?.status === 409) await api.get('/stages').then(r => { setStagesCache(r.data); setData(d => ({ ...d, stages: r.data })); }).catch(() => {});
      return null;
    }
    finally { setBusy(false); }
  };
  const HOURS = { open: 'slaOpenHours', waiting: 'slaWaitingHours', in_progress: 'slaInProgressHours' };
  const saveStatus = async () => {
    const v = edits[statusKey] || (status ? valuesOf(status) : EMPTY_STATUS);
    if (!status) {
      const list = await change(() => api.post('/stages', v), 'Statut ajouté');
      if (!list) return;
      drop('new'); const added = list.find(s => !known(s.key)); if (added) pick(`s:${added.key}`);
      return;
    }
    const saved = await change(() => (status.builtin ? api.patch('/config', { [HOURS[status.key]]: v.slaHours, expected: { [HOURS[status.key]]: status.slaHours ?? null } }).then(() => api.get('/stages')) : api.put(`/stages/${status.id}`, v)), 'Statut enregistré');
    if (saved) drop(status.key);
  };
  const removeStatus = async () => {
    if (!await ask(`Supprimer le statut « ${status.label} » ? Ses tickets reviennent en « ${KINDS.find(k => k[0] === status.kind)[1]} ».`)) return;
    if (await change(() => api.delete(`/stages/${status.id}`), 'Statut supprimé')) { setPicked(null); show(); }
  };
  const moveStatus = async d => {
    const ids = custom.map(s => s.id), i = ids.indexOf(status.id);
    [ids[i], ids[i + d]] = [ids[i + d], ids[i]];
    if (await change(() => api.put('/stages/order', { ids }), 'Ordre enregistré')) show();
  };
  const addRow = (from = 'open', to = null) => {
    const key = `${Date.now()}-n`;
    setRows(l => [...l, { key, from, to: to || stages.find(s => s.key !== from)?.key || 'open', permission: null, requireAssignee: false, requiredFields: [], scope: { ...EMPTY_SCOPE } }]);
    pick(key);
  };
  const body = () => ({ enabled, transitions: strip(rows) });
  const run = async (fn, ok) => {
    setBusy(true);
    try { const { data: d } = await fn(); if (d) load(d); if (ok) toast.success(ok); }
    catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
    finally { setBusy(false); }
  };
  const publish = () => run(() => api.put('/workflow', body()), 'Workflow enregistré').then(() => { if (versions) loadVersions(); });
  const saveDraft = () => run(() => api.put('/workflow/draft', body()), 'Brouillon enregistré');
  const dropDraft = () => run(() => api.delete('/workflow/draft').then(r => { load(r.data, { fromDraft: false }); return { data: null }; }), 'Brouillon abandonné');
  const loadVersions = () => api.get('/workflow/versions').then(r => setVersions(Array.isArray(r.data) ? r.data : [])).catch(err => toast.error(err.response?.data?.error || 'Erreur'));
  const restore = id => run(() => api.post(`/workflow/versions/${id}/restore`), 'Version chargée dans le brouillon');
  const simulate = async () => {
    setSim(s => ({ ...s, busy: true, result: null }));
    try {
      const { data: d } = await api.post('/workflow/simulate', { ...body(), ticketId: sim.ticket.id, as: sim.as });
      setSim(s => ({ ...s, busy: false, result: d }));
    } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); setSim(s => ({ ...s, busy: false })); }
  };
  const unreachable = draft ? (draft.unreachable || []) : (Array.isArray(data.unreachable) ? data.unreachable : []);
  const scopeItems = {
    types: scopes.types.map(v => ({ value: v, label: TYPE_LABELS[v] || v })),
    subjects: scopes.subjects.map(v => ({ value: v, label: v, raw: true })),
    services: scopes.services.map(s => ({ value: s.id, label: s.name, raw: true })),
    teams: scopes.teams.map(t => ({ value: t.id, label: t.name, raw: true })),
    orgs: scopes.orgs.map(o => ({ value: o.id, label: o.name, raw: true })),
  };
  const SCOPE_TITLES = { types: 'Types :', subjects: 'Sujets :', services: 'Services :', teams: 'Équipes :', orgs: 'Organisations :' };

  return (
    <div className="p-4 sm:p-6 space-y-4 max-w-6xl">
      <div>
        <h1 className="text-xl font-bold text-ink-1">Statuts et workflow</h1>
      </div>

      {draft && (
        <div role="status" className="flex flex-wrap items-center gap-2 text-xs text-ink-2 border border-primary/30 rounded-lg px-3 py-2">
          <span>{draft.by ? `Brouillon du ${fmt(draft.updatedAt)} par ${draft.by}` : `Brouillon du ${fmt(draft.updatedAt)}`}</span>
          {draft.fromVersion && <span>{`(d'après la version ${draft.fromVersion})`}</span>}
          <span className="text-ink-3">Il n'est pas appliqué tant qu'il n'est pas publié.</span>
          <button type="button" onClick={dropDraft} disabled={busy} className={`${btn} ml-auto`}>Abandonner le brouillon</button>
        </div>
      )}

      <label className="flex items-center gap-2 text-sm text-ink-1">
        <input type="checkbox" checked={enabled} onChange={e => setEnabled(e.target.checked)} className="accent-primary" />
        Appliquer le workflow
      </label>
      <p className="text-xs text-ink-3 max-w-4xl">Désactivé, tout changement est permis. Activé, un ticket ne passe d'un statut à un autre que par une transition déclarée ici, faite par le staff, une macro, la commande /moveticket ou l'API. Les règles automatiques, la mise en attente et les validations ne sont jamais bloquées.</p>
      {enabled && unreachable.length > 0 && (
        <p role="status" className="flex items-start gap-2 text-xs text-amber-300 border border-amber-400/30 rounded-lg px-3 py-2">
          <AlertTriangle size={14} aria-hidden="true" className="shrink-0 mt-0.5" />
          <span>{`Statuts inaccessibles depuis « Ouvert » : ${unreachable.map(label).join(', ')}`}</span>
        </p>
      )}

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_22rem] items-start">
        <div className="space-y-3 min-w-0">
          <section aria-labelledby="wf-statuts" className="rounded-xl border border-overlay/6 bg-surface-card overflow-hidden">
            <div className="flex flex-wrap items-center gap-2 px-3 py-2 border-b border-overlay/6">
              <h2 id="wf-statuts" className="text-sm font-semibold text-ink-1 flex-1">Statuts</h2>
              {founder && <button type="button" onClick={() => pick('s:new')} className={btn}><Plus size={13} aria-hidden="true" /> Ajouter un statut</button>}
            </div>
            <ul aria-label="Statuts" className="divide-y divide-overlay/5">
              {stages.map(s => {
                const n = rows.filter(r => r.to !== s.key && (r.from === s.key || r.from === '*')).length, up = rules ? escalationsOf(rules, s.key).length : 0;
                return (
                  <li key={s.key}>
                    <button type="button" onClick={() => pick(`s:${s.key}`)} aria-pressed={statusKey === s.key} className={`w-full text-left px-3 py-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-3 ${statusKey === s.key ? 'bg-primary/10' : 'hover:bg-overlay/3'}`}>
                      <span className="sm:w-44"><StatusName s={s} /></span>
                      <span className="sm:w-24">{s.slaHours ? `Délai ${s.slaHours} h` : 'Sans délai'}</span>
                      {rules && <span className="sm:w-28">{up ? `${up} escalade(s)` : 'Sans escalade'}</span>}
                      <span>{enabled ? `${n} transition(s)` : 'Tout changement permis'}</span>
                      {!s.builtin && <span>{`Vu comme « ${KINDS.find(k => k[0] === s.kind)?.[1]} »`}</span>}
                      {differs(s.key) && <span className="text-amber-300">À enregistrer</span>}
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
          <Diagram stages={stages} rows={rows} label={label} picked={picked} onAdd={(f, t) => addRow(f, t)} onPick={pick} onStatus={k => setPicked(`s:${k}`)} />
          {rows.length === 0 ? <p className="text-sm text-ink-3">Aucune transition.</p> : (
            <ol aria-label="Transitions" className="rounded-xl border border-overlay/6 bg-surface-card divide-y divide-overlay/5 overflow-hidden">
              {rows.map((r, idx) => (
                <li key={r.key}>
                  <button type="button" onClick={() => pick(r.key)} aria-pressed={picked === r.key} className={`w-full text-left px-3 py-2 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs ${picked === r.key ? 'bg-primary/10' : 'hover:bg-overlay/3'}`}>
                    <span className="text-ink-3 tabular-nums">{`#${idx + 1}`}</span>
                    <span className="font-medium text-ink-1">{label(r.from)}</span><span className="text-ink-3" aria-hidden="true">→</span><span className="sr-only">vers</span><span className="font-medium text-ink-1">{label(r.to)}</span>
                    <span className="text-ink-3">{[r.permission && (PERM_LABELS[r.permission] || r.permission), r.requireAssignee && 'Quelqu\'un d\'assigné', (r.requiredFields || []).length > 0 && `${r.requiredFields.length} champ(s) à remplir`, scopeCount(r.scope) > 0 && 'Certains tickets'].filter(Boolean).map((x, i) => <React.Fragment key={x}>{i > 0 && ' · '}<span>{x}</span></React.Fragment>)}</span>
                  </button>
                </li>
              ))}
            </ol>
          )}
        </div>
        <section ref={panel} tabIndex={-1} aria-label={statusKey ? 'Fiche du statut' : 'Réglage de la transition'} className="scroll-mt-40 rounded-xl border border-overlay/6 bg-surface-card p-3 space-y-3 xl:sticky xl:top-4 focus:outline-hidden">
          {status || (statusKey === 'new' && founder) ? (
            <StatusPanel status={status} value={edits[statusKey] || (status ? valuesOf(status) : EMPTY_STATUS)} changed={differs(statusKey)} onChange={v => setEdits(e => ({ ...e, [statusKey]: v }))}
              editable={founder} discord={discord} categories={categories} busy={busy} onSave={saveStatus} onRemove={removeStatus} onMove={moveStatus} first={custom[0]?.key === statusKey} last={custom[custom.length - 1]?.key === statusKey}
              rules={rules} rows={rows} nameOf={label} enabled={enabled} onOpen={pick} onAdd={k => addRow(k)} />
          ) : !current ? <p className="text-sm text-ink-3">Choisis un statut ou une transition pour voir ses réglages et les changer.</p> : (
            <>
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-semibold text-ink-1 flex-1">{`Transition #${rows.indexOf(current) + 1}`}</h2>
                <button type="button" onClick={() => { setRows(l => l.filter(x => x.key !== current.key)); setPicked(null); }} className={`${btn} hover:text-red-400`}><Trash2 size={12} aria-hidden="true" /> Retirer</button>
              </div>
              <label className="block space-y-1 text-xs text-ink-3"><span className="block">Depuis</span>
                <select value={current.from} onChange={e => set(current.key, { from: e.target.value })} className={`${field} w-full`}>
                  <option value="*">N'importe quel statut</option>
                  {stages.map(s => <option key={s.key} value={s.key}>{s.label}</option>)}
                </select>
              </label>
              <label className="block space-y-1 text-xs text-ink-3"><span className="block">Vers</span>
                <select value={current.to} onChange={e => set(current.key, { to: e.target.value })} className={`${field} w-full`}>{stages.map(s => <option key={s.key} value={s.key}>{s.label}</option>)}</select>
              </label>
              <label className="block space-y-1 text-xs text-ink-3"><span className="block">Permission demandée</span>
                <select value={current.permission || ''} onChange={e => set(current.key, { permission: e.target.value || null })} className={`${field} w-full`}>
                  <option value="">Aucune permission en plus</option>
                  {perms.map(p => <option key={p} value={p}>{PERM_LABELS[p] || p}</option>)}
                </select>
              </label>
              <label className="flex items-center gap-1.5 text-xs text-ink-2">
                <input type="checkbox" checked={!!current.requireAssignee} onChange={e => set(current.key, { requireAssignee: e.target.checked })} className="accent-primary" />
                Quelqu'un d'assigné
              </label>
              {fields.length > 0 && (
                <div className="space-y-1">
                  <Checks title="Champs à remplir :" items={fields.map(f => ({ value: f.id, label: f.label, raw: true }))} value={current.requiredFields || []} onChange={v => set(current.key, { requiredFields: v })} />
                  <p className="text-xs text-ink-3">Une case à cocher demandée ici doit être cochée.</p>
                </div>
              )}
              <fieldset className="space-y-1.5 border-t border-overlay/6 pt-3">
                <legend className="sr-only">Tickets concernés</legend>
                <p className="text-xs font-medium text-ink-2">{scopeCount(current.scope) ? `Rattachement : ${scopeCount(current.scope)} condition(s)` : 'Rattachement : tous les tickets'}</p>
                <p className="text-xs text-ink-3">Coche pour réserver la transition à certains tickets ; rien de coché, elle vaut pour tous. Quand plusieurs transitions conviennent, la plus précise est suivie.</p>
                {Object.keys(SCOPE_TITLES).map(k => (
                  <Checks key={k} title={SCOPE_TITLES[k]} items={scopeItems[k]} value={current.scope[k] || []} onChange={v => setScope(current.key, k, v)} />
                ))}
              </fieldset>
            </>
          )}
        </section>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => addRow()} className={btn}><Plus size={13} /> Ajouter une transition</button>
        {moved && <span className="text-xs text-amber-300">Transitions à enregistrer</span>}
        <button type="button" onClick={saveDraft} disabled={busy} className={btn}>Enregistrer le brouillon</button>
        <button type="button" onClick={publish} disabled={busy} className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-primary text-white disabled:opacity-50">Publier</button>
      </div>

      <section className="bg-surface-card border border-overlay/6 rounded-xl p-3 space-y-2" aria-labelledby="wf-sim">
        <h2 id="wf-sim" className="text-sm font-semibold text-ink-1 inline-flex items-center gap-1.5"><FlaskConical size={14} aria-hidden="true" /> Simuler sur un ticket</h2>
        <p className="text-xs text-ink-3">Les transitions ci-dessus (même non publiées) appliquées à un ticket réel, sans rien changer.</p>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex-1 min-w-56 max-w-md"><ObjectPicker value={sim.ticket} onPick={t => setSim(s => ({ ...s, ticket: t, result: null }))} search={searchTickets} label="Ticket de l'essai" placeholder="Numéro, sujet ou demandeur" /></div>
          <select value={sim.as} onChange={e => setSim(s => ({ ...s, as: e.target.value }))} aria-label="Simuler en tant que" className={field}>
            <option value="me">En tant que moi</option>
            {grades.map(g => <option key={g.id} value={`grade:${g.id}`}>{`Grade : ${g.name}`}</option>)}
            <option value="api">L'API</option>
          </select>
          <button type="button" onClick={simulate} disabled={sim.busy || !sim.ticket} className={btn}>Simuler</button>
        </div>
        {sim.result && (
          <div className="text-xs space-y-1">
            <p className="text-ink-2">{`Ticket #${sim.result.ticket.id}, actuellement « ${label(sim.result.from)} »`}</p>
            <ul className="space-y-0.5">
              {sim.result.options.map(o => (
                <li key={o.stage} className={`flex flex-wrap gap-x-1.5 ${o.allowed ? 'text-emerald-300' : 'text-ink-2'}`}>
                  <span aria-hidden="true">{o.allowed ? '✓' : '✗'}</span>
                  <span className="font-semibold">{label(o.stage)}</span>
                  <span className="sr-only">{o.allowed ? 'Permis' : 'Refusé'}</span>
                  {o.allowed && o.via != null && <span>{`(transition #${o.via + 1})`}</span>}
                  {!o.allowed && <span>{o.reason}</span>}
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      <section className="bg-surface-card border border-overlay/6 rounded-xl p-3 space-y-2" aria-labelledby="wf-versions">
        <div className="flex items-center gap-2">
          <h2 id="wf-versions" className="text-sm font-semibold text-ink-1 inline-flex items-center gap-1.5"><History size={14} aria-hidden="true" /> Versions publiées</h2>
          {versions === null && <button type="button" onClick={loadVersions} className={`${btn} ml-auto`}>Afficher les versions</button>}
        </div>
        {versions && versions.length === 0 && <p className="text-xs text-ink-3">Aucune version publiée.</p>}
        {versions && versions.length > 0 && (
          <ul className="divide-y divide-overlay/6">
            {versions.map(v => (
              <li key={v.id} className="flex flex-wrap items-center gap-2 py-1.5 text-xs text-ink-2">
                <span className="font-semibold text-ink-1">{`Version ${v.id}`}</span>
                <span>{fmt(v.at)}</span>
                {v.by && <span translate="no">{v.by}</span>}
                <span>{`${v.count} transition(s)`}</span>
                <span>{v.enabled ? 'appliqué' : 'désactivé'}</span>
                <button type="button" onClick={() => restore(v.id)} disabled={busy} className={`${btn} ml-auto`}>Charger dans le brouillon</button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

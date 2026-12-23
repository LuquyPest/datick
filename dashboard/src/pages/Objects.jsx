import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Boxes, Download, Loader2, Plus, Settings2, Trash2, Upload, X } from 'lucide-react';
import api from '../api';
import toast from 'react-hot-toast';
import { fmtDate, fmtDay } from '../utils/format';
import { confirmToast } from '../utils/confirmToast';
import DataList, { eachRow } from '../components/DataList';
import ObjectPicker, { INPUT, searchContacts, searchObjects, searchTickets } from '../components/ObjectPicker';
import { FieldProperty, PickProperty } from '../components/PropertyFields';
import RecordPage, { PRIMARY, Property, SECONDARY, TextBlock } from '../components/RecordPage';

// Custom objects (v13, utils/objects.js). v15.3: a list and a page for each type, like the tickets;
// the columns, the filters and the properties come from the fields of the type.
const CARD = 'rounded-2xl border border-overlay/6 bg-surface-card p-4';
const fail = err => { toast.error(err.response?.data?.error || 'Erreur'); return false; };
const shown = (f, v) => (f?.type === 'date' ? fmtDay(v) : String(v));
// The columns and the order kept for each type: names of lists only hold letters
const listId = typeId => `objects${String(typeId).replace(/\d/g, d => 'abcdefghij'[d])}`;

function FieldInput({ field: f, value, name, onChange }) {
  const [picked, setPicked] = useState(name ? { id: value, name } : null);
  if (f.type === 'checkbox') return (
    <label className="flex items-center gap-1.5 text-xs text-ink-2 sm:mt-5"><input type="checkbox" checked={!!value} onChange={e => onChange(e.target.checked)} className="accent-primary" /><span translate="no">{f.label}</span></label>
  );
  const title = <span translate="no">{f.required ? `${f.label} *` : f.label}</span>;
  if (f.type === 'object') return (
    <div className="text-[11px] text-ink-3 space-y-0.5">{title}
      <ObjectPicker value={picked || (value ? { id: value, name: `#${value}` } : null)} onPick={x => { setPicked(x); onChange(x ? x.id : null); }} search={searchObjects(f.target)} label={f.label} placeholder="Chercher par nom…" />
    </div>
  );
  const props = { value: value ?? '', onChange: e => onChange(e.target.value), required: f.required, className: `${INPUT} mt-0.5` };
  return (
    <label className={`text-[11px] text-ink-3 ${f.type === 'longtext' ? 'sm:col-span-2' : ''}`}>{title}
      {f.type === 'choice' ? <select {...props} translate="no"><option value="">—</option>{f.options.map(o => <option key={o} value={o}>{o}</option>)}</select>
        : f.type === 'longtext' ? <textarea {...props} rows={3} maxLength={5000} />
          : <input {...props} type={{ number: 'number', date: 'date', link: 'url' }[f.type] || 'text'} step={f.type === 'number' ? 'any' : undefined} placeholder={f.type === 'link' ? 'https://' : undefined} />}
    </label>
  );
}

function NewObject({ type, orgs, onCreated, onCancel }) {
  const [v, setV] = useState({ name: '', contact: null, organizationId: '', fields: {} });
  const [busy, setBusy] = useState(false);
  const set = (k, x) => setV(y => ({ ...y, [k]: x }));
  const save = async e => {
    e.preventDefault(); setBusy(true);
    try {
      const { data } = await api.post('/objects', { typeId: type.id, name: v.name, contactId: v.contact?.id || null, organizationId: v.organizationId || null, fields: v.fields });
      toast.success('Objet enregistré'); onCreated(data);
    } catch (err) { fail(err); setBusy(false); }
  };
  return (
    <form onSubmit={save} className={`${CARD} space-y-3 max-w-3xl`}>
      <h2 className="text-sm font-semibold text-ink-1">Nouvel objet</h2>
      <div className="grid gap-2 sm:grid-cols-2">
        <label className="text-[11px] text-ink-3 sm:col-span-2">Nom<input autoFocus value={v.name} onChange={e => set('name', e.target.value)} required maxLength={200} className={`${INPUT} mt-0.5`} /></label>
        <div className="text-[11px] text-ink-3 space-y-0.5"><span>Contact</span><ObjectPicker value={v.contact} onPick={x => set('contact', x)} search={searchContacts} label="Contact" placeholder="Chercher un contact…" /></div>
        <label className="text-[11px] text-ink-3">Organisation
          <select value={v.organizationId} onChange={e => set('organizationId', Number(e.target.value) || '')} className={`${INPUT} mt-0.5`}><option value="">Aucune</option>{orgs.map(x => <option key={x.id} value={x.id} translate="no">{x.name}</option>)}</select>
        </label>
        {type.fields.map(f => <FieldInput key={f.key} field={f} value={v.fields[f.key]} onChange={x => setV(y => ({ ...y, fields: { ...y.fields, [f.key]: x } }))} />)}
      </div>
      <div className="flex gap-1.5"><button type="submit" disabled={busy || !v.name.trim()} className={PRIMARY}>Créer</button><button type="button" onClick={onCancel} className={SECONDARY}>Annuler</button></div>
    </form>
  );
}

const BASE = { name: 'Nom', contact_id: 'Contact', organization_id: 'Organisation' };
function Change({ type, name, change }) {
  const f = type.fields.find(x => x.label === name);
  const label = BASE[name] ? <span>{BASE[name]}</span> : <span translate="no">{name}</span>;
  // Numbers of cards and objects say nothing to a reader
  if (name === 'contact_id' || name === 'organization_id' || f?.type === 'object') return label;
  const val = x => (x === null || x === undefined ? '—' : f?.type === 'checkbox' ? (x ? 'Oui' : 'Non') : shown(f, x));
  return <>{label} <span translate={f?.type === 'checkbox' ? undefined : 'no'}>{val(change.before)}</span> → <span translate={f?.type === 'checkbox' ? undefined : 'no'}>{val(change.after)}</span></>;
}

function Record({ id, types, orgs, canWrite, onChanged }) {
  const navigate = useNavigate();
  const [o, setO] = useState(null);
  const load = () => api.get(`/objects/${id}`).then(r => setO(r.data));
  useEffect(() => { load().catch(() => setO(false)); }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  const type = types.find(t => t.id === o?.typeId);
  if (o === null) return <div className="p-6"><Loader2 size={16} className="animate-spin text-ink-4" /></div>;
  if (!o || !type) return <div className="p-6 space-y-2"><p className="text-sm text-ink-3">Objet introuvable.</p><Link to="/objets" className="text-xs text-primary-light underline">Retour à la liste</Link></div>;
  const patch = canWrite ? async body => { try { setO((await api.put(`/objects/${id}`, body)).data); toast.success('Enregistré'); onChanged(); return true; } catch (err) { return fail(err); } } : null;
  const setField = f => (patch ? v => patch({ fields: { [f.key]: v } }) : undefined);
  const links = (p, ok) => p.then(() => { toast.success(ok); return load(); }).catch(fail);
  const del = async () => {
    if (!await confirmToast(`Supprimer « ${o.name} » ? Son historique et ses liens disparaissent avec lui.`)) return;
    try { await api.delete(`/objects/${id}`); onChanged(); navigate(`/objets?type=${type.id}`); } catch (err) { fail(err); }
  };
  const long = type.fields.filter(f => f.type === 'longtext'), short = type.fields.filter(f => f.type !== 'longtext');
  const overview = (
    <>
      {short.length > 0 && (
        <section className={CARD}><h2 className="text-sm font-semibold text-ink-1">Informations</h2>
          <div className="mt-2 grid gap-x-8 gap-y-1 md:grid-cols-2">{short.map(f => <FieldProperty key={f.key} field={f} value={o.fields[f.key]} name={o.names?.[o.fields[f.key]]?.name} onSave={setField(f)} />)}</div></section>
      )}
      {long.map(f => <TextBlock key={f.key} title={f.label} value={o.fields[f.key]} required={f.required} onSave={setField(f)} placeholder="Vide" />)}
      {type.fields.length === 0 && <p className="text-sm text-ink-3">Ce type n'a pas encore de champ.</p>}
    </>
  );
  const tickets = (
    <section className={`${CARD} space-y-3`}>
      {canWrite && <div className="max-w-md"><ObjectPicker search={searchTickets} label="Relier un ticket" placeholder="Relier un ticket : numéro, sujet ou personne" onPick={t => t && links(api.post(`/objects/ticket/${t.id}`, { objectId: o.id }), 'Ticket relié')} /></div>}
      {o.tickets.length === 0 && <p className="text-sm text-ink-3">Aucun ticket relié.</p>}
      <ul className="divide-y divide-overlay/5">
        {o.tickets.map(t => (
          <li key={t.id} className="flex items-center gap-3 py-2 text-sm">
            <Link to={`/tickets/${t.id}`} translate="no" className="min-w-0 flex-1 truncate text-ink-1 hover:text-primary-light">{`#${t.id} ${t.subject || ''}`}</Link>
            <span className={`text-xs ${t.status === 'open' ? 'text-emerald-300' : 'text-ink-3'}`}>{t.status === 'open' ? 'Ouvert' : 'Fermé'}</span>
            {canWrite && <button type="button" onClick={() => links(api.delete(`/objects/ticket/${t.id}/${o.id}`), 'Ticket détaché')} aria-label={`Détacher le ticket #${t.id}`} title="Détacher" className="tap text-ink-4 hover:text-red-400"><X size={13} /></button>}
          </li>
        ))}
      </ul>
    </section>
  );
  const usedBy = (
    <section className={CARD}>
      <p className="text-xs text-ink-3">Les objets qui citent celui-ci dans un de leurs champs.</p>
      <ul className="mt-1 divide-y divide-overlay/5 text-sm" translate="no">{o.usedBy.map(u => <li key={u.id} className="py-2"><Link to={`/objets/${u.id}`} className="text-ink-1 hover:text-primary-light">{u.name}</Link> <span className="text-xs text-ink-3">{u.typeName}</span></li>)}</ul>
    </section>
  );
  const activity = (
    <ol className="rounded-2xl border border-overlay/6 bg-surface-card divide-y divide-overlay/5" aria-label="Historique de l'objet">
      {o.history.map((h, i) => (
        <li key={i} className="flex flex-wrap items-baseline gap-x-3 gap-y-1 px-4 py-2.5 text-xs text-ink-1">
          {h.changes?.created ? <span>Création</span> : Object.entries(h.changes || {}).map(([k, c]) => <span key={k}><Change type={type} name={k} change={c} /></span>)}
          <span className="ml-auto text-ink-3"><span translate="no">{h.by}</span> · <time>{fmtDate(h.at)}</time></span>
        </li>
      ))}
    </ol>
  );
  return (
    <RecordPage list={`/objets?type=${type.id}`} listLabel={type.plural} icon={Boxes} title={o.name} onTitle={patch ? v => patch({ name: v }) : undefined}
      subtitle={<span translate="no">{`${type.icon ? `${type.icon} ` : ''}${type.name} #${o.id}`}</span>}
      actions={canWrite && <button type="button" onClick={del} className={`${SECONDARY} hover:text-red-400`}><Trash2 size={13} aria-hidden="true" />Supprimer</button>}
      tabs={[
        { id: 'apercu', label: 'Aperçu', content: overview },
        { id: 'tickets', label: 'Tickets', count: o.tickets.length, content: tickets },
        ...(o.usedBy.length ? [{ id: 'lies', label: 'Cité par', count: o.usedBy.length, content: usedBy }] : []),
        { id: 'activite', label: 'Activité', content: activity },
      ]}
      side={<>
        <PickProperty label="Contact" value={o.contactId ? { id: o.contactId, name: o.contactName } : null} to={o.contactIdentity ? `/profils/${encodeURIComponent(o.contactIdentity)}` : null} search={searchContacts} placeholder="Chercher un contact…" onPick={patch ? x => patch({ contactId: x ? x.id : null }) : undefined} />
        <Property label="Organisation" value={o.organizationId} options={[{ value: '', label: 'Aucune' }, ...orgs.map(x => ({ value: x.id, label: x.name }))]} onChange={patch ? v => patch({ organizationId: Number(v) || null }) : undefined} />
        <Property label="Créé le">{fmtDate(o.createdAt)}</Property>
        <Property label="Modifié le">{fmtDate(o.updatedAt)}</Property>
      </>} />
  );
}

function CsvBox({ type, onDone, onClose }) {
  const [report, setReport] = useState(null);
  const ref = useRef(null);
  const send = async e => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try { const { data } = await api.post(`/objects/types/${type.id}/import`, { csv: await file.text() }); setReport(data); onDone(); } catch (err) { fail(err); }
  };
  return (
    <section className={`${CARD} text-xs max-w-3xl`}>
      <h2 className="text-sm font-semibold text-ink-1">Importer un fichier CSV</h2>
      <div className="mt-2 space-y-2">
        <p className="text-ink-3">Colonnes : nom ; contact (adresse) ; organisation ; puis les champs du type, par leur nom. Un objet de même nom, ou de même « id », est mis à jour ; une case vide ne change rien.</p>
        <input ref={ref} type="file" accept=".csv,text/csv" onChange={send} className="hidden" aria-label="Fichier CSV à importer" />
        <button type="button" onClick={() => ref.current?.click()} className={PRIMARY}>Choisir un fichier</button> <button type="button" onClick={onClose} className={SECONDARY}>Fermer</button>
        {report && <div role="status" className="space-y-0.5"><p className="text-ink-2">{`${report.created} créé(s), ${report.updated} mis à jour, ${report.unchanged} inchangé(s)`}</p><ul className="text-amber-400 max-h-40 overflow-y-auto">{report.errors.slice(0, 100).map((x, i) => <li key={i}>{x}</li>)}</ul></div>}
      </div>
    </section>
  );
}

// « f_ » and the key of the field: the server orders by it (utils/objects.js)
const fieldColumn = f => `f_${f.key}`.slice(0, 40);
function cellOf(f, names) {
  const val = o => o.fields[f.key];
  const text = o => { const v = val(o); return f.type === 'checkbox' ? (v ? 'Oui' : 'Non') : v === undefined || v === null ? '' : f.type === 'object' ? names.current[v]?.name || `#${v}` : f.type === 'number' ? String(v) : shown(f, v); };
  const render = f.type === 'checkbox' ? undefined : f.type === 'link' ? o => val(o) && <a href={val(o)} target="_blank" rel="noopener noreferrer" translate="no" className="text-primary-light hover:underline wrap-anywhere">{val(o)}</a>
    : f.type === 'object' ? o => val(o) && <Link to={`/objets/${val(o)}`} translate="no" className="hover:text-primary-light">{text(o)}</Link>
      : o => text(o) && <span translate="no" className={f.type === 'number' ? 'tabular-nums' : 'line-clamp-2'}>{text(o)}</span>;
  return { text, render };
}

function List({ type, types, orgs, meta, turn, again, choose }) {
  const navigate = useNavigate();
  const [panel, setPanel] = useState(null); // new or csv
  const names = useRef({}); // what the « object » fields point to, by number
  const { columns, filters } = useMemo(() => ({
    columns: [
      { id: 'name', label: 'Nom', text: o => o.name, render: o => <span translate="no">{o.name}</span> },
      { id: 'contact', label: 'Contact', text: o => o.contactName || '', render: o => o.contactName && <span translate="no">{o.contactName}</span> },
      { id: 'organization', label: 'Organisation', text: o => o.organizationName || '', render: o => o.organizationName && <span translate="no">{o.organizationName}</span> },
      // The first fields at once, the others behind « Colonnes »; what points elsewhere has no order
      ...type.fields.map((f, i) => ({ id: fieldColumn(f), label: f.label, ...cellOf(f, names), ...(['object', 'longtext', 'link'].includes(f.type) ? { sort: false } : {}), off: i > 4 || f.type === 'longtext' })),
      { id: 'updated', label: 'Modifié le', text: o => (o.updatedAt ? fmtDate(o.updatedAt) : ''), off: true },
      { id: 'created', label: 'Créé le', text: o => (o.createdAt ? fmtDate(o.createdAt) : ''), off: true },
      { id: 'number', label: 'Numéro', text: o => `#${o.id}`, off: true },
    ],
    filters: [
      { id: 'organisation', label: 'Organisation', options: [{ value: 'aucune', label: 'Aucune' }, ...orgs.map(x => ({ value: String(x.id), label: x.name }))] },
      { id: 'contact', label: 'Contact', options: [{ value: 'aucun', label: 'Personne' }] },
      ...type.fields.filter(f => ['choice', 'checkbox'].includes(f.type)).map(f => ({ id: `f_${f.key}`, label: f.label, options: f.type === 'choice' ? f.options.map(x => ({ value: x, label: x })) : [{ value: 'oui', label: 'Oui' }, { value: 'non', label: 'Non' }] })),
    ],
  }), [type, orgs]);
  const remote = useMemo(() => ({ key: `${type.id}-${turn}`, load: async v => {
    const [sort, dir] = v.sort.split(':'), { organisation, contact, ...fields } = v.filters;
    const { data } = await api.get('/objects', { params: { type: type.id, q: v.q || undefined, organization: organisation, contact, ...fields, sort, dir, limit: v.limit, offset: v.offset } });
    Object.assign(names.current, data.names || {});
    return { rows: data.objects || [], total: data.total || 0 };
  } }), [type.id, turn]);
  const put = body => rows => eachRow(rows, o => api.put(`/objects/${o.id}`, body));
  const actions = meta.canWrite ? [
    { id: 'organization', label: 'Changer l\'organisation', options: filters[0].options, run: (rows, v) => put({ organizationId: v === 'aucune' ? null : Number(v) })(rows) },
    { id: 'contact', label: 'Changer le contact', render: go => <ObjectPicker autoFocus search={searchContacts} label="Nouveau contact" placeholder="Chercher un contact…" onPick={c => c && go(c.id)} />, run: (rows, v) => put({ contactId: v })(rows) },
    ...type.fields.filter(f => f.type === 'choice').slice(0, 4).map(f => ({ id: `f_${f.key}`, label: f.label, options: f.options.map(x => ({ value: x, label: x })), run: (rows, v) => put({ fields: { [f.key]: v } })(rows) })),
  ] : [];
  return (
    <div className="p-4 sm:p-6 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-bold text-ink-1">Objets</h1>
        <div className="flex flex-wrap gap-1.5">
          {meta.canManage && <Link to="/reglages/objets" className={SECONDARY}><Settings2 size={13} aria-hidden="true" />Types</Link>}
          <a href={`/api/objects/types/${type.id}/export.csv`} className={SECONDARY}><Download size={13} aria-hidden="true" />Exporter (CSV)</a>
          {meta.canWrite && <button type="button" onClick={() => setPanel('csv')} className={SECONDARY}><Upload size={13} aria-hidden="true" />Importer</button>}
          {meta.canWrite && <button type="button" onClick={() => setPanel('new')} className={PRIMARY}><Plus size={13} aria-hidden="true" />Nouvel objet</button>}
        </div>
      </div>
      {types.length > 1 && (
        <nav aria-label="Types d'objets" className="flex gap-1 border-b border-overlay/8 overflow-x-auto">
          {types.map(t => <Link key={t.id} to={`/objets?type=${t.id}`} onClick={() => choose(t.id)} aria-current={t.id === type.id ? 'page' : undefined} translate="no" className={`px-3 py-2 text-sm whitespace-nowrap border-b-2 -mb-px ${t.id === type.id ? 'border-primary text-ink-1 font-medium' : 'border-transparent text-ink-3 hover:text-ink-1'}`}>{`${t.icon ? `${t.icon} ` : ''}${t.plural}`}<span className="ml-1.5 text-[11px] text-ink-3 tabular-nums">{t.count}</span></Link>)}
        </nav>
      )}
      {panel === 'new' && <NewObject type={type} orgs={orgs} onCreated={o => { again(); navigate(`/objets/${o.id}`); }} onCancel={() => setPanel(null)} />}
      {panel === 'csv' && <CsvBox type={type} onDone={again} onClose={() => setPanel(null)} />}
      <DataList id={listId(type.id)} label={type.plural} columns={columns} filters={filters} actions={actions} remote={remote} href={o => `/objets/${o.id}`} defaultSort="name:asc" searchLabel="Nom ou valeur d'un champ"
        empty="Aucun objet de ce type. Crée le premier, ou importe un fichier CSV." />
    </div>
  );
}

export default function Objects() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const [meta, setMeta] = useState(null);
  const [orgs, setOrgs] = useState([]);
  const [last, setLast] = useState(null); // the type looked at before opening an object
  const [turn, setTurn] = useState(0);
  const again = () => setTurn(n => n + 1);
  useEffect(() => { api.get('/objects/types').then(r => setMeta({ ...r.data, types: (r.data?.types || []).filter(t => t.readable) })).catch(() => setMeta({ types: [] })); }, [turn]);
  useEffect(() => { api.get('/organizations').then(r => setOrgs(Array.isArray(r.data) ? r.data : [])).catch(() => {}); }, []);
  if (!meta) return <div className="p-6"><Loader2 size={16} className="animate-spin text-ink-4" /></div>;
  if (!meta.types.length) return (
    <div className="p-6 space-y-3 max-w-2xl">
      <h1 className="text-xl font-bold text-ink-1">Objets</h1>
      <p className="text-sm text-ink-3">Un objet est ce que l'équipe suit en plus des tickets : une commande, un contrat, un véhicule, un logement… Il a ses propres champs, un contact ou une organisation, et se lie aux tickets.</p>
      {meta.canManage ? <Link to="/reglages/objets" className={PRIMARY}>Créer un type d'objet</Link> : <p className="text-xs text-ink-3">Aucun type d'objet ne t'est ouvert.</p>}
    </div>
  );
  if (id) return <Record key={id} id={id} types={meta.types} orgs={orgs} canWrite={meta.canWrite} onChanged={again} />;
  const type = meta.types.find(t => t.id === (Number(params.get('type')) || last)) || meta.types[0];
  return <List key={type.id} type={type} types={meta.types} orgs={orgs} meta={meta} turn={turn} again={again} choose={setLast} />;
}

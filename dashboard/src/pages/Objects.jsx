import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Boxes, Loader2, Plus, Settings2, Trash2 } from 'lucide-react';
import api from '../api';
import toast from 'react-hot-toast';
import { fmtDate } from '../utils/format';
import { confirmToast } from '../utils/confirmToast';
import ObjectPicker, { INPUT, searchContacts, searchObjects } from '../components/ObjectPicker';

// Custom objects (v13, utils/objects.js): the list of a type on the left, one object on the right
const PAGE = 50;
const fail = err => toast.error(err.response?.data?.error || 'Erreur');
const shown = (f, v) => (f?.type === 'date' ? new Date(`${v}T00:00:00`).toLocaleDateString() : String(v));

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

function ObjectForm({ object: o, type, orgs, canWrite, onSaved, onDeleted }) {
  const [v, setV] = useState(() => ({ name: o?.name || '', contact: o?.contactId ? { id: o.contactId, name: o.contactName } : null, organizationId: o?.organizationId || '', fields: { ...(o?.fields || {}) } }));
  const [busy, setBusy] = useState(false);
  const set = (k, x) => setV(y => ({ ...y, [k]: x }));
  const save = async e => {
    e.preventDefault();
    setBusy(true);
    try {
      const body = { name: v.name, contactId: v.contact?.id || null, organizationId: v.organizationId || null, fields: v.fields };
      const { data } = o ? await api.put(`/objects/${o.id}`, body) : await api.post('/objects', { ...body, typeId: type.id });
      toast.success('Objet enregistré'); onSaved(data);
    } catch (err) { fail(err); }
    setBusy(false);
  };
  return (
    <form onSubmit={save}>
      <fieldset disabled={!canWrite} className="space-y-2">
        <div className="grid gap-2 sm:grid-cols-2">
          <label className="text-[11px] text-ink-3 sm:col-span-2">Nom<input value={v.name} onChange={e => set('name', e.target.value)} required maxLength={200} className={`${INPUT} mt-0.5 text-sm font-semibold`} /></label>
          <div className="text-[11px] text-ink-3 space-y-0.5"><span>Contact</span><ObjectPicker value={v.contact} onPick={x => set('contact', x)} search={searchContacts} label="Contact" placeholder="Chercher un contact…" /></div>
          <label className="text-[11px] text-ink-3">Organisation
            <select value={v.organizationId} onChange={e => set('organizationId', Number(e.target.value) || '')} className={`${INPUT} mt-0.5`}><option value="">Aucune</option>{orgs.map(x => <option key={x.id} value={x.id} translate="no">{x.name}</option>)}</select>
          </label>
          {type.fields.map(f => <FieldInput key={f.key} field={f} value={v.fields[f.key]} name={o?.names?.[o.fields[f.key]]?.name} onChange={x => setV(y => ({ ...y, fields: { ...y.fields, [f.key]: x } }))} />)}
        </div>
        {canWrite && (
          <div className="flex gap-2">
            <button type="submit" disabled={busy || !v.name.trim()} className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-primary text-white disabled:opacity-50">{o ? 'Enregistrer' : 'Créer'}</button>
            {o && <button type="button" onClick={onDeleted} className="px-3 py-1.5 rounded-lg text-xs text-ink-3 hover:text-red-400 border border-overlay/8 inline-flex items-center gap-1"><Trash2 size={12} /> Supprimer</button>}
          </div>
        )}
      </fieldset>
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

function Detail({ id, types, orgs, canWrite, onChanged, onType }) {
  const navigate = useNavigate();
  const [o, setO] = useState(null);
  useEffect(() => { let live = true; api.get(`/objects/${id}`).then(r => { if (live) { setO(r.data); onType(r.data.typeId); } }).catch(() => { if (live) setO(false); }); return () => { live = false; }; }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  const type = types.find(t => t.id === o?.typeId);
  if (o === null) return <Loader2 size={16} className="animate-spin text-ink-4" />;
  if (!o || !type) return <p className="text-sm text-ink-4">Objet introuvable.</p>;
  const del = async () => {
    if (!await confirmToast(`Supprimer « ${o.name} » ? Son historique et ses liens disparaissent avec lui.`)) return;
    try { await api.delete(`/objects/${id}`); onChanged(); navigate('/objets'); } catch (err) { fail(err); }
  };
  return (
    <div className="space-y-4">
      <h2 className="text-xs text-ink-4" translate="no">{`${type.icon ? `${type.icon} ` : ''}${type.name} #${o.id}`}</h2>
      <ObjectForm key={o.updatedAt} object={o} type={type} orgs={orgs} canWrite={canWrite} onSaved={d => { setO(d); onChanged(); }} onDeleted={del} />
      <section className="space-y-1">
        <h3 className="text-[11px] font-semibold text-ink-3">Tickets</h3>
        {o.tickets.length === 0 && <p className="text-xs text-ink-4">Aucun ticket lié. Un objet se lie depuis le ticket.</p>}
        <ul className="space-y-0.5 text-xs">
          {o.tickets.map(t => <li key={t.id}><Link to={`/tickets/${t.id}`} translate="no" className="text-ink-1 hover:underline">{`#${t.id} ${t.subject || ''}`}</Link> <span className="text-ink-4">{t.status === 'open' ? 'ouvert' : 'fermé'}</span></li>)}
        </ul>
      </section>
      {o.usedBy.length > 0 && (
        <section className="space-y-1">
          <h3 className="text-[11px] font-semibold text-ink-3">Nommé par</h3>
          <ul className="space-y-0.5 text-xs" translate="no">{o.usedBy.map(u => <li key={u.id}><Link to={`/objets/${u.id}`} className="text-ink-1 hover:underline">{u.name}</Link> <span className="text-ink-4">{`· ${u.typeName}`}</span></li>)}</ul>
        </section>
      )}
      <section className="space-y-1">
        <h3 className="text-[11px] font-semibold text-ink-3">Historique</h3>
        <div className="max-h-48 overflow-y-auto" tabIndex={0} role="region" aria-label="Historique de l'objet">
          <ul className="space-y-0.5 text-[11px] text-ink-3">
            {o.history.map((h, i) => (
              <li key={i}><span translate="no">{`${fmtDate(h.at)} · ${h.by}`}</span>{' · '}
                {h.changes?.created ? <span>Création</span> : Object.entries(h.changes || {}).map(([k, c], j) => <React.Fragment key={k}>{j > 0 && ', '}<Change type={type} name={k} change={c} /></React.Fragment>)}
              </li>
            ))}
          </ul>
        </div>
      </section>
    </div>
  );
}

function CsvBox({ type, onDone }) {
  const [report, setReport] = useState(null);
  const ref = useRef(null);
  const send = async e => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try { const { data } = await api.post(`/objects/types/${type.id}/import`, { csv: await file.text() }); setReport(data); onDone(); } catch (err) { fail(err); }
  };
  return (
    <details className="text-xs">
      <summary className="cursor-pointer text-ink-3 hover:text-ink-1">Importer un fichier CSV</summary>
      <div className="mt-2 space-y-1.5">
        <p className="text-ink-4">Colonnes : nom ; contact (adresse) ; organisation ; puis les champs du type, par leur nom. Un objet de même nom, ou de même « id », est mis à jour ; une case vide ne change rien.</p>
        <input ref={ref} type="file" accept=".csv,text/csv" onChange={send} className="hidden" aria-label="Fichier CSV à importer" />
        <button type="button" onClick={() => ref.current?.click()} className="px-3 py-1.5 rounded-lg text-xs border border-overlay/8 text-ink-2 hover:text-ink-1">Choisir un fichier</button>
        {report && <div role="status" className="space-y-0.5"><p className="text-ink-2">{`${report.created} créé(s), ${report.updated} mis à jour, ${report.unchanged} inchangé(s)`}</p><ul className="text-amber-400 max-h-40 overflow-y-auto">{report.errors.slice(0, 100).map((x, i) => <li key={i}>{x}</li>)}</ul></div>}
      </div>
    </details>
  );
}

export default function Objects() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [meta, setMeta] = useState(null);
  const [orgs, setOrgs] = useState([]);
  const [typeId, setTypeId] = useState(Number(params.get('type')) || null);
  const [q, setQ] = useState('');
  const [page, setPage] = useState(0);
  const [list, setList] = useState(null);
  const [adding, setAdding] = useState(false);
  const [turn, setTurn] = useState(0);
  const again = () => setTurn(n => n + 1);
  useEffect(() => { api.get('/objects/types').then(r => setMeta({ ...r.data, types: (r.data?.types || []).filter(t => t.readable) })).catch(() => setMeta({ types: [] })); }, [turn]);
  useEffect(() => { api.get('/organizations').then(r => setOrgs(Array.isArray(r.data) ? r.data : [])).catch(() => {}); }, []);
  const type = meta?.types.find(t => t.id === typeId) || (id ? null : meta?.types[0]);
  useEffect(() => {
    if (!type) return undefined;
    let live = true;
    const t = setTimeout(() => api.get('/objects', { params: { type: type.id, q: q.trim() || undefined, limit: PAGE, offset: page * PAGE } }).then(r => { if (live) setList(r.data); }).catch(() => { if (live) setList({ total: 0, objects: [] }); }), q ? 250 : 0);
    return () => { live = false; clearTimeout(t); };
  }, [type?.id, q, page, turn]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!meta) return <div className="p-6"><Loader2 size={16} className="animate-spin text-ink-4" /></div>;
  const title = <h1 className="text-xl font-bold text-ink-1 flex items-center gap-2"><Boxes size={20} className="text-primary-light" aria-hidden="true" /> Objets</h1>;
  if (!meta.types.length) return (
    <div className="p-6 space-y-3 max-w-2xl">{title}
      <p className="text-sm text-ink-3">Un objet est ce que l'équipe suit en plus des tickets : une commande, un contrat, un véhicule, un logement… Il a ses propres champs, un contact ou une organisation, et se lie aux tickets.</p>
      {meta.canManage ? <Link to="/reglages/objets" className="inline-block px-3 py-2 rounded-lg text-xs font-semibold bg-primary text-white">Créer un type d'objet</Link> : <p className="text-xs text-ink-4">Aucun type d'objet ne t'est ouvert.</p>}
    </div>
  );
  const choose = t => { setTypeId(t); setPage(0); setList(null); setAdding(false); if (id) navigate(`/objets?type=${t}`); else setParams({ type: String(t) }, { replace: true }); };
  const first = list?.objects?.length ? page * PAGE + 1 : 0;
  return (
    <div className="p-4 sm:p-6 grid gap-4 lg:grid-cols-[24rem_1fr]">
      <div className="space-y-3 min-w-0">
        <div className="flex items-center gap-2">{title}
          {meta.canManage && <Link to="/reglages/objets" className="ml-auto text-xs text-ink-3 hover:text-ink-1 inline-flex items-center gap-1"><Settings2 size={12} aria-hidden="true" /> Types</Link>}
        </div>
        <select value={type?.id || ''} onChange={e => choose(Number(e.target.value))} aria-label="Type d'objet" translate="no" className={INPUT}>{!type && <option value="">—</option>}{meta.types.map(t => <option key={t.id} value={t.id}>{`${t.icon ? `${t.icon} ` : ''}${t.plural} (${t.count})`}</option>)}</select>
        <input value={q} onChange={e => { setQ(e.target.value); setPage(0); }} placeholder="Nom ou valeur d'un champ…" aria-label="Rechercher un objet" className={INPUT} />
        {type && meta.canWrite && <button type="button" onClick={() => { setAdding(true); navigate(`/objets?type=${type.id}`); }} className="px-3 py-2 rounded-lg text-xs font-semibold border border-overlay/8 text-ink-2 hover:text-ink-1 inline-flex items-center gap-1.5"><Plus size={13} aria-hidden="true" /> Nouvel objet</button>}
        {type && !list && <Loader2 size={16} className="animate-spin text-ink-4" />}
        {type && list && (
          <>
            <div className="flex items-center gap-2 text-[11px] text-ink-4">
              <p>{`${list.total} objet(s)`}</p>
              {list.total > 0 && <a href={`/api/objects/types/${type.id}/export.csv`} className="tap ml-auto text-ink-3 hover:text-ink-1">Exporter (CSV)</a>}
            </div>
            <ul className="space-y-1.5">
              {list.objects.map(o => (
                <li key={o.id}><Link to={`/objets/${o.id}`} onClick={() => setAdding(false)} translate="no" aria-current={String(o.id) === id ? 'true' : undefined} className={`block rounded-xl border px-3 py-2 ${String(o.id) === id ? 'border-primary/40 bg-primary/5' : 'border-overlay/6 bg-surface-card hover:border-overlay/12'}`}>
                  <p className="text-sm text-ink-1 truncate">{o.name}</p>
                  <p className="text-[11px] text-ink-4 truncate">{[o.contactName, o.organizationName, ...type.fields.filter(f => ['text', 'choice', 'number', 'date'].includes(f.type) && o.fields[f.key] !== undefined).slice(0, 3).map(f => shown(f, o.fields[f.key]))].filter(Boolean).join(' · ')}</p>
                </Link></li>
              ))}
            </ul>
            {list.total > PAGE && (
              <div className="flex items-center gap-2 text-xs text-ink-3">
                <button type="button" disabled={!page} onClick={() => setPage(p => p - 1)} className="px-2 py-1 rounded-lg border border-overlay/8 disabled:opacity-50">Précédent</button>
                <span>{`${first}–${first ? first + list.objects.length - 1 : 0} / ${list.total}`}</span>
                <button type="button" disabled={(page + 1) * PAGE >= list.total} onClick={() => setPage(p => p + 1)} className="px-2 py-1 rounded-lg border border-overlay/8 disabled:opacity-50">Suivant</button>
              </div>
            )}
            {meta.canWrite && <CsvBox key={type.id} type={type} onDone={again} />}
          </>
        )}
      </div>
      <div className="bg-surface-card border border-overlay/6 rounded-2xl p-4 min-w-0">
        {adding && !id && type ? <ObjectForm key={type.id} type={type} orgs={orgs} canWrite onSaved={d => { setAdding(false); again(); navigate(`/objets/${d.id}`); }} />
          : id ? <Detail key={id} id={id} types={meta.types} orgs={orgs} canWrite={meta.canWrite} onChanged={again} onType={setTypeId} /> : <p className="text-sm text-ink-4">Choisis un objet.</p>}
      </div>
    </div>
  );
}

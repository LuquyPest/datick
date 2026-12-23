import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Link2, Plus, X } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../api';
import { TONES } from '../../utils/changeLabels';
import { KINDS } from '../../utils/serviceKinds';
import { searchChanges } from '../../utils/searchChanges';
import ObjectPicker from '../ObjectPicker';
import { SECONDARY } from '../RecordPage';
import { Pill } from '../StageTrack';

// v19.5 (utils/serviceLinks.js): beside every record, where it stands in the chain — tickets, incident,
// problem, change, release — and the next link to create or to choose.
const plain = s => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const searchProblems = q => api.get('/problems').then(r => { const w = plain(q).replace(/^#/, ''); return (r.data?.problems || []).filter(p => String(p.id) === w || plain(p.title).includes(w)).slice(0, 8).map(p => ({ id: p.id, name: `#${p.id} ${p.title}`, detail: 'Problème' })); });
const ROLE = { cause: 'l\'a causé', fix: 'le corrige', review: 'noté dans la revue' }, ROLE_BACK = { cause: 'causé par ce changement', fix: 'corrigé par ce changement', review: 'noté dans sa revue' };
const CHOICES = [['problem', 'Le problème à l\'origine'], ['fix', 'Le changement qui le corrige'], ['cause', 'Le changement qui l\'a causé']];
const ORDER = [['incident', 'incidents'], ['problem', 'problems'], ['change', 'changes'], ['release', 'releases']];
const PILL_LINK = 'inline-flex items-center gap-1 px-2 py-1.5 rounded-lg border border-dashed border-overlay/15 text-xs text-ink-2 hover:text-ink-1 hover:border-overlay/30';

// create: [[label, address]…] what can be created from this record · canLink: an incident, with « Paramètres »
export default function RecordLinks({ type, id, seen = 0, create = [], canLink = false, onChange }) {
  const [d, setD] = useState(null);
  const [adding, setAdding] = useState(false);
  const [kind, setKind] = useState('problem');
  useEffect(() => { let on = true; api.get(`/services/links/${type}/${id}`).then(r => on && setD(Array.isArray(r.data?.changes) ? r.data : false)).catch(() => on && setD(false)); return () => { on = false; }; }, [type, id, seen]);
  if (!d) return null;
  const act = async (call, ok) => { try { setD((await call).data); toast.success(ok); setAdding(false); onChange?.(); } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); } };
  const groups = ORDER.map(([t, k]) => [t, d[k] || []]).filter(([, l]) => l.length);
  return (
    <section aria-label="Fiches reliées" className="pt-3 border-t border-overlay/6 space-y-3">
      <h3 className="text-xs font-semibold text-ink-1">Fiches reliées</h3>
      {!groups.length && <p className="text-xs text-ink-3">Aucune pour le moment.</p>}
      {groups.map(([t, list]) => {
        const K = KINDS[t];
        return (
          <div key={t} className="space-y-1.5">
            <h4 className="flex items-center gap-1.5 text-[11px] text-ink-3"><K.icon size={12} aria-hidden="true" />{list.length > 1 ? K.plural : K.label}</h4>
            <ul className="space-y-2">
              {list.map(x => (
                <li key={x.id} className="flex items-start gap-2 text-xs">
                  <div className="min-w-0 flex-1 space-y-1">
                    <Link to={`${K.path}/${x.id}`} className="block text-ink-1 hover:text-primary-light wrap-anywhere" translate="no">{x.title}</Link>
                    <p className="flex flex-wrap items-center gap-x-2 gap-y-1"><Pill tone={TONES[x.status] || TONES.draft}>{K.status[x.status]}</Pill>
                      {x.relation && !x.via && <span className="text-[11px] text-ink-3">{(type === 'incident' ? ROLE : ROLE_BACK)[x.relation]}</span>}</p>
                    {x.via && <p className="text-[11px] text-ink-3"><span>par</span> <span translate="no">{x.via.title}</span></p>}
                  </div>
                  {canLink && !x.via && x.relation !== 'review' && ['problem', 'change'].includes(t) && <button type="button" onClick={() => act(api.delete(`/incidents/${id}/links/${t === 'problem' ? 'problem' : x.relation}/${x.id}`), 'Lien retiré')} aria-label={`Retirer le lien avec « ${x.title} »`} title="Retirer" className="tap text-ink-4 hover:text-red-400"><X size={13} /></button>}
                </li>
              ))}
            </ul>
          </div>
        );
      })}
      {d.tickets?.total > 0 && <p className="text-xs text-ink-3">{`${d.tickets.total} ticket(s) relié(s), dont ${d.tickets.open} ouvert(s)`}</p>}
      {(create.length > 0 || canLink) && !adding && (
        <div className="flex flex-wrap gap-1.5">
          {create.map(([label, to]) => <Link key={to} to={to} className={PILL_LINK}><Plus size={12} aria-hidden="true" />{label}</Link>)}
          {canLink && <button type="button" onClick={() => setAdding(true)} className={PILL_LINK}><Link2 size={12} aria-hidden="true" />Relier une fiche</button>}
        </div>
      )}
      {adding && (
        <div className="space-y-2 rounded-xl border border-overlay/8 p-2.5">
          <fieldset className="space-y-1"><legend className="text-[11px] text-ink-3 mb-1">Ce que tu relies</legend>
            {CHOICES.map(([k, l]) => <label key={k} className="flex items-center gap-2 py-1 text-xs text-ink-1"><input type="radio" name="lien-incident" checked={kind === k} onChange={() => setKind(k)} className="accent-primary" />{l}</label>)}</fieldset>
          <ObjectPicker key={kind} autoFocus search={kind === 'problem' ? searchProblems : searchChanges(() => true)} label="Fiche à relier" placeholder="Titre ou numéro" onPick={x => x && act(api.post(`/incidents/${id}/links`, { relation: kind, targetId: x.id }), 'Fiche reliée')} />
          <button type="button" onClick={() => setAdding(false)} className={SECONDARY}>Annuler</button>
        </div>
      )}
    </section>
  );
}

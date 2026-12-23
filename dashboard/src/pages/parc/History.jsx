import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, CirclePlus, HandHelping, LogOut, Pencil, Share2, Ticket, Wrench } from 'lucide-react';
import api from '../../api';
import { SECONDARY } from '../../components/RecordPage';
import { ASSET_STATUS, REPAIR_OUTCOME, RETIRE_REASONS } from '../../utils/assets';
import { fmtDate, fmtDay } from '../../utils/format';

// The life of an element (v19.4): its history and what was linked to it, in one line of time, before → after
export const WORDS = { type: 'Type', nom: 'Nom', statut: 'Statut', 'n° de série': 'N° de série', lieu: 'Lieu', notes: 'Notes', contact: 'Propriétaire', 'contact avant': 'Propriétaire précédent', organisation: 'Organisation', champs: 'Champs', 'fin de garantie': 'Fin de garantie', 'fin du support': 'Fin du support éditeur',
  sièges: 'Sièges', 'échéance de licence': 'Échéance de licence', coût: 'Coût', 'prêt possible': 'Se prête', prêt: 'Prêt', assigned: 'Siège attribué', unassigned: 'Siège retiré', relation: 'Relation', relationRemoved: 'Relation retirée', réparation: 'Réparation', sortie: 'Sorti du parc' };
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const LINKS = { ticket: ['Ticket relié', '/tickets'], problem: ['Problème relié', '/problemes'], change: ['Changement relié', '/changements'] };
const kindOf = h => {
  if (h.link) return 'tickets';
  const k = Object.keys(h.changes);
  if (k.includes('created')) return 'created';
  if (k.includes('sortie')) return 'out';
  if (k.includes('réparation') || h.changes.statut === 'maintenance') return 'repair';
  if (k.some(x => ['contact', 'prêt', 'assigned', 'unassigned'].includes(x))) return 'people';
  return k.some(x => /^relation/.test(x)) ? 'relation' : 'edit';
};
const LOOK = { created: CirclePlus, out: LogOut, repair: Wrench, people: HandHelping, relation: Share2, tickets: Ticket, edit: Pencil };
const VIEWS = [['', 'Tout', () => true], ['people', 'Personnes', k => k === 'people'], ['repair', 'Réparations', k => k === 'repair'], ['tickets', 'Tickets', k => k === 'tickets'], ['edit', 'Modifications', k => ['edit', 'relation', 'created', 'out'].includes(k)]];

// A value of the history, in words: what comes from a list of Datick is translated, the rest is not
function value(name, v) {
  if (v === null || v === undefined || v === '') return ['—'];
  const own = { statut: ASSET_STATUS, sortie: RETIRE_REASONS, réparation: REPAIR_OUTCOME }[name]?.[v];
  if (own) return [own, true];
  if (name === 'prêt possible') return [Number(v) ? 'Oui' : 'Non', true];
  return [DAY.test(v) ? fmtDay(v) : String(v)];
}
const Value = ({ name, of }) => { const [text, own] = value(name, of); return <span translate={own ? undefined : 'no'} className="wrap-anywhere">{text}</span>; };
export const Change = ({ label, own, name, from, to }) => (
  <span><span className="text-ink-3" translate={own ? 'no' : undefined}>{label}</span>{' '}
    {from !== undefined && <><span className="text-ink-3"><Value name={name} of={from} /></span> <ArrowRight size={10} className="inline text-ink-4" aria-hidden="true" /><span className="sr-only">devient</span>{' '}</>}<Value name={name} of={to} /></span>
);
function Entry({ name, h }) {
  const v = h.changes[name], was = h.before && Object.hasOwn(h.before, name) ? h.before[name] : undefined;
  if (name === 'created') return <span>Création</span>;
  if (name === 'champs' && Array.isArray(was)) return was.map(f => (Object.hasOwn(f, 'to') ? <Change key={f.label} own label={f.label} from={f.from} to={f.to} /> : <span key={f.label}><span className="text-ink-3" translate="no">{f.label}</span> <span>modifié</span></span>));
  if (['notes', 'champs'].includes(name)) return <span><span className="text-ink-3">{WORDS[name]}</span> <span>modifié</span></span>;
  if (['assigned', 'unassigned'].includes(name)) return <span>{WORDS[name]}</span>;
  // The new owner says who had it before: « avant → après », on one line
  if (name === 'contact avant' && 'contact' in h.changes) return null;
  if (name === 'contact' && h.changes['contact avant']) return <Change label={WORDS.contact} name={name} from={h.changes['contact avant']} to={v === '—' ? null : v} />;
  return <Change label={WORDS[name] || name} name={name} from={was} to={/^relation/.test(name) ? String(v).replace(/\b(depends_on|installed_on|part_of)\b/, '·') : v} />;
}

export const lifeOf = a => [...a.history, ...Object.entries({ ticket: a.linked?.tickets, problem: a.linked?.problems, change: a.linked?.changes }).flatMap(([link, l]) => (l || []).filter(x => x.linkedAt).map(x => ({ link, id: x.id, name: x.subject || x.title || '', at: x.linkedAt })))]
  .sort((x, y) => new Date(y.at) - new Date(x.at));

export function Life({ list }) {
  return (
    <ol className="rounded-2xl border border-overlay/6 bg-surface-card divide-y divide-overlay/5" aria-label="Historique de l'élément">
      {list.map((h, i) => {
        const Icon = LOOK[kindOf(h)];
        return (
          <li key={i} className="flex items-start gap-3 px-4 py-2.5 text-xs text-ink-1">
            <Icon size={13} className="mt-0.5 shrink-0 text-primary-light" aria-hidden="true" />
            <span className="min-w-0 flex-1 flex flex-wrap gap-x-3 gap-y-1">
              {h.link ? <span><span className="text-ink-3">{LINKS[h.link][0]}</span> <Link to={`${LINKS[h.link][1]}/${h.id}`} translate="no" className="text-primary-light hover:underline wrap-anywhere">{`#${h.id} ${h.name}`}</Link></span>
                : Object.keys(h.changes).map(k => <Entry key={k} name={k} h={h} />)}
              <span className="sm:ml-auto text-ink-3">{h.by && <><span translate="no">{h.by}</span> · </>}<time>{fmtDate(h.at)}</time></span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}

const STEP = 100; // the page of the server (utils/assets.js, historyOf)
export default function History({ a }) {
  const [view, setView] = useState('');
  const [older, setOlder] = useState([]), [more, setMore] = useState(a.history.length >= STEP);
  const all = lifeOf({ ...a, history: [...a.history, ...older] });
  const list = all.filter(h => VIEWS.find(v => v[0] === view)[2](kindOf(h)));
  const load = () => api.get(`/assets/${a.id}/history`, { params: { offset: a.history.length + older.length } }).then(r => { setOlder(o => [...o, ...r.data.history]); setMore(r.data.history.length >= STEP); }).catch(() => setMore(false));
  return (
    <>
      <div role="group" aria-label="Filtrer l'historique" className="flex flex-wrap gap-1.5">
        {VIEWS.map(([id, label]) => <button key={id} type="button" aria-pressed={id === view} onClick={() => setView(id)} className={`px-3 py-1.5 rounded-lg text-xs border ${id === view ? 'border-primary/50 bg-primary/10 text-ink-1 font-medium' : 'border-overlay/8 text-ink-3 hover:text-ink-1'}`}>{label}</button>)}
      </div>
      {list.length ? <Life list={list} /> : <p className="text-sm text-ink-3">Rien pour le moment.</p>}
      {more && <button type="button" onClick={load} className={SECONDARY}>Voir plus ancien</button>}
    </>
  );
}

import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Loader2 } from 'lucide-react';
import api from '../api';
import DataList from '../components/DataList';
import Waiting from '../components/Waiting';
import { getLang } from '../i18n';
import { GROUPS, NAMES, OFF, WAYS, langName } from '../settings/messages';

// Réglages → Messages envoyés (v22.1): everything Datick writes by itself, to the requesters and to the team.
// One line per message: when it leaves, by which way, to whom, what it says today. Its page rewrites it.
const LIST = '/reglages/messages-envoyes';
const words = list => list.map((w, i) => <React.Fragment key={w}>{i > 0 && ', '}<span>{WAYS[w] || w}</span></React.Fragment>);
export const nameOf = m => NAMES[m.id]?.[0] || m.name || m.id;
const LOOK = {
  unknown: ['Un texte contient une variable inconnue', 'La personne la reçoit telle quelle, entre accolades.', 'Corriger'],
  missing: ['Un texte a perdu son lien', 'La personne ne peut plus répondre ni confirmer.', 'Corriger'],
  languages: ['Un message n\'est réécrit que dans certaines langues', 'Les autres personnes reçoivent le texte de Datick.', 'Compléter'],
};

const COLUMNS = open => [
  { id: 'nom', label: 'Message', text: m => nameOf(m), render: m => <span className="block min-w-0"><span className="block font-medium text-ink-1" translate={NAMES[m.id] ? undefined : 'no'}>{nameOf(m)}</span>{NAMES[m.id] ? <span className="block text-xs font-normal text-ink-3">{NAMES[m.id][1]}</span> : <span className="block text-xs font-normal text-ink-3">{m.id.startsWith('rule-') ? 'Écrit dans une règle' : 'Écrit dans un horaire'}</span>}</span> },
  { id: 'texte', label: 'Texte actuel', text: m => m.text, sort: false, render: m => <span translate="no" className="line-clamp-2 max-w-sm wrap-anywhere">{m.text.replace(/\*\*/g, '')}</span> },
  { id: 'moyens', label: 'Par où', text: m => m.ways.map(w => WAYS[w]).join(', '), render: m => (m.ways.length ? <span>{words(m.kind === 'event' ? m.ways : m.ways.filter(w => open[w]).length ? m.ways.filter(w => open[w]) : m.ways)}</span> : '—') },
  { id: 'aqui', label: 'À qui', text: m => NAMES[m.id]?.[2] || 'Au demandeur' },
  { id: 'etat', label: 'État', text: m => (m.off ? OFF[m.off] || m.off : m.custom ? 'Personnalisé' : 'Texte de Datick'), render: m => (
    <span className="flex flex-col items-start gap-1">
      {m.kind !== 'event' && m.kind !== 'mail' && <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${m.custom ? 'bg-primary/12 text-primary-light' : 'bg-overlay/6 text-ink-2'}`}>{m.custom ? 'Personnalisé' : 'Texte de Datick'}</span>}
      {m.off && <span className="text-[11px] text-ink-3">{OFF[m.off] || m.off}</span>}
    </span>) },
  { id: 'famille', label: 'Moment', text: m => GROUPS[m.group], off: true },
];
const FILTERS = [
  { id: 'moment', label: 'Moment', options: Object.entries(GROUPS), match: (m, v) => m.group === v },
  { id: 'moyen', label: 'Par où', options: Object.entries(WAYS), match: (m, v) => m.ways.includes(v) },
  { id: 'etat', label: 'État', options: [['perso', 'Personnalisé'], ['datick', 'Texte de Datick'], ['coupe', 'Ne part pas']], match: (m, v) => (v === 'perso' ? m.custom : v === 'coupe' ? !!m.off : !m.custom && (m.kind === 'text')) },
];

export default function Messages() {
  const [data, setData] = useState(null);
  useEffect(() => { api.get('/outgoing', { params: { lang: getLang() } }).then(r => setData(r.data)).catch(() => setData(false)); }, []);
  const columns = useMemo(() => COLUMNS(data?.open || {}), [data]);
  if (data === null) return <Loader2 size={18} className="animate-spin text-ink-4" aria-label="Chargement" />;
  if (data === false) return <p role="alert" className="text-sm text-ink-3">Indisponible.</p>;
  const looks = data.messages.flatMap(m => m.looks.slice(0, 1).map(x => ({ id: `${m.id}/${x.code}`, level: x.code === 'languages' ? 'info' : 'warn', m, x })));
  const list = looks.map(l => ({ id: l.id, level: l.level, detail: <><span>{nameOf(l.m)}</span>{l.x.variable && <>{' · '}<code translate="no">{`{${l.x.variable}}`}</code></>}{l.x.langs && <>{' · '}{l.x.langs.map((g, i) => <React.Fragment key={g}>{i > 0 && ', '}<span>{langName(g)}</span></React.Fragment>)}</>}</> }));
  const mine = data.messages.filter(m => m.custom).length;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-ink-3">
        <p><span>{`${data.messages.length} message(s)`}</span>{' · '}<span>{`${mine} réécrit(s) par l'espace`}</span></p>
        <Link to="/reglages/general?partie=langue" className="inline-flex items-center gap-1 text-primary-light hover:underline"><span>Langue des messages</span>{' : '}<span>{data.language === 'auto' ? 'Automatique' : langName(data.language)}</span><ArrowRight size={13} aria-hidden="true" /></Link>
      </div>
      {list.length > 0 && <Waiting items={list} words={Object.fromEntries(looks.map(l => [l.id, [LOOK[l.x.code][0], LOOK[l.x.code][1], `${LIST}/${l.m.id}${l.x.lang ? `?langue=${l.x.lang}` : ''}`, LOOK[l.x.code][2]]]))} />}
      <DataList id="messages" rows={data.messages} columns={columns} filters={FILTERS} href={m => m.href || `${LIST}/${m.id}`} empty="Aucun message ne correspond." />
    </div>
  );
}

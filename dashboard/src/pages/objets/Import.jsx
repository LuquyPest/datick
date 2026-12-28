import React, { useCallback } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import CsvImport, { ColumnsStep, UnknownChoice, downloadTemplate, targetOf } from '../../components/CsvImport';
import { PRIMARY } from '../../components/RecordPage';
import { CARD } from './fields';
import { Change } from './History';

// Objects → Importer (v22.4, utils/objects.js): the steps of the inventory (components/CsvImport.jsx), for the
// fields of one type
const TARGETS = { name: 'Nom', contact: 'Contact (adresse e-mail)', organization: 'Organisation', id: 'Numéro de l\'objet' };

function Columns({ plan, mapping, options, setOptions, type, ...step }) {
  const used = plan.columns.map(c => targetOf(mapping, c)).filter(Boolean), points = type.fields.some(f => f.type === 'object' && used.includes(`field:${f.key}`));
  return (
    <ColumnsStep {...{ plan, mapping, ...step }} groups={[{ label: 'Tous les objets', options: Object.entries(TARGETS) }, { label: 'Champs du type', own: true, options: type.fields.map(f => [`field:${f.key}`, f.label]) }]}>
      {(used.includes('contact') || used.includes('organization') || points) && <UnknownChoice legend="Si un contact, une organisation ou un objet nommé par une ligne n'existe pas dans Datick" keep="Importer l'objet sans cette information" options={options} setOptions={setOptions} />}
    </ColumnsStep>
  );
}

export default function Import({ type, types, onDone }) {
  const list = `/objets?type=${type.id}`, columns = useCallback(p => <Columns type={type} {...p} />, [type]);
  const cells = ['nom', 'contact', 'organisation', ...type.fields.map(f => f.label)];
  const example = `${cells.slice(0, 5).join(';')}\n${type.name} 1${';'.repeat(Math.min(cells.length, 5) - 1)}`;
  return (
    <div className="p-4 sm:p-6 space-y-4">
      <Link to={list} className="inline-flex items-center gap-1.5 text-xs text-primary-light hover:underline"><ArrowLeft size={13} aria-hidden="true" /><span translate="no">{type.plural}</span></Link>
      <h1 className="text-xl font-bold text-ink-1">Importer un fichier CSV</h1>
      {types.length > 1 && <p className="text-xs text-ink-3"><span>Tout le fichier va dans le type</span> <strong translate="no" className="text-ink-1">{type.name}</strong></p>}
      <section className={`${CARD} max-w-3xl`} aria-label="Importer">
        <CsvImport url={`/objects/types/${type.id}/import`} example={example} template={() => downloadTemplate('objets-modele.csv', cells, [`${type.name} 1`])} columns={columns} href={id => `/objets/${id}`} onDone={onDone}
          diff={r => Object.keys(r.changes || {}).length > 0 && <ul className="flex flex-wrap gap-x-3 gap-y-0.5 text-ink-1">{Object.entries(r.changes).map(([k, c]) => <li key={k}><Change type={type} name={k} change={c} /></li>)}</ul>}
          result={() => <Link to={list} className={PRIMARY}>Voir la liste</Link>} />
      </section>
      <p className="max-w-3xl text-xs text-ink-3">Un objet de même nom, ou de même numéro, est mis à jour. Un import ne se défait pas d'un geste : lis l'aperçu avant d'écrire.</p>
    </div>
  );
}

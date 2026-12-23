import React from 'react';
import { useSearchParams } from 'react-router-dom';
import CatalogEditor from '../../components/CatalogEditor';
import RecurringEditor from '../../components/RecurringEditor';
import TaskTemplatesEditor from '../../components/TaskTemplatesEditor';

// Réglages → page « catalogue » (v11: split out of pages/Settings.jsx; the state stays in Settings).
// v16.4: one list at a time, each with its own search
const VIEWS = [['services', 'Services', CatalogEditor], ['recurrents', 'Tickets récurrents', RecurringEditor], ['taches', 'Modèles de tâches', TaskTemplatesEditor]];

export default function CatalogueTab(props) {
  const { panel } = props;
  const [params, setParams] = useSearchParams();
  const [view, , View] = VIEWS.find(([id]) => id === params.get('vue')) || VIEWS[0];
  return (
    <div {...panel('catalogue')} className="space-y-5">
      <nav aria-label="Listes du catalogue" className="flex flex-wrap gap-1 border-b border-overlay/8">
        {VIEWS.map(([id, label]) => (
          <button key={id} type="button" aria-current={id === view ? 'page' : undefined} onClick={() => setParams(id === VIEWS[0][0] ? {} : { vue: id }, { replace: true })}
            className={`px-3 py-2 text-sm whitespace-nowrap border-b-2 -mb-px ${id === view ? 'border-primary text-ink-1 font-medium' : 'border-transparent text-ink-3 hover:text-ink-1'}`}>{label}</button>
        ))}
      </nav>
      <View />
    </div>
  );
}

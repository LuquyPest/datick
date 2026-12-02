import React from 'react';
import CatalogEditor from '../../components/CatalogEditor';
import RecurringEditor from '../../components/RecurringEditor';
import TaskTemplatesEditor from '../../components/TaskTemplatesEditor';

// Réglages → page « catalogue » (v11: split out of pages/Settings.jsx; the state stays in Settings)
export default function CatalogueTab(props) {
  const { panel } = props;
  return (
    <div {...panel('catalogue')} className="space-y-5">
      <CatalogEditor />
      <h2 className="text-sm font-semibold text-ink-1 pt-2">Tickets récurrents</h2>
      <RecurringEditor />
      <h2 className="text-sm font-semibold text-ink-1 pt-2">Modèles de tâches</h2>
      <TaskTemplatesEditor />
    </div>
  );
}

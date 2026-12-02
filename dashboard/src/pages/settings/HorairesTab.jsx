import React from 'react';
import CalendarsEditor from '../../components/CalendarsEditor';
import SlaPoliciesEditor from '../../components/SlaPoliciesEditor';

// Réglages → page « horaires » (v11: split out of pages/Settings.jsx; the state stays in Settings)
export default function HorairesTab(props) {
  const { panel } = props;
  return (
    <div {...panel('horaires')} className="space-y-5">
      <CalendarsEditor />
      <h2 className="text-sm font-semibold text-ink-1 pt-2">Objectifs SLA</h2>
      <SlaPoliciesEditor />
    </div>
  );
}

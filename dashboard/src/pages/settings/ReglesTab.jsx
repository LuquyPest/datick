import React from 'react';
import RulesEditor from '../../components/RulesEditor';

// Réglages → page « regles » (v11: split out of pages/Settings.jsx; the state stays in Settings)
export default function ReglesTab(props) {
  const { panel } = props;
  return (
    <div {...panel('regles')} className="space-y-5">
      <RulesEditor />
    </div>
  );
}

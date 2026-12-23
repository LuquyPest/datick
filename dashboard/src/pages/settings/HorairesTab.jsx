import React from 'react';
import SlaCalendars from './SlaCalendars';

// Réglages → page « horaires » (v11: split out of pages/Settings.jsx; v19.0: pages/settings/SlaCalendars.jsx)
export default function HorairesTab(props) {
  const { panel } = props;
  return <div {...panel('horaires')}><SlaCalendars /></div>;
}

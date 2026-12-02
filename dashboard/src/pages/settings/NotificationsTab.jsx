import React from 'react';
import NotificationsEditor from '../../components/NotificationsEditor';

// Réglages → page « notifications » (v11: split out of pages/Settings.jsx; the state stays in Settings)
export default function NotificationsTab(props) {
  const { panel } = props;
  return (
    <div {...panel('notifications')} className="space-y-5">
      <NotificationsEditor />
    </div>
  );
}

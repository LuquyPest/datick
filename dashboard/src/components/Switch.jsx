import React from 'react';

// On/off switch: a real button, reached and flipped with the keyboard. Its colours in forced colours
// (Windows contrast themes) are in index.css. Name it with aria-label or aria-labelledby.
export default function Switch({ checked, onChange, className = '', ...name }) {
  const on = !!checked;
  return (
    <button type="button" role="switch" aria-checked={on} onClick={() => onChange(!on)} {...name}
      className={`switch relative shrink-0 w-10 h-6 rounded-full transition-colors ${on ? 'bg-primary' : 'bg-overlay/15'} ${className}`}>
      <span className={`absolute top-1 left-1 w-4 h-4 rounded-full bg-white shadow transition-transform ${on ? 'translate-x-4' : ''}`} aria-hidden="true" />
    </button>
  );
}

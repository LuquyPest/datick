import React from 'react';

// v12.3: nothing matched what was typed; the search ran with the closest known words (utils/didYouMean.js)
export default function CorrectedNotice({ typed, used, className = '' }) {
  return (
    <p role="status" className={`text-xs text-ink-2 ${className}`}>{`Rien pour « ${typed} ». Résultats pour « ${used} ».`}</p>
  );
}

import React from 'react';

// v12 (ROADMAP 3.8, WCAG 2.4.1): first stop of the keyboard, hidden until focused; moves the focus to
// the page's main content (the element with id « contenu ») without changing the address
export default function SkipLink() {
  const go = e => {
    const main = document.getElementById('contenu');
    if (!main) return;
    e.preventDefault();
    main.focus();
    main.scrollIntoView?.({ block: 'start' });
  };
  return (
    <a href="#contenu" onClick={go}
      className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[100] focus:rounded-lg focus:bg-surface-card focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-ink-1 focus:shadow-lg">
      Aller au contenu
    </a>
  );
}

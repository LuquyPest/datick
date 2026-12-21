import { useEffect, useRef } from 'react';

// v12 (ROADMAP 3.8, WCAG 2.1.2, 2.4.3, 4.1.2): behaviour shared by the modal windows.
//   const ref = useDialog(onClose, { open, busy, escape });  <div ref={ref}>…</div>
// While open: the element is announced as a modal dialog (role, aria-modal, named after its first
// heading when it has no name), the focus goes inside (unless an element there already has it),
// Tab and Shift+Tab stay inside, Escape closes (not while busy, not when escape is false), and on
// closing the focus goes back where it was. Only the dialog opened last reacts to the keyboard.
const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"]), [contenteditable="true"]';
const stack = [];
// The element focused before the current one: when a field of the dialog takes the focus on its own
// (autoFocus, before this hook runs), the focus goes back to that one on closing
let lastFocus = null, priorFocus = null;
if (typeof document !== 'undefined') document.addEventListener('focusin', e => { if (e.target !== lastFocus) { priorFocus = lastFocus; lastFocus = e.target; } }, true);

export const focusables = box => [...box.querySelectorAll(FOCUSABLE)].filter(el => el.getClientRects().length > 0);

export default function useDialog(onClose, { open = true, busy = false, escape = true } = {}) {
  const ref = useRef(null);
  const state = useRef({});
  state.current = { onClose, busy, escape };

  useEffect(() => {
    if (!open) return undefined;
    const box = ref.current;
    if (!box) return undefined;
    const before = box.contains(document.activeElement) ? priorFocus : document.activeElement;
    if (!box.getAttribute('role')) box.setAttribute('role', 'dialog');
    box.setAttribute('aria-modal', 'true');
    if (!box.hasAttribute('aria-label') && !box.hasAttribute('aria-labelledby')) {
      const title = box.querySelector('h1, h2, h3');
      if (title) {
        if (!title.id) title.id = `dialog-title-${Math.random().toString(36).slice(2, 9)}`;
        box.setAttribute('aria-labelledby', title.id);
      }
    }
    if (!box.contains(document.activeElement)) {
      const first = focusables(box)[0];
      if (first) first.focus();
      else { if (!box.hasAttribute('tabindex')) box.setAttribute('tabindex', '-1'); box.focus(); }
    }
    const key = e => {
      if (stack[stack.length - 1] !== key) return;
      if (e.key === 'Escape') {
        const s = state.current;
        if (s.escape && !s.busy && s.onClose) { e.stopPropagation(); e.preventDefault(); s.onClose(); }
        return;
      }
      if (e.key !== 'Tab') return;
      const items = focusables(box);
      if (!items.length) { e.preventDefault(); return; }
      const first = items[0], last = items[items.length - 1], at = document.activeElement;
      if (e.shiftKey && (at === first || !box.contains(at))) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && (at === last || !box.contains(at))) { e.preventDefault(); first.focus(); }
    };
    stack.push(key);
    document.addEventListener('keydown', key, true);
    return () => {
      document.removeEventListener('keydown', key, true);
      const i = stack.indexOf(key);
      if (i >= 0) stack.splice(i, 1);
      if (before && before !== document.body && document.contains(before)) before.focus?.({ preventScroll: true });
    };
  }, [open]);

  return ref;
}

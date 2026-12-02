// « Not saved » of the settings page being edited (v11): Settings reports it, Réglages shows it in
// its sidebar and asks before leaving the page
let dirty = false;
const subs = new Set();
export function setDirty(v) { if (dirty !== !!v) { dirty = !!v; subs.forEach(f => f(dirty)); } }
export const isDirty = () => dirty;
export function onDirty(f) { subs.add(f); return () => subs.delete(f); }

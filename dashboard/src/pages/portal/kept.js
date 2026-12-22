// What is kept in the browser the time to sign in: a scanned label, a form to open (pages/MemberPortal.jsx)

// The element whose QR code was scanned (v12.4, /espace/nouveau?guild=…&element=…): kept for an hour,
// the time to sign in — the link received by e-mail opens another tab
export const SCAN_KEY = 'member-scanned';

export const readScan = () => { try { const s = JSON.parse(localStorage.getItem(SCAN_KEY)); return s && Date.now() - s.at < 3600e3 ? s : null; } catch { return null; } };

export const keepScan = s => { try { localStorage.setItem(SCAN_KEY, JSON.stringify(s)); } catch { /* storage off */ } };

// The form whose address was opened (v14, /formulaire/…): kept the same way, the time to sign in
export const FORM_KEY = 'member-form';

export const readForm = () => { try { const f = JSON.parse(localStorage.getItem(FORM_KEY)); return f && Date.now() - f.at < 3600e3 ? f : null; } catch { return null; } };

export const setFormToOpen = f => { try { if (f) localStorage.setItem(FORM_KEY, JSON.stringify(f)); else localStorage.removeItem(FORM_KEY); } catch { /* storage off */ } };

export const dropScan = () => { try { localStorage.removeItem(SCAN_KEY); } catch { /* storage off */ } };

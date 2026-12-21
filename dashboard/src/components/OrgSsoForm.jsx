import React, { useState } from 'react';
import { Building2, Loader2 } from 'lucide-react';
import api from '../api';

// « Continue with my organisation's address » (v10, utils/orgSso.js): the address tells which
// identity provider to go to. Used by the dashboard sign-in (staff) and the member space (members);
// the texts come from the page (the member space has its own six languages).
// v12 (2.7): several providers for one organisation → the person chooses.
export default function OrgSsoForm({ audience, text, className = '' }) {
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [choices, setChoices] = useState(null);
  const input = 'w-full bg-surface border border-overlay/8 text-ink-1 placeholder-ink-4 rounded-xl px-3 py-2.5 text-sm focus:outline-hidden focus:border-primary/50';
  const go = async e => {
    e.preventDefault();
    setBusy(true); setError(''); setChoices(null);
    try {
      const { data } = await api.post('/auth/sso/discover', { email: email.trim(), for: audience });
      if (Array.isArray(data?.providers) && data.providers.length > 1) { setChoices(data.providers); setBusy(false); return; }
      if (data?.url) { window.location.href = data.url; return; }
      setError(text.none);
    } catch (err) { setError(err.response?.data?.error || text.failed); }
    setBusy(false);
  };
  if (!open) return (
    <button type="button" onClick={() => setOpen(true)} className={`flex items-center justify-center gap-2 w-full py-2.5 px-4 rounded-xl border border-overlay/10 text-sm font-semibold text-ink-1 hover:bg-overlay/5 ${className}`}>
      <Building2 size={15} aria-hidden="true" /> {text.button}
    </button>
  );
  return (
    <form onSubmit={go} className={`space-y-2 text-left ${className}`}>
      <label className="block">
        <span className="text-sm text-ink-2 font-medium block mb-1">{text.email}</span>
        <input type="email" required autoFocus autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} maxLength={254} className={input} />
      </label>
      {error && <p className="text-sm text-red-400" role="alert">{error}</p>}
      {choices && (
        <div className="space-y-1.5" role="group" aria-label={text.choose}>
          <p className="text-sm text-ink-2">{text.choose}</p>
          {choices.map(c => (
            <a key={c.id} href={c.url} translate="no" className="flex items-center justify-center gap-2 w-full py-2.5 rounded-xl border border-overlay/10 text-sm font-semibold text-ink-1 hover:bg-overlay/5">
              <Building2 size={14} aria-hidden="true" /> {c.name}
            </a>
          ))}
        </div>
      )}
      <button type="submit" disabled={busy || !email.trim()} className="w-full py-2.5 rounded-xl border border-overlay/10 text-sm font-semibold text-ink-1 hover:bg-overlay/5 disabled:opacity-50 inline-flex items-center justify-center gap-2">
        {busy ? <Loader2 size={14} className="animate-spin" aria-hidden="true" /> : <Building2 size={14} aria-hidden="true" />} {text.submit}
      </button>
    </form>
  );
}

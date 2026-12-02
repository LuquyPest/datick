import React, { useEffect, useState } from 'react';
import { Building2 } from 'lucide-react';
import api from '../api';

// The organisation's own sign-in (v11, utils/orgSso.js context): reached by its own address or
// with ?org=<provider>, the page shows its name and logo and offers its provider first
export default function OrgContextBanner({ audience, text }) {
  const [ctx, setCtx] = useState(null);
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get('org') || '';
    api.get('/auth/sso/context', { params: id ? { id } : {} }).then(r => setCtx(r.data?.id && r.data.audience === audience ? r.data : null)).catch(() => setCtx(null));
  }, [audience]);
  if (!ctx) return null;
  return (
    <div className="rounded-2xl border border-primary/20 bg-primary/5 p-4 space-y-3 text-center">
      {ctx.logoUrl ? <img src={ctx.logoUrl} alt="" className="h-10 mx-auto object-contain" referrerPolicy="no-referrer" /> : <Building2 size={28} className="mx-auto text-primary-light" aria-hidden="true" />}
      <p className="text-sm text-ink-2"><span>{text.title}</span> <strong translate="no">{ctx.name}</strong></p>
      <a href={ctx.loginUrl} className="flex items-center justify-center gap-2 w-full py-2.5 px-4 rounded-xl bg-primary text-white text-sm font-semibold">
        {text.button}
      </a>
    </div>
  );
}

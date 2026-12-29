import React, { useEffect, useState } from 'react';
import api from '../../api';

// What an incident touches (v12, ROADMAP 3.2): subjects, organisations, services, components of the status page
export function useScopeOptions(on = true) {
  const [o, setO] = useState({ subjects: [], orgs: [], services: [], components: [] });
  useEffect(() => {
    if (!on) return;
    Promise.all(['/config', '/organizations', '/catalog', '/status-page'].map(p => api.get(p).catch(() => ({ data: null })))).then(([c, g, s, p]) => setO({
      subjects: (c.data?.ticketSubjects || []).map(x => ({ id: x, name: x })),
      orgs: Array.isArray(g.data) ? g.data.map(x => ({ id: x.id, name: x.parentId ? `↳ ${x.name}` : x.name })) : [],
      services: (s.data?.services || []).map(x => ({ id: x.id, name: x.name })),
      components: (p.data?.components || []).map(x => ({ id: x.id, name: x.name, status: x.status, others: x.held || [] })),
    }));
  }, [on]);
  return o;
}

function Chips({ legend, hint, items, value, onChange }) {
  if (!items.length) return null;
  const toggle = id => onChange(value.includes(id) ? value.filter(x => x !== id) : [...value, id]);
  return (
    <fieldset>
      <legend className="text-xs text-ink-2 font-medium mb-1.5">{legend} {hint && <span className="text-ink-3 font-normal">{hint}</span>}</legend>
      <div className="flex flex-wrap gap-1.5">
        {items.map(it => (
          <button key={it.id} type="button" onClick={() => toggle(it.id)} aria-pressed={value.includes(it.id)}
            className={`px-2.5 py-1.5 rounded-lg text-xs border ${value.includes(it.id) ? 'bg-primary/15 border-primary/40 text-primary-light' : 'bg-surface border-overlay/8 text-ink-3 hover:text-ink-1'}`}>
            {it.name}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

// value: { subjects, organizationIds, serviceIds, componentIds }
export default function ScopeFields({ options: o, value: v, onChange }) {
  const set = k => x => onChange({ ...v, [k]: x });
  return (
    <div className="space-y-3">
      <Chips legend="Sujets concernés" hint="(aucun coché = tous les tickets)" items={o.subjects} value={v.subjects} onChange={set('subjects')} />
      <Chips legend="Organisations touchées" hint="(et leurs sous-organisations)" items={o.orgs} value={v.organizationIds} onChange={set('organizationIds')} />
      <Chips legend="Services touchés" hint="(catalogue de services)" items={o.services} value={v.serviceIds} onChange={set('serviceIds')} />
      <Chips legend="Composants de la page de statut" hint="(montrés avec l'incident publié)" items={o.components} value={v.componentIds} onChange={set('componentIds')} />
      <p className="text-[11px] text-ink-3">Chaque critère choisi restreint les tickets annoncés : un ticket doit correspondre à tous.</p>
    </div>
  );
}

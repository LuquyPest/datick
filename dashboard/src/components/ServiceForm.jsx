import React from 'react';
import { Paperclip, X } from 'lucide-react';
import { STR } from '../i18n/member';
import { answered, screensOf } from '../utils/serviceForm';

// Form of a request of the catalogue, as the requester fills it (v5.3; v14: steps, new kinds of
// fields, help): in the member space, and in the preview of its editor.
const INPUT = 'w-full bg-surface border border-overlay/8 rounded-xl px-3 py-2 text-sm text-ink-1 placeholder-ink-4 focus:outline-hidden focus:border-primary/50';
const HTML = { number: 'text', date: 'date', email: 'email', phone: 'tel' };

const Name = ({ f }) => <>{f.label}{!f.required && <span className="text-ink-4 font-normal"> ({STR.optional})</span>}</>;
const Help = ({ id, f }) => (f.help ? <span id={id} className="block text-xs text-ink-3 mb-1.5 whitespace-pre-wrap">{f.help}</span> : null);

function Field({ f, id, value, set, ctx }) {
  const help = f.help ? `${id}-help` : undefined;
  if (f.type === 'info') return <div className="rounded-xl border border-overlay/6 bg-surface-card p-3"><p className="text-sm font-semibold text-ink-1">{f.label}</p>{f.help && <p className="text-sm text-ink-2 mt-1 whitespace-pre-wrap">{f.help}</p>}</div>;
  if (f.type === 'checkbox') return (
    <div><label className="flex items-start gap-2 text-sm text-ink-2"><input type="checkbox" checked={!!value} onChange={e => set(e.target.checked)} aria-describedby={help} className="mt-1" />{f.label}</label><Help id={help} f={f} /></div>
  );
  if (f.type === 'radio' || f.type === 'multi') {
    const list = Array.isArray(value) ? value : [];
    return (
      <fieldset aria-describedby={help}>
        <legend className="text-sm text-ink-2 font-medium mb-1"><Name f={f} /></legend><Help id={help} f={f} />
        <div className="space-y-1.5">
          {f.choices.map(c => (
            <label key={c} className="flex items-start gap-2 text-sm text-ink-2">
              {f.type === 'radio' ? <input type="radio" name={id} checked={value === c} onChange={() => set(c)} className="mt-1" />
                : <input type="checkbox" checked={list.includes(c)} onChange={e => set(e.target.checked ? [...list, c] : list.filter(x => x !== c))} className="mt-1" />}{c}
            </label>
          ))}
        </div>
      </fieldset>
    );
  }
  if (f.type === 'file') {
    const files = ctx.files[f.key] || [], max = ctx.rules?.maxFiles || 5;
    const put = next => { ctx.setFiles?.(x => ({ ...x, [f.key]: next })); set(next.map(x => x.name)); };
    return (
      <div role="group" aria-label={f.label}>
        <span className="text-sm text-ink-2 font-medium block mb-1"><Name f={f} /></span><Help id={help} f={f} />
        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-overlay/8 text-xs text-ink-2 hover:text-ink-1 cursor-pointer focus-within:outline-2 focus-within:outline-primary">
            <Paperclip size={12} aria-hidden="true" /> {STR.attach}
            <input type="file" multiple className="sr-only" aria-describedby={help} onChange={e => { put([...files, ...Array.from(e.target.files || [])].slice(0, max)); e.target.value = ''; }} />
          </label>
          {files.map((x, i) => <span key={`${x.name}${i}`} className="inline-flex items-center gap-1 text-[11px] text-ink-2 bg-overlay/5 rounded-md px-2 py-1">{x.name}<button type="button" aria-label={`${STR.attach} : ${x.name} ✕`} onClick={() => put(files.filter((_, j) => j !== i))} className="tap text-ink-3 hover:text-red-400"><X size={11} /></button></span>)}
          {ctx.rules && <span className="text-[11px] text-ink-4">{STR.fileHint.replace('{max}', max).replace('{mb}', ctx.rules.maxMb)}</span>}
        </div>
      </div>
    );
  }
  const options = f.type === 'select' ? f.choices.map(c => [c, c]) : ctx.typed ? null : f.type === 'asset' ? ctx.assets.map(a => [String(a.id), `${a.typeIcon ? `${a.typeIcon} ` : ''}${a.name} · ${a.typeName}`]) : f.type === 'person' ? ctx.people.map(p => [String(p.id), p.name]) : null;
  const hint = ctx.typed && { asset: STR.follow.assetPh, person: STR.follow.personPh }[f.type];
  const common = { id, value: value || '', onChange: e => set(e.target.value), className: INPUT, 'aria-describedby': help, 'aria-required': f.required || undefined };
  return (
    <div>
      <label htmlFor={id} className="text-sm text-ink-2 font-medium block mb-1"><Name f={f} /></label><Help id={help} f={f} />
      {options ? <select {...common}><option value="">—</option>{options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
        : f.type === 'textarea' ? <textarea {...common} rows={3} maxLength={f.max_length || 2000} placeholder={f.placeholder || undefined} />
          : <input {...common} type={HTML[f.type] || 'text'} inputMode={f.type === 'number' ? 'decimal' : undefined} maxLength={f.max_length || 300} placeholder={hint || f.placeholder || undefined} />}
    </div>
  );
}

// The screens of the form: how many, which one is shown, and may one go on
export function useScreens(service, answers, screen) {
  const fields = service?.fields || [];
  const screens = screensOf(fields, answers);
  const at = Math.min(screen, Math.max(0, screens.length - 1));
  const missing = list => list.filter(f => f.required && !answered(f, answers[f.key]));
  return { screens, at, last: at >= screens.length - 1, screenReady: !missing(screens[at]?.fields || []).length, allReady: !screens.some(s => missing(s.fields).length) };
}

export default function ServiceForm({ screens, at, answers, setAnswers, ctx, idPrefix = 'sf' }) {
  const s = screens[at];
  if (!s) return null;
  return (
    <div className="space-y-4">
      {screens.length > 1 && (
        <div className="space-y-1.5">
          <p className="text-xs text-ink-3" aria-live="polite">{STR.formSteps.progress.replace('{n}', at + 1).replace('{total}', screens.length)}</p>
          <div className="h-1.5 rounded-full bg-overlay/8 overflow-hidden" aria-hidden="true"><div className="h-full bg-primary transition-[width]" style={{ width: `${((at + 1) / screens.length) * 100}%` }} /></div>
        </div>
      )}
      {s.step && <div><h2 className="text-[1.05rem] text-ink-1 font-bold">{s.step.label}</h2>{s.step.help && <p className="text-sm text-ink-2 mt-1 whitespace-pre-wrap">{s.step.help}</p>}</div>}
      {s.fields.map(f => <Field key={f.key} f={f} id={`${idPrefix}-${f.key}`} value={answers[f.key]} set={v => setAnswers(a => ({ ...a, [f.key]: v }))} ctx={ctx} />)}
    </div>
  );
}

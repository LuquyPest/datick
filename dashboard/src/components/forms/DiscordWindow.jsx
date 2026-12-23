import React from 'react';

// The window Discord opens for a form (v16.2, utils/intakeForms.js, modal()): in the colours of Discord,
// whatever the theme. It can be filled in, to try the form.
const BOX = 'w-full rounded-lg bg-[#1e1f22] border border-[#80848e] px-3 py-2 text-sm text-[#f2f3f5] placeholder-[#949ba4]';

function Answer({ f, id, value, set, help }) {
  const common = { id, 'aria-describedby': help, className: BOX };
  if (f.type === 'file') return <input {...common} type="file" multiple onChange={e => set(Array.from(e.target.files || []).map(x => x.name))} />;
  if (f.type === 'checkbox') return <input id={id} type="checkbox" aria-describedby={help} checked={!!value} onChange={e => set(e.target.checked)} className="w-5 h-5 accent-[#5865f2]" />;
  // Beyond ten, Discord shows a list instead of boxes
  if (['radio', 'multi'].includes(f.type) && f.choices.length <= 10) {
    const list = Array.isArray(value) ? value : [];
    return (
      <div className="space-y-1.5">
        {f.choices.map(c => (
          <label key={c} className="flex items-start gap-2 text-sm text-[#dbdee1] wrap-anywhere">
            <input type={f.type === 'radio' ? 'radio' : 'checkbox'} name={id} checked={f.type === 'radio' ? value === c : list.includes(c)} className="mt-0.5 w-4 h-4 accent-[#5865f2]"
              onChange={e => set(f.type === 'radio' ? c : e.target.checked ? [...list, c] : list.filter(x => x !== c))} />{c}
          </label>
        ))}
      </div>
    );
  }
  if (f.type === 'multi') return <select {...common} multiple value={Array.isArray(value) ? value : []} onChange={e => set(Array.from(e.target.selectedOptions, o => o.value))}>{f.choices.map(c => <option key={c}>{c}</option>)}</select>;
  if (['select', 'radio'].includes(f.type)) return <select {...common} value={value || ''} onChange={e => set(e.target.value)}><option value="">—</option>{f.choices.map(c => <option key={c}>{c}</option>)}</select>;
  const text = { ...common, value: value || '', onChange: e => set(e.target.value), maxLength: f.max_length || 4000, placeholder: f.placeholder || (f.type === 'date' ? '2027-01-31' : undefined) };
  return f.type === 'textarea' ? <textarea {...text} rows={3} /> : <input {...text} type="text" />;
}

export default function DiscordWindow({ title, fields, answers, setAnswers, askSubject }) {
  return (
    <div className="rounded-xl bg-[#313338] p-4 space-y-4 shadow-2xl">
      <p className="text-[1rem] font-bold text-[#f2f3f5] wrap-anywhere" translate="no">{title}</p>
      {askSubject && (
        <div>
          <label htmlFor="discord-subject" className="block text-sm font-medium text-[#f2f3f5] mb-1.5"><span>Sujet du ticket</span><span className="text-[#fa777c]" aria-hidden="true"> *</span></label>
          <input id="discord-subject" className={BOX} value={answers.subject || ''} maxLength={100} onChange={e => setAnswers(a => ({ ...a, subject: e.target.value }))} placeholder="En quelques mots — sert de titre au ticket" />
        </div>
      )}
      {fields.map(f => {
        const id = `discord-${f.key}`, help = f.help ? `${id}-help` : undefined, group = ['radio', 'multi'].includes(f.type) && f.choices.length <= 10;
        if (f.type === 'info') return <div key={f.key} translate="no" className="text-sm text-[#dbdee1] whitespace-pre-wrap wrap-anywhere"><strong>{f.label}</strong>{f.help && <p>{f.help}</p>}</div>;
        const Tag = group ? 'fieldset' : 'div', Name = group ? 'legend' : 'label';
        return (
          <Tag key={f.key} translate="no">
            <Name {...(group ? {} : { htmlFor: id })} className="block text-sm font-medium text-[#f2f3f5] mb-1 wrap-anywhere">{f.label}{f.required && <span className="text-[#fa777c]" aria-hidden="true"> *</span>}</Name>
            {f.help && <p id={help} className="text-xs text-[#b5bac1] mb-1.5 wrap-anywhere">{f.help}</p>}
            <Answer f={f} id={id} help={help} value={answers[f.key]} set={v => setAnswers(a => ({ ...a, [f.key]: v }))} />
          </Tag>
        );
      })}
      {!fields.length && !askSubject && <p className="text-sm text-[#b5bac1]">Aucune question pour l'instant.</p>}
    </div>
  );
}

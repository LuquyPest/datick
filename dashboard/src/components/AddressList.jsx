import React, { useState } from 'react';

// Several e-mail addresses typed in one field, separated by commas, semicolons or spaces → a list
export const splitAddresses = s => [...new Set(s.split(/[\s,;]+/).map(x => x.trim().toLowerCase()).filter(Boolean))];

export default function AddressList({ value, onChange, label, ...props }) {
  const list = value || [];
  // What is being typed stays as typed; a list changed from outside replaces it
  const [text, setText] = useState(list.join(', '));
  const shown = splitAddresses(text).join() === list.join() ? text : list.join(', ');
  return <input {...props} value={shown} onChange={e => { setText(e.target.value); onChange(splitAddresses(e.target.value)); }} aria-label={label} autoComplete="off" inputMode="email" />;
}

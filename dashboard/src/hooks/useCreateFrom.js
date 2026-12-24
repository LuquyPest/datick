import { useSearchParams } from 'react-router-dom';

// v19.5: the form of a new record, opened by its button or by an address — « ?nouveau=1&incident=3 » creates
// it linked to the incident 3, « &modele=… » with its start chosen (components/services/TemplatePicker.jsx)
const FROM = [['incident', 'incidentId', n => `Cette fiche sera reliée à l'incident #${n}.`], ['probleme', 'problemId', n => `Cette fiche sera reliée au problème #${n}.`], ['changement', 'changeId', n => `Cette fiche emportera le changement #${n}.`], ['ticket', 'ticketId', n => `Cette fiche sera reliée au ticket #${n}.`]];
export default function useCreateFrom() {
  const [params, setParams] = useSearchParams();
  const change = fn => setParams(p => { const n = new URLSearchParams(p); fn(n); return n; }, { replace: true });
  const from = FROM.map(([k, field, note]) => [field, Number(params.get(k)) || 0, note]).filter(([, id]) => id > 0);
  return {
    adding: params.get('nouveau') === '1',
    start: () => change(n => n.set('nouveau', '1')),
    stop: () => change(n => ['nouveau', 'modele', ...FROM.map(([k]) => k)].forEach(k => n.delete(k))),
    body: Object.fromEntries(from.map(([field, id]) => [field, id])),
    note: from.map(([, id, note]) => note(id))[0] || null,
  };
}

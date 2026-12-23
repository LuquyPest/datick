import api from '../api';
import { CHANGE_STATUS } from './changeLabels';

// v15.4: the changes, chosen by title or number (components/ObjectPicker.jsx). keep: which ones are offered
const plain = s => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
export const searchChanges = keep => q => api.get('/changes').then(r => {
  const word = plain(q).replace(/^#/, '');
  return (r.data?.changes || []).filter(c => keep(c) && (String(c.id) === word || plain(c.title).includes(word))).slice(0, 8).map(c => ({ id: c.id, name: `#${c.id} ${c.title}`, detail: CHANGE_STATUS[c.status] }));
});

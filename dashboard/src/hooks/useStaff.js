import { useEffect, useState } from 'react';
import api from '../api';

// v15.1: the people of the staff, for the choices of a list or of a record
export function useStaff() {
  const [staff, setStaff] = useState([]);
  useEffect(() => { api.get('/tickets/staff').then(r => setStaff(Array.isArray(r.data) ? r.data : [])).catch(() => {}); }, []);
  return staff;
}
export const staffOptions = (staff, none) => [{ value: '', label: none }, ...staff.map(s => ({ value: s.user_id, label: s.username }))];

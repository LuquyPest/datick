import { useEffect, useState } from 'react';
import api from '../../api';

// People, organisations and teams the answers are filtered by; empty when they cannot be read
export function useLists() {
  const [lists, setLists] = useState({ staff: [], orgs: [], teams: [] });
  useEffect(() => {
    let live = true;
    for (const [k, url] of [['staff', '/tickets/staff'], ['orgs', '/organizations'], ['teams', '/teams']]) api.get(url).then(r => { if (live && Array.isArray(r.data)) setLists(l => ({ ...l, [k]: r.data })); }).catch(() => {});
    return () => { live = false; };
  }, []);
  return lists;
}

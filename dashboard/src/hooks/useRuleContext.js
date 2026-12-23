import { useEffect, useState } from 'react';
import api from '../api';
import { useStages } from './useStages';

// Names a rule can use (tags, teams, staff…), for its form and its sentence. What the person may not
// read comes back empty.
const EMPTY = { subjects: [], tags: [], teams: [], staff: [], grades: [], orgs: [], taskTemplates: [], fields: [], slaPolicies: [], skills: [] };
const list = v => (Array.isArray(v) ? v : []);
export default function useRuleContext() {
  const [ctx, setCtx] = useState(EMPTY);
  const stages = useStages();
  useEffect(() => {
    let live = true;
    const urls = ['/teams/options', '/teams', '/tickets/staff', '/grades', '/organizations', '/task-templates', '/fields', '/sla-policies', '/skills'];
    Promise.all(urls.map(u => api.get(u).then(r => r.data).catch(() => null))).then(([o, teams, staff, grades, orgs, tt, fields, sla, skills]) => {
      if (live) setCtx({ subjects: list(o?.subjects), tags: list(o?.tags), teams: list(teams), staff: list(staff), grades: list(grades), orgs: list(orgs), taskTemplates: list(tt?.templates), fields: list(fields), slaPolicies: list(sla?.policies), skills: list(skills?.skills) });
    });
    return () => { live = false; };
  }, []);
  return { ...ctx, stages };
}

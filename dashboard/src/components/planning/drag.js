// What is dragged in the planning: a task (its date), or a slot of the shared planning shown (v22.3)
export const allowDrop = e => { if (['text/task', 'text/slot'].some(t => [...e.dataTransfer.types].includes(t))) e.preventDefault(); };
export function dropped(e, tasks, entries) {
  const key = e.dataTransfer.getData('text/slot');
  if (key) { const slot = entries.find(x => x.kind === 'slot' && x.item.key === key)?.item; return slot ? { slot, at: slot.startsAt } : null; }
  const task = tasks.find(k => k.id === Number(e.dataTransfer.getData('text/task')));
  return task ? { task, at: task.dueAt } : null;
}

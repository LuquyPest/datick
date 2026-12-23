// The identity asked again before a sensitive setting (v16.0, utils/identityCheck.js on the server).
// api.js calls askIdentity() on a refusal; components/IdentityDialog.jsx shows the window and settles
// it. Several refused requests share one window.
let show = null, pending = null;
export const onAsk = fn => { show = fn; return () => { if (show === fn) show = null; }; };
export function askIdentity(methods) {
  if (!show) return Promise.resolve(false);
  pending ||= new Promise(resolve => show({ methods, done: ok => { pending = null; resolve(ok); } }));
  return pending;
}

import { ask } from './ask';

// v23.4: a record saved while somebody else changed it (409 with « conflict »). What was typed is kept; the
// person says whether it replaces the other's. send(version) sends, latest() reads the version there is now
export async function saveOver(send, version, latest, message) {
  try { return await send(version); } catch (err) {
    if (err.response?.status !== 409 || !err.response.data?.conflict || !await ask(message, 'Remplacer')) throw err;
    return send(await latest());
  }
}

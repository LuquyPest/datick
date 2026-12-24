import React, { useState } from 'react';
import { AlertTriangle, CheckCircle2, Info } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../../api';
import { PRIMARY } from '../../../components/RecordPage';

const BOX = 'w-full bg-surface border border-overlay/8 rounded-lg px-3 py-2 text-sm text-ink-1';
// The Discord server of a space: linked (the bot is invited there, the space takes the server's ID when it
// arrives), or unlinked (the bot leaves, the space and its tickets stay)
export default function Discord({ space, onChange }) {
  const { linked, present, serverId } = space.discord;
  const [id, setId] = useState(''), [confirm, setConfirm] = useState(''), [url, setUrl] = useState(null), [busy, setBusy] = useState(false);
  const run = async fn => { setBusy(true); try { await fn(); } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); } setBusy(false); };
  const link = () => run(async () => { const { data } = await api.post(`/instance/guilds/${space.id}/discord/link`, { discordGuildId: id }); setUrl(data.url); });
  const unlink = () => run(async () => {
    const { data } = await api.post(`/instance/guilds/${space.id}/discord/unlink`, { confirm });
    toast.success(data.openTickets ? `Serveur Discord délié : ${data.openTickets} ticket(s) ouvert(s) continuent dans le dashboard` : 'Serveur Discord délié');
    onChange();
  });
  const [Icon, tone, text] = !linked ? [Info, 'text-ink-3', 'Cet espace n\'est relié à aucun serveur Discord : ses tickets passent par le dashboard, l\'espace membre et l\'e-mail.']
    : present === null ? [Info, 'text-ink-3', 'Discord n\'est pas joignable pour le moment : la présence du bot n\'a pas pu être vérifiée.']
      : present ? [CheckCircle2, 'text-emerald-400', 'Le bot est sur le serveur Discord.'] : [AlertTriangle, 'text-amber-400', 'Le bot n\'est plus sur le serveur Discord. Invite-le de nouveau pour que les tickets de Discord arrivent.'];
  return (
    <div className="space-y-4">
      <div className="flex items-start gap-3 rounded-2xl border border-overlay/6 bg-surface-card px-4 py-3">
        <Icon size={17} aria-hidden="true" className={`shrink-0 mt-0.5 ${tone}`} />
        <div className="min-w-0 text-sm text-ink-2"><p>{text}</p>{serverId && <p className="text-xs text-ink-3 mt-1"><span>Identifiant du serveur Discord</span>{' : '}<code translate="no" className="wrap-anywhere">{serverId}</code></p>}</div>
      </div>
      {!linked ? (
        <section className="rounded-2xl border border-overlay/6 bg-surface-card p-4 space-y-3" aria-labelledby="relier">
          <h2 id="relier" className="text-sm font-semibold text-ink-1">Relier à un serveur Discord</h2>
          {url ? (
            <>
              <p className="text-sm text-ink-2">Invite le bot sur ce serveur avec ce lien (valable une heure). Dès qu'il arrive, l'espace devient celui du serveur : tickets, réglages et équipe sont conservés.</p>
              <a href={url} target="_blank" rel="noopener noreferrer" className="inline-block px-4 py-2 rounded-lg bg-[#4752c4] text-white text-sm font-semibold">Inviter le bot</a>
              <p className="text-xs text-ink-3">Les personnes connectées à cet espace devront le rechoisir dans Mes espaces.</p>
            </>
          ) : (
            <>
              <p className="text-xs text-ink-3">Identifiant du serveur Discord (clic droit sur le serveur → Copier l'identifiant, mode développeur activé).</p>
              <input value={id} onChange={e => setId(e.target.value.trim())} inputMode="numeric" placeholder="123456789012345678" aria-label="Identifiant du serveur Discord" className={BOX} />
              <button type="button" onClick={link} disabled={busy || !id} className={PRIMARY}>Préparer l'invitation</button>
            </>
          )}
        </section>
      ) : (
        <section className="rounded-2xl border border-overlay/6 bg-surface-card p-4 space-y-3" aria-labelledby="delier">
          <h2 id="delier" className="text-sm font-semibold text-ink-1">Délier du serveur Discord</h2>
          <p className="text-xs text-ink-3">Le bot quitte le serveur Discord. L'espace, ses réglages, son équipe et ses tickets restent ; les tickets ouverts continuent dans le dashboard, par MP et par e-mail, sans salon.</p>
          <label className="block text-xs text-ink-3"><span>Pour confirmer, recopie le nom de l'espace :</span> <strong className="text-ink-2" translate="no">{space.name}</strong>
            <input value={confirm} onChange={e => setConfirm(e.target.value)} className={`${BOX} mt-1`} />
          </label>
          <button type="button" onClick={unlink} disabled={busy || confirm.trim() !== space.name} className="px-3 py-2 rounded-lg bg-red-600/15 text-red-300 border border-red-600/30 text-xs font-semibold disabled:opacity-50">Délier</button>
        </section>
      )}
    </div>
  );
}

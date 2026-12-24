import React, { useEffect, useState } from 'react';
import { Loader2, RefreshCw } from 'lucide-react';
import api from '../api';
import toast from 'react-hot-toast';
import useLeaveGuard from '../hooks/useLeaveGuard';
import TestButton from './TestButton';
import { SaveStep, Steps } from './Connections';
import { INPUT, KEPT, Prepare, Text } from './MessagingSettings';
import { SECONDARY } from './RecordPage';
import { fmtDate } from '../utils/format';

// Paramètres → Intégrations → CRM (v7, utils/crm.js): HubSpot or Salesforce, read only — the
// requester's card on the ticket view, and the companies and contacts synchronised.
const PREPARE = {
  hubspot: { list: ['Crée une application privée dans HubSpot.', 'Donne-lui la lecture des contacts et des entreprises.', 'Copie son jeton (pat-…).'], href: 'https://app.hubspot.com/', name: 'HubSpot' },
  salesforce: { list: ['Crée une application connectée dans Salesforce, avec le flux « Client Credentials ».', 'Note son Client ID et son Client secret.'], href: 'https://login.salesforce.com/', name: 'Salesforce' },
};
const from = d => ({ provider: d.provider || '', portalId: d.portalId || '', instanceUrl: d.instanceUrl || '', clientId: d.clientId || '', dailySync: !!d.dailySync, token: '', clientSecret: '' });

export function CrmBody({ x, active, onSaved }) {
  const [s, setS] = useState(null);
  const [form, setForm] = useState(from({}));
  const [busy, setBusy] = useState(false), [touched, setTouched] = useState(false);
  useLeaveGuard(touched);
  const take = d => { setS(d); setForm(from(d)); setTouched(false); };
  const load = () => api.get('/crm/settings').then(r => take(r.data)).catch(() => setS(false));
  useEffect(() => { load(); }, []);
  if (s === null) return <Loader2 size={16} className="animate-spin text-ink-4" />;
  if (!s) return <p className="text-xs text-ink-3">Indisponible.</p>;
  const set = (k, v) => { setTouched(true); setForm(f => ({ ...f, [k]: v })); };
  const save = async () => {
    setBusy(true);
    try { const r = await api.put('/crm/settings', form.provider ? form : { provider: null }); take(r.data); onSaved(); toast.success('CRM enregistré'); }
    catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
    finally { setBusy(false); }
  };
  const sync = async () => {
    setBusy(true);
    try { const { data } = await api.post('/crm/sync'); toast.success(`Organisations : ${data.organizations.created} créée(s), ${data.organizations.updated} mise(s) à jour · contacts : ${data.contacts.created} créé(s), ${data.contacts.updated} mis à jour`); load(); }
    catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
    finally { setBusy(false); onSaved(); }
  };
  const p = form.provider, same = s.provider === p, has = !!s.provider && same;
  const text = (k, label, ph, more) => <Text label={label} value={form[k]} onChange={e => set(k, e.target.value)} placeholder={ph} {...more} />;
  const button = <SaveStep busy={busy} dirty={touched} onClick={save} />;
  const steps = [
    { id: 'preparer', title: 'Préparer chez le service', done: has, body: <Prepare {...PREPARE[p]} /> },
    { id: 'cles', title: 'Coller les clés', done: has, hint: 'Chiffrées à l\'enregistrement, elles ne reviennent jamais dans cette page.', body: <>
      <div className="grid gap-2.5 sm:grid-cols-2">
        {p === 'hubspot' ? <>
          {text('token', 'Jeton HubSpot', s.hasToken && same ? KEPT : 'pat-…', { type: 'password' })}
          {text('portalId', 'ID du portail (liens vers les fiches, facultatif)', '', { onChange: e => set('portalId', e.target.value.replace(/\D/g, '')) })}
        </> : <>
          {text('instanceUrl', 'Adresse de l\'instance Salesforce', 'https://societe.my.salesforce.com')}
          {text('clientId', 'Client ID Salesforce', '')}
          {text('clientSecret', 'Client secret Salesforce', s.hasSecret && same ? KEPT : '', { type: 'password' })}
          {text('token', 'Ou un jeton d\'accès (facultatif)', s.hasToken && same ? KEPT : '', { type: 'password' })}
        </>}
      </div>{button}</> },
    { id: 'verifier', title: 'Vérifier l\'accès', done: !!x?.okAt && x.state !== 'failed', body: <><p className="text-xs text-ink-3">Datick lit le compte avec les clés enregistrées. Rien n'est écrit, ni ici ni là-bas.</p><TestButton url="/crm/test" label="Vérifier" disabled={!has || touched} onDone={onSaved} /></> },
    { id: 'synchro', title: 'Reprendre les sociétés et les contacts', done: !!s.lastSync?.at, optional: true, body: <>
      <label className="flex items-center gap-2 text-xs text-ink-2"><input type="checkbox" checked={form.dailySync} onChange={e => set('dailySync', e.target.checked)} className="accent-primary" />Synchroniser les sociétés et contacts chaque nuit</label>
      <SaveStep busy={busy} dirty={touched} onClick={save}><button type="button" onClick={sync} disabled={busy || !has} className={SECONDARY}><RefreshCw size={12} aria-hidden="true" />Synchroniser maintenant</button></SaveStep>
      {s.lastSync?.at && <p className="text-xs text-ink-3">{`Dernière synchronisation : ${fmtDate(s.lastSync.at)}`}</p>}</> },
  ];
  return (
    <>
      <p className="text-xs text-ink-3">En lecture seule : la fiche du demandeur (société, propriétaire, valeur) sur chaque ticket, et la synchronisation des sociétés et des contacts vers les organisations et contacts de l'espace.</p>
      <label className="block text-[11px] font-semibold text-ink-3 max-w-xs">CRM
        <select value={p} onChange={e => set('provider', e.target.value)} className={`${INPUT} mt-1 font-normal`}><option value="">Aucun CRM</option><option value="hubspot">HubSpot</option><option value="salesforce">Salesforce</option></select>
      </label>
      {p ? <Steps key={p} steps={steps} active={active} label="Brancher le CRM" /> : touched && button}
    </>
  );
}

import React, { useState } from 'react';
import { Pencil, Pin, PinOff, Reply, Trash2 } from 'lucide-react';
import api from '../../api';
import toast from 'react-hot-toast';
import MessageContent from '../../components/MessageContent';
import { confirmToast } from '../../utils/confirmToast';
import { fmtDate } from '../../utils/format';

// What the staff writes about a contact: posts, one level of replies, pinned ones first
const input = 'w-full bg-surface border border-overlay/8 text-ink-1 placeholder-ink-4 rounded-xl px-3 py-2 text-sm focus:outline-hidden focus:border-primary/50';

export function PostForm({ onSubmit, placeholder, initial = '', submitLabel = 'Publier', onCancel }) {
  const [text, setText] = useState(initial);
  const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    const ok = await onSubmit(text.trim());
    setBusy(false);
    if (ok) setText('');
  };
  return (
    <form onSubmit={submit} className="space-y-2">
      <textarea value={text} onChange={e => setText(e.target.value)} rows={3} maxLength={2000} placeholder={placeholder} aria-label={placeholder} className={input} />
      <div className="flex justify-end gap-2">
        {onCancel && <button type="button" onClick={onCancel} className="px-3 py-1.5 text-xs text-ink-3 hover:text-ink-1">Annuler</button>}
        <button type="submit" disabled={!text.trim() || busy} className="px-3 py-1.5 rounded-lg bg-primary text-white text-xs font-semibold disabled:opacity-50">{submitLabel}</button>
      </div>
    </form>
  );
}

export function Post({ post, me, isFounder, canWrite, onChange, reply }) {
  const [editing, setEditing] = useState(false);
  const [replying, setReplying] = useState(false);
  const mine = post.author_id === me;
  const act = async (fn) => { try { const r = await fn(); onChange(r.data.posts); return true; } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); return false; } };
  const remove = async () => {
    if (!await confirmToast(post.parent_id ? 'Supprimer cette réponse ?' : 'Supprimer ce message et ses réponses ?')) return;
    act(() => api.delete(`/profiles/posts/${post.id}`));
  };
  return (
    <article className={`${reply ? 'ml-8 border-l-2 border-overlay/8 pl-3' : `rounded-2xl border ${post.pinned ? 'border-amber-500/30 bg-amber-500/5' : 'border-overlay/6 bg-surface-card'} p-4`}`}>
      <header className="flex flex-wrap items-center gap-2 text-xs">
        {post.pinned && <Pin size={12} className="text-amber-400" aria-label="Épinglé" />}
        <span className="font-semibold text-ink-1" translate="no">{post.author_tag}</span>
        <span className="text-ink-4">{fmtDate(post.created_at)}{post.edited_at ? ' · modifié' : ''}</span>
        <span className="ml-auto flex items-center gap-1">
          {canWrite && !reply && (
            <button onClick={() => act(() => api.patch(`/profiles/posts/${post.id}`, { pinned: !post.pinned }))} aria-label={post.pinned ? 'Désépingler' : 'Épingler'} title={post.pinned ? 'Désépingler' : 'Épingler (affiché dans chaque ticket du membre)'} className="p-1 text-ink-4 hover:text-ink-1">
              {post.pinned ? <PinOff size={12} /> : <Pin size={12} />}
            </button>
          )}
          {(mine || isFounder) && <button onClick={() => setEditing(e => !e)} aria-label="Modifier" className="p-1 text-ink-4 hover:text-ink-1"><Pencil size={12} /></button>}
          {(mine || isFounder) && <button onClick={remove} aria-label="Supprimer" className="p-1 text-ink-4 hover:text-red-400"><Trash2 size={12} /></button>}
        </span>
      </header>
      {editing
        ? <div className="mt-2"><PostForm initial={post.content} submitLabel="Enregistrer" placeholder="Message" onCancel={() => setEditing(false)}
            onSubmit={async text => { const ok = await act(() => api.patch(`/profiles/posts/${post.id}`, { content: text })); if (ok) setEditing(false); return ok; }} /></div>
        : <p className="mt-1.5 text-sm text-ink-2 whitespace-pre-wrap wrap-break-word"><MessageContent text={post.content} /></p>}
      {!reply && (
        <div className="mt-3 space-y-3">
          {post.replies.map(r => <Post key={r.id} post={r} me={me} isFounder={isFounder} canWrite={canWrite} onChange={onChange} reply />)}
          {canWrite && (replying
            ? <div className="ml-8"><PostForm placeholder="Ta réponse" submitLabel="Répondre" onCancel={() => setReplying(false)}
                onSubmit={async text => { const ok = await act(() => api.post(`/profiles/${encodeURIComponent(post.member_id)}/posts`, { content: text, parentId: post.id })); if (ok) setReplying(false); return ok; }} /></div>
            : <button onClick={() => setReplying(true)} className="ml-8 inline-flex items-center gap-1 text-[11px] text-ink-3 hover:text-ink-1"><Reply size={11} /> Répondre{post.replies.length ? ` (${post.replies.length})` : ''}</button>)}
        </div>
      )}
    </article>
  );
}

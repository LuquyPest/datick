import React, { useRef, useState } from 'react';
import { Navigate, useParams, useSearchParams } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { useKb } from '../components/kb/kbShared';
import KbArticle from './kb/KbArticle';
import KbEditor from './kb/KbEditor';
import KbList from './kb/KbList';

// Base de connaissances: /faq (list), /faq/ID (read), /faq/ID/modifier and /faq/nouveau (write). One
// route for all, so that a new article saved while it is written keeps its page. The addresses of
// before, « ?article=ID » (suggested in a ticket) and « ?edit=ID », still open the article.
export default function Faq() {
  const kb = useKb();
  const { '*': path = '' } = useParams();
  const [params] = useSearchParams();
  const old = ['article', 'edit'].map(k => [k, Number(params.get(k))]).find(([, v]) => v > 0);
  if (!path && old) return <Navigate to={`/faq/${old[1]}${old[0] === 'edit' ? '/modifier' : ''}`} replace />;
  if (!kb.data) return <div className="flex justify-center py-24"><Loader2 size={20} className="animate-spin text-ink-3" /></div>;
  if (!path) return <KbList kb={kb} />;
  const m = /^(?:(nouveau)|(\d+)(\/modifier)?)\/?$/.exec(path);
  if (!m) return <Navigate to="/faq" replace />;
  if (m[1] || m[3]) return <EditorPage kb={kb} id={m[1] ? null : Number(m[2])} />;
  return <KbArticle kb={kb} id={Number(m[2])} />;
}

// Another article opened from the editor starts its own editor; the one just created does not
function EditorPage({ kb, id }) {
  const [seen, setSeen] = useState({ id, n: 0 });
  const created = useRef(null);
  if (seen.id !== id) setSeen(s => ({ id, n: created.current === id ? s.n : s.n + 1 }));
  return <KbEditor key={seen.n} kb={kb} id={id} onCreated={v => { created.current = v; }} />;
}

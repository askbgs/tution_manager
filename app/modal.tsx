'use client';
import { useEffect, useRef, useState } from 'react';
import { useRouter, usePathname, useSearchParams } from 'next/navigation';
import { Icon } from './icons';

/** A button that opens a popup window. `openParam` lets a link such as /students?add=1 open it directly. */
export function ModalButton({ label, icon, title, sub, openParam, children }: { label: string; icon?: React.ReactNode; title: string; sub?: string; openParam?: string; children: React.ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null), router = useRouter(), path = usePathname(), sp = useSearchParams();
  const open = () => ref.current?.showModal();
  useEffect(() => {
    if (openParam && sp.get(openParam)) { open(); const q = new URLSearchParams(sp); q.delete(openParam); router.replace(q.size ? `${path}?${q}` : path, { scroll: false }); }
  }, [openParam, sp, path, router]);
  return <>
    <button type="button" className="btn" onClick={open}>{icon}{label}</button>
    <dialog ref={ref} className="dlg" aria-labelledby="dlg-title" onClick={(e) => { if (e.target === ref.current) ref.current?.close(); }}>
      <div className="dlg-head"><div><h2 id="dlg-title">{title}</h2>{sub && <p className="muted">{sub}</p>}</div>
        <button type="button" className="iconbtn" aria-label="Close" onClick={() => ref.current?.close()}><Icon name="x" /></button></div>
      {children}
    </dialog></>;
}

/** Submits to a server action without a page reload. Errors show in place and typed values stay. */
export function ActionForm({ action, submit, cancel, saving, children }: { action: (f: FormData) => Promise<{ error: string } | void>; submit: string; cancel: string; saving: string; children: React.ReactNode }) {
  const [error, setError] = useState(''), [busy, setBusy] = useState(false), body = useRef<HTMLDivElement>(null);
  return <form className="sform dlg-form" onSubmit={async (e) => {
    e.preventDefault(); if (busy) return;
    setBusy(true); setError('');
    try { const r = await action(new FormData(e.currentTarget)); if (r?.error) { setError(r.error); body.current?.scrollTo({ top: 0, behavior: 'smooth' }); } }
    finally { setBusy(false); }
  }}>
    <div className="dlg-body" ref={body}>{error && <p className="note err" role="alert">{error}</p>}{children}</div>
    <div className="dlg-foot"><button type="button" className="secondary" onClick={(e) => (e.currentTarget.closest('dialog') as HTMLDialogElement | null)?.close()}>{cancel}</button>
      <button disabled={busy}>{busy ? saving : submit}</button></div>
  </form>;
}

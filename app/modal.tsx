'use client';
import { Fragment, useEffect, useId, useRef, useState } from 'react';
import { useRouter, usePathname, useSearchParams } from 'next/navigation';
import { Icon } from './icons';

/** A button that opens a popup window. `openParam` lets a link such as /students?add=1 open it directly. */
export function ModalButton({ label, icon, title, sub, openParam, variant, children }: { label: string; icon?: React.ReactNode; title: string; sub?: string; openParam?: string; variant?: 'secondary'; children: React.ReactNode }) {
  const tid = useId(), ref = useRef<HTMLDialogElement>(null), router = useRouter(), path = usePathname(), sp = useSearchParams();
  // Each opening starts with a fresh form: no old error or half-typed values from last time.
  const [round, setRound] = useState(0), open = () => { setRound((n) => n + 1); ref.current?.showModal(); };
  // A saved form redirects, often to this same page with a result message: close the popup when that message arrives.
  useEffect(() => { if (ref.current?.open && ['ok', 'warn', 'err'].some((k) => sp.has(k))) ref.current.close(); }, [sp]);
  useEffect(() => {
    if (openParam && sp.get(openParam)) { open(); const q = new URLSearchParams(sp); q.delete(openParam); router.replace(q.size ? `${path}?${q}` : path, { scroll: false }); }
  }, [openParam, sp, path, router]);
  return <>
    <button type="button" className={`btn${variant ? ` ${variant}` : ''}`} onClick={open}>{icon}{label}</button>
    {/* Closes only with × or Cancel: Esc and clicks outside are ignored, so a half-filled form is never lost by accident. */}
    <dialog ref={ref} className="dlg" aria-labelledby={tid} onCancel={(e) => e.preventDefault()}>
      <div className="dlg-head"><div><h2 id={tid}>{title}</h2>{sub && <p className="muted">{sub}</p>}</div>
        <button type="button" className="iconbtn" aria-label="Close" onClick={() => ref.current?.close()}><Icon name="x" /></button></div>
      <Fragment key={round}>{children}</Fragment>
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

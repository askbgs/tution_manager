'use client';
import { useState } from 'react';
export function ResetPassword({ userId, action }: { userId: number; action: (f: FormData) => Promise<{ password?: string; error?: string }> }) {
  const [r, setR] = useState<{ password?: string; error?: string } | null>(null), [busy, setBusy] = useState(false);
  if (r?.password) return <span className="temppw">Temporary password: <code>{r.password}</code> <small className="muted">Share it privately; it is shown once.</small></span>;
  return <form onSubmit={async (e) => { e.preventDefault(); if (!confirm('Set a new temporary password for this user? Their old password stops working.')) return;
    setBusy(true); const f = new FormData(); f.set('user_id', String(userId)); setR(await action(f)); setBusy(false); }}>
    <button className="secondary sm" disabled={busy}>Reset password</button>{r?.error && <small className="danger-text"> {r.error}</small>}</form>;
}

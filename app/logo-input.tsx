'use client';
import { useState } from 'react';

/** Logo upload with a preview of the chosen file before saving. */
export function LogoInput({ current, initial, l }: { current: string | null; initial: string; l: { choose: string; change: string; remove: string; hint: string; tooBig: string } }) {
  const [src, setSrc] = useState(current), [err, setErr] = useState(''), [removed, setRemoved] = useState(false);
  return <div className="logoin">
    <span className="logoprev">{src && !removed ? <img src={src} alt="" /> : <span className="logo">{initial}</span>}</span>
    <div className="logoin-ctl">
      <label className="btn secondary sm"><input type="file" name="logo" accept="image/png,image/jpeg,image/webp" hidden onChange={(e) => {
        const f = e.target.files?.[0]; setErr(''); if (!f) return;
        if (f.size > 300 * 1024) { setErr(l.tooBig); e.target.value = ''; return; }
        setRemoved(false); setSrc(URL.createObjectURL(f));
      }} />{current || src ? l.change : l.choose}</label>
      {current && <label className="check small"><input type="checkbox" name="remove_logo" checked={removed} onChange={(e) => setRemoved(e.target.checked)} />{l.remove}</label>}
      <small className="hint">{l.hint}</small>
      {err && <small className="slot-err">{err}</small>}
    </div>
  </div>;
}

'use client';
import { useEffect, useRef, useState } from 'react';
import { Icon } from './icons';

type Tone = 'ok' | 'err' | 'warn';
const ICON: Record<Tone, string> = { ok: 'tick', err: 'xcircle', warn: 'alert' };
const LIFE: Record<Tone, number> = { ok: 4500, warn: 7000, err: 9000 };

/** A message that slides in at the top, closes itself after a few seconds (not while hovered) and can be closed by hand. */
export function Toast({ tone, msg, closeLabel = 'Close' }: { tone: Tone; msg: string; closeLabel?: string }) {
  const [out, setOut] = useState(false), [paused, setPaused] = useState(false), left = useRef(LIFE[tone]), started = useRef(0);
  useEffect(() => { // a refresh should not show the message again
    const u = new URL(location.href);
    if (u.searchParams.has('ok') || u.searchParams.has('err') || u.searchParams.has('warn')) { ['ok', 'err', 'warn'].forEach((k) => u.searchParams.delete(k)); history.replaceState(history.state, '', u.pathname + u.search + u.hash); }
  }, []);
  useEffect(() => {
    if (out || paused) return;
    started.current = Date.now();
    const id = setTimeout(() => setOut(true), left.current);
    return () => { clearTimeout(id); left.current -= Date.now() - started.current; };
  }, [out, paused]);
  useEffect(() => { const k = (e: KeyboardEvent) => e.key === 'Escape' && setOut(true); addEventListener('keydown', k); return () => removeEventListener('keydown', k); }, []);
  return <div className={`note ${tone} toast ${out ? 'out' : ''} ${paused ? 'paused' : ''}`} role={tone === 'ok' ? 'status' : 'alert'} aria-live={tone === 'ok' ? 'polite' : 'assertive'}
    onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)} onFocus={() => setPaused(true)} onBlur={() => setPaused(false)}>
    <span className="tico"><Icon name={ICON[tone]} /></span><span className="tmsg">{msg}</span>
    <button type="button" className="tclose" aria-label={closeLabel} onClick={() => setOut(true)}><Icon name="x" /></button>
    <i className="tlife" style={{ animationDuration: `${LIFE[tone]}ms` }} /></div>;
}

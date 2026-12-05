'use client';
import { useEffect, useState } from 'react';

/** "Send a new code" that counts down the wait before it can be pressed again. */
export function ResendButton({ wait, label }: { wait: number; label: string }) {
  const [left, setLeft] = useState(wait);
  useEffect(() => {
    if (left <= 0) return;
    const t = setTimeout(() => setLeft((x) => x - 1), 1000);
    return () => clearTimeout(t);
  }, [left]);
  return <button className="linkbtn" disabled={left > 0} aria-live="polite">{label}{left > 0 ? ` (${left}s)` : ''}</button>;
}

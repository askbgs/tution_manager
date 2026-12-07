'use client';
import { useState } from 'react';
import { Icon } from './icons';

/** × button that closes the pop-up it sits in. Esc and clicks outside don't close it, so a half-edited fee isn't lost by accident. */
export function PopClose({ label }: { label: string }) {
  return <button type="button" className="popclose" aria-label={label} title={label} onClick={(e) => { const d = e.currentTarget.closest('details'); if (d) d.open = false; }}><Icon name="x" /></button>;
}
/** Amount box on the Fees page: a full-payment course fee must be paid in full; other fees can be paid in part, with a "half" shortcut. */
export function PayAmount({ balance, full, due, today, l }: { balance: number; full: boolean; due: string; today: string; l: { amount: string; half: string; whole: string; fullOnly: string; nextDue: string } }) {
  const [v, setV] = useState((balance / 100).toFixed(2));
  if (full) return <span className="amt locked" title={l.fullOnly}><em>LKR</em><input name="amount" readOnly value={(balance / 100).toFixed(2)} aria-label={l.amount} /><Icon name="lock" /></span>;
  const half = Math.round(balance / 2) / 100, isHalf = Number(v) === half;
  // Paying less than the balance: the rest can be given a new due date (optional; empty keeps the current one).
  const part = Number(v) > 0 && Math.round(Number(v) * 100) < balance;
  return <>
    <span className="amt"><em>LKR</em><input name="amount" inputMode="decimal" aria-label={l.amount} value={v} onChange={(e) => setV(e.target.value)} />
      {balance >= 2 && <button type="button" className="halfbtn" onClick={() => setV(isHalf ? (balance / 100).toFixed(2) : half.toFixed(2))} title={isHalf ? l.whole : l.half}>{isHalf ? l.whole : '½'}</button>}</span>
    {part && <label className="nextdue"><span>{l.nextDue}</span><input type="date" name="next_due" min={today} defaultValue={due >= today ? due : ''} /></label>}
  </>;
}

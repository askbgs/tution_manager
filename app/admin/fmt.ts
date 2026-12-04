import { status } from '@/lib/plans';
export const when = (d: Date | string | null) => d ? new Date(d).toLocaleString('en-GB', { timeZone: 'Asia/Colombo', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—';
export const day = (d: Date | string | null) => d ? new Date(d).toLocaleDateString('en-GB', { timeZone: 'Asia/Colombo', day: 'numeric', month: 'short', year: 'numeric' }) : '—';
/** Status label and tone for a client row. */
export function clientState(i: any) {
  const s = status(i);
  if (s.suspended) return { s, label: 'Paused', tone: 'bad' };
  if (!s.active) return { s, label: s.trial ? 'Trial ended' : 'Plan ended', tone: 'bad' };
  if (s.trial) return { s, label: `Trial · ${s.daysLeft}d left`, tone: s.daysLeft <= 3 ? 'warn' : 'info' };
  return { s, label: `${s.plan.name} · until ${s.end}`, tone: s.daysLeft <= 5 ? 'warn' : 'good' };
}

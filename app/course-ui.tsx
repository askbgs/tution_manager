import { endsOn } from '@/lib/courses';
import { today } from '@/lib/util';

export type BatchState = 'upcoming' | 'running' | 'ended' | 'completed';
/** Where a batch stands: not started, running (month x of n), past its end date, or closed. */
export function batchState(b: { starts_on: string; active: boolean }, months: number) {
  const d = today(), ends = endsOn(b.starts_on, months);
  const state: BatchState = !b.active ? 'completed' : d < b.starts_on ? 'upcoming' : d > ends ? 'ended' : 'running';
  const [ys, ms] = b.starts_on.split('-').map(Number), [yd, md] = d.split('-').map(Number);
  const month = Math.min(months, Math.max(1, (yd - ys) * 12 + (md - ms) + (Number(d.slice(8)) >= Number(b.starts_on.slice(8)) ? 1 : 0)));
  return { state, ends, month };
}
export const STATE_TONE: Record<BatchState, string> = { upcoming: 'info', running: 'good', ended: 'warn', completed: '' };
export const STATE_LABEL: Record<BatchState, string> = { upcoming: 'Starts soon', running: 'Running', ended: 'Ended', completed: 'Completed' };
export const fmtDay = (d: string) => new Date(d + 'T00:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

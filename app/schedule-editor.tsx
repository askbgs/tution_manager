'use client';
import { useState } from 'react';
import { Icon } from './icons';

type Slot = { days: number[]; start: string; end: string };
type L = { days: string[]; start: string; end: string; add: string; remove: string; none: string; pickDay: string; endAfter: string; weekdays: string; weekend: string };

/** Class times: each row is one or more days sharing a start and end time. Sent to the server as JSON in "sessions". */
export function ScheduleEditor({ initial, l }: { initial: Slot[]; l: L }) {
  const [rows, setRows] = useState<Slot[]>(initial.length ? initial : [{ days: [], start: '', end: '' }]);
  const set = (i: number, p: Partial<Slot>) => setRows((r) => r.map((x, j) => (j === i ? { ...x, ...p } : x)));
  const toggle = (i: number, d: number) => set(i, { days: rows[i].days.includes(d) ? rows[i].days.filter((x) => x !== d) : [...rows[i].days, d].sort() });
  const used = rows.filter((r) => r.days.length || r.start || r.end);
  return <div className="sched">
    <input type="hidden" name="sessions" value={JSON.stringify(used)} />
    {rows.map((r, i) => {
      const noDay = !r.days.length && !!(r.start || r.end), badTime = !!r.start && !!r.end && r.end <= r.start;
      return <div key={i} className={`slot ${noDay || badTime ? 'bad' : ''}`}>
        <div className="slot-days" role="group" aria-label={l.days.join(', ')}>
          {l.days.map((name, j) => <button key={j} type="button" className={`dchip ${r.days.includes(j + 1) ? 'on' : ''}`} aria-pressed={r.days.includes(j + 1)} onClick={() => toggle(i, j + 1)}>{name}</button>)}
          <span className="slot-quick">
            <button type="button" className="linkbtn" onClick={() => set(i, { days: [1, 2, 3, 4, 5] })}>{l.weekdays}</button>
            <button type="button" className="linkbtn" onClick={() => set(i, { days: [6, 7] })}>{l.weekend}</button>
          </span>
        </div>
        <div className="slot-times">
          <label><span>{l.start}</span><input type="time" value={r.start} required={r.days.length > 0} onChange={(e) => set(i, { start: e.target.value })} aria-label={`${l.start} ${i + 1}`} /></label>
          <span className="slot-dash">–</span>
          <label><span>{l.end}</span><input type="time" value={r.end} required={r.days.length > 0} min={r.start || undefined} onChange={(e) => set(i, { end: e.target.value })} aria-label={`${l.end} ${i + 1}`} /></label>
          <button type="button" className="iconbtn danger" title={l.remove} aria-label={`${l.remove} ${i + 1}`}
            onClick={() => setRows((x) => (x.length > 1 ? x.filter((_, j) => j !== i) : [{ days: [], start: '', end: '' }]))}><Icon name="trash" /></button>
        </div>
        {noDay && <small className="slot-err">{l.pickDay}</small>}
        {badTime && <small className="slot-err">{l.endAfter}</small>}
      </div>;
    })}
    <button type="button" className="btn secondary sm" onClick={() => setRows((r) => [...r, { days: [], start: r[r.length - 1]?.start ?? '', end: r[r.length - 1]?.end ?? '' }])}><Icon name="plus" />{l.add}</button>
    {!used.length && <small className="muted">{l.none}</small>}
  </div>;
}

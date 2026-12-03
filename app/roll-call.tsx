'use client';
import { useState } from 'react';
import { Avatar } from './student-ui';
type Row = { id: number; name: string; present: boolean | null };
export function RollCall({ rows, classId, day, action, l }: { rows: Row[]; classId: number; day: string; action: (f: FormData) => Promise<void>; l: Record<string, string> }) {
  const [p, setP] = useState<Record<number, boolean>>(() => Object.fromEntries(rows.map((r) => [r.id, r.present ?? true])));
  const n = rows.filter((r) => p[r.id]).length, pct = rows.length ? Math.round((100 * n) / rows.length) : 0, saved = rows.some((r) => r.present !== null);
  const all = (v: boolean) => setP(Object.fromEntries(rows.map((r) => [r.id, v])));
  return <form action={action} className="roll">
    <input type="hidden" name="class_id" value={classId} /><input type="hidden" name="day" value={day} />
    <div className="card rollhead">
      <div className="ring" style={{ ['--p' as string]: pct }}><b>{pct}%</b></div>
      <div className="rollsum"><b>{n} / {rows.length}</b><span className="muted">{l.present}</span>{saved ? <span className="badge good">{l.saved}</span> : <span className="badge warn">{l.notSaved}</span>}</div>
      <div className="rollbtns"><button type="button" className="secondary sm" onClick={() => all(true)}>{l.allPresent}</button><button type="button" className="secondary sm" onClick={() => all(false)}>{l.allAbsent}</button></div>
    </div>
    <div className="rlist">{rows.map((r) => <label key={r.id} className={`rrow ${p[r.id] ? 'in' : 'out'}`}>
      <input type="hidden" name="shown" value={r.id} />
      <Avatar name={r.name} size={40} /><span className="rname">{r.name}<small>{p[r.id] ? l.here : l.away}</small></span>
      <input type="checkbox" name="present" value={r.id} aria-label={r.name} checked={!!p[r.id]} onChange={(e) => setP({ ...p, [r.id]: e.target.checked })} />
    </label>)}</div>
    <div className="savebar sticky"><span className="muted">{rows.length - n} {l.absentWill}</span><button>{l.save}</button></div>
  </form>;
}

import Link from 'next/link';
import { DAYS, span } from '@/lib/schedule';

export type Slot = { weekday: number; starts: string; ends: string; title: string; sub?: string; href?: string };
/** A week of class times, one column per day (one list per day on phones). Today is marked. */
export function Timetable({ slots, lang, todayDow, empty }: { slots: Slot[]; lang: 'en' | 'ta'; todayDow: number; empty: string }) {
  if (!slots.length) return <p className="muted">{empty}</p>;
  const days = [1, 2, 3, 4, 5, 6, 7].filter((d) => d <= 5 || slots.some((s) => s.weekday === d));
  return <div className="ttable" style={{ ['--days' as string]: days.length }}>
    {days.map((d) => {
      const list = slots.filter((s) => s.weekday === d).sort((a, b) => a.starts.localeCompare(b.starts));
      return <div key={d} className={`tday ${d === todayDow ? 'today' : ''}`}><b className="tdname">{DAYS[lang][d - 1]}</b>
        {list.length === 0 ? <span className="tfree">—</span> : list.map((s, i) => {
          const inner = <><small>{span(s)}</small><b>{s.title}</b>{s.sub && <small className="muted">{s.sub}</small>}</>;
          return s.href ? <Link key={i} href={s.href} className="tslot">{inner}</Link> : <div key={i} className="tslot">{inner}</div>;
        })}</div>;
    })}
  </div>;
}

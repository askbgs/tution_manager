import { UserError } from './util';

/** One weekly class time. weekday: Mon=1 ... Sun=7 (ISO), times as HH:MM. */
export type Session = { weekday: number; starts: string; ends: string };
/** A row in the form: several days that share the same start and end time. */
export type Slot = { days: number[]; start: string; end: string };

export const DAYS = {
  en: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
  ta: ['திங்கள்', 'செவ்வாய்', 'புதன்', 'வியாழன்', 'வெள்ளி', 'சனி', 'ஞாயிறு'],
};
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
const hm = (v: string) => String(v).slice(0, 5);

/** 08:00 -> 8.00 AM, 16:30 -> 4.30 PM */
export function clock(v: string) {
  const [h, m] = hm(v).split(':').map(Number);
  return `${((h + 11) % 12) + 1}.${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
}
export const span = (s: { starts: string; ends: string }) => `${clock(s.starts)} – ${clock(s.ends)}`;

/** Group sessions back into form rows: the same times on several days become one row. */
export function toSlots(sessions: Session[]): Slot[] {
  const m = new Map<string, Slot>();
  for (const s of [...sessions].sort((a, b) => a.weekday - b.weekday)) {
    const k = `${hm(s.starts)}-${hm(s.ends)}`;
    if (!m.has(k)) m.set(k, { days: [], start: hm(s.starts), end: hm(s.ends) });
    m.get(k)!.days.push(s.weekday);
  }
  return [...m.values()].sort((a, b) => a.days[0] - b.days[0] || a.start.localeCompare(b.start));
}

/** "Sat, Sun 8.00 AM – 10.30 AM · Wed 4.00 PM – 6.00 PM" */
export function summary(sessions: Session[] | null | undefined, lang: 'en' | 'ta' = 'en') {
  if (!sessions?.length) return '';
  return toSlots(sessions).map((s) => `${s.days.map((d) => DAYS[lang][d - 1]).join(', ')} ${clock(s.start)} – ${clock(s.end)}`).join(' · ');
}

/** Read the form's JSON, check it, and expand it to one session per day. */
export function parseSlots(raw: string): Session[] {
  let rows: unknown;
  try { rows = JSON.parse(raw || '[]'); } catch { throw new UserError('Could not read the class times. Please try again.'); }
  if (!Array.isArray(rows)) throw new UserError('Could not read the class times. Please try again.');
  const out: Session[] = [];
  for (const r of rows as any[]) {
    const days = Array.isArray(r?.days) ? [...new Set(r.days.map(Number))] as number[] : [];
    const start = String(r?.start ?? ''), end = String(r?.end ?? '');
    if (!days.length && !start && !end) continue; // an empty row is ignored
    if (!days.length) throw new UserError('Choose at least one day for each class time');
    if (days.some((d) => !Number.isInteger(d) || d < 1 || d > 7)) throw new UserError('Choose valid days');
    if (!HHMM.test(start) || !HHMM.test(end)) throw new UserError('Enter a start time and an end time for each class time');
    if (end <= start) throw new UserError(`The end time must be after the start time (${clock(start)})`);
    for (const d of days) out.push({ weekday: d, starts: start, ends: end });
  }
  if (out.length > 28) throw new UserError('Up to 28 class times per class');
  const byDay = [...out].sort((a, b) => a.weekday - b.weekday || a.starts.localeCompare(b.starts));
  for (let i = 1; i < byDay.length; i++) {
    const a = byDay[i - 1], b = byDay[i];
    if (a.weekday === b.weekday && b.starts < a.ends)
      throw new UserError(`Two class times overlap on ${DAYS.en[a.weekday - 1]} (${span(a)} and ${span(b)})`);
  }
  return byDay;
}

/** SQL for a class row: its sessions as JSON, ordered. Use as a column: ${SESSIONS_SQL('c')} AS sessions */
export const SESSIONS_SQL = (alias: string) =>
  `COALESCE((SELECT json_agg(json_build_object('weekday', x.weekday, 'starts', to_char(x.starts,'HH24:MI'), 'ends', to_char(x.ends,'HH24:MI')) ORDER BY x.weekday, x.starts)
     FROM class_session x WHERE x.class_id = ${alias}.id), '[]'::json)`;

import type { Q } from './db';
import { addDays } from './plans';
import { UserError } from './util';

/** First day of the month n months after the month of `d` (YYYY-MM-DD). */
export function monthPlus(d: string, n: number) {
  const [y, m] = d.split('-').map(Number), k = y * 12 + (m - 1) + n;
  return `${Math.floor(k / 12)}-${String((k % 12) + 1).padStart(2, '0')}-01`;
}
/** Last day of a course that starts on `start` and runs `months` months. */
export const endsOn = (start: string, months: number) => {
  const [y, m, d] = start.split('-').map(Number), k = y * 12 + (m - 1) + months;
  const ny = Math.floor(k / 12), nm = (k % 12) + 1, last = new Date(Date.UTC(ny, nm, 0)).getUTCDate();
  return addDays(`${ny}-${String(nm).padStart(2, '0')}-${String(Math.min(d, last)).padStart(2, '0')}`, -1);
};
/** How many course months had already started before `day` (months before the month of `day`). */
export const monthsPassed = (start: string, day: string, months: number) => {
  const a = start.slice(0, 7).split('-').map(Number), b = day.slice(0, 7).split('-').map(Number);
  return Math.max(0, Math.min(months, (b[0] - a[0]) * 12 + (b[1] - a[1])));
};

type Bill = { kind: string; seq?: number | null; of_months?: number | null; period: string };
/** What a fee is for: "Registration fee", "Month 3 of 6", "Full course fee", or the month for class fees. */
export function billLabel(b: Bill, t: (s: string) => string = (s) => s) {
  if (b.kind === 'registration') return t('Registration fee');
  if (b.kind === 'full') return t('Full course fee');
  if (b.kind === 'course_month') return `${t('Month')} ${b.seq} ${t('of')} ${b.of_months}`;
  return new Date(b.period + 'T00:00:00').toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
}
/** Short label used in reminder messages, in the parent's language. */
export function billPart(b: { kind: string; seq?: number | null; of_months?: number | null }, lang: 'en' | 'ta') {
  if (b.kind === 'registration') return lang === 'ta' ? 'பதிவுக் கட்டணம்' : 'registration fee';
  if (b.kind === 'full') return lang === 'ta' ? 'முழுப் பாடநெறிக் கட்டணம்' : 'full course fee';
  if (b.kind === 'course_month') return lang === 'ta' ? `${b.of_months} இல் ${b.seq} ஆம் மாதம்` : `month ${b.seq} of ${b.of_months}`;
  return '';
}

export type Terms = { plan: 'monthly' | 'full'; reg: number; monthly: number; full: number };
/**
 * Creates a student's course bills for a batch: the registration fee (due on the day), then either
 * month bills (on the institute's due day each month) or one full-course bill. `seqs` limits which months are billed.
 */
export async function createCourseBills(q: Q, o: { instituteId: number; studentId: number; classId: number; start: string; months: number; day: string; terms: Terms; seqs?: number[]; withReg?: boolean; from?: string }) {
  const [{ due_day }] = await q('SELECT due_day FROM institute WHERE id=$1', [o.instituteId]);
  const ins = (period: string, due: string, amount: number, kind: string, seq: number | null) => amount > 0
    ? q(`INSERT INTO invoice (institute_id,student_id,class_id,period,due_date,amount_cents,kind,seq,of_months) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
         ON CONFLICT (student_id,class_id,period,kind) DO NOTHING RETURNING id`, [o.instituteId, o.studentId, o.classId, period, due, amount, kind, seq, o.months]) : Promise.resolve([]);
  let n = 0;
  const later = (a: string, b: string) => (a > b ? a : b);
  if (o.withReg !== false) n += (await ins(monthPlus(o.day, 0), o.day, o.terms.reg, 'registration', null)).length;
  if (o.terms.plan === 'full') return n + (await ins(monthPlus(o.day, 0), later(o.day, o.start), o.terms.full, 'full', null)).length;
  const seqs = o.seqs ?? Array.from({ length: o.months }, (_, i) => i + 1);
  for (const [i, seq] of seqs.entries()) {
    const period = o.from ? monthPlus(o.from, i) : monthPlus(o.start, seq - 1);
    const due = later(later(addDays(period, due_day - 1), o.start), o.day);
    n += (await ins(period, due, o.terms.monthly, 'course_month', seq)).length;
  }
  return n;
}
/** Bills of one enrolment that nobody has paid anything towards and that are not due yet. */
export async function cancelFutureBills(q: Q, studentId: number, classId: number, day: string, kinds = ['course_month', 'full', 'registration']) {
  const ids = (await q(`SELECT i.id FROM invoice i WHERE i.student_id=$1 AND i.class_id=$2 AND i.kind = ANY($3::text[]) AND i.due_date > $4::date
    AND NOT EXISTS (SELECT 1 FROM payment p WHERE p.invoice_id=i.id)`, [studentId, classId, kinds, day])).map((r) => r.id);
  if (!ids.length) return [];
  // Reminders already sent stay in the message log; ones still waiting are cancelled.
  await q(`UPDATE message SET invoice_id=NULL, status=CASE WHEN status='queued' THEN 'cancelled' ELSE status END, updated_at=now() WHERE invoice_id = ANY($1::int[])`, [ids]);
  return q('DELETE FROM invoice WHERE id = ANY($1::int[]) RETURNING seq, kind', [ids]);
}
export function readTerms(course: { reg_fee_cents: number; monthly_cents: number; full_cents: number | null; months: number }, plan: string, opts: { waiveReg: boolean; discountPct: number }) {
  if (opts.discountPct < 0 || opts.discountPct > 100) throw new UserError('The discount must be between 0 and 100%');
  const off = (c: number) => Math.round((c * (100 - opts.discountPct)) / 100);
  const full = course.full_cents ?? course.monthly_cents * course.months;
  return { plan: plan === 'full' ? 'full' : 'monthly', reg: opts.waiveReg ? 0 : course.reg_fee_cents, monthly: off(course.monthly_cents), full: off(full) } as Terms;
}

/**
 * A batch's start date changed after students enrolled: every unpaid course bill moves with it.
 * Month bills get the month and due date the new start gives them; a full-course bill moves by the same number of days.
 * Registration fees, bills with any payment, receipts and attendance stay as they are. No due date is put in the past.
 * Waiting reminders for moved bills are cancelled; new ones follow the new dates.
 */
export async function shiftBatchBills(q: Q, classId: number, oldStart: string, newStart: string, day: string) {
  const [{ due_day }] = await q('SELECT i.due_day FROM institute i JOIN class c ON c.institute_id=i.id WHERE c.id=$1', [classId]);
  const later = (a: string, b: string) => (a > b ? a : b);
  const days = Math.round((Date.parse(newStart) - Date.parse(oldStart)) / 864e5);
  const all = await q(`SELECT i.id, i.student_id, i.kind, i.seq, to_char(i.period,'YYYY-MM-DD') AS period, to_char(i.due_date,'YYYY-MM-DD') AS due,
      EXISTS (SELECT 1 FROM payment p WHERE p.invoice_id=i.id) AS touched, s.name
    FROM invoice i JOIN student s ON s.id=i.student_id WHERE i.class_id=$1 AND i.kind IN ('course_month','full')`, [classId]);
  // Month bills move by whole months (students moved in from another batch keep their own month order); due dates never fall before the new start.
  const mi = (d: string) => Number(d.slice(0, 4)) * 12 + Number(d.slice(5, 7)), shift = mi(newStart) - mi(oldStart);
  const move = all.filter((b) => !b.touched).map((b) => {
    if (b.kind !== 'course_month') return { ...b, to: b.period, due: later(addDays(b.due, days), day) };
    const to = monthPlus(b.period, shift), due = later(addDays(to, due_day - 1), day);
    return { ...b, to, due: b.due >= oldStart ? later(due, newStart) : due };
  });
  const kept = new Set(all.filter((b) => b.touched).map((b) => `${b.student_id}:${b.kind}:${b.period}`));
  const clash = move.find((b) => kept.has(`${b.student_id}:${b.kind}:${b.to}`));
  if (clash) throw new UserError(`${clash.name} has already paid towards a month that this date would move another bill into. Pick a later start date, or move ${clash.name} to another batch first.`);
  if (!move.length) return 0;
  const ids = move.map((b) => b.id);
  // Two steps, so bills that swap months never clash with each other on the way.
  await q(`UPDATE invoice SET period = period - interval '500 years' WHERE id = ANY($1::int[])`, [ids]);
  for (const b of move) await q('UPDATE invoice SET period=$2, due_date=$3 WHERE id=$1', [b.id, b.to, b.due]);
  await q(`UPDATE message SET status='cancelled', updated_at=now() WHERE status='queued' AND invoice_id = ANY($1::int[])`, [ids]);
  return ids.length;
}

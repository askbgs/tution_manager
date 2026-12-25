'use server';
import { requireUser } from '@/lib/auth';
import { tenant, type Q } from '@/lib/db';
import { done, need, popupDone, str } from '@/lib/action';
import type { User } from '@/lib/auth';
import { assignStudentCode, cleanCode } from '@/lib/codes';
import { queueReceipt, type ReceiptChannel } from '@/lib/receipt-mail';
import { baseUrl } from '@/lib/receipt-link';
import { cancelFutureBills, createCourseBills, endsOn, monthPlus, monthsPassed, readTerms, shiftBatchBills } from '@/lib/courses';
import { queue, queueTimetable } from '@/lib/reminders';
import { parseSlots, summary } from '@/lib/schedule';
import { cents, isDate, today, UserError } from '@/lib/util';

const num = (f: FormData, k: string) => Number(str(f, k)) || 0;
const batchUrl = (cid: number, bid: number) => `/courses/${cid}/batch/${bid}`;

export async function saveCourse(f: FormData) {
  const u = await requireUser({ perm: 'classes.edit' }), id = num(f, 'id');
  await done(id ? `/courses/${id}` : '/courses', courseJob(u, f, id));
}
/** The Edit course popup: errors stay in the popup. */
export async function saveCoursePopup(f: FormData) {
  const u = await requireUser({ perm: 'classes.edit' }), id = num(f, 'id');
  return popupDone(id ? `/courses/${id}` : '/courses', courseJob(u, f, id));
}
const courseJob = (u: User, f: FormData, id: number) => () => tenant(u.institute_id, async (q) => {
    const name = need(f, 'name', 'Course name').replace(/\s+/g, ' ').slice(0, 80), months = num(f, 'months');
    if (months < 1 || months > 36) throw new UserError('Course length must be 1 to 36 months');
    const reg = str(f, 'reg_fee') ? cents(str(f, 'reg_fee')) : 0, monthly = cents(str(f, 'monthly'));
    const full = str(f, 'full') ? cents(str(f, 'full')) : null;
    if (monthly <= 0 && !full) throw new UserError('Enter the monthly fee');
    if (full !== null && full <= 0) throw new UserError('The full course price must be more than 0, or leave it empty');
    if (str(f, 'code') && !cleanCode(str(f, 'code'))) throw new UserError('ID letters must be exactly 2 letters (A–Z)');
    const v = [name, months, reg, monthly, full, str(f, 'description').slice(0, 300) || null];
    try {
      if (id) {
        const [old] = await q(`SELECT months, EXISTS (SELECT 1 FROM enrolment e JOIN class c ON c.id=e.class_id WHERE c.course_id=$1) AS used FROM course WHERE id=$1`, [id]);
        if (old && old.used && old.months !== months) throw new UserError('Students are already enrolled, so the course length cannot change. Add a new course instead.');
        const r = await q('UPDATE course SET name=$2, months=$3, reg_fee_cents=$4, monthly_cents=$5, full_cents=$6, description=$7, active=$8, code=$9 WHERE id=$1 RETURNING id', [id, ...v, f.get('active') !== null || !f.has('active_shown'), cleanCode(str(f, 'code'))]);
        if (!r.length) throw new UserError('Course not found');
        return { to: `/courses/${id}`, msg: 'Course saved. New fees apply to new enrolments.' };
      }
      const [c] = await q('INSERT INTO course (institute_id,name,months,reg_fee_cents,monthly_cents,full_cents,description,code) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id', [u.institute_id, ...v, cleanCode(str(f, 'code'))]);
      return { to: `/courses/${c.id}`, msg: 'Course added. Now add its first batch.' };
    } catch (e: any) { throw e?.code === '23505' ? new UserError('A course with this name already exists') : e; }
  });
export async function saveBatch(f: FormData) {
  const u = await requireUser({ perm: 'classes.edit' }), cid = num(f, 'course_id'), bid = num(f, 'id');
  await done(bid ? batchUrl(cid, bid) : `/courses/${cid}`, batchJob(u, f, cid, bid));
}
/** The Add batch popup: errors stay in the popup. */
export async function saveBatchPopup(f: FormData) {
  const u = await requireUser({ perm: 'classes.edit' }), cid = num(f, 'course_id'), bid = num(f, 'id');
  return popupDone(bid ? batchUrl(cid, bid) : `/courses/${cid}`, batchJob(u, f, cid, bid));
}
const batchJob = (u: User, f: FormData, cid: number, bid: number) => () => tenant(u.institute_id, async (q) => {
    const [c] = await q('SELECT * FROM course WHERE id=$1', [cid]);
    if (!c) throw new UserError('Course not found');
    const label = need(f, 'name', 'Batch name').replace(/\s+/g, ' ').slice(0, 60), start = str(f, 'starts_on'), seats = str(f, 'seats') ? num(f, 'seats') : null;
    if (!isDate(start)) throw new UserError('Choose the start date');
    if (seats !== null && (seats < 1 || seats > 2000)) throw new UserError('Seats must be 1 to 2000, or leave it empty');
    const name = `${c.name} · ${label}`;
    try {
      if (bid) {
        const [b] = await q("SELECT starts_on, (SELECT count(*)::int FROM enrolment e WHERE e.class_id=c.id AND e.status<>$2) AS n FROM class c WHERE c.id=$1 AND course_id=$3", [bid, 'x', cid]);
        if (!b) throw new UserError('Batch not found');
        if (seats !== null && seats < b.n) throw new UserError(`${b.n} students are enrolled, so seats cannot be fewer`);
        await q('UPDATE class SET name=$2, starts_on=$3, seats=$4 WHERE id=$1', [bid, name, start, seats]);
        if (b.starts_on === start || !b.n) return 'Batch saved';
        // Students are enrolled: their unpaid bills move with the new start date, and parents can be told.
        const moved = await shiftBatchBills(q, bid, b.starts_on, start, today());
        let told = 0;
        if (f.get('notify') === 'on') {
          const fmt = (d: string) => new Date(d + 'T00:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
          for (const e of await q("SELECT s.id, s.name FROM enrolment e JOIN student s ON s.id=e.student_id WHERE e.class_id=$1 AND e.status='active'", [bid]))
            told += await queue(q, e.id, 'custom', `startchange:${bid}:${e.id}:${start}`, { cls: name, text: {
              en: `${e.name}'s ${c.name} (${label}) now starts on ${fmt(start)} instead of ${fmt(b.starts_on)}. Fees not yet paid follow the new dates.`,
              ta: `${e.name} இன் ${c.name} (${label}) இப்போது ${fmt(b.starts_on)} க்குப் பதிலாக ${fmt(start)} அன்று தொடங்கும். இன்னும் செலுத்தாத கட்டணங்கள் புதிய திகதிகளுக்கு மாறும்.` } }) ? 1 : 0;
        }
        return `Batch saved. Start date changed: ${moved} unpaid bill${moved === 1 ? '' : 's'} moved to the new dates${told ? `, and ${told} parent${told === 1 ? '' : 's'} will be told` : ''}.`;
      }
      const [b] = await q('INSERT INTO class (institute_id,name,subject,fee_cents,course_id,starts_on,seats) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id', [u.institute_id, name, c.name, c.monthly_cents, cid, start, seats]);
      return { to: batchUrl(cid, b.id), msg: 'Batch added. Set its class times with Edit times.' };
    } catch (e: any) { throw e?.code === '23505' ? new UserError('A class or batch with this name already exists') : e; }
  });
async function batch(q: Q, bid: number) {
  const [b] = await q('SELECT c.*, k.months, k.reg_fee_cents, k.monthly_cents, k.full_cents, k.name AS course, k.id AS course_id FROM class c JOIN course k ON k.id=c.course_id WHERE c.id=$1', [bid]);
  if (!b) throw new UserError('Batch not found');
  return { ...b, ends: endsOn(b.starts_on, b.months) };
}
export async function enrolCourse(f: FormData) {
  const u = await requireUser({ perm: 'classes.edit' }), bid = num(f, 'class_id'), cid = num(f, 'course_id');
  await done(batchUrl(cid, bid), enrolJob(u, f, bid));
}
/** The Enrol student popup: errors stay in the popup. */
export async function enrolCoursePopup(f: FormData) {
  const u = await requireUser({ perm: 'classes.edit' }), bid = num(f, 'class_id'), cid = num(f, 'course_id');
  return popupDone(batchUrl(cid, bid), enrolJob(u, f, bid));
}
/** The Class times popup on a batch: saves only the times, and tells parents if they changed. */
export async function saveBatchTimesPopup(f: FormData) {
  const u = await requireUser({ perm: 'classes.edit' }), bid = num(f, 'class_id'), cid = num(f, 'course_id');
  return popupDone(batchUrl(cid, bid), () => tenant(u.institute_id, async (q) => {
    const [b] = await q('SELECT id FROM class WHERE id=$1 AND course_id=$2', [bid, cid]);
    if (!b) throw new UserError('Batch not found');
    const sessions = parseSlots(str(f, 'sessions'));
    const key = "SELECT COALESCE(string_agg(weekday||' '||starts||'-'||ends, ',' ORDER BY weekday, starts),'') AS v FROM class_session WHERE class_id=$1";
    const before = (await q(key, [bid]))[0].v;
    await q('DELETE FROM class_session WHERE class_id=$1', [bid]);
    for (const x of sessions) await q('INSERT INTO class_session (institute_id,class_id,weekday,starts,ends) VALUES ($1,$2,$3,$4,$5)', [u.institute_id, bid, x.weekday, x.starts, x.ends]);
    await q('UPDATE class SET schedule=$2 WHERE id=$1', [bid, summary(sessions) || null]);
    if ((await q(key, [bid]))[0].v === before) return 'Class times saved';
    if (sessions.length && f.get('notify') === 'on') { const n = await queueTimetable(q, bid, before ? 'timechange' : 'timetable'); if (n) return `Class times saved. They will be sent to ${n} parent${n === 1 ? '' : 's'}.`; }
    return 'Class times saved';
  }));
}
const enrolJob = (u: User, f: FormData, bid: number) => () => tenant(u.institute_id, async (q) => {
    const b = await batch(q, bid), sid = num(f, 'student_id'), day = today();
    if (!sid) throw new UserError('Choose a student');
    if (!b.active || day > b.ends) throw new UserError('This batch has ended. Enrol the student in another batch.');
    const [s] = await q('SELECT id, name FROM student WHERE id=$1 AND active', [sid]);
    if (!s) throw new UserError('Student not found');
    await q('SELECT 1 FROM class WHERE id=$1 FOR UPDATE', [bid]); // two staff filling the last seat at once
    const [e] = await q('SELECT status FROM enrolment WHERE student_id=$1 AND class_id=$2', [sid, bid]);
    if (e && e.status === 'active') throw new UserError(`${s.name} is already in this batch`);
    const [{ n }] = await q("SELECT count(*)::int AS n FROM enrolment WHERE class_id=$1 AND status='active'", [bid]);
    if (b.seats && n >= b.seats) throw new UserError(`The batch is full (${b.seats} seats)`);
    const terms = readTerms(b, str(f, 'plan'), { waiveReg: f.get('waive_reg') === 'on', discountPct: Number(str(f, 'discount') || 0) });
    const note = str(f, 'note').slice(0, 200) || null;
    if ((terms.reg < b.reg_fee_cents || str(f, 'discount') && Number(str(f, 'discount')) > 0) && !note) throw new UserError('Write the reason for the discount or waived fee');
    const passed = monthsPassed(b.starts_on, day, b.months), skip = passed > 0 && str(f, 'missed') === 'skip';
    const seqs = skip ? Array.from({ length: b.months - passed }, (_, i) => passed + i + 1) : undefined;
    await q(`INSERT INTO enrolment (institute_id,student_id,class_id,plan,status,joined_on,ended_on,reg_fee_cents,monthly_cents,full_cents,discount_note,active)
      VALUES ($1,$2,$3,$4,'active',$5,NULL,$6,$7,$8,$9,true)
      ON CONFLICT (student_id,class_id) DO UPDATE SET plan=EXCLUDED.plan, status='active', joined_on=EXCLUDED.joined_on, ended_on=NULL, reg_fee_cents=EXCLUDED.reg_fee_cents,
        monthly_cents=EXCLUDED.monthly_cents, full_cents=EXCLUDED.full_cents, discount_note=EXCLUDED.discount_note, active=true`,
      [u.institute_id, sid, bid, terms.plan, day, terms.reg, terms.monthly, terms.full, note]);
    const code = await assignStudentCode(q, u.institute_id, sid, bid);
    const bills = await createCourseBills(q, { instituteId: u.institute_id, studentId: sid, classId: bid, start: b.starts_on, months: b.months, day, terms, seqs });
    let sent = false;
    if (f.get('send') === 'on') {
      const [{ due_day }] = await q('SELECT due_day FROM institute WHERE id=$1', [u.institute_id]);
      const sessions = (await q(`SELECT weekday, to_char(starts,'HH24:MI') AS starts, to_char(ends,'HH24:MI') AS ends FROM class_session WHERE class_id=$1 ORDER BY weekday, starts`, [bid]));
      sent = !!(await queue(q, sid, 'course', `course:${bid}:${sid}:${Date.now().toString(36)}`, { cls: b.name, date: `${b.starts_on} – ${b.ends}`, sessions,
        course: { plan: terms.plan, reg: terms.reg, monthly: terms.monthly, full: terms.full, bills: seqs ? seqs.length : b.months, dueDay: due_day } }));
    }
    return `${s.name}${code ? ` (${code})` : ''} enrolled. ${bills} bill${bills === 1 ? '' : 's'} created${sent ? ' and the payment plan will be sent to the parent' : ''}.`;
  });
export async function dropCourse(f: FormData) {
  const u = await requireUser({ perm: 'classes.edit' }), bid = num(f, 'class_id'), cid = num(f, 'course_id');
  await done(batchUrl(cid, bid), () => tenant(u.institute_id, async (q) => {
    const sid = num(f, 'student_id');
    const r = await q("UPDATE enrolment SET status='dropped', active=false, ended_on=$3 WHERE student_id=$1 AND class_id=$2 AND status='active' RETURNING student_id", [sid, bid, today()]);
    if (!r.length) throw new UserError('Student not found in this batch');
    const gone = await cancelFutureBills(q, sid, bid, today());
    return `Student left the course. ${gone.length} future bill${gone.length === 1 ? '' : 's'} cancelled; bills already due stay.`;
  }));
}
export async function moveCourse(f: FormData) {
  const u = await requireUser({ perm: 'classes.edit' }), bid = num(f, 'class_id'), cid = num(f, 'course_id'), to = num(f, 'to_class_id');
  await done(batchUrl(cid, bid), () => tenant(u.institute_id, async (q) => {
    const sid = num(f, 'student_id'), day = today();
    if (!to || to === bid) throw new UserError('Choose the batch to move to');
    const from = await batch(q, bid), dest = await batch(q, to);
    if (dest.course_id !== from.course_id) throw new UserError('Students can only move to a batch of the same course');
    if (!dest.active || day > dest.ends) throw new UserError('That batch has ended');
    const [e] = await q("SELECT * FROM enrolment WHERE student_id=$1 AND class_id=$2 AND status='active'", [sid, bid]);
    if (!e) throw new UserError('Student not found in this batch');
    const [{ n }] = await q("SELECT count(*)::int AS n FROM enrolment WHERE class_id=$1 AND status='active'", [to]);
    if (dest.seats && n >= dest.seats) throw new UserError(`That batch is full (${dest.seats} seats)`);
    // Unpaid month bills that are not due yet move to the new batch; the registration fee is not charged again.
    const gone = (await cancelFutureBills(q, sid, bid, day, ['course_month'])).map((r) => r.seq as number).sort((a, b) => a - b);
    await q("UPDATE invoice SET class_id=$3 WHERE student_id=$1 AND class_id=$2 AND kind IN ('registration','full')", [sid, bid, to]);
    await q("UPDATE enrolment SET status='moved', active=false, ended_on=$3 WHERE student_id=$1 AND class_id=$2", [sid, bid, day]);
    await q(`INSERT INTO enrolment (institute_id,student_id,class_id,plan,status,joined_on,reg_fee_cents,monthly_cents,full_cents,discount_note,active)
      VALUES ($1,$2,$3,$4,'active',$5,$6,$7,$8,$9,true)
      ON CONFLICT (student_id,class_id) DO UPDATE SET plan=EXCLUDED.plan, status='active', joined_on=EXCLUDED.joined_on, ended_on=NULL, active=true,
        reg_fee_cents=EXCLUDED.reg_fee_cents, monthly_cents=EXCLUDED.monthly_cents, full_cents=EXCLUDED.full_cents, discount_note=EXCLUDED.discount_note`,
      [u.institute_id, sid, to, e.plan, day, e.reg_fee_cents, e.monthly_cents, e.full_cents, e.discount_note]);
    if (gone.length) await createCourseBills(q, { instituteId: u.institute_id, studentId: sid, classId: to, start: dest.starts_on, months: dest.months, day, withReg: false,
      terms: { plan: 'monthly', reg: 0, monthly: Number(e.monthly_cents), full: 0 }, seqs: gone, from: monthPlus(dest.starts_on > day ? dest.starts_on : day, 0) });
    return { to: batchUrl(cid, to), msg: `Moved to ${dest.name}. ${gone.length} remaining month${gone.length === 1 ? '' : 's'} billed in the new batch.` };
  }));
}
export async function closeBatch(f: FormData) {
  const u = await requireUser({ perm: 'classes.edit' }), bid = num(f, 'class_id'), cid = num(f, 'course_id');
  await done(batchUrl(cid, bid), closeJob(u, bid));
}
export async function closeBatchPopup(f: FormData) {
  const u = await requireUser({ perm: 'classes.edit' }), bid = num(f, 'class_id'), cid = num(f, 'course_id');
  return popupDone(batchUrl(cid, bid), closeJob(u, bid));
}
const closeJob = (u: User, bid: number) => () => tenant(u.institute_id, async (q) => {
    await batch(q, bid);
    const r = await q("UPDATE enrolment SET status='completed', ended_on=$2 WHERE class_id=$1 AND status='active' RETURNING student_id", [bid, today()]);
    await q('UPDATE class SET active=false WHERE id=$1', [bid]);
    return `Batch completed. ${r.length} student${r.length === 1 ? '' : 's'} marked as completed.`;
  });
/** One payment for a course, shared over the student's unpaid course bills, oldest first. One receipt per bill. */
export async function payCourse(f: FormData) {
  const u = await requireUser({ perm: 'fees.collect' }), bid = num(f, 'class_id'), sid = num(f, 'student_id');
  const back = str(f, 'back').startsWith('/') ? str(f, 'back') : `/students/${sid}`;
  await done(back, () => tenant(u.institute_id, async (q) => {
    let left = cents(str(f, 'amount'));
    if (left <= 0) throw new UserError('Enter the amount');
    await q('SELECT 1 FROM invoice WHERE student_id=$1 AND class_id=$2 FOR UPDATE', [sid, bid]);
    const open = await q(`SELECT id, balance_cents, kind FROM invoice_balance WHERE student_id=$1 AND class_id=$2 AND kind<>'monthly' AND balance_cents>0
      ORDER BY due_date, (kind='registration') DESC, seq`, [sid, bid]);
    const owed = open.reduce((a, r) => a + Number(r.balance_cents), 0);
    if (!owed) throw new UserError('Nothing is owed for this course');
    if (left > owed) throw new UserError(`That is more than the LKR ${(owed / 100).toFixed(2)} still owed for this course`);
    const method = ['cash', 'bank', 'other'].includes(str(f, 'method')) ? str(f, 'method') : 'cash', nums: number[] = [], pids: number[] = [];
    for (const r of open) {
      if (left <= 0) break;
      const amt = Math.min(left, Number(r.balance_cents));
      if (r.kind === 'full' && amt < Number(r.balance_cents)) throw new UserError(`This student chose full payment. The course fee of LKR ${(Number(r.balance_cents) / 100).toLocaleString('en-LK', { minimumFractionDigits: 2 })} must be paid in one go${nums.length ? ' (together with the registration fee)' : ''}.`);
      const [{ receipt_seq }] = await q('UPDATE institute SET receipt_seq=receipt_seq+1 WHERE id=$1 RETURNING receipt_seq', [u.institute_id]);
      const [p] = await q('INSERT INTO payment (institute_id,invoice_id,receipt_no,amount_cents,method,paid_on,recorded_by) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id', [u.institute_id, r.id, receipt_seq, amt, method, today(), u.id]);
      pids.push(p.id);
      if (amt === Number(r.balance_cents)) await q("UPDATE message SET status='cancelled', updated_at=now() WHERE invoice_id=$1 AND status='queued'", [r.id]);
      nums.push(receipt_seq); left -= amt;
    }
    const told = await queueReceipt(q, pids, await baseUrl());
    return `Payment recorded, receipt${nums.length > 1 ? 's' : ''} ${nums.length > 1 ? `${nums[0]}–${nums[nums.length - 1]}` : nums[0]}${toldText(told)}`;
  }));
}

const toldText = (w: ReceiptChannel[]) => w.length ? `. The receipt will be sent to the parent by ${w.map((x) => (x === 'sms' ? 'SMS' : x === 'whatsapp' ? 'WhatsApp' : 'email')).join(' and ')}.` : '';

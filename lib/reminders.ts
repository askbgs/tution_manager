import type { Q } from './db';
import { money } from './util';
import { billPart } from './courses';
import { emailHtml } from './email-design';
import { baseUrl } from './receipt-link';
import { PLANS, smsUnits, smsUsed, SMS_OVER } from './plans';
import { summary, type Session } from './schedule';

export type Kind = 'before' | 'overdue' | 'overdue7' | 'absent' | 'timetable' | 'timechange' | 'course' | 'custom' | 'cancelled';
type P = { student: string; cls: string; institute: string; amount?: number; date: string; time?: string; times: string; plan: string; note?: string };
const at = (p: P) => (p.time ? ` (${p.time})` : '');
const TEXT: Record<'en' | 'ta', Record<Kind, (p: P) => string>> = {
  en: {
    before: (p) => `Reminder: ${p.student}'s ${p.cls} class fee of ${money(p.amount!)} is due on ${p.date}. - ${p.institute}`,
    overdue: (p) => `${p.student}'s ${p.cls} class fee of ${money(p.amount!)} was due on ${p.date}. Please pay soon. - ${p.institute}`,
    overdue7: (p) => `Second reminder: ${money(p.amount!)} for ${p.student}'s ${p.cls} class is still unpaid (due ${p.date}). - ${p.institute}`,
    absent: (p) => `${p.student} was absent from the ${p.cls} class${at(p)} on ${p.date}. - ${p.institute}`,
    timetable: (p) => `Class times for ${p.student}: ${p.cls}, ${p.times}. - ${p.institute}`,
    timechange: (p) => `Class time change: ${p.student}'s ${p.cls} class is now ${p.times}. - ${p.institute}`,
    course: (p) => `${p.student} is enrolled in ${p.cls}, ${p.date}.${p.times ? ` Class times: ${p.times}.` : ''} Fees: ${p.plan}. - ${p.institute}`,
    custom: () => '',
    cancelled: (p) => `Class cancelled: ${p.student}'s ${p.cls} class on ${p.date}${p.time ? ` (${p.time})` : ''} will not be held. ${p.note ?? ''} - ${p.institute}`,
  },
  ta: {
    before: (p) => `நினைவூட்டல்: ${p.student} இன் ${p.cls} வகுப்புக் கட்டணம் ${money(p.amount!)}, ${p.date} அன்று செலுத்த வேண்டும். - ${p.institute}`,
    overdue: (p) => `${p.student} இன் ${p.cls} வகுப்புக் கட்டணம் ${money(p.amount!)}, ${p.date} அன்று செலுத்தப்பட வேண்டியது. விரைவில் செலுத்தவும். - ${p.institute}`,
    overdue7: (p) => `இரண்டாவது நினைவூட்டல்: ${p.student} இன் ${p.cls} வகுப்புக் கட்டணம் ${money(p.amount!)} இன்னும் செலுத்தப்படவில்லை (${p.date}). - ${p.institute}`,
    absent: (p) => `${p.student} ${p.date} அன்று ${p.cls} வகுப்புக்கு${at(p)} வரவில்லை. - ${p.institute}`,
    timetable: (p) => `${p.student} இன் ${p.cls} வகுப்பு நேரங்கள்: ${p.times}. - ${p.institute}`,
    timechange: (p) => `நேர மாற்றம்: ${p.student} இன் ${p.cls} வகுப்பு இனி ${p.times}. - ${p.institute}`,
    course: (p) => `${p.student} ${p.cls} பாடநெறியில் சேர்க்கப்பட்டார், ${p.date}.${p.times ? ` வகுப்பு நேரங்கள்: ${p.times}.` : ''} கட்டணம்: ${p.plan}. - ${p.institute}`,
    custom: () => '',
    cancelled: (p) => `வகுப்பு ரத்து: ${p.date}${p.time ? ` (${p.time})` : ''} ${p.student} இன் ${p.cls} வகுப்பு நடைபெறாது. ${p.note ?? ''} - ${p.institute}`,
  },
};

/** Queues one message. The unique dedupe key means repeat runs never create a second copy. */
export type CoursePlan = { plan: 'monthly' | 'full'; reg: number; monthly: number; full: number; bills: number; dueDay: number };
type Opts = { cls: string; date?: string; invoiceId?: number | null; amount?: number; time?: string; sessions?: Session[]; bill?: { kind: string; seq: number | null; of_months: number | null }; course?: CoursePlan; text?: { en: string; ta?: string | null } };
function planText(c: CoursePlan, lang: 'en' | 'ta') {
  const reg = c.reg ? (lang === 'ta' ? `பதிவுக் கட்டணம் ${money(c.reg)}, ` : `registration ${money(c.reg)}, then `) : '';
  if (c.plan === 'full') return reg + (lang === 'ta' ? `முழுப் பாடநெறிக் கட்டணம் ${money(c.full)}` : `full course fee ${money(c.full)}`);
  return reg + (lang === 'ta' ? `மாதம் ${money(c.monthly)} × ${c.bills} மாதங்கள் (ஒவ்வொரு மாதமும் ${c.dueDay} ஆம் திகதி)` : `${money(c.monthly)} a month for ${c.bills} months (due on day ${c.dueDay} of each month)`);
}
export async function queue(q: Q, studentId: number, kind: Kind, key: string, { cls, date = '', invoiceId = null, amount, time, sessions = [], bill, course, text }: Opts) {
  const [s] = await q('SELECT s.*, i.name AS institute, i.msg_templates AS tpl FROM student s JOIN institute i ON i.id=s.institute_id WHERE s.id=$1', [studentId]);
  if (!s || !s.active || !s.consent) return 0;
  let n = 0;
  for (const ch of (s.channels?.length ? s.channels : [s.channel]) as string[]) {
    // The main channel keeps the plain key (as before multi-channel); others get "@channel", so each is sent once.
    n += await queueOne(q, s, ch, ch === s.channel ? key : `${key}@${ch}`, kind, { cls, date, invoiceId, amount, time, sessions, bill, course, text });
  }
  return n;
}
async function queueOne(q: Q, s: any, channel: string, key: string, kind: Kind, { cls: clsName, date = '', invoiceId = null, amount, time, sessions = [], bill, course, text }: Opts) {
  const to = channel === 'email' ? s.parent_email : channel === 'whatsapp' ? s.whatsapp || s.parent_phone : s.parent_phone;
  if (!to) return 0;
  const times = summary(sessions, s.language);
  if ((kind === 'timetable' || kind === 'timechange') && !times) return 0;
  const part = bill ? billPart(bill, s.language) : '', cls = part ? `${clsName} (${part})` : clsName, plan = course ? planText(course, s.language) : '';
  const lang = s.language as 'en' | 'ta', vars = { student: s.name, student_id: s.code ?? '', parent: s.parent_name ?? '', class: cls, institute: s.institute, amount: amount != null ? money(amount) : '', date, time: time ?? '', times, plan };
  // The institute's own wording (Reminders → Message wording) replaces the built-in text; custom messages are written by them.
  const own = kind === 'cancelled' ? null : kind === 'custom' ? (lang === 'ta' && text?.ta?.trim() ? text.ta : text?.en ?? '') : s.tpl?.[`${kind}.${lang}`];
  let body = own ? fill(own, vars) : TEXT[lang][kind]({ student: s.name, cls, institute: s.institute, amount, date, time, times, plan, note: kind === 'cancelled' ? text?.en ?? '' : '' });
  if (!body.trim()) return 0;
  // Typographic dashes and dots would make an English SMS Unicode (70 characters a unit instead of 160).
  if (channel === 'sms') body = body.replace(/[–—]/g, '-').replace(/ · /g, '; ');
  // WhatsApp Business templates take the variable parts separately, in this order.
  // SMS counts against the plan's monthly allowance; over it, the message is logged as failed instead of sent.
  let units = 0, state = 'queued', why: string | null = null;
  if (channel === 'sms') {
    units = smsUnits(body);
    const [i] = await q('SELECT plan FROM institute WHERE id=$1', [s.institute_id]);
    if ((await smsUsed(q, s.institute_id)) + units > PLANS[i.plan as keyof typeof PLANS].sms) { state = 'failed'; why = SMS_OVER; }
  }
  const params = kind === 'absent' ? [s.name, cls, time || '-', date, s.institute]
    : kind === 'timetable' || kind === 'timechange' ? [s.name, cls, times, s.institute]
    : kind === 'course' ? [s.name, cls, date, times || '-', plan, s.institute]
    : kind === 'custom' ? [s.name, body, s.institute]
    : [s.name, cls, money(amount!), date, s.institute];
  const subject = `${(lang === 'ta' ? SUBJECT_TA : SUBJECT_EN)[kind]}${kind === 'custom' ? '' : ` - ${s.name}`}`.replace('{institute}', s.institute);
  let html: string | null = null;
  if (channel === 'email') { let base = ''; try { base = await baseUrl(); } catch { /* no request: links without address */ } html = await emailHtml(q, s.institute_id, subject, body, base); }
  const r = await q(
    `INSERT INTO message (institute_id,student_id,invoice_id,dedupe_key,kind,channel,recipient,body,language,params,sms_units,status,error,subject,html) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)
     ON CONFLICT (institute_id,dedupe_key) DO UPDATE SET status=EXCLUDED.status, error=EXCLUDED.error, sms_units=EXCLUDED.sms_units, body=EXCLUDED.body, recipient=EXCLUDED.recipient, channel=EXCLUDED.channel, language=EXCLUDED.language, params=EXCLUDED.params, updated_at=now()
       WHERE message.status='cancelled' RETURNING id`,
    [s.institute_id, s.id, invoiceId, key, kind, channel, to, body, s.language, JSON.stringify(params), units, state, why,
     subject, html]);
  return r.length;
}

export async function queueFeeReminders(q: Q, instituteId: number, day: string) {
  const due = await q(
    `SELECT b.id, b.student_id, b.balance_cents, b.due_date, c.name AS cls, b.kind AS bill_kind, b.seq, b.of_months,
            CASE WHEN $2::date - b.due_date >= 7 THEN 'overdue7' WHEN $2::date > b.due_date THEN 'overdue' ELSE 'before' END AS kind
       FROM invoice_balance b JOIN class c ON c.id=b.class_id JOIN institute i ON i.id=b.institute_id
      WHERE b.institute_id=$1 AND b.balance_cents > 0 AND b.due_date - $2::date <= i.remind_before`, [instituteId, day]);
  let n = 0;
  for (const d of due) n += await queue(q, d.student_id, d.kind, `fee:${d.id}:${d.kind}`, { cls: d.cls, date: d.due_date, invoiceId: d.id, amount: d.balance_cents, bill: { kind: d.bill_kind, seq: d.seq, of_months: d.of_months } });
  // An earlier stage that was never sent is replaced by the later one.
  await q(`UPDATE message m SET status='cancelled', updated_at=now() WHERE m.institute_id=$1 AND m.status='queued' AND m.invoice_id IS NOT NULL
             AND EXISTS (SELECT 1 FROM message n WHERE n.invoice_id=m.invoice_id AND n.id<>m.id
               AND array_position(ARRAY['before','overdue','overdue7'], n.kind) > array_position(ARRAY['before','overdue','overdue7'], m.kind))`, [instituteId]);
  return n;
}

/** Sends a class's weekly times to the parents of its students (or one student). Older unsent copies are replaced. */
export async function queueTimetable(q: Q, classId: number, kind: 'timetable' | 'timechange', studentId?: number) {
  const [c] = await q(`SELECT c.name, COALESCE((SELECT json_agg(json_build_object('weekday', x.weekday, 'starts', to_char(x.starts,'HH24:MI'), 'ends', to_char(x.ends,'HH24:MI')) ORDER BY x.weekday, x.starts)
    FROM class_session x WHERE x.class_id=c.id), '[]'::json) AS sessions FROM class c WHERE c.id=$1`, [classId]);
  if (!c || !c.sessions.length) return 0;
  const kids = await q(`SELECT s.id FROM enrolment e JOIN student s ON s.id=e.student_id WHERE e.class_id=$1 AND e.active AND s.active${studentId ? ' AND s.id=$2' : ''}`, studentId ? [classId, studentId] : [classId]);
  const stamp = Date.now().toString(36);
  let n = 0;
  for (const k of kids) {
    await q("UPDATE message SET status='cancelled', updated_at=now() WHERE status='queued' AND (dedupe_key LIKE $1 OR dedupe_key LIKE $2)", [`timetable:${classId}:${k.id}:%`, `timechange:${classId}:${k.id}:%`]);
    if (await queue(q, k.id, kind, `${kind}:${classId}:${k.id}:${stamp}`, { cls: c.name, sessions: c.sessions })) n++;
  }
  return n;
}

/** Words that can be used in message wording, written in curly brackets. */
export const PLACEHOLDERS = ['student', 'student_id', 'parent', 'class', 'amount', 'date', 'time', 'times', 'plan', 'institute'] as const;
export const fill = (tpl: string, v: Record<string, string>) => tpl.replace(/\{(\w+)\}/g, (m, k) => (k in v ? v[k] : m)).replace(/[ \t]+/g, ' ').trim();
/** The built-in wording of a message kind, with {placeholders} in place of the details. */
export function defaultWording(kind: Exclude<Kind, 'custom'>, lang: 'en' | 'ta') {
  const AMT = 123456789;
  return TEXT[lang][kind]({ student: '{student}', cls: '{class}', institute: '{institute}', amount: AMT, date: '{date}', time: '{time}', times: '{times}', plan: '{plan}' }).replace(money(AMT), '{amount}');
}
export const WORDING_KINDS = ['before', 'overdue', 'overdue7', 'absent', 'timetable', 'timechange', 'course'] as const;

const SUBJECT_EN: Record<Kind, string> = { before: 'Fee reminder', overdue: 'Fee overdue', overdue7: 'Second reminder: fee unpaid', absent: 'Absence notice', timetable: 'Class times', timechange: 'Class time change', course: 'Course enrolment', custom: 'Message from {institute}', cancelled: 'Class cancelled' };
const SUBJECT_TA: Record<Kind, string> = { before: 'கட்டண நினைவூட்டல்', overdue: 'கட்டணம் தாமதம்', overdue7: 'இரண்டாவது நினைவூட்டல்: கட்டணம் செலுத்தப்படவில்லை', absent: 'வரவின்மை அறிவித்தல்', timetable: 'வகுப்பு நேரங்கள்', timechange: 'வகுப்பு நேர மாற்றம்', course: 'பாடநெறிச் சேர்க்கை', custom: '{institute} இலிருந்து செய்தி', cancelled: 'வகுப்பு ரத்து' };

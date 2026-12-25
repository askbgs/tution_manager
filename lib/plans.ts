import data from './plan-data.json';
import type { Q } from './db';
import { money, today, UserError } from './util';

export type PlanKey = 'trial' | 'teacher' | 'institute' | 'centre';
export type Plan = { name: string; priceCents: number; students: number; staff: number | null; sms: number; finance: boolean; emailDesign: boolean; invoiceDesign: boolean; teachers: number | null; teachersYearly: number | null; lms: boolean };
/** Expenses, profit & loss and day-end cash close come with the Centre plan (and the free trial). */
export const FINANCE_PERMS = ['expenses', 'expenses.manage', 'profit'] as const;
export const FINANCE_PLAN = 'Expenses, profit & loss and day-end cash come with the Centre plan.';
export const PLANS = data.plans as Record<PlanKey, Plan>;
export const PAID: PlanKey[] = ['teacher', 'institute', 'centre'];
export const TRIAL_DAYS = data.trialDays;

/** SQL condition: the institute (alias i) has a running trial or paid plan on date $n. */
export const activeSql = (n: number) => `(NOT i.suspended AND (CASE WHEN i.plan='trial' THEN i.trial_ends ELSE i.paid_until END) >= $${n}::date)`;

export const addDays = (d: string, n: number) => { const x = new Date(d + 'T00:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const daysBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);

export type Status = { key: PlanKey; plan: Plan; end: string | null; daysLeft: number; active: boolean; trial: boolean; requested: PlanKey | null; suspended: boolean; yearly: boolean; teachers: number | null };
export function status(i: { plan: PlanKey; trial_ends: string; paid_until: string | null; requested_plan: PlanKey | null; suspended?: boolean; plan_months?: number | null }): Status {
  const trial = i.plan === 'trial', end = trial ? i.trial_ends : i.paid_until;
  const daysLeft = end ? daysBetween(today(), end) : -1;
  const yearly = !trial && (i.plan_months ?? 0) >= 12, p = PLANS[i.plan];
  return { key: i.plan, plan: p, end, daysLeft, active: !i.suspended && !!end && end >= today(), trial, requested: i.requested_plan, suspended: !!i.suspended,
    yearly, teachers: yearly ? p.teachersYearly : p.teachers };
}
export async function loadStatus(q: Q, instituteId: number) {
  const [i] = await q('SELECT plan,trial_ends,paid_until,requested_plan,suspended,plan_months FROM institute WHERE id=$1', [instituteId]);
  return status(i);
}

/** SMS units: 160 characters per unit for plain text, 70 for Tamil/Sinhala (Unicode); longer messages are split. */
export function smsUnits(text: string) {
  const n = [...text].length, uni = /[^\x00-\x7F]/.test(text);
  return uni ? (n <= 70 ? 1 : Math.ceil(n / 67)) : (n <= 160 ? 1 : Math.ceil(n / 153));
}
export const SMS_OVER = 'Monthly SMS allowance used up';
export async function smsUsed(q: Q, instituteId: number, exceptId = 0) {
  const [r] = await q(`SELECT COALESCE(sum(sms_units),0)::int AS n FROM message WHERE institute_id=$1 AND channel='sms' AND status IN ('queued','sending','sent')
                        AND created_at >= ($2::date)::timestamp AT TIME ZONE 'Asia/Colombo' AND id<>$3`, [instituteId, today().slice(0, 8) + '01', exceptId]);
  return r.n as number;
}
export async function usage(q: Q, instituteId: number) {
  const [r] = await q(`SELECT (SELECT count(*)::int FROM student WHERE active) AS students, (SELECT count(*)::int FROM app_user WHERE active) AS staff, (SELECT count(*)::int FROM teacher WHERE active) AS teachers`);
  return { students: r.students as number, staff: r.staff as number, teachers: r.teachers as number, sms: await smsUsed(q, instituteId) };
}

const bigger = ' Choose a bigger plan on the Plan & billing page.';
export async function assertStudentRoom(q: Q, instituteId: number) {
  const s = await loadStatus(q, instituteId), u = await usage(q, instituteId);
  if (u.students + 1 > s.plan.students) throw new UserError(`Your ${s.plan.name} plan allows up to ${s.plan.students} active students.${bigger}`);
}
/** Teachers: Teacher plan 1, Institute 10, Centre 20 (unlimited when paid yearly), trial 1. Counts active teachers. */
export const teacherLimitText = (p: Plan) => p.teachersYearly === null ? `${p.teachers} teachers (unlimited when paid yearly)` : p.teachers === 1 ? '1 teacher' : `${p.teachers} teachers`;
export async function teacherCount(q: Q) { return (await q('SELECT count(*)::int AS n FROM teacher WHERE active'))[0].n as number; }
export async function assertTeacherRoom(q: Q, instituteId: number) {
  const s = await loadStatus(q, instituteId);
  if (s.teachers !== null && (await teacherCount(q)) + 1 > s.teachers)
    throw new UserError(`Your ${s.trial ? 'free trial' : `${s.plan.name} plan`} allows ${s.teachers === 1 ? '1 teacher' : `up to ${s.teachers} active teachers`}.${s.key === 'centre' ? ' Pay yearly for unlimited teachers.' : bigger}`);
}
export async function assertStaffRoom(q: Q, instituteId: number) {
  const s = await loadStatus(q, instituteId), u = await usage(q, instituteId);
  if (s.plan.staff !== null && u.staff + 1 > s.plan.staff)
    throw new UserError(`Your ${s.plan.name} plan allows ${s.plan.staff === 1 ? '1 login (the owner)' : `${s.plan.staff} logins`}.${bigger}`);
}
export const priceText = (p: Plan) => (p.priceCents ? `${money(p.priceCents).replace('.00', '')}` : 'Free');

export const INVOICE_PLAN = 'PDF invoices come with the Institute and Centre plans.';
export const LMS_PLAN = 'Lessons and the student portal come with the Institute and Centre plans.';

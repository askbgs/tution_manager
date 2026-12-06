import type { Q } from './db';
import { PLANS, type PlanKey } from './plans';
import { today, UserError } from './util';

export async function log(q: Q, adminId: number | null, instituteId: number | null, action: string, detail = '') {
  await q('INSERT INTO admin_log (admin_id, institute_id, action, detail) VALUES ($1,$2,$3,$4)', [adminId, instituteId, action, detail]);
}
/** Activates or extends a paid plan. Same plan: adds months to the current end date; new plan: starts today. */
export async function activatePlan(q: Q, adminId: number | null, instituteId: number, plan: PlanKey, months: number,
  pay?: { amountCents: number; method: string; reference: string | null }) {
  if (!['teacher', 'institute', 'centre'].includes(plan)) throw new UserError('Choose a paid plan');
  if (!Number.isInteger(months) || months < 1 || months > 36) throw new UserError('Months must be 1 to 36');
  const [r] = await q(`UPDATE institute SET plan=$2, paid_until=(CASE WHEN plan=$2 THEN GREATEST(COALESCE(paid_until, $3::date), $3::date) ELSE $3::date END
      + make_interval(months => $4))::date, requested_plan=NULL, requested_at=NULL, plan_months=$4 WHERE id=$1 RETURNING name, paid_until`, [instituteId, plan, today(), months]);
  if (!r) throw new UserError('Client not found');
  if (pay) await q('INSERT INTO billing_record (institute_id, plan, months, amount_cents, method, reference, paid_until, admin_id) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)',
    [instituteId, plan, months, pay.amountCents, pay.method, pay.reference, r.paid_until, adminId]);
  await log(q, adminId, instituteId, 'Plan activated', `${PLANS[plan].name}, ${months} month${months > 1 ? 's' : ''}, until ${r.paid_until}${pay ? `, paid LKR ${(pay.amountCents / 100).toLocaleString('en')} by ${pay.method}` : ''}`);
  return r.paid_until as string;
}

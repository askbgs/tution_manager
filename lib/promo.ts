import type { Q } from './db';
import { PLANS, type PlanKey } from './plans';
import { money, today } from './util';

/**
 * Promo codes for plan payments. A code gives a percentage or a fixed amount off, free months added when the payment is
 * approved, or both. It can be limited to some plans, to monthly or yearly payment, to dates and to a number of uses
 * (requests that are not cancelled or rejected). Each institute can use a code once.
 */
export type Promo = { code: string; percent_off: number | null; amount_off_cents: number | null; bonus_months: number; plans: string[] | null;
  period: 'any' | 'monthly' | 'yearly'; max_uses: number | null; starts_on: string | null; ends_on: string | null; active: boolean; note: string | null };
export const cleanPromo = (s: string) => s.trim().toUpperCase().replace(/\s+/g, '').slice(0, 30);
export const MIN_PAY = 10000;   // a discounted plan still costs at least LKR 100

export function dealText(p: Pick<Promo, 'percent_off' | 'amount_off_cents' | 'bonus_months'>, ta = false) {
  const parts = [];
  if (p.percent_off) parts.push(ta ? `${p.percent_off}% தள்ளுபடி` : `${p.percent_off}% off`);
  if (p.amount_off_cents) parts.push(ta ? `${money(p.amount_off_cents)} தள்ளுபடி` : `${money(p.amount_off_cents)} off`);
  if (p.bonus_months) parts.push(ta ? `+${p.bonus_months} மாதம் இலவசம்` : `+${p.bonus_months} month${p.bonus_months === 1 ? '' : 's'} free`);
  return parts.join(' · ');
}
/** Price after the code. Percentages round to whole rupees. */
export function applyPromo(p: Promo, list: number) {
  let off = p.percent_off ? Math.round((list * p.percent_off) / 10000) * 100 : p.amount_off_cents ?? 0;
  off = Math.max(0, Math.min(off, list - MIN_PAY));
  return { list, discount: off, amount: list - off, bonus: p.bonus_months };
}
export const fitsPlan = (p: Promo, plan: string, months: number) =>
  (!p.plans?.length || p.plans.includes(plan)) && (p.period === 'any' || (p.period === 'yearly') === (months === 12));

/** The code if this institute may use it now (and, when given, for this plan and period); otherwise the reason. Run on the server connection. */
export async function checkPromo(q: Q, raw: string, instituteId: number, plan?: string, months?: number, lock = false): Promise<{ promo: Promo } | { error: string }> {
  const code = cleanPromo(raw);
  const [p] = await q(`SELECT * FROM promo_code WHERE code=$1${lock ? ' FOR UPDATE' : ''}`, [code]);
  if (!p || !p.active) return { error: 'This promo code is not valid.' };
  const d = today();
  if (p.starts_on && d < p.starts_on) return { error: 'This promo code is not open yet.' };
  if (p.ends_on && d > p.ends_on) return { error: 'This promo code has expired.' };
  if (p.max_uses) {
    const [{ n }] = await q("SELECT count(*)::int AS n FROM plan_request WHERE promo_code=$1 AND status NOT IN ('cancelled','rejected')", [code]);
    if (n >= p.max_uses) return { error: 'This promo code has been fully used.' };
  }
  if ((await q("SELECT 1 FROM plan_request WHERE promo_code=$1 AND institute_id=$2 AND status='approved'", [code, instituteId])).length) return { error: 'You have already used this promo code.' };
  if (plan && months && !fitsPlan(p, plan, months)) {
    const only = [p.plans?.length ? `the ${p.plans.map((k: string) => PLANS[k as PlanKey]?.name ?? k).join(' or ')} plan` : '', p.period !== 'any' ? `${p.period} payment` : ''].filter(Boolean).join(', ');
    return { error: `This promo code is only for ${only}.` };
  }
  return { promo: p };
}

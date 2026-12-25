import crypto from 'node:crypto';
import { PLANS, type PlanKey } from './plans';
import type { Settings } from './settings';
import { money, UserError } from './util';

/** Request codes like TCM-7K3Q9P: easy to read aloud and type on a bank slip (no 0/O or 1/I). */
export function newCode() {
  const abc = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  return 'TCM-' + Array.from(crypto.randomBytes(6), (b) => abc[b % abc.length]).join('');
}
/** Yearly = 12 months for the price of 10. */
export const amountFor = (plan: PlanKey, months: number) => PLANS[plan].priceCents * (months === 12 ? 10 : months);
export const periodText = (months: number) => (months === 12 ? '12 months (2 months free)' : '1 month');
export const STATUS: Record<string, [string, string]> = {
  requested: ['New request', 'warn'], sent: ['Payment details sent', 'info'], slip_received: ['Slip received, to verify', 'warn'],
  approved: ['Approved and activated', 'good'], rejected: ['Rejected', 'bad'], cancelled: ['Cancelled', ''],
};
export const payUrl = (code: string) => `${(process.env.APP_URL || '').replace(/\/$/, '')}/pay/${code}`;

type Req = { code: string; plan: PlanKey; months: number; amount_cents: number; institute: string; owner: string; promo_code?: string | null; list_cents?: number | null; discount_cents?: number; bonus_months?: number };
export function paymentMessage(r: Req, cfg: Settings) {
  const p = PLANS[r.plan];
  const lines = [
    `Hello ${r.owner},`, '',
    `Thank you for choosing the ${p.name} plan for ${r.institute}.`, '',
    `Plan: ${p.name} - up to ${p.students} students, ${p.staff ?? 'unlimited'} login${p.staff === 1 ? '' : 's'}, ${p.sms} SMS units a month`,
    `Period: ${periodText(r.months)}`,
    ...(r.promo_code ? [`Promo code ${r.promo_code}:${r.discount_cents ? ` ${money(r.discount_cents)} off ${money(r.list_cents ?? r.amount_cents)}` : ''}${r.bonus_months ? ` +${r.bonus_months} free month${r.bonus_months === 1 ? '' : 's'}` : ''}`] : []),
    `Amount: ${money(r.amount_cents)}`,
    `Request code: ${r.code} (please write this as the payment reference)`, '',
  ];
  if (cfg.bank_details) lines.push('Pay by bank transfer:', cfg.bank_details, '');
  if (cfg.online_payment_url) lines.push(`Or pay online: ${cfg.online_payment_url}`, '');
  lines.push(`After paying, upload your payment slip here: ${payUrl(r.code)}`, 'We will activate your plan as soon as we confirm the payment.');
  if (cfg.support_contact) lines.push('', `Questions: ${cfg.support_contact}`);
  return { subject: `Payment details for your ${p.name} plan (${r.code})`, text: lines.join('\n') };
}
export function decisionMessage(r: Req, approved: boolean, until: string | null, reason: string, cfg: Settings) {
  const p = PLANS[r.plan];
  const text = approved
    ? [`Hello ${r.owner},`, '', `We received your payment of ${money(r.amount_cents)} (${r.code}).`, `Your ${p.name} plan for ${r.institute} is now active until ${until}.`, '', 'Thank you!']
    : [`Hello ${r.owner},`, '', `We could not confirm the payment for request ${r.code}.`, reason ? `Reason: ${reason}` : '', `Please check and upload the slip again: ${payUrl(r.code)}`, cfg.support_contact ? `Questions: ${cfg.support_contact}` : ''];
  return { subject: approved ? `Your ${p.name} plan is active (${r.code})` : `Payment not confirmed (${r.code})`, text: text.filter((x, i, a) => x !== '' || a[i - 1] !== '').join('\n') };
}

/** Sends a message to a client through the n8n "notify" webhook (email and/or WhatsApp). */
export async function notifyClient(cfg: Settings, m: { email?: string | null; phone?: string | null; channels: string[]; subject: string; text: string; code: string }) {
  if (!cfg.n8n_notify_url) throw new UserError('Add the n8n notification webhook in Settings first, or send the message yourself with the WhatsApp or copy buttons and click "Mark as sent".');
  const channels = m.channels.filter((c) => (c === 'email' && m.email) || ((c === 'whatsapp' || c === 'sms') && m.phone));
  if (!channels.length) throw new UserError('Choose email, WhatsApp or SMS, and make sure the address or phone number is filled in');
  let r: Response;
  try {
    r = await fetch(cfg.n8n_notify_url, { method: 'POST', signal: AbortSignal.timeout(15000),
      headers: { 'content-type': 'application/json', authorization: `Bearer ${process.env.AUTOMATION_KEY ?? ''}` },
      body: JSON.stringify({ code: m.code, channels, email: m.email, phone: m.phone?.replace(/^\+/, ''), subject: m.subject, text: m.text }) });
  } catch { throw new UserError('Could not reach the n8n notification webhook. Check the link in Settings and that the workflow is published.'); }
  if (!r.ok) throw new UserError(`n8n did not accept the message (HTTP ${r.status}). Check the workflow and its key.`);
  return channels;
}

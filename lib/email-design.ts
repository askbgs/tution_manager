import type { Q } from './db';
import { renderEmail, SAMPLES, type Brand } from './email-render';
import { PLANS, type PlanKey } from './plans';
import { appUrl } from './receipt-link';

/** The design an institute chose ('plain', 'sample:<key>' or 'custom:<id>') as template HTML, or null for plain text. */
export async function chosenTemplate(q: Q, design: string) {
  if (design.startsWith('sample:')) return SAMPLES.find((s) => s.key === design.slice(7))?.html ?? SAMPLES[0].html;
  if (design.startsWith('custom:')) return (await q('SELECT html FROM email_template WHERE id=$1', [Number(design.slice(7)) || 0]))[0]?.html ?? null;
  return null;
}
export const brandOf = (i: any, base: string): Brand => ({ institute: i.name, logoUrl: i.has_logo && base ? `${base}/l/${i.id}` : null, tagline: i.tagline, phone: i.phone, address: i.address ?? i.district });

/** The HTML version of an email, in the institute's design. Null when they send plain text or their plan has no email design. */
export async function emailHtml(q: Q, instituteId: number, subject: string, body: string, base = appUrl()) {
  const [i] = await q('SELECT id, name, plan, email_design, tagline, phone, address, district, (logo IS NOT NULL) AS has_logo FROM institute WHERE id=$1', [instituteId]);
  if (!i || !PLANS[i.plan as PlanKey]?.emailDesign) return null;
  const tpl = await chosenTemplate(q, i.email_design);
  return tpl ? renderEmail(tpl, brandOf(i, base), subject, body) : null;
}

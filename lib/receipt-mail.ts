import type { Q } from './db';
import { billLabel, billPart } from './courses';
import { receiptToken } from './receipt-link';
import { money } from './util';

/**
 * Emails the parent a receipt for the payments just recorded (one email, one line per receipt, with a link to each receipt).
 * Sent through the same n8n message queue as reminders. Receipts are part of the payment, so they go to the parent's email
 * even if they did not agree to reminders; the institute can turn them off in Settings.
 */
export async function queueReceiptEmail(q: Q, paymentIds: number[], base: string) {
  if (!paymentIds.length) return false;
  const rows = await q(`SELECT p.id, p.receipt_no, p.amount_cents, p.method, p.paid_on, i.kind, i.seq, i.of_months, i.period, c.name AS cls,
      s.id AS student_id, s.name, s.code, s.parent_name, s.parent_email, s.language, s.active, n.name AS inst, n.email_receipts, p.institute_id,
      (SELECT COALESCE(sum(b.balance_cents),0) FROM invoice_balance b WHERE b.student_id=s.id AND b.balance_cents>0 AND b.due_date <= p.paid_on)::bigint AS owed
    FROM payment p JOIN invoice i ON i.id=p.invoice_id JOIN class c ON c.id=i.class_id JOIN student s ON s.id=i.student_id JOIN institute n ON n.id=p.institute_id
    WHERE p.id = ANY($1::int[]) ORDER BY p.id`, [paymentIds]);
  const f = rows[0];
  if (!f || !f.email_receipts || !f.parent_email || !f.active) return false;
  const ta = f.language === 'ta', total = rows.reduce((a, r) => a + Number(r.amount_cents), 0), who = f.code ? `${f.name} (${f.code})` : f.name;
  const what = (r: any) => r.kind === 'monthly' ? `${r.cls}, ${billLabel(r)}` : `${r.cls}, ${ta ? billPart(r, 'ta') : billLabel(r)}`;
  const lines = rows.map((r) => `#${String(r.receipt_no).padStart(5, '0')}  ${money(r.amount_cents)}  ${what(r)}${base ? `\n   ${base}/r/${receiptToken(r.id)}` : ''}`).join('\n');
  const owed = Number(f.owed);
  const body = ta
    ? `${f.parent_name ? `அன்புள்ள ${f.parent_name},` : 'அன்புள்ள பெற்றோரே,'}\n\n${who} க்காக ${f.paid_on} அன்று ${money(total)} பெற்றுக்கொண்டோம். நன்றி.\n\n${lines}\n\n${owed > 0 ? `இன்னும் செலுத்த வேண்டியது: ${money(owed)}` : 'நிலுவை எதுவும் இல்லை.'}\n\n- ${f.inst}`
    : `${f.parent_name ? `Dear ${f.parent_name},` : 'Dear parent,'}\n\nThank you. We received ${money(total)} for ${who} on ${f.paid_on}.\n\n${lines}\n\n${owed > 0 ? `Still due: ${money(owed)}` : 'Nothing is overdue.'}${base ? '\n\nOpen a link above to view or print the receipt.' : ''}\n\n- ${f.inst}`;
  const subject = `${ta ? 'கட்டணப் பற்றுச்சீட்டு' : 'Payment receipt'} #${String(f.receipt_no).padStart(5, '0')}${rows.length > 1 ? `–${String(rows[rows.length - 1].receipt_no).padStart(5, '0')}` : ''} - ${f.name} - ${f.inst}`;
  const r = await q(`INSERT INTO message (institute_id,student_id,invoice_id,dedupe_key,kind,channel,recipient,body,language,params,subject)
    VALUES ($1,$2,NULL,$3,'receipt','email',$4,$5,$6,$7,$8) ON CONFLICT (institute_id,dedupe_key) DO NOTHING RETURNING id`,
    [f.institute_id, f.student_id, `receipt:${f.id}`, f.parent_email, body, f.language, JSON.stringify([f.name, money(total), f.inst]), subject]);
  return r.length > 0;
}

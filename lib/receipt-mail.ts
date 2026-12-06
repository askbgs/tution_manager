import type { Q } from './db';
import { billLabel, billPart } from './courses';
import { receiptToken } from './receipt-link';
import { emailHtml } from './email-design';
import { money } from './util';

/**
 * Emails the parent a receipt for the payments just recorded (one email, one line per receipt, with a link to each receipt).
 * Sent through the same n8n message queue as reminders. Receipts are part of the payment, so they go to the parent's email
 * even if they did not agree to reminders; the institute can turn them off in Settings.
 */
export async function queueReceiptEmail(q: Q, paymentIds: number[], base: string) {
  if (!paymentIds.length) return false;
  const rows = await q(`SELECT p.id, p.receipt_no, p.amount_cents, p.method, p.paid_on, i.kind, i.seq, i.of_months, i.period, i.due_date, c.name AS cls,
      (i.amount_cents - (SELECT COALESCE(sum(x.amount_cents),0) FROM payment x WHERE x.invoice_id=p.invoice_id AND NOT x.voided AND x.id <= p.id))::bigint AS left_cents,
      s.id AS student_id, s.name, s.code, s.parent_name, s.parent_email, s.language, s.active, n.name AS inst, n.email_receipts, p.institute_id,
      (SELECT COALESCE(sum(b.balance_cents),0) FROM invoice_balance b WHERE b.student_id=s.id AND b.balance_cents>0 AND b.due_date <= p.paid_on)::bigint AS owed
    FROM payment p JOIN invoice i ON i.id=p.invoice_id JOIN class c ON c.id=i.class_id JOIN student s ON s.id=i.student_id JOIN institute n ON n.id=p.institute_id
    WHERE p.id = ANY($1::int[]) ORDER BY p.id`, [paymentIds]);
  const f = rows[0];
  if (!f || !f.email_receipts || !f.parent_email || !f.active) return false;
  const ta = f.language === 'ta', total = rows.reduce((a, r) => a + Number(r.amount_cents), 0), who = f.code ? `${f.name} (${f.code})` : f.name;
  const what = (r: any) => r.kind === 'monthly' ? `${r.cls}, ${billLabel(r)}` : `${r.cls}, ${ta ? billPart(r, 'ta') : billLabel(r)}`;
  const bal = (r: any) => Number(r.left_cents) > 0
    ? (ta ? `மீதி ${money(r.left_cents)} · ${r.due_date} க்குள் செலுத்த வேண்டும்` : `Balance ${money(r.left_cents)} · due by ${r.due_date}`)
    : (ta ? 'முழுமையாகச் செலுத்தப்பட்டது' : 'Paid in full');
  const lines = rows.map((r) => `#${String(r.receipt_no).padStart(5, '0')}  ${money(r.amount_cents)}  ${what(r)}\n   ${bal(r)}${base ? `\n   ${base}/r/${receiptToken(r.id)}` : ''}`).join('\n\n');
  // Everything still to pay for this student, and the next fee falling due.
  const [all] = await q(`SELECT COALESCE(sum(balance_cents),0)::bigint AS total,
      (SELECT json_build_object('amount', b.balance_cents, 'due', b.due_date) FROM invoice_balance b WHERE b.student_id=$1 AND b.balance_cents>0 ORDER BY b.due_date, b.id LIMIT 1) AS next
    FROM invoice_balance WHERE student_id=$1 AND balance_cents>0`, [f.student_id]);
  const stillDue = Number(all.total), next = all.next;
  const summary = stillDue <= 0 ? (ta ? 'செலுத்த வேண்டிய நிலுவை எதுவும் இல்லை.' : 'Nothing more is due. Thank you!')
    : ta ? `மொத்தம் இன்னும் செலுத்த வேண்டியது: ${money(stillDue)}\nஅடுத்த கொடுப்பனவு: ${money(next.amount)} · ${next.due} அன்று`
    : `Total still to pay: ${money(stillDue)}\nNext payment: ${money(next.amount)} due on ${next.due}`;
  const owed = Number(f.owed);
  const body = ta
    ? `${f.parent_name ? `அன்புள்ள ${f.parent_name},` : 'அன்புள்ள பெற்றோரே,'}\n\n${who} க்காக ${f.paid_on} அன்று ${money(total)} பெற்றுக்கொண்டோம். நன்றி.\n\n${lines}\n\n${summary}${owed > 0 ? `\n(தாமதமானது: ${money(owed)})` : ''}\n\n- ${f.inst}`
    : `${f.parent_name ? `Dear ${f.parent_name},` : 'Dear parent,'}\n\nThank you. We received ${money(total)} for ${who} on ${f.paid_on}.\n\n${lines}\n\n${summary}${owed > 0 ? `\n(Overdue now: ${money(owed)})` : ''}${base ? '\n\nOpen a link above to view or print the receipt.' : ''}\n\n- ${f.inst}`;
  const subject = `${ta ? 'கட்டணப் பற்றுச்சீட்டு' : 'Payment receipt'} #${String(f.receipt_no).padStart(5, '0')}${rows.length > 1 ? `–${String(rows[rows.length - 1].receipt_no).padStart(5, '0')}` : ''} - ${f.name} - ${f.inst}`;
  const html = await emailHtml(q, f.institute_id, subject, body, base);
  const r = await q(`INSERT INTO message (institute_id,student_id,invoice_id,dedupe_key,kind,channel,recipient,body,language,params,subject,html)
    VALUES ($1,$2,NULL,$3,'receipt','email',$4,$5,$6,$7,$8,$9) ON CONFLICT (institute_id,dedupe_key) DO NOTHING RETURNING id`,
    [f.institute_id, f.student_id, `receipt:${f.id}`, f.parent_email, body, f.language, JSON.stringify([f.name, money(total), f.inst]), subject, html]);
  return r.length > 0;
}

import type { Q } from './db';
import { billLabel, billPart } from './courses';
import { invoiceToken, receiptToken } from './receipt-link';
import { emailHtml } from './email-design';
import { PLANS, smsUnits, smsUsed, SMS_OVER, type PlanKey } from './plans';
import { money } from './util';

export type ReceiptChannel = 'email' | 'whatsapp' | 'sms';
export const RECEIPT_CHANNELS: ReceiptChannel[] = ['email', 'whatsapp', 'sms'];
/** Words that can be used in the receipt message wording. */
export const RECEIPT_WORDS = ['student', 'student_id', 'parent', 'amount', 'date', 'receipt_no', 'class', 'for', 'balance', 'due_date', 'balance_line',
  'total_due', 'next_amount', 'next_due', 'summary', 'receipts', 'link', 'institute'] as const;

/** Built-in wording of the payment receipt, per channel and language. Institutes can replace it in Reminders → Message wording. */
export const RECEIPT_DEFAULT: Record<ReceiptChannel, Record<'en' | 'ta', string>> = {
  email: {
    en: 'Dear {parent},\n\nThank you. We received {amount} for {student} ({student_id}) on {date}.\n\n{receipts}\n\n{summary}\n\n- {institute}',
    ta: 'அன்புள்ள {parent},\n\n{student} ({student_id}) க்காக {date} அன்று {amount} பெற்றுக்கொண்டோம். நன்றி.\n\n{receipts}\n\n{summary}\n\n- {institute}',
  },
  whatsapp: {
    en: 'Payment received. Thank you!\n{student} ({student_id})\nPaid {amount} on {date}, receipt {receipt_no}\nFor: {class}, {for}\n{balance_line}\nReceipt: {link}\n- {institute}',
    ta: 'கொடுப்பனவு பெறப்பட்டது. நன்றி!\n{student} ({student_id})\n{date} அன்று {amount}, பற்றுச்சீட்டு {receipt_no}\n{class}, {for}\n{balance_line}\nபற்றுச்சீட்டு: {link}\n- {institute}',
  },
  sms: {
    en: 'Received {amount} for {student} on {date}. Receipt {receipt_no}. {balance_line}. - {institute}',
    ta: '{student} க்காக {date} அன்று {amount} பெற்றோம். பற்றுச்சீட்டு {receipt_no}. {balance_line}. - {institute}',
  },
};

const fillIn = (tpl: string, v: Record<string, string>) => tpl.replace(/\{(\w+)\}/g, (m, k) => (k in v ? v[k] : m)).replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();

/**
 * Tells the parent about the payments just recorded, by the ways the institute chose in Settings (email, WhatsApp, SMS):
 * one message per way, covering every receipt of this payment. Receipts are part of the payment, so the email goes to the
 * parent email even without consent to reminders; WhatsApp and SMS go only to parents who agreed to messages by that way.
 * Returns the ways it was sent by.
 */
export async function queueReceipt(q: Q, paymentIds: number[], base: string): Promise<ReceiptChannel[]> {
  if (!paymentIds.length) return [];
  const rows = await q(`SELECT p.id, p.receipt_no, p.amount_cents, p.method, p.paid_on, i.kind, i.seq, i.of_months, i.period, i.due_date, c.name AS cls,
      (i.amount_cents - (SELECT COALESCE(sum(x.amount_cents),0) FROM payment x WHERE x.invoice_id=p.invoice_id AND NOT x.voided AND x.id <= p.id))::bigint AS left_cents,
      s.id AS student_id, s.name, s.code, s.parent_name, s.parent_email, s.parent_phone, s.whatsapp, s.channels, s.consent, s.language, s.active,
      n.name AS inst, n.plan, n.receipt_channels, n.invoice_attach, n.msg_templates AS tpl, p.institute_id
    FROM payment p JOIN invoice i ON i.id=p.invoice_id JOIN class c ON c.id=i.class_id JOIN student s ON s.id=i.student_id JOIN institute n ON n.id=p.institute_id
    WHERE p.id = ANY($1::int[]) ORDER BY p.id`, [paymentIds]);
  const f = rows[0];
  if (!f || !f.active) return [];
  const lang: 'en' | 'ta' = f.language === 'ta' ? 'ta' : 'en', ta = lang === 'ta';
  const no = (r: any) => `#${String(r.receipt_no).padStart(5, '0')}`, last = rows[rows.length - 1];
  const what = (r: any) => (r.kind === 'monthly' ? billLabel(r) : ta ? billPart(r, 'ta') : billLabel(r));
  const link = (r: any) => (base ? `${base}/r/${receiptToken(r.id)}` : '');
  const balOf = (r: any) => Number(r.left_cents) > 0
    ? (ta ? `மீதி ${money(r.left_cents)} · ${r.due_date} க்குள் செலுத்த வேண்டும்` : `Balance ${money(r.left_cents)}, due by ${r.due_date}`)
    : (ta ? 'முழுமையாகச் செலுத்தப்பட்டது' : 'Paid in full');
  const [all] = await q(`SELECT COALESCE(sum(balance_cents),0)::bigint AS total,
      (SELECT json_build_object('amount', b.balance_cents, 'due', b.due_date) FROM invoice_balance b WHERE b.student_id=$1 AND b.balance_cents>0 ORDER BY b.due_date, b.id LIMIT 1) AS next
    FROM invoice_balance WHERE student_id=$1 AND balance_cents>0`, [f.student_id]);
  const stillDue = Number(all.total), next = all.next, open = rows.find((r) => Number(r.left_cents) > 0);
  const total = rows.reduce((a, r) => a + Number(r.amount_cents), 0), left = rows.reduce((a, r) => a + Number(r.left_cents), 0);
  const v: Record<string, string> = {
    student: f.name, student_id: f.code ?? '', parent: f.parent_name || (ta ? 'பெற்றோரே' : 'parent'), amount: money(total), date: f.paid_on,
    receipt_no: rows.length > 1 ? `${no(f)}–${no(last)}` : no(f), class: f.cls, for: rows.map(what).join(', '),
    balance: money(left), due_date: open?.due_date ?? '', balance_line: open ? balOf(open) : balOf(last),
    total_due: money(stillDue), next_amount: next ? money(next.amount) : '', next_due: next?.due ?? '',
    summary: stillDue <= 0 ? (ta ? 'செலுத்த வேண்டிய நிலுவை எதுவும் இல்லை.' : 'Nothing more is due. Thank you!')
      : ta ? `மொத்தம் இன்னும் செலுத்த வேண்டியது: ${money(stillDue)}\nஅடுத்த கொடுப்பனவு: ${money(next.amount)} · ${next.due} அன்று`
      : `Total still to pay: ${money(stillDue)}\nNext payment: ${money(next.amount)} due on ${next.due}`,
    receipts: rows.map((r) => `${no(r)}  ${money(r.amount_cents)}  ${r.cls}, ${what(r)}\n   ${balOf(r)}${link(r) ? `\n   ${link(r)}` : ''}`).join('\n\n'),
    link: link(f), institute: f.inst,
  };
  const subject = `${ta ? 'கட்டணப் பற்றுச்சீட்டு' : 'Payment receipt'} ${v.receipt_no} - ${f.name} - ${f.inst}`;
  const chosen: string[] = f.receipt_channels ?? ['email'], parentWays: string[] = f.channels ?? [];
  const sent: ReceiptChannel[] = [];
  for (const ch of RECEIPT_CHANNELS) {
    if (!chosen.includes(ch)) continue;
    const to = ch === 'email' ? f.parent_email : ch === 'whatsapp' ? f.whatsapp || f.parent_phone : f.parent_phone;
    if (!to || (ch !== 'email' && (!f.consent || !parentWays.includes(ch)))) continue;
    let body = fillIn(f.tpl?.[`receipt_${ch}.${lang}`] || RECEIPT_DEFAULT[ch][lang], v);
    if (ch === 'sms') body = body.replace(/[–—]/g, '-').replace(/ · /g, '; ');
    let units = 0, state = 'queued', why: string | null = null;
    if (ch === 'sms') {
      units = smsUnits(body);
      if ((await smsUsed(q, f.institute_id)) + units > PLANS[f.plan as PlanKey].sms) { state = 'failed'; why = SMS_OVER; }
    }
    const html = ch === 'email' ? await emailHtml(q, f.institute_id, subject, body, base) : null;
    // The PDF invoice goes with the email; n8n fetches it from this signed link.
    const pdf = ch === 'email' && f.invoice_attach && PLANS[f.plan as PlanKey]?.invoiceDesign && base ? `${base}/p/${invoiceToken(rows.map((r) => r.id))}` : null;
    const pdfName = pdf ? `Receipt-${String(f.receipt_no).padStart(5, '0')}${rows.length > 1 ? `-${String(last.receipt_no).padStart(5, '0')}` : ''}.pdf` : null;
    const r = await q(`INSERT INTO message (institute_id,student_id,invoice_id,dedupe_key,kind,channel,recipient,body,language,params,subject,html,sms_units,status,error,attachment_url,attachment_name)
      VALUES ($1,$2,NULL,$3,'receipt',$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15) ON CONFLICT (institute_id,dedupe_key) DO NOTHING RETURNING id`,
      [f.institute_id, f.student_id, `receipt:${f.id}${ch === 'email' ? '' : `@${ch}`}`, ch, to, body, f.language, JSON.stringify([f.name, v.amount, v.receipt_no, v.balance_line, f.inst]),
        ch === 'email' ? subject : null, html, units, state, why, pdf, pdfName]);
    if (r.length && state === 'queued') sent.push(ch);
  }
  return sent;
}

import crypto from 'crypto';
import type { Q } from './db';
import { billLabel } from './courses';
import { logoSrc } from './logo';
import { money } from './util';

const sign = (id: number) => crypto.createHmac('sha256', process.env.SESSION_SECRET ?? '').update(`dayclose:${id}`).digest('base64url').slice(0, 22);
/** Link to the PDF summary of one day close, e.g. "/d/12.<signature>"; for the owner's email and WhatsApp. */
export const dayToken = (id: number) => `${id}.${sign(id)}`;
export function readDayToken(token: string) {
  const m = /^(\d{1,10})\.([\w-]{22})$/.exec(token ?? '');
  if (!m) return null;
  const id = Number(m[1]);
  return crypto.timingSafeEqual(Buffer.from(m[2]), Buffer.from(sign(id))) ? id : null;
}

/** Everything a day-end summary shows: the close, every payment and expense the staff member recorded that day. */
export async function dayCloseData(q: Q, closeId: number) {
  const [c] = await q(`SELECT c.*, a.name AS staff, a.role, n.name AS inst, n.tagline, n.address, n.district, n.phone, n.logo, n.logo_type, n.mobile,
      (SELECT email FROM app_user WHERE institute_id=c.institute_id AND role='owner' LIMIT 1) AS owner_email
    FROM cash_close c JOIN app_user a ON a.id=c.user_id JOIN institute n ON n.id=c.institute_id WHERE c.id=$1`, [closeId]);
  if (!c) return null;
  const pays = await q(`SELECT p.receipt_no, p.amount_cents, p.method, s.name, s.code, cl.name AS cls, i.kind, i.seq, i.of_months, i.period
    FROM payment p JOIN invoice i ON i.id=p.invoice_id JOIN student s ON s.id=i.student_id JOIN class cl ON cl.id=i.class_id
    WHERE p.recorded_by=$1 AND p.paid_on=$2 AND NOT p.voided ORDER BY p.receipt_no`, [c.user_id, c.day]);
  const spent = await q(`SELECT e.amount_cents, e.method, e.payee, e.note, k.name AS category FROM expense e JOIN expense_category k ON k.id=e.category_id
    WHERE e.recorded_by=$1 AND e.spent_on=$2 AND NOT e.voided ORDER BY e.id`, [c.user_id, c.day]);
  const expected = Number(c.received_cents) - Number(c.spent_cents), diff = Number(c.counted_cents) - expected;
  const byMethod: Record<string, number> = {};
  for (const p of pays) byMethod[p.method] = (byMethod[p.method] ?? 0) + Number(p.amount_cents);
  return { c, pays, spent, expected, diff, byMethod, total: pays.reduce((a, p) => a + Number(p.amount_cents), 0) };
}
type D = NonNullable<Awaited<ReturnType<typeof dayCloseData>>>;

const esc = (s: unknown) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const nice = (d: string) => new Date(d + 'T00:00:00').toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const METHOD: Record<string, string> = { cash: 'Cash', bank: 'Bank', online: 'Online', cheque: 'Cheque', other: 'Other' };

/** The day-end summary as an A4 page (turned into the PDF that is sent to the owner). */
export function dayCloseHtml(d: D) {
  const { c } = d, logo = logoSrc(c), ok = d.diff === 0, tone = ok ? '#15803d' : '#c2410c';
  const status = ok ? 'Cash matches' : `Cash ${d.diff > 0 ? 'over' : 'short'} by ${money(Math.abs(d.diff))}`;
  const payRows = d.pays.map((p) => `<tr><td>#${String(p.receipt_no).padStart(5, '0')}</td><td>${esc(p.name)}${p.code ? ` <span class="m">${esc(p.code)}</span>` : ''}</td><td>${esc(p.cls)}<div class="m">${esc(billLabel(p))}</div></td><td>${METHOD[p.method] ?? esc(p.method)}</td><td class="r">${money(p.amount_cents)}</td></tr>`).join('')
    || '<tr><td colspan="5" class="m">No payments recorded</td></tr>';
  const expRows = d.spent.map((e) => `<tr><td>${esc(e.category)}</td><td>${esc(e.payee ?? '')}${e.note ? `<div class="m">${esc(e.note)}</div>` : ''}</td><td>${METHOD[e.method] ?? esc(e.method)}</td><td class="r">${money(e.amount_cents)}</td></tr>`).join('')
    || '<tr><td colspan="4" class="m">No expenses recorded</td></tr>';
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Day-end summary ${esc(c.day)}</title><style>
@page{size:A4;margin:0}*{box-sizing:border-box}body{margin:0;width:210mm;font-family:'Noto Sans','Noto Sans Tamil',Arial,sans-serif;color:#1f2937;font-size:12.5px;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.w{padding:15mm 16mm}.h{display:flex;justify-content:space-between;align-items:flex-start;border-bottom:3px solid #0f766e;padding-bottom:12px}.h h1{margin:0;font-size:20px;color:#0f766e}.h p{margin:2px 0;color:#6b7280;font-size:11.5px}
.t{display:flex;justify-content:space-between;align-items:flex-end;margin:18px 0 12px}.t h2{margin:0;font-size:18px;letter-spacing:.06em}.t div{text-align:right;color:#4b5563}
.k{display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin:8px 0 16px}.k div{border:1px solid #e5e7eb;border-radius:10px;padding:10px 12px}.k span{display:block;color:#6b7280;font-size:10.5px;text-transform:uppercase;letter-spacing:.05em}.k b{font-size:16px}
.s{padding:12px 16px;border-radius:10px;font-weight:700;font-size:15px;color:#fff;background:${tone};display:flex;justify-content:space-between}
h3{margin:20px 0 8px;font-size:13px;text-transform:uppercase;letter-spacing:.06em;color:#0f766e}table{width:100%;border-collapse:collapse}th{text-align:left;font-size:10.5px;color:#6b7280;text-transform:uppercase;padding:7px 6px;border-bottom:2px solid #0f766e}
td{padding:8px 6px;border-bottom:1px solid #eef0f2;vertical-align:top}.r{text-align:right;white-space:nowrap}.m{color:#6b7280;font-size:11px}.tot td{font-weight:700;border-top:2px solid #1f2937;border-bottom:0}
.meth{display:flex;gap:16px;margin-top:6px;color:#4b5563}.note{margin-top:14px;padding:10px 12px;background:#f9fafb;border-left:4px solid #0f766e}.f{margin-top:26px;color:#9ca3af;font-size:10.5px;text-align:center}</style></head><body><div class="w">
<div class="h"><div>${logo ? `<img src="${logo}" style="max-height:56px;max-width:180px">` : ''}</div><div style="text-align:right"><h1>${esc(c.inst)}</h1><p>${esc(c.tagline ?? '')}</p><p>${esc(c.address ?? c.district ?? '')}</p><p>${esc(c.phone ?? '')}</p></div></div>
<div class="t"><h2>DAY-END SUMMARY</h2><div><b>${esc(nice(c.day))}</b><br>Closed by ${esc(c.staff)} · ${esc(new Date(c.closed_at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Colombo' }))}</div></div>
<div class="k"><div><span>Cash received</span><b>${money(c.received_cents)}</b></div><div><span>Cash paid out</span><b>${money(c.spent_cents)}</b></div><div><span>Cash expected</span><b>${money(d.expected)}</b></div><div><span>Cash counted</span><b>${money(c.counted_cents)}</b></div></div>
<div class="s"><span>${esc(status)}</span><span>${money(c.counted_cents)} counted</span></div>
${c.note ? `<div class="note"><b>Note:</b> ${esc(c.note)}</div>` : ''}
<h3>Payments recorded (${d.pays.length})</h3><table><thead><tr><th>Receipt</th><th>Student</th><th>For</th><th>Paid by</th><th class="r">Amount</th></tr></thead><tbody>${payRows}
<tr class="tot"><td colspan="4">Total collected</td><td class="r">${money(d.total)}</td></tr></tbody></table>
<div class="meth">${Object.entries(d.byMethod).map(([m, v]) => `<span>${METHOD[m] ?? esc(m)}: <b>${money(v)}</b></span>`).join('')}</div>
<h3>Expenses paid (${d.spent.length})</h3><table><thead><tr><th>Category</th><th>Paid to</th><th>Paid by</th><th class="r">Amount</th></tr></thead><tbody>${expRows}</tbody></table>
<div class="f">Only cash counts towards the cash expected. Bank and online payments are listed for information. Made by Tuition Class Manager.</div></div></body></html>`;
}

/** Sends the day-end summary to the owner: email with the PDF attached, and WhatsApp with the figures and a link to the PDF. */
export async function queueDayClose(q: Q, closeId: number, base: string) {
  const d = await dayCloseData(q, closeId);
  if (!d) return [] as string[];
  const { c } = d, link = base ? `${base}/d/${dayToken(closeId)}` : '';
  const status = d.diff === 0 ? 'Cash matches ✅' : `Cash ${d.diff > 0 ? 'OVER' : 'SHORT'} by ${money(Math.abs(d.diff))} ⚠️`;
  const lines = `Day-end summary - ${c.inst}\n${nice(c.day)}\nClosed by: ${c.staff}\n\nPayments: ${d.pays.length} (${money(d.total)})\nCash received: ${money(c.received_cents)}\nCash paid out: ${money(c.spent_cents)}\nCash expected: ${money(d.expected)}\nCash counted: ${money(c.counted_cents)}\n${status}${c.note ? `\nNote: ${c.note}` : ''}`;
  const subject = `Day-end summary ${c.day} - ${c.staff} - ${d.diff === 0 ? 'cash matches' : `${d.diff > 0 ? 'over' : 'short'} ${money(Math.abs(d.diff))}`}`;
  const key = `dayclose:${closeId}:${new Date(c.closed_at).getTime()}`, sent: string[] = [];
  const add = async (channel: string, to: string, body: string, attach: boolean) => {
    const r = await q(`INSERT INTO message (institute_id, student_id, dedupe_key, kind, channel, recipient, body, language, params, subject, attachment_url, attachment_name)
      VALUES ($1, NULL, $2, 'day_close', $3, $4, $5, 'en', $6, $7, $8, $9) ON CONFLICT (institute_id, dedupe_key) DO NOTHING RETURNING id`,
      [c.institute_id, `${key}@${channel}`, channel, to, body, JSON.stringify([c.inst, c.day, c.staff, status]), channel === 'email' ? subject : null,
        attach && link ? link : null, attach && link ? `Day-end-${c.day}-${c.staff.replace(/[^\w]+/g, '-')}.pdf` : null]);
    if (r.length) sent.push(channel);
  };
  if (c.owner_email) await add('email', c.owner_email, `${lines}\n\nThe full summary is attached as a PDF.`, true);
  if (c.mobile) await add('whatsapp', c.mobile, `${lines}${link ? `\n\nFull summary (PDF): ${link}` : ''}`, false);
  return sent;
}

import { requireUser } from '@/lib/auth';
import { tenant } from '@/lib/db';
import { monthRange } from '@/lib/expenses';
import { today } from '@/lib/util';

const cell = (v: unknown) => { const s = v == null ? '' : String(v); return /[",\n]|^[=+\-@]/.test(s) ? `"${s.replace(/^([=+\-@])/, "'$1").replace(/"/g, '""')}"` : s; };
/** The month's expenses as a CSV file (opens in Excel). */
export async function GET(req: Request) {
  const u = await requireUser({ perm: 'expenses' });
  const m = new URL(req.url).searchParams.get('month') ?? '', month = /^\d{4}-\d{2}$/.test(m) ? m : today().slice(0, 7), { from, to } = monthRange(month);
  const rows = await tenant(u.institute_id, (q) => q(`SELECT e.spent_on, c.name AS category, e.payee, e.amount_cents, e.method, e.reference, e.note, a.name AS recorded_by, e.voided, e.void_reason
    FROM expense e JOIN expense_category c ON c.id=e.category_id LEFT JOIN app_user a ON a.id=e.recorded_by WHERE e.spent_on >= $1::date AND e.spent_on < $2::date ORDER BY e.spent_on, e.id`, [from, to]));
  const lines = [['Date', 'Category', 'Paid to', 'Amount (LKR)', 'Paid by', 'Reference', 'Note', 'Recorded by', 'Voided', 'Void reason'].join(','),
    ...rows.map((r) => [r.spent_on, r.category, r.payee, (Number(r.amount_cents) / 100).toFixed(2), r.method, r.reference, r.note, r.recorded_by, r.voided ? 'yes' : '', r.void_reason].map(cell).join(','))];
  return new Response('﻿' + lines.join('\r\n') + '\r\n', { headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': `attachment; filename="expenses-${month}.csv"` } });
}

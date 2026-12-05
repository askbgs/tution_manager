import type { Q } from './db';
import { UserError } from './util';

export const DEFAULT_CATEGORIES = ['Hall rent', 'Electricity & water', 'Salaries', 'Teacher payments', 'Printing & notes', 'Internet & phone', 'Advertising', 'Repairs & maintenance', 'Stationery', 'Other'];
export const METHODS = ['cash', 'bank', 'online', 'cheque', 'other'] as const;
export const FILE_MAX = 2 * 1024 * 1024;

/** A new institute starts with common tuition-class expense categories. */
export async function ensureCategories(q: Q, instituteId: number) {
  if ((await q('SELECT 1 FROM expense_category LIMIT 1')).length) return;
  for (const n of DEFAULT_CATEGORIES) await q('INSERT INTO expense_category (institute_id, name) VALUES ($1,$2) ON CONFLICT DO NOTHING', [instituteId, n]);
}
/** Bill or receipt photo: PNG, JPG, WebP or PDF up to 2 MB, checked by its first bytes. */
export async function readExpenseFile(file: File) {
  if (file.size > FILE_MAX) throw new UserError('The bill photo must be 2 MB or smaller');
  const b = Buffer.from(await file.arrayBuffer());
  const type = b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) ? 'image/png'
    : b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff ? 'image/jpeg'
    : b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP' ? 'image/webp'
    : b.subarray(0, 5).toString('latin1') === '%PDF-' ? 'application/pdf' : null;
  if (!type) throw new UserError('The bill must be a photo (JPG, PNG, WebP) or a PDF');
  return { data: b, type };
}
/** First day of a YYYY-MM month and of the next month. */
export const monthRange = (month: string) => {
  const [y, m] = month.split('-').map(Number), next = m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`;
  return { from: `${month}-01`, to: `${next}-01` };
};
/** Monthly expenses not yet added for this month (only for this month or earlier). */
export async function dueRecurring(q: Q, month: string, todayIso: string) {
  if (month > todayIso.slice(0, 7)) return [];
  const { from, to } = monthRange(month);
  return q(`SELECT r.id, r.amount_cents, r.payee, c.name AS category FROM recurring_expense r JOIN expense_category c ON c.id=r.category_id
    WHERE r.active AND r.starts_month <= $1::date AND NOT EXISTS (SELECT 1 FROM expense e WHERE e.recurring_id=r.id AND NOT e.voided AND e.spent_on >= $1::date AND e.spent_on < $2::date)
    ORDER BY c.name`, [from, to]);
}

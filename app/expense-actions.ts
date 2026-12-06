'use server';
import { queueDayClose } from '@/lib/day-close';
import { baseUrl } from '@/lib/receipt-link';
import { can, requireUser } from '@/lib/auth';
import { tenant } from '@/lib/db';
import { done, str } from '@/lib/action';
import { dueRecurring, ensureCategories, METHODS, monthRange, readExpenseFile } from '@/lib/expenses';
import { addDays } from '@/lib/plans';
import { cents, isDate, today, UserError } from '@/lib/util';

const back = (f: FormData) => `/expenses?month=${/^\d{4}-\d{2}$/.test(str(f, 'month')) ? str(f, 'month') : today().slice(0, 7)}`;

export async function addExpense(f: FormData) {
  const u = await requireUser({ perm: 'expenses' });
  await done(back(f), async () => {
    const day = str(f, 'spent_on') || today();
    if (!isDate(day)) throw new UserError('Choose the date');
    if (day > today()) throw new UserError('The date cannot be in the future');
    if (day < addDays(today(), -730)) throw new UserError('The date is more than 2 years ago');
    const amount = cents(str(f, 'amount'));
    if (amount <= 0) throw new UserError('Enter the amount');
    const method = (METHODS as readonly string[]).includes(str(f, 'method')) ? str(f, 'method') : 'cash';
    const repeat = f.get('repeat') === 'on';
    if (repeat && !can(u, 'expenses.manage')) throw new UserError('Your role cannot set up monthly expenses');
    const file = f.get('file'), bill = file instanceof File && file.size ? await readExpenseFile(file) : null;
    const newCat = str(f, 'new_category').replace(/\s+/g, ' ').slice(0, 40);
    return tenant(u.institute_id, async (q) => {
      let cat = Number(str(f, 'category_id'));
      if (newCat) {
        if (!can(u, 'expenses.manage')) throw new UserError('Your role cannot add categories. Pick one from the list.');
        const [c] = await q(`INSERT INTO expense_category (institute_id, name) VALUES ($1,$2) ON CONFLICT (institute_id, lower(name)) DO UPDATE SET name=expense_category.name RETURNING id`, [u.institute_id, newCat]);
        cat = c.id;
      }
      if (!cat || !(await q('SELECT 1 FROM expense_category WHERE id=$1', [cat])).length) throw new UserError('Choose a category');
      const payee = str(f, 'payee').slice(0, 80) || null, note = str(f, 'note').slice(0, 300) || null, ref = str(f, 'reference').slice(0, 60) || null;
      const rec = repeat ? (await q('INSERT INTO recurring_expense (institute_id, category_id, amount_cents, payee, method, note, starts_month) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id',
        [u.institute_id, cat, amount, payee, method, note, day.slice(0, 7) + '-01']))[0].id : null;
      const [e] = await q(`INSERT INTO expense (institute_id, category_id, spent_on, amount_cents, payee, method, reference, note, recurring_id, recorded_by, has_file)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING id`, [u.institute_id, cat, day, amount, payee, method, ref, note, rec, u.id, !!bill]);
      if (bill) await q('INSERT INTO expense_file (expense_id, institute_id, data, type) VALUES ($1,$2,$3,$4)', [e.id, u.institute_id, bill.data, bill.type]);
      return { to: `/expenses?month=${day.slice(0, 7)}`, msg: repeat ? 'Expense saved. It will be suggested every month.' : 'Expense saved' };
    });
  });
}
export async function addDueRecurring(f: FormData) {
  const u = await requireUser({ perm: 'expenses' });
  await done(back(f), () => tenant(u.institute_id, async (q) => {
    const month = /^\d{4}-\d{2}$/.test(str(f, 'month')) ? str(f, 'month') : today().slice(0, 7);
    const due = await dueRecurring(q, month, today());
    if (!due.length) throw new UserError('All monthly expenses are already added for this month');
    const day = month === today().slice(0, 7) ? today() : monthRange(month).from;
    let n = 0;
    for (const r of await q(`SELECT * FROM recurring_expense WHERE id = ANY($1::int[])`, [due.map((d) => d.id)])) {
      const ok = await q(`INSERT INTO expense (institute_id, category_id, spent_on, amount_cents, payee, method, note, recurring_id, recorded_by)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT DO NOTHING RETURNING id`, [u.institute_id, r.category_id, day, r.amount_cents, r.payee, r.method, r.note, r.id, u.id]);
      n += ok.length;
    }
    return `${n} monthly expense${n === 1 ? '' : 's'} added`;
  }));
}
export async function voidExpense(f: FormData) {
  const u = await requireUser({ perm: 'expenses.manage' });
  await done(back(f), async () => {
    const reason = str(f, 'reason').slice(0, 200);
    if (reason.length < 3) throw new UserError('Write why this expense is voided');
    await tenant(u.institute_id, async (q) => {
      const r = await q('UPDATE expense SET voided=true, void_reason=$2, voided_by=$3, voided_at=now() WHERE id=$1 AND NOT voided RETURNING id', [Number(str(f, 'id')), reason, u.id]);
      if (!r.length) throw new UserError('Expense not found or already voided');
    });
    return 'Expense voided';
  });
}
export async function stopRecurring(f: FormData) {
  const u = await requireUser({ perm: 'expenses.manage' });
  await done(back(f), async () => { await tenant(u.institute_id, (q) => q('UPDATE recurring_expense SET active=false WHERE id=$1', [Number(str(f, 'id'))])); return 'Monthly expense stopped'; });
}
export async function addCategory(f: FormData) {
  const u = await requireUser({ perm: 'expenses.manage' });
  await done(back(f), async () => {
    const name = str(f, 'name').replace(/\s+/g, ' ').slice(0, 40);
    if (!name) throw new UserError('Enter a category name');
    await tenant(u.institute_id, (q) => q('INSERT INTO expense_category (institute_id, name) VALUES ($1,$2)', [u.institute_id, name]))
      .catch((e) => { throw e?.code === '23505' ? new UserError('That category already exists') : e; });
    return 'Category added';
  });
}
export async function deleteCategory(f: FormData) {
  const u = await requireUser({ perm: 'expenses.manage' });
  await done(back(f), async () => {
    await tenant(u.institute_id, async (q) => {
      const id = Number(str(f, 'id'));
      if ((await q('SELECT 1 FROM expense WHERE category_id=$1 UNION ALL SELECT 1 FROM recurring_expense WHERE category_id=$1 LIMIT 1', [id])).length)
        throw new UserError('This category has expenses, so it is kept');
      await q('DELETE FROM expense_category WHERE id=$1', [id]);
    });
    return 'Category deleted';
  });
}
export async function closeDay(f: FormData) {
  const u = await requireUser();
  if (!u.finance || (!can(u, 'fees.collect') && !can(u, 'expenses'))) await requireUser({ perm: 'expenses' });
  await done('/cash', async () => {
    const counted = cents(str(f, 'counted'));
    if (str(f, 'counted') === '' || counted < 0) throw new UserError('Enter the cash you counted');
    const d = today();
    return tenant(u.institute_id, async (q) => {
      const [x] = await q(`SELECT
        (SELECT COALESCE(sum(amount_cents),0) FROM payment WHERE recorded_by=$1 AND paid_on=$2 AND method='cash' AND NOT voided)::bigint AS received,
        (SELECT COALESCE(sum(amount_cents),0) FROM expense WHERE recorded_by=$1 AND spent_on=$2 AND method='cash' AND NOT voided)::bigint AS spent`, [u.id, d]);
      const [cc] = await q(`INSERT INTO cash_close (institute_id, day, user_id, received_cents, spent_cents, counted_cents, note) VALUES ($1,$2,$3,$4,$5,$6,$7)
        ON CONFLICT (institute_id, day, user_id) DO UPDATE SET received_cents=EXCLUDED.received_cents, spent_cents=EXCLUDED.spent_cents, counted_cents=EXCLUDED.counted_cents, note=EXCLUDED.note, closed_at=now() RETURNING id`,
        [u.institute_id, d, u.id, x.received, x.spent, counted, str(f, 'note').slice(0, 300) || null]);
      const diff = counted - (Number(x.received) - Number(x.spent));
      // The owner gets the day-end summary: email with the PDF, and WhatsApp (sent through n8n).
      const to = await queueDayClose(q, cc.id, await baseUrl());
      const sent = to.length ? ` Summary sent to the owner by ${to.map((c) => (c === 'email' ? 'email' : 'WhatsApp')).join(' and ')}.` : '';
      return diff === 0 ? `Day closed. The cash matches.${sent}` : { warn: `Day closed.${sent} Cash is ${diff > 0 ? 'over' : 'short'} by LKR ${(Math.abs(diff) / 100).toLocaleString('en-LK', { minimumFractionDigits: 2 })}.` };
    });
  });
}

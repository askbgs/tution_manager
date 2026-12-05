import Link from 'next/link';
import { can, requireUser } from '@/lib/auth';
import { tenant } from '@/lib/db';
import { getT } from '@/lib/i18n';
import { dueRecurring, ensureCategories, METHODS, monthRange } from '@/lib/expenses';
import { money, today } from '@/lib/util';
import { addCategory, addDueRecurring, addExpense, deleteCategory, stopRecurring, voidExpense } from '../../expense-actions';
import { Icon } from '../../icons';
import { Field, Kpi, Notice, PageHead, type SP } from '../../ui';

export default async function Page({ searchParams }: { searchParams: SP }) {
  const u = await requireUser({ perm: 'expenses' }), { t } = await getT(), sp = await searchParams;
  const month = /^\d{4}-\d{2}$/.test(sp.month ?? '') ? sp.month! : today().slice(0, 7), { from, to } = monthRange(month);
  const manage = can(u, 'expenses.manage'), cat = Number(sp.category) || 0;
  const d = await tenant(u.institute_id, async (q) => {
    await ensureCategories(q, u.institute_id);
    return {
      cats: await q('SELECT c.id, c.name, (SELECT count(*)::int FROM expense e WHERE e.category_id=c.id) + (SELECT count(*)::int FROM recurring_expense r WHERE r.category_id=c.id) AS used FROM expense_category c ORDER BY c.name'),
      rows: await q(`SELECT e.*, c.name AS category, a.name AS by_name FROM expense e JOIN expense_category c ON c.id=e.category_id LEFT JOIN app_user a ON a.id=e.recorded_by
        WHERE e.spent_on >= $1::date AND e.spent_on < $2::date AND ($3::int = 0 OR e.category_id = $3) ORDER BY e.spent_on DESC, e.id DESC`, [from, to, cat]),
      byCat: await q(`SELECT c.name, sum(e.amount_cents)::bigint AS total FROM expense e JOIN expense_category c ON c.id=e.category_id
        WHERE NOT e.voided AND e.spent_on >= $1::date AND e.spent_on < $2::date GROUP BY c.name ORDER BY total DESC`, [from, to]),
      due: await dueRecurring(q, month, today()),
      monthly: manage ? await q('SELECT r.id, r.amount_cents, r.payee, c.name AS category FROM recurring_expense r JOIN expense_category c ON c.id=r.category_id WHERE r.active ORDER BY c.name') : [],
      lastMonth: (await q(`SELECT COALESCE(sum(amount_cents),0)::bigint AS s FROM expense WHERE NOT voided AND spent_on >= ($1::date - interval '1 month') AND spent_on < $1::date`, [from]))[0].s,
    };
  });
  const total = d.byCat.reduce((a, r) => a + Number(r.total), 0), max = Math.max(1, ...d.byCat.map((r) => Number(r.total)));
  const label = new Date(from + 'T00:00:00').toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
  const mlabel = (m: string) => ({ cash: t('Cash'), bank: t('Bank'), online: t('Online'), cheque: t('Cheque'), other: t('Other') } as Record<string, string>)[m] ?? m;
  return <><PageHead title={t('Expenses')} sub={label}>
      <form className="monthnav"><input type="month" name="month" key={month} defaultValue={month} aria-label={t('Month')} /><button className="secondary sm">{t('Show')}</button></form>
      <Link href="/cash" className="btn secondary"><Icon name="wallet" />{t('Close the day')}</Link>
      {can(u, 'profit') && <Link href={`/profit?month=${month}`} className="btn secondary"><Icon name="chart" />{t('Profit & loss')}</Link>}
      <a href={`/expenses/export?month=${month}`} className="btn secondary"><Icon name="download" />CSV</a></PageHead>
    <Notice sp={sp} />
    {d.due.length > 0 && <div className="note warn duebar"><span><b>{t('Monthly expenses not added yet')}:</b> {d.due.map((r) => `${r.category}${r.payee ? ` (${r.payee})` : ''} ${money(r.amount_cents)}`).join(' · ')}</span>
      <form action={addDueRecurring}><input type="hidden" name="month" value={month} /><button className="sm"><Icon name="plus" />{t('Add them')}</button></form></div>}
    <div className="kpis">
      <Kpi icon="wallet" label={t('Spent this month')} value={money(total)} tone={total ? 'bad' : ''} foot={<small className="muted">{t('Last month')}: {money(d.lastMonth)}</small>} />
      <Kpi icon="chart" label={t('Biggest cost')} value={d.byCat[0]?.name ?? '—'} foot={d.byCat[0] ? <small className="muted">{money(d.byCat[0].total)}</small> : undefined} />
      <Kpi icon="book" label={t('Entries')} value={String(d.rows.filter((r) => !r.voided).length)} />
    </div>
    <div className="two-col expgrid">
      <form action={addExpense} className="sform"><fieldset className="card"><legend><span className="lico"><Icon name="plus" /></span><span><b>{t('Add expense')}</b><small>{t('Rent, bills, salaries, printing…')}</small></span></legend>
        <input type="hidden" name="month" value={month} />
        <div className="fgrid">
          <Field label={t('Date')}><input name="spent_on" type="date" required max={today()} defaultValue={month === today().slice(0, 7) ? today() : to > today() ? today() : `${month}-01`} /></Field>
          <Field label={t('Amount (LKR)')}><input name="amount" required inputMode="decimal" placeholder="0.00" /></Field>
          <Field label={t('Category')}><select name="category_id" defaultValue={cat || ''}><option value="" disabled>{t('Choose…')}</option>{d.cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
          {manage && <Field label={t('Or a new category')}><input name="new_category" maxLength={40} placeholder={t('e.g. Exam papers')} /></Field>}
          <Field label={t('Paid to')}><input name="payee" maxLength={80} placeholder={t('e.g. CEB, landlord, printer')} /></Field>
          <Field label={t('Paid by')}><select name="method" defaultValue="cash">{METHODS.map((m) => <option key={m} value={m}>{mlabel(m)}</option>)}</select></Field>
          <Field label={t('Bill / reference no.')}><input name="reference" maxLength={60} /></Field>
          <Field label={t('Bill photo (optional)')}><input name="file" type="file" accept="image/png,image/jpeg,image/webp,application/pdf" /></Field>
        </div>
        <Field label={t('Note')}><input name="note" maxLength={300} /></Field>
        {manage && <label className="check"><input type="checkbox" name="repeat" />{t('Repeats every month (e.g. hall rent) — suggest it each month')}</label>}
        <div className="savebar inline"><button><Icon name="check" />{t('Save expense')}</button></div></fieldset></form>
      <section className="card"><div className="card-head"><h2>{t('By category')}</h2><span className="muted small">{label}</span></div>
        {d.byCat.length === 0 ? <p className="muted">{t('No expenses this month yet.')}</p> :
          <ul className="bars">{d.byCat.map((r) => <li key={r.name}><div className="bl"><span>{r.name}</span><b>{money(r.total)}</b></div><span className="hbar bad"><i style={{ width: `${Math.round((100 * Number(r.total)) / max)}%` }} /></span></li>)}</ul>}
      </section>
    </div>
    <section className="card"><div className="card-head"><h2>{t('This month')}</h2>
      <form className="row catfilter"><input type="hidden" name="month" value={month} /><select name="category" defaultValue={cat || ''} aria-label={t('Category')}><option value="">{t('All categories')}</option>{d.cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select><button className="secondary sm">{t('Show')}</button></form></div>
      {d.rows.length === 0 ? <p className="muted">{t('No expenses this month yet.')}</p> : <ul className="explist">{d.rows.map((e) => <li key={e.id} className={e.voided ? 'voided' : ''}>
        <span className="edate">{new Date(e.spent_on + 'T00:00:00').toLocaleDateString('en-GB', { day: '2-digit', month: 'short' })}</span>
        <span className="emain"><b>{e.payee || e.category}</b><small><span className="chip">{e.category}</span> {mlabel(e.method)}{e.reference ? ` · #${e.reference}` : ''}{e.recurring_id ? ` · ${t('monthly')}` : ''}{e.by_name ? ` · ${t('by')} ${e.by_name}` : ''}{e.note ? ` · ${e.note}` : ''}</small>
          {e.voided && <small className="danger-text">{t('Voided')}: {e.void_reason}</small>}</span>
        {e.has_file ? <a href={`/expenses/${e.id}/bill`} target="_blank" rel="noopener" className="iconbtn" aria-label={t('View bill')} title={t('View bill')}><Icon name="file" /></a> : <span />}
        <b className="eamt">{money(e.amount_cents)}</b>
        {manage && !e.voided ? <details className="evoid"><summary className="linkbtn">{t('Void')}</summary><form action={voidExpense} className="row"><input type="hidden" name="id" value={e.id} /><input type="hidden" name="month" value={month} />
          <input name="reason" required minLength={3} maxLength={200} placeholder={t('Why?')} aria-label={t('Reason')} /><button className="secondary sm danger-text">{t('Void')}</button></form></details> : <span />}
      </li>)}</ul>}
    </section>
    {manage && <details className="card expmanage"><summary><b>{t('Categories and monthly expenses')}</b></summary>
      <div className="two-col">
        <div><h3>{t('Monthly expenses')}</h3>{d.monthly.length === 0 ? <p className="muted small">{t('Tick "Repeats every month" when you add an expense.')}</p> :
          <ul className="roster">{d.monthly.map((r) => <li key={r.id}><span className="who"><span><b>{r.category}</b><small>{r.payee ?? ''} {money(r.amount_cents)}</small></span></span>
            <form action={stopRecurring}><input type="hidden" name="id" value={r.id} /><input type="hidden" name="month" value={month} /><button className="secondary sm">{t('Stop')}</button></form></li>)}</ul>}</div>
        <div><h3>{t('Categories')}</h3><ul className="catlist">{d.cats.map((c) => <li key={c.id}><span>{c.name}</span>
          {c.used ? <small className="muted">{c.used}</small> : <form action={deleteCategory}><input type="hidden" name="id" value={c.id} /><input type="hidden" name="month" value={month} /><button className="linkbtn danger-text">{t('Delete')}</button></form>}</li>)}</ul>
          <form action={addCategory} className="row"><input type="hidden" name="month" value={month} /><input name="name" maxLength={40} placeholder={t('New category')} aria-label={t('New category')} required /><button className="secondary sm">{t('Add')}</button></form></div>
      </div></details>}
  </>;
}

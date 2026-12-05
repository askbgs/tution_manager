import Link from 'next/link';
import { requireUser } from '@/lib/auth';
import { tenant } from '@/lib/db';
import { getT } from '@/lib/i18n';
import { monthRange } from '@/lib/expenses';
import { money, today } from '@/lib/util';
import { Icon } from '../../icons';
import { Kpi, PageHead, type SP } from '../../ui';

/** Profit & loss: fees collected (income) minus expenses, for a month, the year so far, and the last 12 months. */
export default async function Page({ searchParams }: { searchParams: SP }) {
  const u = await requireUser({ perm: 'profit' }), { t } = await getT(), sp = await searchParams;
  const month = /^\d{4}-\d{2}$/.test(sp.month ?? '') ? sp.month! : today().slice(0, 7), { from, to } = monthRange(month), year = month.slice(0, 4);
  const d = await tenant(u.institute_id, async (q) => ({
    trend: await q(`WITH m AS (SELECT generate_series($1::date - interval '11 months', $1::date, interval '1 month')::date AS m)
      SELECT to_char(m.m,'YYYY-MM') AS month,
        (SELECT COALESCE(sum(p.amount_cents),0) FROM payment p WHERE NOT p.voided AND p.paid_on >= m.m AND p.paid_on < m.m + interval '1 month')::bigint AS income,
        (SELECT COALESCE(sum(e.amount_cents),0) FROM expense e WHERE NOT e.voided AND e.spent_on >= m.m AND e.spent_on < m.m + interval '1 month')::bigint AS spent
      FROM m ORDER BY m.m`, [from]),
    ytd: (await q(`SELECT (SELECT COALESCE(sum(amount_cents),0) FROM payment WHERE NOT voided AND paid_on >= $1::date AND paid_on < $2::date)::bigint AS income,
      (SELECT COALESCE(sum(amount_cents),0) FROM expense WHERE NOT voided AND spent_on >= $1::date AND spent_on < $2::date)::bigint AS spent`, [`${year}-01-01`, to]))[0],
    byClass: await q(`SELECT c.name, sum(p.amount_cents)::bigint AS total FROM payment p JOIN invoice i ON i.id=p.invoice_id JOIN class c ON c.id=i.class_id
      WHERE NOT p.voided AND p.paid_on >= $1::date AND p.paid_on < $2::date GROUP BY c.name ORDER BY total DESC`, [from, to]),
    byKind: await q(`SELECT CASE WHEN i.kind='registration' THEN 'Registration fees' WHEN i.kind='monthly' THEN 'Monthly class fees' ELSE 'Course fees' END AS name, sum(p.amount_cents)::bigint AS total
      FROM payment p JOIN invoice i ON i.id=p.invoice_id WHERE NOT p.voided AND p.paid_on >= $1::date AND p.paid_on < $2::date GROUP BY 1 ORDER BY total DESC`, [from, to]),
    byCat: await q(`SELECT c.name, sum(e.amount_cents)::bigint AS total FROM expense e JOIN expense_category c ON c.id=e.category_id
      WHERE NOT e.voided AND e.spent_on >= $1::date AND e.spent_on < $2::date GROUP BY c.name ORDER BY total DESC`, [from, to]),
    owed: (await q(`SELECT COALESCE(sum(balance_cents),0)::bigint AS s FROM invoice_balance WHERE balance_cents > 0 AND period >= $1::date AND period < $2::date`, [from, to]))[0].s,
  }));
  const cur = d.trend[d.trend.length - 1], income = Number(cur.income), spent = Number(cur.spent), profit = income - spent;
  const margin = income > 0 && profit >= 0 ? Math.round((100 * profit) / income) : null, ytdProfit = Number(d.ytd.income) - Number(d.ytd.spent);
  const top = Math.max(1, ...d.trend.flatMap((r) => [Number(r.income), Number(r.spent)]));
  const mx = (rows: { total: string | number }[]) => Math.max(1, ...rows.map((r) => Number(r.total)));
  const label = new Date(from + 'T00:00:00').toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
  return <><PageHead title={t('Profit & loss')} sub={label}>
      <form className="monthnav"><input type="month" name="month" key={month} defaultValue={month} aria-label={t('Month')} /><button className="secondary sm">{t('Show')}</button></form>
      <Link href={`/expenses?month=${month}`} className="btn secondary"><Icon name="receipt" />{t('Expenses')}</Link></PageHead>
    <div className="kpis kpis4">
      <Kpi icon="wallet" label={t('Income (fees collected)')} value={money(income)} tone="good" />
      <Kpi icon="receipt" label={t('Expenses')} value={money(spent)} tone={spent ? 'bad' : ''} />
      <Kpi icon="trend" label={profit >= 0 ? t('Profit') : t('Loss')} value={money(Math.abs(profit))} tone={profit >= 0 ? 'good' : 'bad'} foot={margin !== null ? <small className="muted">{margin}% {t('of income')}</small> : undefined} />
      <Kpi icon="chart" label={`${t('Profit')} ${year} ${t('so far')}`} value={(ytdProfit < 0 ? '− ' : '') + money(Math.abs(ytdProfit))} tone={ytdProfit >= 0 ? 'good' : 'bad'} foot={<small className="muted">{money(d.ytd.income)} − {money(d.ytd.spent)}</small>} />
    </div>
    {Number(d.owed) > 0 && <p className="note">{t('Still to collect for this month')}: <b>{money(d.owed)}</b> · {t('profit grows when these fees are paid.')}</p>}
    <section className="card"><div className="card-head"><h2>{t('Last 12 months')}</h2>
      <span className="legend"><i className="lg inc" />{t('Income')} <i className="lg exp" />{t('Expenses')}</span></div>
      <div className="plchart" role="img" aria-label={t('Income and expenses for the last 12 months')}>{d.trend.map((r) => {
        const p = Number(r.income) - Number(r.spent);
        return <Link key={r.month} href={`/profit?month=${r.month}`} className={`plcol ${r.month === month ? 'on' : ''}`} title={`${r.month}: ${money(r.income)} − ${money(r.spent)} = ${money(p)}`}>
          <span className="plbars"><i className="inc" style={{ height: `${(100 * Number(r.income)) / top}%` }} /><i className="exp" style={{ height: `${(100 * Number(r.spent)) / top}%` }} /></span>
          <small className={p >= 0 ? 'pos' : 'neg'}>{p === 0 ? '0' : `${p > 0 ? '+' : '−'}${Math.round(Math.abs(p) / 10000) / 10}k`}</small>
          <span className="plm">{new Date(r.month + '-01T00:00:00').toLocaleDateString('en-GB', { month: 'short' })}</span></Link>;
      })}</div></section>
    <div className="two-col">
      <section className="card"><div className="card-head"><h2>{t('Income')}</h2><span className="muted small">{t('by class')}</span></div>
        {d.byKind.length > 1 && <div className="kindsplit">{d.byKind.map((r) => <span key={r.name} className="chip">{t(r.name)}: <b>{money(r.total)}</b></span>)}</div>}
        {d.byClass.length === 0 ? <p className="muted">{t('Nothing here yet.')}</p> : <ul className="bars">{d.byClass.map((r) => <li key={r.name}><div className="bl"><span>{r.name}</span><b>{money(r.total)}</b></div><span className="hbar"><i style={{ width: `${(100 * Number(r.total)) / mx(d.byClass)}%` }} /></span></li>)}</ul>}</section>
      <section className="card"><div className="card-head"><h2>{t('Expenses')}</h2><span className="muted small">{t('by category')}</span></div>
        {d.byCat.length === 0 ? <p className="muted">{t('No expenses this month yet.')}</p> : <ul className="bars">{d.byCat.map((r) => <li key={r.name}><div className="bl"><span>{r.name}</span><b>{money(r.total)}</b></div><span className="hbar bad"><i style={{ width: `${(100 * Number(r.total)) / mx(d.byCat)}%` }} /></span></li>)}</ul>}</section>
    </div></>;
}

import Link from 'next/link';
import { can, requireUser } from '@/lib/auth';
import { tenant } from '@/lib/db';
import { getT } from '@/lib/i18n';
import { isDate, money, today } from '@/lib/util';
import { Icon } from '../../icons';
import { Avatar } from '../../student-ui';
import { Kpi, PageHead, type SP } from '../../ui';
export default async function Page({ searchParams }: { searchParams: SP }) {
  const u = await requireUser({ perm: 'reports' }), { t } = await getT(), sp = await searchParams;
  const month = sp.month && isDate(sp.month + '-01') ? sp.month : today().slice(0, 7), first = month + '-01';
  const d = await tenant(u.institute_id, async (q) => ({
    arrears: await q('SELECT s.id, s.name, s.parent_phone, sum(b.balance_cents)::bigint AS bal, min(b.due_date) AS oldest FROM invoice_balance b JOIN student s ON s.id=b.student_id WHERE b.balance_cents>0 AND b.due_date<$1 GROUP BY s.id ORDER BY bal DESC', [today()]),
    coll: await q(`SELECT c.name, sum(p.amount_cents)::bigint AS total, count(*)::int AS n FROM payment p JOIN invoice i ON i.id=p.invoice_id JOIN class c ON c.id=i.class_id WHERE NOT p.voided AND p.paid_on>=$1::date AND p.paid_on<$1::date + interval '1 month' GROUP BY c.id ORDER BY total DESC`, [first]),
    att: await q(`SELECT c.name, count(*)::int AS marked, round(100.0*count(*) FILTER (WHERE a.present)/count(*))::int AS pct FROM attendance a JOIN class c ON c.id=a.class_id WHERE a.day>=$1::date AND a.day<$1::date + interval '1 month' GROUP BY c.id ORDER BY c.name`, [first]),
  }));
  const total = d.coll.reduce((a, r) => a + r.total, 0), max = Math.max(1, ...d.coll.map((r) => r.total)), owed = d.arrears.reduce((a, r) => a + r.bal, 0);
  const avg = d.att.length ? Math.round(d.att.reduce((a, r) => a + r.pct * r.marked, 0) / d.att.reduce((a, r) => a + r.marked, 0)) : null;
  return <><PageHead title={t('Reports')} sub={new Date(first + 'T00:00:00').toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })}>
      <form className="monthnav"><input type="month" name="month" key={month} defaultValue={month} aria-label={t('Month')} /><button className="secondary sm">{t('Show')}</button></form>
      {can(u, 'profit') && <Link href={`/profit?month=${month}`} className="btn secondary"><Icon name="trend" />{t('Profit & loss')}</Link>}</PageHead>
    <div className="kpis">
      <Kpi icon="wallet" label={t('Collected')} value={money(total)} tone="good" /><Kpi icon="alert" label={t('Total arrears')} value={money(owed)} tone={owed ? 'bad' : ''} foot={<small>{d.arrears.length} {t('students')}</small>} />
      <Kpi icon="check" label={t('Average attendance')} value={avg === null ? '—' : `${avg}%`} />
    </div>
    <div className="two-col">
      <section className="card"><div className="card-head"><h2>{t('Collections')}</h2><span className="muted small">{t('by class')}</span></div>
        {d.coll.length === 0 ? <p className="muted">{t('Nothing here yet.')}</p> : <ul className="bars">{d.coll.map((r) => <li key={r.name}><div className="bl"><span>{r.name}</span><b>{money(r.total)}</b></div><span className="hbar"><i style={{ width: `${(100 * r.total) / max}%` }} /></span><small className="muted">{r.n} {t('payments')}</small></li>)}</ul>}</section>
      <section className="card"><div className="card-head"><h2>{t('Attendance')}</h2><span className="muted small">{t('by class')}</span></div>
        {d.att.length === 0 ? <p className="muted">{t('Nothing here yet.')}</p> : <ul className="bars">{d.att.map((r) => <li key={r.name}><div className="bl"><span>{r.name}</span><b>{r.pct}%</b></div><span className={`hbar ${r.pct < 75 ? 'warnbar' : ''}`}><i style={{ width: `${r.pct}%` }} /></span><small className="muted">{r.marked} {t('marked')}</small></li>)}</ul>}</section>
    </div>
    <section className="card"><div className="card-head"><h2>{t('Arrears')}</h2><span className="muted small">{t('Overdue today, all months')}</span></div>
      {d.arrears.length === 0 ? <p className="muted">{t('No overdue fees.')}</p> : <ul className="roster">{d.arrears.map((r) => <li key={r.id}>
        <Link href={`/students/${r.id}`} className="who"><Avatar name={r.name} size={38} /><span><b>{r.name}</b><small>{r.parent_phone ?? '—'}</small></span></Link>
        <span className="rmeta"><small className="muted">{t('since')} {r.oldest}</small></span><span className="badge bad">{money(r.bal)}</span></li>)}</ul>}</section></>;
}

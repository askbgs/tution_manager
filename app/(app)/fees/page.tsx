import Link from 'next/link';
import { billLabel } from '@/lib/courses';
import { can, requireUser } from '@/lib/auth';
import { tenant } from '@/lib/db';
import { getT } from '@/lib/i18n';
import { isDate, money, today } from '@/lib/util';
import { createInvoices, pay } from '../../actions';
import { Icon } from '../../icons';
import { Avatar } from '../../student-ui';
import { Empty, Kpi, Notice, PageHead, Seg, type SP } from '../../ui';
export default async function Page({ searchParams }: { searchParams: SP }) {
  const u = await requireUser({ perm: 'fees' }), { t } = await getT(), sp = await searchParams;
  const month = sp.month && isDate(sp.month + '-01') ? sp.month : today().slice(0, 7), status = ['unpaid', 'paid'].includes(sp.status ?? '') ? sp.status! : 'all';
  const rows = await tenant(u.institute_id, (q) => q(
    `SELECT b.*, s.name, c.name AS cls, (SELECT json_agg(json_build_object('id',p.id,'no',p.receipt_no) ORDER BY p.id) FROM payment p WHERE p.invoice_id=b.id AND NOT p.voided) AS receipts
       FROM invoice_balance b JOIN student s ON s.id=b.student_id JOIN class c ON c.id=b.class_id WHERE b.period=$1 ORDER BY (b.balance_cents=0), s.name, c.name`, [month + '-01']));
  const billed = rows.reduce((a, r) => a + r.amount_cents, 0), paid = rows.reduce((a, r) => a + r.paid_cents, 0), open = billed - paid;
  const pct = billed ? Math.round((100 * paid) / billed) : 0, unpaidN = rows.filter((r) => r.balance_cents > 0).length;
  const shown = rows.filter((r) => status === 'all' || (status === 'paid') === (r.balance_cents === 0));
  const shift = (n: number) => { const [y, m] = month.split('-').map(Number); return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7); };
  const mname = new Date(month + '-01T00:00:00').toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
  const href = (m: string, s = status) => `/fees?month=${m}${s !== 'all' ? `&status=${s}` : ''}`;
  return <><PageHead title={t('Fees')} sub={mname}>
      <div className="monthnav"><Link href={href(shift(-1))} className="iconbtn" aria-label={t('Previous month')}><Icon name="back" /></Link>
        <form><input type="month" name="month" key={month} defaultValue={month} aria-label={t('Month')} /><button className="secondary sm">{t('Show')}</button></form>
        <Link href={href(shift(1))} className="iconbtn" aria-label={t('Next month')}><Icon name="chevron" /></Link></div>
      {u.finance && can(u, 'fees.collect') && <Link href="/cash" className="btn secondary"><Icon name="wallet" />{t('Close the day')}</Link>}
      {can(u, 'fees.manage') && <form action={createInvoices}><input type="hidden" name="month" value={month} /><button><Icon name="plus" />{t('Create monthly fees')}</button></form>}
    </PageHead>
    <Notice sp={sp} />
    <div className="kpis">
      <Kpi icon="receipt" label={t('Billed')} value={money(billed)} foot={<small>{rows.length} {t('fees')}</small>} />
      <Kpi icon="wallet" label={t('Collected')} value={money(paid)} tone="good" foot={<span className="progress"><i style={{ width: `${pct}%` }} /></span>} />
      <Kpi icon="alert" label={t('Outstanding')} value={money(open)} tone={open ? 'bad' : ''} foot={<small>{unpaidN} {t('unpaid')}</small>} />
    </div>
    {rows.length === 0 ? <Empty icon="wallet" title={t('No fees for this month yet')} text={t('Press "Create monthly fees" to bill every enrolled student for this month.')} /> : <>
    <div className="toolbar"><Seg on={status} items={[['all', t('All'), rows.length, href(month, 'all')], ['unpaid', t('Unpaid'), unpaidN, href(month, 'unpaid')], ['paid', t('Paid'), rows.length - unpaidN, href(month, 'paid')]]} /></div>
    <div className="flist">{shown.map((r) => {
      const late = r.balance_cents > 0 && r.due_date < today(), tone = r.balance_cents === 0 ? 'good' : late ? 'bad' : 'info';
      return <div key={r.id} className={`frow ${tone}`}>
        <Link href={`/students/${r.student_id}`} className="who"><Avatar name={r.name} size={40} /><span><b>{r.name}</b><span className="chip">{r.cls}</span>{r.kind !== 'monthly' && <span className="chip kindchip">{billLabel(r, t)}</span>}</span></Link>
        <span className="fdue"><small>{t('Due')}</small>{r.due_date}{late && <span className="badge bad">{t('Overdue')}</span>}</span>
        <span className="fbal"><b>{money(r.balance_cents)}</b><small>{t('of')} {money(r.amount_cents)}</small><span className="progress"><i style={{ width: `${Math.round((100 * r.paid_cents) / r.amount_cents)}%` }} /></span></span>
        <span className="fpay">{r.balance_cents > 0 && !can(u, 'fees.collect') ? <span className="badge warn">{money(r.balance_cents)} {t('due')}</span> : r.balance_cents > 0 ? <form key={`${r.id}-${r.balance_cents}`} action={pay} className="payform"><input type="hidden" name="invoice_id" value={r.id} /><input type="hidden" name="month" value={month} /><input type="hidden" name="status" value={status === 'all' ? '' : status} />
            <span className="amt"><em>LKR</em><input name="amount" inputMode="decimal" aria-label={t('Amount')} defaultValue={r.balance_cents / 100} /></span>
            <select name="method" aria-label={t('Method')}><option value="cash">{t('Cash')}</option><option value="bank">{t('Bank')}</option><option value="other">{t('Other')}</option></select><button>{t('Pay')}</button></form>
          : <span className="badge good big"><Icon name="check" />{t('Paid')}</span>}</span>
        <span className="frec">{r.receipts?.map((p: any) => <Link key={p.id} href={`/receipts/${p.id}`} className="rchip"><Icon name="receipt" />#{p.no}</Link>)}</span>
      </div>; })}</div></>}</>;
}

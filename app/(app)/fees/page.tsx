import Link from 'next/link';
import { requireUser } from '@/lib/auth';
import { tenant } from '@/lib/db';
import { getT } from '@/lib/i18n';
import { isDate, money, today } from '@/lib/util';
import { createInvoices, pay } from '../../actions';
import { Badge, Field, Notice, Table, type SP } from '../../ui';
export default async function Page({ searchParams }: { searchParams: SP }) {
  const u = await requireUser(), { t } = await getT(), sp = await searchParams;
  const month = sp.month && isDate(sp.month + '-01') ? sp.month : today().slice(0, 7);
  const rows = await tenant(u.institute_id, (q) => q(
    `SELECT b.*, s.name, c.name AS cls, (SELECT json_agg(json_build_object('id',p.id,'no',p.receipt_no) ORDER BY p.id) FROM payment p WHERE p.invoice_id=b.id AND NOT p.voided) AS receipts
       FROM invoice_balance b JOIN student s ON s.id=b.student_id JOIN class c ON c.id=b.class_id WHERE b.period=$1 ORDER BY (b.balance_cents=0), s.name`, [month + '-01']));
  return <><h1>{t('Fees')}</h1><Notice sp={sp} />
    <div className="card row"><form className="row"><Field label={t('Month')}><input type="month" name="month" key={month} defaultValue={month} /></Field><button className="secondary">{t('Show')}</button></form>
      <form action={createInvoices}><input type="hidden" name="month" value={month} /><button>{t('Create monthly fees')}</button></form></div>
    <Table empty={t('Nothing here yet.')} head={[t('Student'), t('Class'), t('Due'), t('Balance'), t('Pay'), t('Receipt')]}
      rows={rows.map((r) => [r.name, r.cls, r.due_date, <span key="b" className="stack money"><b>{money(r.balance_cents)}</b><small className="muted">/ {money(r.amount_cents)}</small></span>,
        r.balance_cents > 0 ? <form key={`${r.id}-${r.balance_cents}`} action={pay} className="row"><input type="hidden" name="invoice_id" value={r.id} /><input type="hidden" name="month" value={month} />
          <input name="amount" size={8} inputMode="decimal" aria-label={t('Amount')} defaultValue={r.balance_cents / 100} />
          <select name="method" aria-label={t('Method')}><option value="cash">Cash</option><option value="bank">Bank</option><option value="other">Other</option></select><button>{t('Pay')}</button></form> : <Badge key="p" tone="good">{t('Paid')}</Badge>,
        <span key="r" className="row">{r.receipts?.map((p: any) => <Link key={p.id} href={`/receipts/${p.id}`}>#{p.no}</Link>)}</span>])} /></>;
}

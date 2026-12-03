import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireUser } from '@/lib/auth';
import { tenant } from '@/lib/db';
import { getT } from '@/lib/i18n';
import { money } from '@/lib/util';
import { voidPayment } from '../../../actions';
import { Icon } from '../../../icons';
import { Print } from '../../../print';
import { Notice, type SP } from '../../../ui';
export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: SP }) {
  const u = await requireUser(), { t } = await getT(), id = Number((await params).id) || 0;
  const [r] = await tenant(u.institute_id, (q) => q(
    `SELECT p.*, i.period, s.name, c.name AS cls, n.phone, n.district FROM payment p JOIN invoice i ON i.id=p.invoice_id JOIN student s ON s.id=i.student_id JOIN class c ON c.id=i.class_id JOIN institute n ON n.id=p.institute_id WHERE p.id=$1`, [id]));
  if (!r) notFound();
  return <><Link href={`/fees?month=${r.period.slice(0, 7)}`} className="backlink noprint"><Icon name="back" />{t('Fees')}</Link><Notice sp={await searchParams} />
    <div className="card receipt">
      <div className="rhead"><span className="logo">{u.institute.trim().charAt(0).toUpperCase()}</span><div><h1>{u.institute}</h1><small className="muted">{[r.district, r.phone].filter(Boolean).join(' · ')}</small></div></div>
      <div className="rtitle"><span>{t('Receipt')}</span><b>#{String(r.receipt_no).padStart(5, '0')}</b></div>
      <span className={`stamp ${r.voided ? 'void' : ''}`}>{r.voided ? 'VOID' : 'PAID'}</span>
      {[[t('Date'), r.paid_on], [t('Student'), r.name], [t('Class'), r.cls], [t('Month'), new Date(r.period + 'T00:00:00').toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })], [t('Method'), r.method]].map(([k, v]) => <div className="kv" key={k}><span>{k}</span><b>{v}</b></div>)}
      <div className="rtotal"><span>{t('Amount paid')}</span><b>{money(r.amount_cents)}</b></div>
      <p className="muted small center">{t('Thank you.')}</p>
    </div>
    <div className="row noprint receipt-actions"><Print label={t('Print')} />{u.role === 'owner' && !r.voided && <form action={voidPayment}><input type="hidden" name="id" value={id} /><button className="secondary danger-text"><Icon name="trash" />{t('Void')}</button></form>}</div></>;
}

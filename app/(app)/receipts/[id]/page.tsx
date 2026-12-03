import { notFound } from 'next/navigation';
import { requireUser } from '@/lib/auth';
import { tenant } from '@/lib/db';
import { getT } from '@/lib/i18n';
import { money } from '@/lib/util';
import { voidPayment } from '../../../actions';
import { Print } from '../../../print';
import { Notice, type SP } from '../../../ui';
export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: SP }) {
  const u = await requireUser(), { t } = await getT(), id = Number((await params).id) || 0;
  const [r] = await tenant(u.institute_id, (q) => q(
    `SELECT p.*, i.period, s.name, c.name AS cls, n.phone FROM payment p JOIN invoice i ON i.id=p.invoice_id JOIN student s ON s.id=i.student_id JOIN class c ON c.id=i.class_id JOIN institute n ON n.id=p.institute_id WHERE p.id=$1`, [id]));
  if (!r) notFound();
  return <><Notice sp={await searchParams} /><div className="card receipt"><h1>{u.institute}</h1>{r.phone && <p>{r.phone}</p>}
    <h2>{t('Receipt')} #{r.receipt_no} {r.voided && '— VOID'}</h2>
    {[[t('Date'), r.paid_on], [t('Student'), r.name], [t('Class'), r.cls], [t('Month'), r.period.slice(0, 7)], [t('Method'), r.method], [t('Paid'), money(r.amount_cents)]].map(([k, v]) => <div className="kv" key={k}><span>{k}</span><b>{v}</b></div>)}</div>
    <div className="row noprint receipt-actions"><Print label={t('Print')} />{u.role === 'owner' && !r.voided && <form action={voidPayment}><input type="hidden" name="id" value={id} /><button className="link">{t('Void')}</button></form>}</div></>;
}

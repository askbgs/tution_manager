import Link from 'next/link';
import { notFound } from 'next/navigation';
import { can, requireUser } from '@/lib/auth';
import { tenant } from '@/lib/db';
import { getT } from '@/lib/i18n';
import { voidPayment } from '../../../actions';
import { Icon } from '../../../icons';
import { Print } from '../../../print';
import { PLANS } from '@/lib/plans';
import { ReceiptCard, RECEIPT_SQL } from '../../../receipt-view';
import { Notice, type SP } from '../../../ui';
export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: SP }) {
  const u = await requireUser({ perm: 'fees' }), { t } = await getT(), id = Number((await params).id) || 0;
  const [r] = await tenant(u.institute_id, (q) => q(RECEIPT_SQL, [id]));
  if (!r) notFound();
  return <><Link href={`/fees?month=${r.period.slice(0, 7)}`} className="backlink noprint"><Icon name="back" />{t('Fees')}</Link><Notice sp={await searchParams} />
    <ReceiptCard r={r} t={t} />
    <div className="row noprint receipt-actions"><Print label={t('Print')} />{PLANS[u.plan]?.invoiceDesign && <a href={`/receipts/${id}/pdf?download=1`} className="btn secondary"><Icon name="download" />{t('Download PDF invoice')}</a>}{can(u, 'fees.void') && !r.voided && <form action={voidPayment}><input type="hidden" name="id" value={id} /><button className="secondary danger-text"><Icon name="trash" />{t('Void')}</button></form>}</div></>;
}

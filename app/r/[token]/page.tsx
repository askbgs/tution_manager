import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { system } from '@/lib/db';
import { PLANS, type PlanKey } from '@/lib/plans';
import { getT } from '@/lib/i18n';
import { invoiceToken, readReceiptToken } from '@/lib/receipt-link';
import { Print } from '../../print';
import { ReceiptCard, RECEIPT_SQL } from '../../receipt-view';

export const metadata: Metadata = { title: 'Receipt', robots: { index: false, follow: false } };
/** The receipt a parent opens from the email, without signing in. */
export default async function Page({ params }: { params: Promise<{ token: string }> }) {
  const id = readReceiptToken((await params).token);
  if (!id) notFound();
  const [r] = await system((q) => q(RECEIPT_SQL, [id]));
  if (!r) notFound();
  const { t } = await getT();
  return <main className="publicreceipt"><ReceiptCard r={r} t={t} /><div className="row noprint receipt-actions"><Print label={t('Print')} />{PLANS[r.plan as PlanKey]?.invoiceDesign && <a href={`/p/${invoiceToken([id])}`} className="btn secondary">{t('Download PDF invoice')}</a>}</div></main>;
}

import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { PLANS } from '@/lib/plans';
import { requireUser } from '@/lib/auth';
import { tenant } from '@/lib/db';
import { getT } from '@/lib/i18n';
import { logoSrc } from '@/lib/logo';
import { saveInvoiceTemplate } from '../../../invoice-actions';
import { InvoiceEditor } from '../../../invoice-editor';
import { Icon } from '../../../icons';
import { Notice, PageHead, type SP } from '../../../ui';
import { invoiceLabels } from '../labels';

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: SP }) {
  const u = await requireUser({ perm: 'fees.manage' }), { t } = await getT(), sp = await searchParams, id = Number((await params).id) || 0;
  if (!PLANS[u.plan]?.invoiceDesign) redirect('/invoice-design');
  const d = await tenant(u.institute_id, async (q) => ({
    m: (await q('SELECT * FROM invoice_template WHERE id=$1', [id]))[0],
    i: (await q('SELECT name, tagline, address, district, phone, logo, logo_type, invoice_design FROM institute WHERE id=$1', [u.institute_id]))[0],
  }));
  if (!d.m) notFound();
  const inUse = d.i.invoice_design === `custom:${id}`;
  return <><Link href="/invoice-design" className="backlink"><Icon name="back" />{t('Invoice design')}</Link>
    <PageHead title={d.m.name} sub={inUse ? t('In use for invoices') : t('Not in use')}>
      <a href={`/invoice-design/sample?design=custom:${id}`} target="_blank" rel="noopener" className="btn secondary"><Icon name="file" />{t('Sample PDF')}</a></PageHead>
    <Notice sp={sp} />
    <InvoiceEditor action={saveInvoiceTemplate} id={id} name={d.m.name} html={d.m.html}
      brand={{ institute: d.i.name, logoUrl: logoSrc(d.i), tagline: d.i.tagline, address: d.i.address ?? d.i.district, phone: d.i.phone }} inUse={inUse} l={invoiceLabels(t)} /></>;
}

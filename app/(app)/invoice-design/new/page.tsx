import Link from 'next/link';
import { redirect } from 'next/navigation';
import { PLANS } from '@/lib/plans';
import { requireUser } from '@/lib/auth';
import { tenant } from '@/lib/db';
import { getT } from '@/lib/i18n';
import { INVOICE_SAMPLES } from '@/lib/invoice';
import { logoSrc } from '@/lib/logo';
import { saveInvoiceTemplate } from '../../../invoice-actions';
import { InvoiceEditor } from '../../../invoice-editor';
import { Icon } from '../../../icons';
import { Notice, PageHead, type SP } from '../../../ui';
import { invoiceLabels } from '../labels';

export default async function Page({ searchParams }: { searchParams: SP }) {
  const u = await requireUser({ perm: 'fees.manage' }), { t } = await getT(), sp = await searchParams;
  if (!PLANS[u.plan]?.invoiceDesign) redirect('/invoice-design');
  const [i] = await tenant(u.institute_id, (q) => q('SELECT name, tagline, address, district, phone, logo, logo_type FROM institute WHERE id=$1', [u.institute_id]));
  const from = INVOICE_SAMPLES.find((s) => s.key === sp.from) ?? INVOICE_SAMPLES[0];
  return <><Link href="/invoice-design" className="backlink"><Icon name="back" />{t('Invoice design')}</Link>
    <PageHead title={t('Create design')} sub={t('Write or paste HTML for an A4 page. The preview shows a sample receipt with your logo and details.')} />
    <Notice sp={sp} />
    <InvoiceEditor action={saveInvoiceTemplate} name={sp.from ? `${t(from.name)} (${t('copy')})` : ''} html={from.html}
      brand={{ institute: i.name, logoUrl: logoSrc(i), tagline: i.tagline, address: i.address ?? i.district, phone: i.phone }} inUse l={invoiceLabels(t)} /></>;
}

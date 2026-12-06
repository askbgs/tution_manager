import Link from 'next/link';
import { redirect } from 'next/navigation';
import { requireUser } from '@/lib/auth';
import { tenant } from '@/lib/db';
import { brandOf } from '@/lib/email-design';
import { SAMPLES } from '@/lib/email-render';
import { getT } from '@/lib/i18n';
import { PLANS } from '@/lib/plans';
import { baseUrl } from '@/lib/receipt-link';
import { saveTemplate } from '../../../email-actions';
import { EmailEditor } from '../../../email-editor';
import { Icon } from '../../../icons';
import { Notice, PageHead, type SP } from '../../../ui';
import { editorLabels } from '../labels';

export default async function Page({ searchParams }: { searchParams: SP }) {
  const u = await requireUser({ perm: 'reminders' }), { t } = await getT(), sp = await searchParams;
  if (!PLANS[u.plan]?.emailDesign) redirect('/email-design');
  const [i] = await tenant(u.institute_id, (q) => q('SELECT id, name, tagline, phone, address, district, (logo IS NOT NULL) AS has_logo FROM institute WHERE id=$1', [u.institute_id]));
  const from = SAMPLES.find((s) => s.key === sp.from) ?? SAMPLES[0];
  return <><Link href="/email-design" className="backlink"><Icon name="back" />{t('Email design')}</Link>
    <PageHead title={t('Create template')} sub={t('Write or paste HTML. The preview shows a sample reminder with your logo and details.')} />
    <Notice sp={sp} />
    <EmailEditor action={saveTemplate} name={sp.from ? `${t(from.name)} (${t('copy')})` : ''} html={from.html} brand={brandOf(i, await baseUrl())} inUse l={editorLabels(t)} /></>;
}

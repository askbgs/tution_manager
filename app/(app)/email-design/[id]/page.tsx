import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { requireUser } from '@/lib/auth';
import { tenant } from '@/lib/db';
import { brandOf } from '@/lib/email-design';
import { getT } from '@/lib/i18n';
import { PLANS } from '@/lib/plans';
import { baseUrl } from '@/lib/receipt-link';
import { saveTemplate, sendTestEmail } from '../../../email-actions';
import { EmailEditor } from '../../../email-editor';
import { Icon } from '../../../icons';
import { Notice, PageHead, type SP } from '../../../ui';
import { editorLabels } from '../labels';

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: SP }) {
  const u = await requireUser({ perm: 'reminders' }), { t } = await getT(), sp = await searchParams, id = Number((await params).id) || 0;
  if (!PLANS[u.plan]?.emailDesign) redirect('/email-design');
  const d = await tenant(u.institute_id, async (q) => ({
    m: (await q('SELECT * FROM email_template WHERE id=$1', [id]))[0],
    i: (await q('SELECT id, name, email_design, tagline, phone, address, district, (logo IS NOT NULL) AS has_logo FROM institute WHERE id=$1', [u.institute_id]))[0],
  }));
  if (!d.m) notFound();
  return <><Link href="/email-design" className="backlink"><Icon name="back" />{t('Email design')}</Link>
    <PageHead title={d.m.name} sub={d.i.email_design === `custom:${id}` ? t('In use for emails to parents') : t('Not in use')}>
      <form action={sendTestEmail}><input type="hidden" name="design" value={`custom:${id}`} /><input type="hidden" name="back" value={`/email-design/${id}`} /><button className="secondary"><Icon name="send" />{t('Send me a test')}</button></form></PageHead>
    <Notice sp={sp} />
    <EmailEditor action={saveTemplate} id={id} name={d.m.name} html={d.m.html} brand={brandOf(d.i, await baseUrl())} inUse={d.i.email_design === `custom:${id}`} l={editorLabels(t)} /></>;
}

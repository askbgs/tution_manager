import { notFound } from 'next/navigation';
import { requireUser } from '@/lib/auth';
import { tenant } from '@/lib/db';
import { getT } from '@/lib/i18n';
import { SESSIONS_SQL } from '@/lib/schedule';
import { ClassForm } from '../../../../class-form';
import { Notice, PageHead, type SP } from '../../../../ui';
export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: SP }) {
  const u = await requireUser({ perm: 'classes.edit' }), { t, lang } = await getT(), id = Number((await params).id) || 0;
  const [c] = await tenant(u.institute_id, (q) => q(`SELECT c.*, ${SESSIONS_SQL('c')} AS sessions FROM class c WHERE c.id=$1`, [id]));
  if (!c) notFound();
  return <div className="formpage"><PageHead back={[`/classes/${id}`, c.name]} title={t('Edit class')} />
    <Notice sp={await searchParams} /><ClassForm c={c} t={t} lang={lang} cancel={`/classes/${id}`} /></div>;
}

import { notFound } from 'next/navigation';
import { requireUser } from '@/lib/auth';
import { tenant } from '@/lib/db';
import { getT } from '@/lib/i18n';
import { StudentForm } from '../../../../student-form';
import { Avatar } from '../../../../student-ui';
import { Notice, PageHead, type SP } from '../../../../ui';
export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: SP }) {
  const u = await requireUser({ perm: 'students.edit' }), { t } = await getT(), id = Number((await params).id) || 0;
  const [s] = await tenant(u.institute_id, (q) => q('SELECT * FROM student WHERE id=$1', [id]));
  if (!s) notFound();
  return <div className="formpage"><PageHead back={[`/students/${id}`, s.name]} title={<span className="title-av"><Avatar name={s.name} size={44} />{t('Edit student')}</span>} />
    <Notice sp={await searchParams} /><StudentForm s={s} t={t} cancel={`/students/${id}`} /></div>;
}

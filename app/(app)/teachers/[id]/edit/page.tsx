import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireUser } from '@/lib/auth';
import { tenant } from '@/lib/db';
import { getT } from '@/lib/i18n';
import { Icon } from '../../../../icons';
import { TeacherForm } from '../../../../teacher-form';
import { Notice, PageHead, type SP } from '../../../../ui';

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: SP }) {
  const u = await requireUser({ perm: 'teachers.edit' }), { t } = await getT(), id = Number((await params).id) || 0;
  const [x] = await tenant(u.institute_id, (q) => q('SELECT * FROM teacher WHERE id=$1', [id]));
  if (!x) notFound();
  return <div className="formpage"><Link href={`/teachers/${id}`} className="backlink"><Icon name="back" />{x.name}</Link>
    <PageHead title={t('Edit teacher')} /><Notice sp={await searchParams} /><TeacherForm t={t} x={x} /></div>;
}

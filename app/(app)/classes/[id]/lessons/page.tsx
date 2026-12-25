import { notFound, redirect } from 'next/navigation';
import { mayClass, requireUser } from '@/lib/auth';
import { tenant } from '@/lib/db';
import { getT } from '@/lib/i18n';
import { LessonsBoard } from '../../../../lessons-board';
import { Notice, PageHead, type SP } from '../../../../ui';

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: SP }) {
  const u = await requireUser({ perm: 'classes' }), { t } = await getT(), id = Number((await params).id) || 0;
  const [c] = await tenant(u.institute_id, (q) => q('SELECT name, course_id FROM class WHERE id=$1', [id]));
  if (!c || !mayClass(u, id)) notFound();
  if (c.course_id) redirect(`/courses/${c.course_id}/lessons`);
  return <><PageHead title={`${t('Lessons')} · ${c.name}`} sub={t('Students of this class see these lessons in the student portal.')} back={[`/classes/${id}`, c.name]} />
    <Notice sp={await searchParams} />
    <LessonsBoard u={u} scope={{ class_id: id }} t={t} /></>;
}

import { notFound } from 'next/navigation';
import { requireUser } from '@/lib/auth';
import { tenant } from '@/lib/db';
import { getT } from '@/lib/i18n';
import { LessonsBoard } from '../../../../lessons-board';
import { Notice, PageHead, type SP } from '../../../../ui';

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: SP }) {
  const u = await requireUser({ perm: 'classes' }), { t } = await getT(), id = Number((await params).id) || 0;
  const [k] = await tenant(u.institute_id, (q) => q(`SELECT name, (SELECT count(*)::int FROM class WHERE course_id=$1) AS batches,
    (SELECT array_agg(id) FROM class WHERE course_id=$1) AS ids FROM course WHERE id=$1`, [id]));
  if (!k || (u.ownClasses && !(k.ids ?? []).some((c: number) => u.ownClasses!.includes(c)))) notFound();
  return <><PageHead title={`${t('Lessons')} · ${k.name}`} sub={t('Every batch of this course sees these lessons in the student portal.')} back={[`/courses/${id}`, k.name]} />
    <Notice sp={await searchParams} />
    <LessonsBoard u={u} scope={{ course_id: id }} t={t} /></>;
}

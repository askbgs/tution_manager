import Link from 'next/link';
import { can, type User } from '@/lib/auth';
import { tenant } from '@/lib/db';
import { assignClass, unassignClass } from './teacher-actions';
import { Icon } from './icons';

/** The teachers of a class or batch, with a way to add or remove one (warns on clashing times). */
export async function ClassTeachers({ u, classId, back, t, addElsewhere }: { u: User; classId: number; back: string; t: (s: string) => string; addElsewhere?: boolean }) {
  if (!can(u, 'teachers')) return null;
  const edit = can(u, 'teachers.edit');
  const all = await tenant(u.institute_id, (q) => q(`SELECT t.id, t.name, t.active, EXISTS (SELECT 1 FROM class_teacher ct WHERE ct.class_id=$1 AND ct.teacher_id=t.id) AS mine
    FROM teacher t ORDER BY t.name`, [classId]));
  const mine = all.filter((x) => x.mine), free = all.filter((x) => !x.mine && x.active);
  if (!mine.length && !edit) return null;
  return <div className="classteachers"><span className="muted small"><Icon name="user" />{t('Teachers')}:</span>
    {mine.length === 0 && <span className="muted small">{t('None yet')}</span>}
    {mine.map((x) => <span key={x.id} className="chip"><Link href={`/teachers/${x.id}`}>{x.name}</Link>
      {edit && <form action={unassignClass}><input type="hidden" name="teacher_id" value={x.id} /><input type="hidden" name="class_id" value={classId} /><input type="hidden" name="back" value={back} />
        <button className="chipx" aria-label={`${t('Remove')} ${x.name}`}>×</button></form>}</span>)}
    {edit && !addElsewhere && free.length > 0 && <details className="addteacher"><summary className="linkbtn">+ {t('Add teacher')}</summary>
      <form action={assignClass}><input type="hidden" name="class_id" value={classId} /><input type="hidden" name="back" value={back} />
        <select name="teacher_id" required defaultValue="" aria-label={t('Teacher')}><option value="" disabled>{t('Choose…')}</option>{free.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
        <label className="check small"><input type="checkbox" name="anyway" />{t('Assign anyway if times overlap')}</label><button className="sm">{t('Add')}</button></form></details>}
    {edit && !addElsewhere && all.length === 0 && <Link href="/teachers/new" className="linkbtn small">+ {t('Add teacher')}</Link>}
  </div>;
}

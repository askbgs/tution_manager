import { requireUser } from '@/lib/auth';
import { tenant } from '@/lib/db';
import { getT } from '@/lib/i18n';
import { isDate, today } from '@/lib/util';
import { saveAttendance } from '../../actions';
import { Field, Notice, Table, type SP } from '../../ui';
export default async function Page({ searchParams }: { searchParams: SP }) {
  const u = await requireUser(), { t } = await getT(), sp = await searchParams;
  const day = sp.day && isDate(sp.day) ? sp.day : today(), cls = Number(sp.class) || 0;
  const d = await tenant(u.institute_id, async (q) => ({
    classes: await q('SELECT id,name FROM class WHERE active ORDER BY name'),
    roll: await q(`SELECT s.id,s.name,a.present FROM enrolment e JOIN student s ON s.id=e.student_id AND s.active
                    LEFT JOIN attendance a ON a.student_id=s.id AND a.class_id=e.class_id AND a.day=$2 WHERE e.class_id=$1 AND e.active ORDER BY s.name`, [cls, day]),
  }));
  return <><h1>{t('Attendance')}</h1><Notice sp={sp} />
    <form className="card grid"><Field label={t('Class')}><select name="class" key={cls} defaultValue={cls || ''} required><option value="" disabled>—</option>{d.classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
      <Field label={t('Date')}><input type="date" name="day" key={day} defaultValue={day} max={today()} /></Field><button className="secondary">{t('Show')}</button></form>
    {cls > 0 && <form action={saveAttendance} key={`${cls}${day}`}><input type="hidden" name="class_id" value={cls} /><input type="hidden" name="day" value={day} />
      <Table empty={t('Nothing here yet.')} head={[t('Present'), t('Student')]} rows={d.roll.map((s) => [
        <span key="c"><input type="hidden" name="shown" value={s.id} /><input type="checkbox" name="present" value={s.id} aria-label={s.name} defaultChecked={s.present ?? true} /></span>, s.name])} />
      {d.roll.length > 0 && <p><button>{t('Save attendance')}</button></p>}</form>}</>;
}

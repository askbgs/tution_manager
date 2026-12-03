import { notFound } from 'next/navigation';
import { requireUser } from '@/lib/auth';
import { tenant } from '@/lib/db';
import { getT } from '@/lib/i18n';
import { money } from '@/lib/util';
import { enrol } from '../../../actions';
import { ClassForm } from '../../../class-form';
import { Field, Notice, Table, type SP } from '../../../ui';
export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: SP }) {
  const u = await requireUser(), { t } = await getT(), id = Number((await params).id) || 0;
  const d = await tenant(u.institute_id, async (q) => ({
    c: (await q('SELECT * FROM class WHERE id=$1', [id]))[0],
    inside: await q('SELECT s.id,s.name,e.fee_cents FROM enrolment e JOIN student s ON s.id=e.student_id WHERE e.class_id=$1 AND e.active ORDER BY s.name', [id]),
    outside: await q('SELECT id,name FROM student s WHERE active AND NOT EXISTS (SELECT 1 FROM enrolment e WHERE e.student_id=s.id AND e.class_id=$1 AND e.active) ORDER BY name', [id]),
  }));
  if (!d.c) notFound();
  return <><h1>{d.c.name}</h1><Notice sp={await searchParams} /><ClassForm c={d.c} t={t} />
    <h2>{t('Students')}</h2>
    <form action={enrol} className="card grid"><input type="hidden" name="class_id" value={id} />
      <Field label={t('Student')}><select name="student_id" required defaultValue=""><option value="" disabled>—</option>{d.outside.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></Field>
      <Field label={t('Special fee (blank = class fee, 0 = free)')}><input name="fee" inputMode="decimal" /></Field><button>{t('Enrol')}</button></form>
    <Table empty={t('Nothing here yet.')} head={[t('Name'), t('Monthly fee (LKR)'), '']}
      rows={d.inside.map((s) => [s.name, money(s.fee_cents ?? d.c.fee_cents), <form key="f" action={enrol}><input type="hidden" name="class_id" value={id} /><input type="hidden" name="student_id" value={s.id} /><button className="link" name="remove" value="1">{t('Remove')}</button></form>])} /></>;
}

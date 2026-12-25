import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { can, mayClass, requireUser } from '@/lib/auth';
import { ClassTeachers } from '../../../class-teachers';
import { tenant } from '@/lib/db';
import { getT } from '@/lib/i18n';
import { money, today } from '@/lib/util';
import { DAYS, SESSIONS_SQL, span } from '@/lib/schedule';
import { enrol, sendTimetable } from '../../../actions';
import { Icon } from '../../../icons';
import { Avatar, grad } from '../../../student-ui';
import { Empty, Field, Kpi, Notice, type SP } from '../../../ui';
export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: SP }) {
  const u = await requireUser({ perm: 'classes' }), { t, lang } = await getT(), id = Number((await params).id) || 0;
  const d = await tenant(u.institute_id, async (q) => ({
    c: (await q(`SELECT c.*, ${SESSIONS_SQL('c')} AS sessions FROM class c WHERE c.id=$1`, [id]))[0],
    inside: await q(`SELECT s.id,s.name,s.parent_phone,e.fee_cents,
      (SELECT round(100.0*count(*) FILTER (WHERE a.present)/NULLIF(count(*),0)) FROM attendance a WHERE a.student_id=s.id AND a.class_id=$1 AND a.day > $2::date - 30) AS pct
      FROM enrolment e JOIN student s ON s.id=e.student_id WHERE e.class_id=$1 AND e.active ORDER BY s.name`, [id, today()]),
    outside: await q('SELECT id,name FROM student s WHERE active AND NOT EXISTS (SELECT 1 FROM enrolment e WHERE e.student_id=s.id AND e.class_id=$1 AND e.active) ORDER BY name', [id]),
    owed: (await q('SELECT COALESCE(sum(balance_cents),0)::bigint AS v FROM invoice_balance WHERE class_id=$1 AND balance_cents>0 AND due_date<$2', [id, today()]))[0].v,
  }));
  if (!d.c || !mayClass(u, id)) notFound();
  if (d.c.course_id) redirect(`/courses/${d.c.course_id}/batch/${id}`);
  const c = d.c, monthly = d.inside.reduce((a, s) => a + (s.fee_cents ?? c.fee_cents), 0);
  return <>
    <Link href="/classes" className="backlink"><Icon name="back" />{t('Classes')}</Link>
    <Notice sp={await searchParams} />
    <section className="hero card">
      <div className="hero-main"><span className="ctile xl" style={{ background: grad(c.name) }}><Icon name="book" /></span>
        <div className="hero-txt"><div className="row"><h1>{c.name}</h1><span className={`badge ${c.active ? 'good' : ''}`}>{t(c.active ? 'Active' : 'Inactive')}</span></div>
          <p className="muted">{[c.subject, c.sessions.length ? '' : c.schedule].filter(Boolean).join(' · ') || (c.sessions.length ? '' : t('No schedule'))}</p>
          {c.sessions.length > 0 && <div className="times">{c.sessions.map((s: any, i: number) => <span key={i} className="time"><b>{DAYS[lang][s.weekday - 1]}</b>{span(s)}</span>)}</div>}</div></div>
      <div className="hero-actions">
        {can(u, 'attendance') && <Link className="btn" href={`/attendance?class=${id}`}><Icon name="check" />{t('Mark attendance')}</Link>}
        <Link className="btn secondary" href={`/classes/${id}/lessons`}><Icon name="play" />{t('Lessons')}</Link>
        {can(u, 'classes.edit') && <Link className="btn secondary" href={`/classes/${id}/edit`}><Icon name="edit" />{t('Edit')}</Link>}
        {can(u, 'classes.edit') && c.sessions.length > 0 && d.inside.length > 0 && <form action={sendTimetable}><input type="hidden" name="class_id" value={id} />
          <button className="secondary"><Icon name="send" />{t('Send class times to parents')}</button></form>}
      </div>
    </section>
    <ClassTeachers u={u} classId={id} back={`/classes/${id}`} t={t} />
    <div className="kpis">
      <Kpi icon="users" label={t('Students')} value={d.inside.length} />
      {can(u, 'fees') && <><Kpi icon="wallet" label={t('Monthly fee (LKR)')} value={money(c.fee_cents)} />
      <Kpi icon="chart" label={t('Expected per month')} value={money(monthly)} tone="good" />
      <Kpi icon="alert" label={t('Overdue')} value={money(d.owed)} tone={d.owed ? 'bad' : ''} /></>}
    </div>
    <div className="two-col wide-left">
      <section className="card"><div className="card-head"><h2>{t('Students')}</h2><span className="muted small">{t('Attendance, last 30 days')}</span></div>
        {d.inside.length === 0 ? <p className="muted">{t('No students in this class yet.')}</p> :
        <ul className="roster">{d.inside.map((s) => <li key={s.id}>
          <Link href={`/students/${s.id}`} className="who"><Avatar name={s.name} size={38} /><span><b>{s.name}</b><small>{s.parent_phone ?? '—'}</small></span></Link>
          <span className="rmeta">{s.fee_cents !== null && <span className="badge info">{s.fee_cents === 0 ? t('Free') : money(s.fee_cents)}</span>}
            {s.pct !== null && <span className="minibar" title={`${s.pct}%`}><i style={{ width: `${s.pct}%` }} /><em>{s.pct}%</em></span>}</span>
          {can(u, 'classes.edit') && <form action={enrol}><input type="hidden" name="class_id" value={id} /><input type="hidden" name="student_id" value={s.id} /><button className="iconbtn danger" name="remove" value="1" title={t('Remove')} aria-label={`${t('Remove')} ${s.name}`}><Icon name="x" /></button></form>}
        </li>)}</ul>}
      </section>
      {can(u, 'classes.edit') && <section className="card"><div className="card-head"><h2>{t('Enrol a student')}</h2></div>
        {d.outside.length === 0 ? <p className="muted">{t('Every active student is already in this class.')} <Link href="/students?add=1">{t('Add student')}</Link></p> :
        <form action={enrol} className="stackform"><input type="hidden" name="class_id" value={id} />
          <Field label={t('Student')}><select name="student_id" required defaultValue=""><option value="" disabled>{t('Choose a student')}</option>{d.outside.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></Field>
          <Field label={t('Special fee (LKR)')} hint={t('Leave blank for the class fee. 0 means free.')}><input name="fee" inputMode="decimal" /></Field>
          {c.sessions.length > 0 && <label className="check"><input type="checkbox" name="send_times" defaultChecked />{t('Send the class times to the parent')}</label>}
          <button><Icon name="plus" />{t('Enrol')}</button></form>}
      </section>}
    </div></>;
}

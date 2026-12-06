import Link from 'next/link';
import { redirect } from 'next/navigation';
import { can, requireUser } from '@/lib/auth';
import { tenant } from '@/lib/db';
import { getT } from '@/lib/i18n';
import { SESSIONS_SQL, span } from '@/lib/schedule';
import { today } from '@/lib/util';
import { Icon } from '../../icons';
import { Timetable } from '../../timetable';
import { grad } from '../../student-ui';
import { Kpi, PageHead } from '../../ui';

/** A teacher's own page: today's classes to take the roll for, and their week. */
export default async function Page() {
  const u = await requireUser(), { t, lang } = await getT();
  if (!u.teacherId) redirect('/');
  const d0 = today(), dow = ((new Date(d0 + 'T00:00:00').getDay() + 6) % 7) + 1;
  const d = await tenant(u.institute_id, async (q) => ({
    classes: await q(`SELECT c.id, c.name, c.course_id, ${SESSIONS_SQL('c')} AS sessions,
        (SELECT count(*)::int FROM enrolment e JOIN student s ON s.id=e.student_id WHERE e.class_id=c.id AND e.active AND e.status='active' AND s.active) AS n,
        (SELECT status FROM class_held h WHERE h.class_id=c.id AND h.day=$2) AS today_status
      FROM class_teacher ct JOIN class c ON c.id=ct.class_id AND c.active WHERE ct.teacher_id=$1 ORDER BY c.name`, [u.teacherId, d0]),
    held: (await q(`SELECT count(*)::int AS n FROM class_held WHERE teacher_id=$1 AND status='held' AND day >= date_trunc('month', $2::date)`, [u.teacherId, d0]))[0].n,
  }));
  const slots = d.classes.flatMap((c) => c.sessions.map((s: any) => ({ ...s, title: c.name, sub: `${c.n} ${t('students')}`, href: `/attendance?class=${c.id}` })));
  const todays = d.classes.flatMap((c) => c.sessions.filter((s: any) => s.weekday === dow).map((s: any) => ({ ...s, c }))).sort((a, b) => a.starts.localeCompare(b.starts));
  return <><PageHead title={t('My timetable')} sub={`${u.name} · ${new Date(d0 + 'T00:00:00').toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })}`} />
    <div className="kpis">
      <Kpi icon="book" label={t('My classes')} value={String(d.classes.length)} foot={<small className="muted">{slots.length} {t('a week')}</small>} />
      <Kpi icon="clock" label={t('Today')} value={String(todays.length)} />
      <Kpi icon="check" label={t('Held this month')} value={String(d.held)} tone="good" />
    </div>
    <section className="card"><div className="card-head"><h2>{t('Today')}</h2></div>
      {todays.length === 0 ? <p className="muted">{t('No classes today.')}</p> : <ul className="todaylist">{todays.map((x, i) =>
        <li key={i}><span className="who"><span className="ctile sm" style={{ background: grad(x.c.name) }}><Icon name="clock" /></span><span><b>{x.c.name}</b><small>{span(x)} · {x.c.n} {t('students')}</small></span></span>
          {x.c.today_status === 'held' ? <span className="badge good">{t('Attendance marked')}</span> : x.c.today_status === 'cancelled' ? <span className="badge bad">{t('Cancelled')}</span>
            : can(u, 'attendance') && <Link href={`/attendance?class=${x.c.id}`} className="btn sm"><Icon name="check" />{t('Mark attendance')}</Link>}</li>)}</ul>}</section>
    <section className="card"><div className="card-head"><h2>{t('Weekly timetable')}</h2></div>
      <Timetable slots={slots} lang={lang} todayDow={dow} empty={t('No classes yet. Ask the office to give you your classes.')} /></section></>;
}

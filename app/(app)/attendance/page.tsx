import Link from 'next/link';
import { requireUser } from '@/lib/auth';
import { tenant } from '@/lib/db';
import { getT } from '@/lib/i18n';
import { isDate, today } from '@/lib/util';
import { SESSIONS_SQL, span, summary } from '@/lib/schedule';
import { saveAttendance } from '../../actions';
import { Icon } from '../../icons';
import { RollCall } from '../../roll-call';
import { grad } from '../../student-ui';
import { Empty, Notice, PageHead, type SP } from '../../ui';
export default async function Page({ searchParams }: { searchParams: SP }) {
  const u = await requireUser({ perm: 'attendance' }), { t, lang } = await getT(), sp = await searchParams;
  const day = sp.day && isDate(sp.day) && sp.day <= today() ? sp.day : today(), cls = Number(sp.class) || 0;
  const d = await tenant(u.institute_id, async (q) => ({
    classes: await q(`SELECT c.id,c.name,c.schedule,${SESSIONS_SQL('c')} AS sessions,(SELECT count(*)::int FROM enrolment e JOIN student s ON s.id=e.student_id AND s.active WHERE e.class_id=c.id AND e.active) AS n,
      EXISTS (SELECT 1 FROM attendance a WHERE a.class_id=c.id AND a.day=$1) AS done FROM class c WHERE active ORDER BY name`, [day]),
    roll: await q(`SELECT s.id,s.name,a.present FROM enrolment e JOIN student s ON s.id=e.student_id AND s.active
                    LEFT JOIN attendance a ON a.student_id=s.id AND a.class_id=e.class_id AND a.day=$2 WHERE e.class_id=$1 AND e.active ORDER BY s.name`, [cls, day]),
  }));
  const shift = (n: number) => { const x = new Date(day + 'T00:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
  const href = (c: number, dd = day) => `/attendance?class=${c}&day=${dd}`;
  const label = new Date(day + 'T00:00:00').toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
  const dow = ((new Date(day + 'T00:00:00Z').getUTCDay() + 6) % 7) + 1;
  const on = (c: any) => c.sessions.filter((s: any) => s.weekday === dow);
  d.classes.sort((a, b) => (on(b).length ? 1 : 0) - (on(a).length ? 1 : 0) || (on(a)[0]?.starts ?? '').localeCompare(on(b)[0]?.starts ?? ''));
  const current = d.classes.find((c) => c.id === cls);
  return <><PageHead title={t('Attendance')} sub={day === today() ? `${t('Today')} · ${label}` : label} />
    <Notice sp={sp} />
    <div className="daybar card">
      <Link href={href(cls, shift(-1))} className="iconbtn" aria-label={t('Previous day')}><Icon name="back" /></Link>
      <form className="dayform"><input type="hidden" name="class" value={cls} /><input type="date" name="day" key={day} defaultValue={day} max={today()} aria-label={t('Date')} /><button className="secondary sm">{t('Go')}</button></form>
      {day < today() ? <Link href={href(cls, shift(1))} className="iconbtn" aria-label={t('Next day')}><Icon name="chevron" /></Link> : <span className="iconbtn disabled"><Icon name="chevron" /></span>}
      {day !== today() && <Link href={href(cls, today())} className="btn secondary sm">{t('Today')}</Link>}
    </div>
    {d.classes.length === 0 ? <Empty icon="book" title={t('No classes yet')} text={t('Create a class, then enrol students in it.')}><Link href="/classes/new" className="btn">{t('Add class')}</Link></Empty> : <>
    <div className="classpick">{d.classes.map((c) => <Link key={c.id} href={href(c.id)} className={c.id === cls ? 'on' : ''}>
      <span className="ctile sm" style={{ background: grad(c.name) }}><Icon name="book" /></span><span><b>{c.name}</b><small>{c.n} {t('students')}{on(c).length ? ` · ${on(c).map(span).join(', ')}` : (summary(c.sessions, lang) || c.schedule) ? ` · ${summary(c.sessions, lang) || c.schedule}` : ''}</small></span>
      {on(c).length > 0 && <span className="badge good todaymark">{day === today() ? t('Today') : t('On this day')}</span>}
      {c.done && <span className="donemark" title={t('Saved')}><Icon name="check" /></span>}</Link>)}</div>
    {!current ? <Empty icon="check" title={t('Choose a class')} text={t('Pick a class above to take the roll.')} /> :
      d.roll.length === 0 ? <Empty icon="users" title={t('No students in this class yet.')}><Link href={`/classes/${cls}`} className="btn">{t('Enrol a student')}</Link></Empty> :
      <RollCall key={`${cls}-${day}`} rows={d.roll} classId={cls} day={day} action={saveAttendance}
        l={{ present: t('present'), saved: t('Saved'), notSaved: t('Not saved yet'), allPresent: t('All present'), allAbsent: t('All absent'), here: t('Present'), away: t('Absent'), save: t('Save attendance'), absentWill: day === today() ? t('absent · parents get an alert') : t('absent') }} />}</>}</>;
}

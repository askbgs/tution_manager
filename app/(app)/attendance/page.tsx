import Link from 'next/link';
import { requireUser } from '@/lib/auth';
import { tenant } from '@/lib/db';
import { getT } from '@/lib/i18n';
import { isDate, today } from '@/lib/util';
import { endsOn } from '@/lib/courses';
import { SESSIONS_SQL, span, summary } from '@/lib/schedule';
import { saveAttendance } from '../../actions';
import { cancelClass, setTaughtBy, undoCancel } from '../../teacher-actions';
import { Icon } from '../../icons';
import { RollCall } from '../../roll-call';
import { grad } from '../../student-ui';
import { Empty, Notice, PageHead, type SP } from '../../ui';
export default async function Page({ searchParams }: { searchParams: SP }) {
  const u = await requireUser({ perm: 'attendance' }), { t, lang } = await getT(), sp = await searchParams;
  const day = sp.day && isDate(sp.day) && sp.day <= today() ? sp.day : today(), own = u.ownClasses;
  const cls = own && !own.includes(Number(sp.class)) ? 0 : Number(sp.class) || 0;
  const d = await tenant(u.institute_id, async (q) => ({
    classes: await q(`SELECT c.id,c.name,c.schedule,c.starts_on,k.months,${SESSIONS_SQL('c')} AS sessions,(SELECT count(*)::int FROM enrolment e JOIN student s ON s.id=e.student_id AND s.active WHERE e.class_id=c.id AND e.active) AS n,
      EXISTS (SELECT 1 FROM attendance a WHERE a.class_id=c.id AND a.day=$1) AS done FROM class c LEFT JOIN course k ON k.id=c.course_id
      WHERE (c.active OR EXISTS (SELECT 1 FROM attendance a WHERE a.class_id=c.id AND a.day=$1)) AND ($2::int[] IS NULL OR c.id = ANY($2)) ORDER BY c.name`, [day, own]),
    held: (await q(`SELECT h.status, h.teacher_id, h.extra, h.note, t.name AS teacher FROM class_held h LEFT JOIN teacher t ON t.id=h.teacher_id WHERE h.class_id=$1 AND h.day=$2`, [cls, day]))[0] ?? null,
    teachers: await q(`SELECT t.id, t.name, EXISTS (SELECT 1 FROM class_teacher ct WHERE ct.teacher_id=t.id AND ct.class_id=$1) AS usual FROM teacher t WHERE t.active ORDER BY 3 DESC, t.name`, [cls]),
    roll: await q(`SELECT s.id,s.name,a.present FROM enrolment e JOIN student s ON s.id=e.student_id AND s.active
                    LEFT JOIN attendance a ON a.student_id=s.id AND a.class_id=e.class_id AND a.day=$2 WHERE e.class_id=$1 AND e.active ORDER BY s.name`, [cls, day]),
  }));
  const shift = (n: number) => { const x = new Date(day + 'T00:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
  const href = (c: number, dd = day) => `/attendance?class=${c}&day=${dd}`;
  const label = new Date(day + 'T00:00:00').toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
  const dow = ((new Date(day + 'T00:00:00Z').getUTCDay() + 6) % 7) + 1;
  const on = (c: any) => c.sessions.filter((s: any) => s.weekday === dow);
  // Only the classes and course batches that meet on this day (a batch only between its start and end dates).
  // Classes already marked that day, or opened from a link, stay listed; the rest are under "Other classes".
  const running = (c: any) => !c.starts_on || (day >= c.starts_on && day <= endsOn(c.starts_on, c.months));
  const meets = (c: any) => on(c).length > 0 && running(c);
  d.classes.sort((a, b) => (on(a)[0]?.starts ?? '99').localeCompare(on(b)[0]?.starts ?? '99') || a.name.localeCompare(b.name));
  const todays = d.classes.filter((c) => meets(c) || c.done || c.id === cls), others = d.classes.filter((c) => !todays.includes(c) && running(c));
  const current = d.classes.find((c) => c.id === cls);
  const card = (c: any) => <Link key={c.id} href={href(c.id)} className={c.id === cls ? 'on' : ''}>
      <span className="ctile sm" style={{ background: grad(c.name) }}><Icon name="book" /></span><span><b>{c.name}</b><small>{c.n} {t('students')}{on(c).length ? ` · ${on(c).map(span).join(', ')}` : (summary(c.sessions, lang) || c.schedule) ? ` · ${summary(c.sessions, lang) || c.schedule}` : ''}</small></span>
      {c.done && <span className="donemark" title={t('Saved')}><Icon name="check" /></span>}</Link>;
  const hid = (<><input type="hidden" name="class_id" value={cls} /><input type="hidden" name="day" value={day} /></>);
  const h = d.held, usual = d.teachers.filter((x) => x.usual);
  // Whether the class was held that day and who took it; or cancel it and tell the parents.
  const HeldBar = () => h?.status === 'cancelled'
    ? <div className="heldbar card cancelled"><span><span className="badge bad">{t('Cancelled')}</span> {h.note}</span>
        <form action={undoCancel}>{hid}<button className="linkbtn">{t('Undo cancel')}</button></form></div>
    : <div className="heldbar card">
      <span>{h ? <><span className="badge good">{h.extra ? t('Extra class') : t('Held')}</span> {h.teacher ? `${t('Taken by')} ${h.teacher}` : ''}</>
        : <span className="muted">{usual.length ? `${t('Teacher')}: ${usual.map((x) => x.name).join(', ')}` : t('Not marked yet')}</span>}</span>
      {d.teachers.length > 0 && <details><summary className="linkbtn">{t('Taken by another teacher?')}</summary>
        <form action={setTaughtBy}>{hid}<select name="teacher_id" defaultValue={h?.teacher_id ?? usual[0]?.id ?? ''} aria-label={t('Teacher')}>{d.teachers.map((x) => <option key={x.id} value={x.id}>{x.name}{x.usual ? '' : ` (${t('substitute')})`}</option>)}</select>
          <button className="secondary sm">{t('Save')}</button></form></details>}
      {!d.classes.find((c) => c.id === cls)?.done && <details><summary className="linkbtn danger-text">{t('Cancel this class')}</summary>
        <form action={cancelClass}>{hid}<input name="reason" required minLength={3} maxLength={200} placeholder={t('Reason, e.g. teacher is sick')} aria-label={t('Reason')} />
          {day >= today() && <label className="check small"><input type="checkbox" name="notify" defaultChecked />{t('Tell the parents')}</label>}
          <button className="danger sm">{t('Cancel class')}</button></form></details>}
    </div>;
  return <><PageHead title={t('Attendance')} sub={day === today() ? `${t('Today')} · ${label}` : label} />
    <Notice sp={sp} />
    <div className="daybar card">
      <Link href={href(cls, shift(-1))} className="iconbtn" aria-label={t('Previous day')}><Icon name="back" /></Link>
      <form className="dayform"><input type="hidden" name="class" value={cls} /><input type="date" name="day" key={day} defaultValue={day} max={today()} aria-label={t('Date')} /><button className="secondary sm">{t('Go')}</button></form>
      {day < today() ? <Link href={href(cls, shift(1))} className="iconbtn" aria-label={t('Next day')}><Icon name="chevron" /></Link> : <span className="iconbtn disabled"><Icon name="chevron" /></span>}
      {day !== today() && <Link href={href(cls, today())} className="btn secondary sm">{t('Today')}</Link>}
    </div>
    {d.classes.length === 0 ? <Empty icon="book" title={t('No classes yet')} text={t('Create a class, then enrol students in it.')}><Link href="/classes/new" className="btn">{t('Add class')}</Link></Empty> : <>
    {todays.length ? <div className="classpick">{todays.map(card)}</div>
      : <p className="note">{day === today() ? t('No classes are set for today.') : t('No classes are set for this day.')} {others.length > 0 && t('Open "Other classes" below for an extra class.')}</p>}
    {others.length > 0 && <details className="otherclasses"><summary className="linkbtn">{t('Other classes')} ({others.length}) · {t('not on this day')}</summary>
      <div className="classpick">{others.map(card)}</div></details>}
    {current && <HeldBar />}
    {!current ? (todays.length ? <Empty icon="check" title={t('Choose a class')} text={t('Pick a class above to take the roll.')} /> : null) :
      d.roll.length === 0 ? <Empty icon="users" title={t('No students in this class yet.')}><Link href={`/classes/${cls}`} className="btn">{t('Enrol a student')}</Link></Empty> :
      <RollCall key={`${cls}-${day}`} rows={d.roll} classId={cls} day={day} action={saveAttendance}
        l={{ present: t('present'), saved: t('Saved'), notSaved: t('Not saved yet'), allPresent: t('All present'), allAbsent: t('All absent'), here: t('Present'), away: t('Absent'), save: t('Save attendance'), absentWill: day === today() ? t('absent · parents get an alert') : t('absent') }} />}</>}</>;
}

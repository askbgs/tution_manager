import Link from 'next/link';
import { can, requireUser } from '@/lib/auth';
import { tenant } from '@/lib/db';
import { getT } from '@/lib/i18n';
import { money } from '@/lib/util';
import { SESSIONS_SQL, summary } from '@/lib/schedule';
import { Icon } from '../../icons';
import { Avatar, grad } from '../../student-ui';
import { Empty, Notice, PageHead, type SP } from '../../ui';
export default async function Page({ searchParams }: { searchParams: SP }) {
  const u = await requireUser({ perm: 'classes' }), { t, lang } = await getT();
  const rows = await tenant(u.institute_id, (q) => q(`SELECT c.*, ${SESSIONS_SQL('c')} AS sessions, (SELECT count(*)::int FROM enrolment e WHERE e.class_id=c.id AND e.active) AS n,
    COALESCE((SELECT json_agg(name) FROM (SELECT s.name FROM enrolment e JOIN student s ON s.id=e.student_id WHERE e.class_id=c.id AND e.active ORDER BY s.name LIMIT 4) x),'[]') AS names
    FROM class c WHERE c.course_id IS NULL AND ($1::int[] IS NULL OR c.id = ANY($1)) ORDER BY c.active DESC, c.name`, [u.ownClasses]));
  const total = rows.reduce((a, c) => a + (c.active ? c.n : 0), 0);
  return <><PageHead title={t('Classes')} sub={`${rows.filter((c) => c.active).length} ${t('active')} · ${total} ${t('enrolments')}`}>
      <Link href="/courses" className="btn secondary"><Icon name="grad" />{t('Courses')}</Link>
      {can(u, 'classes.edit') && <Link href="/classes/new" className="btn"><Icon name="plus" />{t('Add class')}</Link>}</PageHead>
    <Notice sp={await searchParams} />
    {rows.length === 0 ? <Empty icon="book" title={t('No classes yet')} text={t('Create a class, then enrol students in it.')}>{can(u, 'classes.edit') && <Link href="/classes/new" className="btn"><Icon name="plus" />{t('Add class')}</Link>}</Empty> :
    <div className="ccards">{rows.map((c) => <Link key={c.id} href={`/classes/${c.id}`} className={`card ccard ${c.active ? '' : 'dim'}`}>
      <div className="ccard-top"><span className="ctile" style={{ background: grad(c.name) }}><Icon name="book" /></span>{c.active ? <span className="badge good">{t('Active')}</span> : <span className="badge">{t('Inactive')}</span>}</div>
      <b className="ctitle">{c.name}</b><small className="muted">{c.subject || '—'}</small>
      <div className="cmeta"><span><Icon name="clock" />{summary(c.sessions, lang) || c.schedule || t('No schedule')}</span><span><Icon name="users" />{c.n} {t('students')}</span></div>
      <div className="cfoot">{can(u, 'fees') ? <span className="cfee">{money(c.fee_cents)}<small> / {t('month')}</small></span> : <span />}
        <span className="avstack">{c.names.map((n: string) => <Avatar key={n} name={n} size={28} />)}{c.n > 4 && <span className="more">+{c.n - 4}</span>}</span></div>
    </Link>)}
      {can(u, 'classes.edit') && <Link href="/classes/new" className="ccard addcard"><span className="empty-ico"><Icon name="plus" /></span><b>{t('Add class')}</b></Link>}</div>}</>;
}

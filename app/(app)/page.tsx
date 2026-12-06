import Link from 'next/link';
import { can, requireUser } from '@/lib/auth';
import { tenant } from '@/lib/db';
import { getT } from '@/lib/i18n';
import { money, today } from '@/lib/util';
import { Icon } from '../icons';
import { Notice, type SP } from '../ui';
export default async function Page({ searchParams }: { searchParams: SP }) {
  const u = await requireUser(), { t } = await getT(), d = today();
  const [s] = await tenant(u.institute_id, (q) => q(
    `SELECT (SELECT count(*) FROM student s WHERE active AND ($2::int[] IS NULL OR EXISTS (SELECT 1 FROM enrolment e WHERE e.student_id=s.id AND e.active AND e.class_id = ANY($2)))) AS students,
            (SELECT count(*) FROM class c WHERE active AND ($2::int[] IS NULL OR c.id = ANY($2))) AS classes,
            (SELECT COALESCE(sum(amount_cents),0)::bigint FROM payment WHERE NOT voided AND paid_on >= date_trunc('month',$1::date)) AS collected,
            (SELECT COALESCE(sum(balance_cents),0)::bigint FROM invoice_balance WHERE balance_cents>0 AND due_date < $1::date) AS arrears,
            (SELECT COALESCE(sum(amount_cents),0)::bigint FROM expense WHERE NOT voided AND spent_on >= date_trunc('month',$1::date)) AS spent`, [d, u.ownClasses]));
  const batches = can(u, 'classes') ? await tenant(u.institute_id, (q) => q(`SELECT c.id, c.name, c.starts_on, c.seats, k.id AS course_id, k.name AS course,
      (SELECT count(*)::int FROM enrolment e WHERE e.class_id=c.id AND e.status='active') AS n
    FROM class c JOIN course k ON k.id=c.course_id WHERE c.active AND c.starts_on BETWEEN $1::date AND $1::date + 45 AND ($2::int[] IS NULL OR c.id = ANY($2)) ORDER BY c.starts_on LIMIT 4`, [d, u.ownClasses])) : [];
  // Money figures and shortcuts follow the user's role
  const money_ok = can(u, 'fees') || can(u, 'reports');
  const profit = Number(s.collected) - Number(s.spent);
  const stats = [['users', t('Active students'), s.students, ''], ...(can(u, 'profit') ? [] : [['book', t('Classes'), s.classes, '']]), ...(money_ok ? [['wallet', t('Collected this month'), money(s.collected), 'good']] : []),
    ...(can(u, 'profit') ? [['trend', profit >= 0 ? t('Profit this month') : t('Loss this month'), money(Math.abs(profit)), profit >= 0 ? 'good' : 'bad']] : []),
    ...(money_ok ? [['alert', t('Total arrears'), money(s.arrears), s.arrears > 0 ? 'bad' : '']] : [])];
  const actions = ([...(u.teacherId ? [['/my-timetable', 'calendar', t('My timetable'), 'attendance']] : []), ['/attendance', 'check', t('Mark attendance'), 'attendance'], ['/fees', 'wallet', t('Record payments'), 'fees.collect'], ['/students?add=1', 'plus', t('Add student'), 'students.edit'], ['/expenses', 'receipt', t('Add expense'), 'expenses'], ['/classes', 'book', t('Classes'), 'classes'], ['/reminders', 'bell', t('Reminders'), 'reminders']] as [string, string, string, any][])
    .filter(([, , , p]) => can(u, p)).slice(0, 4).map(([h, i, l]) => [h, i, l]);
  return <><h1>{t('Welcome back')}, {u.name.split(' ')[0]}</h1><p className="sub">{new Date(d + 'T00:00:00').toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</p><Notice sp={await searchParams} />
    <div className="stats">{stats.map(([icon, label, value, tone]) => <div key={String(icon)} className="card stat"><span className={`ico ${tone}`}><Icon name={String(icon)} /></span><div><small>{label}</small><b>{value}</b></div></div>)}</div>
    {actions.length > 0 && <h2>{t('Quick actions')}</h2>}
    <div className="actions">{actions.map(([href, icon, label]) => <Link key={href} href={href} className="card action"><span className="ico"><Icon name={icon} /></span>{label}</Link>)}</div>
    {batches.length > 0 && <><h2>{t('Upcoming batches')}</h2><div className="upbatches">{batches.map((b) => {
      const days = Math.round((Date.parse(b.starts_on) - Date.parse(d)) / 864e5);
      return <Link key={b.id} href={`/courses/${b.course_id}/batch/${b.id}`} className="card upbatch"><span className="ico"><Icon name="grad" /></span><span><b>{b.course}</b>
        <small>{b.name.replace(b.course + ' · ', '')} · {days === 0 ? t('starts today') : `${t('starts in')} ${days} ${days === 1 ? t('day') : t('days')}`}</small>
        <small>{b.n}{b.seats ? ` / ${b.seats}` : ''} {t('enrolled')}</small></span>{b.seats && <span className="hbar"><i style={{ width: `${Math.min(100, Math.round((100 * b.n) / b.seats))}%` }} /></span>}</Link>;
    })}</div></>}</>;
}

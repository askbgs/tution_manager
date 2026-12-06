import Link from 'next/link';
import { can, requireUser } from '@/lib/auth';
import { tenant } from '@/lib/db';
import { getT } from '@/lib/i18n';
import { Icon } from '../../icons';
import { Avatar } from '../../student-ui';
import { Empty, Notice, PageHead, type SP } from '../../ui';
import { loadStatus } from '@/lib/plans';

export default async function Page({ searchParams }: { searchParams: SP }) {
  const u = await requireUser({ perm: 'teachers' }), { t } = await getT(), sp = await searchParams, edit = can(u, 'teachers.edit');
  const show = sp.show === 'all' ? 'all' : 'active';
  const plan = await tenant(u.institute_id, (q) => loadStatus(q, u.institute_id));
  const rows = await tenant(u.institute_id, (q) => q(`SELECT t.id, t.name, t.subjects, t.phone, t.active, t.user_id,
      (SELECT count(*)::int FROM class_teacher ct JOIN class c ON c.id=ct.class_id AND c.active WHERE ct.teacher_id=t.id) AS classes,
      (SELECT count(*)::int FROM class_teacher ct JOIN class_session s ON s.class_id=ct.class_id JOIN class c ON c.id=ct.class_id AND c.active WHERE ct.teacher_id=t.id) AS per_week,
      (SELECT count(*)::int FROM class_held h WHERE h.teacher_id=t.id AND h.status='held' AND h.day >= date_trunc('month', now() AT TIME ZONE 'Asia/Colombo')) AS held_month
    FROM teacher t WHERE ($1 OR t.active) ORDER BY t.active DESC, t.name`, [show === 'all']));
  const nActive = rows.filter((r) => r.active).length, full = plan.teachers !== null && nActive >= plan.teachers;
  const limit = plan.teachers === null ? `${nActive} ${t('active teachers')} · ${t('unlimited on your plan')}` : `${nActive} / ${plan.teachers} ${t('active teachers on your plan')}`;
  return <><PageHead title={t('Teachers')} sub={`${t('Who takes which class, their timetable, and the classes they held')} · ${limit}`}>
      <Link href={show === 'all' ? '/teachers' : '/teachers?show=all'} className="btn secondary">{show === 'all' ? t('Active only') : t('Show all')}</Link>
      {edit && !full && <Link href="/teachers/new" className="btn"><Icon name="plus" />{t('Add teacher')}</Link>}</PageHead>
    <Notice sp={sp} />
    {edit && full && <p className="note warn planlimit"><Icon name="alert" /><span>{plan.teachers === 1 ? t('Your plan allows 1 teacher.') : `${t('Your plan allows up to')} ${plan.teachers} ${t('active teachers')}.`} {plan.key === 'centre' ? t('Pay yearly for unlimited teachers.') : t('Choose a bigger plan for more teachers.')}
      {u.role === 'owner' && <> <Link href="/billing">{t('Plan & billing')}</Link></>}</span></p>}
    {rows.length === 0 ? <Empty icon="user" title={t('No teachers yet')} text={t('Add your teachers, give them their classes, and they can mark attendance from their own login.')} /> :
      <div className="tgrid">{rows.map((r) => <Link key={r.id} href={`/teachers/${r.id}`} className={`card tcard ${r.active ? '' : 'dim'}`}>
        <div className="row"><Avatar name={r.name} size={46} /><span className="tname"><b>{r.name}</b><small>{r.subjects || t('No subjects yet')}</small></span></div>
        <div className="tstats"><span><b>{r.classes}</b>{t('classes')}</span><span><b>{r.per_week}</b>{t('a week')}</span><span><b>{r.held_month}</b>{t('held this month')}</span></div>
        <div className="tfoot">{r.user_id ? <span className="badge good"><Icon name="check" />{t('Has a login')}</span> : <span className="badge">{t('No login')}</span>}{!r.active && <span className="badge">{t('Inactive')}</span>}{r.phone && <small className="muted">{r.phone}</small>}</div>
      </Link>)}</div>}
  </>;
}

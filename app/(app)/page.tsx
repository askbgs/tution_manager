import Link from 'next/link';
import { requireUser } from '@/lib/auth';
import { tenant } from '@/lib/db';
import { getT } from '@/lib/i18n';
import { money, today } from '@/lib/util';
import { Icon } from '../icons';
import { Notice, type SP } from '../ui';
export default async function Page({ searchParams }: { searchParams: SP }) {
  const u = await requireUser(), { t } = await getT(), d = today();
  const [s] = await tenant(u.institute_id, (q) => q(
    `SELECT (SELECT count(*) FROM student WHERE active) AS students, (SELECT count(*) FROM class WHERE active) AS classes,
            (SELECT COALESCE(sum(amount_cents),0)::bigint FROM payment WHERE NOT voided AND paid_on >= date_trunc('month',$1::date)) AS collected,
            (SELECT COALESCE(sum(balance_cents),0)::bigint FROM invoice_balance WHERE balance_cents>0 AND due_date < $1::date) AS arrears`, [d]));
  const stats = [['users', t('Active students'), s.students, ''], ['book', t('Classes'), s.classes, ''], ['wallet', t('Collected this month'), money(s.collected), 'good'], ['alert', t('Total arrears'), money(s.arrears), s.arrears > 0 ? 'bad' : '']];
  const actions = [['/attendance', 'check', t('Mark attendance')], ['/fees', 'wallet', t('Record payments')], ['/students?add=1', 'plus', t('Add student')], ['/reminders', 'bell', t('Reminders')]];
  return <><h1>{t('Welcome back')}, {u.name.split(' ')[0]}</h1><p className="sub">{new Date(d + 'T00:00:00').toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</p><Notice sp={await searchParams} />
    <div className="stats">{stats.map(([icon, label, value, tone]) => <div key={String(icon)} className="card stat"><span className={`ico ${tone}`}><Icon name={String(icon)} /></span><div><small>{label}</small><b>{value}</b></div></div>)}</div>
    <h2>{t('Quick actions')}</h2>
    <div className="actions">{actions.map(([href, icon, label]) => <Link key={href} href={href} className="card action"><span className="ico"><Icon name={icon} /></span>{label}</Link>)}</div></>;
}
